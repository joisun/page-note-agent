import fs from "node:fs";
import path from "node:path";
import { migrateProjects } from "./project-migration.js";

export function createState(directory) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, "sessions.json");
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { projects: {}, pageProjects: {}, activeProjectId: null, sessions: [] };
  data.projects ||= {};
  data.pageProjects ||= {};
  function save() {
    const temporary = file + ".tmp";
    fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
    fs.renameSync(temporary, file);
  }
  if (migrateProjects(data, directory)) save();
  return { data, save };
}

export function workspaceKey(directory) {
  if (typeof directory !== "string" || !path.isAbsolute(directory.trim())) throw new Error("请输入 workspace 的绝对路径。");
  const resolved = fs.realpathSync(directory.trim());
  if (!fs.statSync(resolved).isDirectory()) throw new Error("workspace 必须是目录。");
  return resolved;
}
