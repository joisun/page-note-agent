import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
async function git(directory, args) {
  try {
    return (await execute("git", ["-C", directory, "-c", "core.quotePath=false", ...args], { timeout: 15000 })).stdout.trim();
  } catch (error) {
    throw new Error((error.stderr || error.message).trim());
  }
}

export async function prepareWorkspaces(workspaces, id) {
  if (!Array.isArray(workspaces) || !workspaces.length) throw new Error("请至少指定一个 workspace。");
  const plans = [];
  const repositories = new Set();
  for (const item of workspaces) {
    const directory = await fs.realpath(item.path);
    if (item.inheritDirectory) {
      if (repositories.has(directory)) throw new Error("同一 workspace 不能重复配置。");
      repositories.add(directory);
      plans.push({ root: directory, path: directory, branch: null, created: false });
      continue;
    }
    const root = await fs.realpath(await git(directory, ["rev-parse", "--show-toplevel"]));
    if (directory !== root) throw new Error(`workspace 必须指向 Git 仓库根目录：${root}。不会自动扩大允许修改的范围。`);
    const common = path.resolve(root, await git(root, ["rev-parse", "--git-common-dir"]));
    if (repositories.has(common)) throw new Error("同一 Git 仓库只能配置一次。");
    repositories.add(common);
    const listed = await git(root, ["worktree", "list", "--porcelain"]);
    if (!item.newWorktree) {
      const branch = item.branch || await git(root, ["branch", "--show-current"]);
      if (!branch) throw new Error("当前目录没有工作分支，请在高级设置中指定分支。");
      const block = listed.split("\n\n").find((entry) => entry.split("\n").includes("branch refs/heads/" + branch));
      if (!block) throw new Error(`分支 ${branch} 没有对应工作目录，请选择新建 worktree。`);
      const target = await fs.realpath(block.split("\n")[0].slice("worktree ".length));
      const actual = await fs.realpath(await git(target, ["rev-parse", "--show-toplevel"]));
      if (actual !== target || await git(target, ["branch", "--show-current"]) !== branch) throw new Error("工作目录与分支不匹配。");
      plans.push({ root, path: target, branch, created: false });
      continue;
    }
    const baseBranch = item.baseBranch || await git(root, ["branch", "--show-current"]);
    if (!baseBranch) throw new Error("请在高级设置中指定基准分支。");
    await git(root, ["check-ref-format", "--branch", baseBranch]);
    const base = await git(root, ["rev-parse", "--verify", "refs/heads/" + baseBranch]);
    const branch = "pna/" + id.slice(0, 12);
    const target = path.join(root, ".worktree", branch.replaceAll("/", "-"));
    if (listed.includes("branch refs/heads/" + branch) || listed.includes("worktree " + target)) throw new Error("目标分支或 worktree 已被占用。");
    try { await fs.access(target); throw new Error("目标 worktree 目录已存在。"); } catch (error) { if (error.code !== "ENOENT") throw error; }
    plans.push({ root, path: target, branch, base, created: true });
  }
  const prepared = [];
  try {
    for (const plan of plans) {
      if (plan.created) await git(plan.root, ["worktree", "add", "-b", plan.branch, plan.path, plan.base]);
      if (plan.branch === null) { prepared.push(plan); continue; }
      const listed = await git(plan.root, ["worktree", "list", "--porcelain"]);
      if (!listed.includes("worktree " + plan.path)) throw new Error("创建后的 worktree 不在仓库登记中。");
      prepared.push(plan);
    }
  } catch (error) {
    error.preparedWorkspaces = prepared;
    throw error;
  }
  return prepared;
}
