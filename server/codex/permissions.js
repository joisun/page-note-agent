import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

// thread/read exposes the rollout path but not the source turn's permissions.
export async function readInheritedContext(rolloutPath) {
  if (!rolloutPath) throw new Error("来源会话没有可读取的权限记录，尚未创建修复会话。");
  let context;
  const lines = createInterface({ input: createReadStream(rolloutPath), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.includes('"turn_context"')) continue;
    let record;
    try { record = JSON.parse(line); } catch { continue; }
    if (record.type === "turn_context") context = record.payload;
  }
  return context;
}

export function permissionsFromContext(context) {
  const policy = context?.sandbox_policy;
  let sandboxPolicy;
  if (policy?.type === "danger-full-access") sandboxPolicy = { type: "dangerFullAccess" };
  if (policy?.type === "read-only") sandboxPolicy = { type: "readOnly", networkAccess: policy.network_access ?? false };
  if (policy?.type === "workspace-write") sandboxPolicy = {
    type: "workspaceWrite", writableRoots: policy.writable_roots || [],
    networkAccess: policy.network_access ?? false,
    excludeTmpdirEnvVar: policy.exclude_tmpdir_env_var ?? false,
    excludeSlashTmp: policy.exclude_slash_tmp ?? false,
  };
  if (!sandboxPolicy || !context.approval_policy) throw new Error("无法确认来源会话的文件权限，请检查来源会话；不会自动改成更宽或更窄的权限。");
  return { sandboxPolicy, approvalPolicy: context.approval_policy };
}

export async function readInheritedPermissions(rolloutPath) {
  return permissionsFromContext(await readInheritedContext(rolloutPath));
}

export function inheritedThreadOptions(permissions) {
  const { sandboxPolicy: policy, approvalPolicy } = permissions;
  if (policy.type === "dangerFullAccess") return { sandbox: "danger-full-access", approvalPolicy };
  if (policy.type === "readOnly") return { sandbox: "read-only", approvalPolicy };
  return { sandbox: "workspace-write", approvalPolicy, config: { sandbox_workspace_write: {
    writable_roots: policy.writableRoots, network_access: policy.networkAccess,
    exclude_tmpdir_env_var: policy.excludeTmpdirEnvVar, exclude_slash_tmp: policy.excludeSlashTmp,
  } } };
}
