import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

// Preserve old workspace-keyed identities explicitly: a later project may use the same directory.
export function migrateProjects(data, directory) {
  if (
    data.projectSchemaVersion === 2 &&
    Object.values(data.projects || {}).every((project) => project.id)
  )
    return false;
  for (const name of ["sessions.json", "annotations.json"]) {
    const source = path.join(directory, name),
      backup = path.join(directory, name + ".before-project-ids");
    if (fs.existsSync(source) && !fs.existsSync(backup))
      fs.copyFileSync(source, backup, fs.constants.COPYFILE_EXCL);
  }
  const projects = {},
    legacyProjectIds = data.legacyProjectIds || {};
  for (const [key, config] of Object.entries(data.projects || {})) {
    const id = config.id || randomUUID();
    legacyProjectIds[key] = id;
    projects[id] = {
      ...config,
      id,
      legacyWorkspacePath:
        config.legacyWorkspacePath || config.workspacePath || key,
      name: config.name || path.basename(config.workspacePath || key),
    };
  }
  const notesFile = path.join(directory, "annotations.json");
  const notes = fs.existsSync(notesFile)
    ? JSON.parse(fs.readFileSync(notesFile, "utf8")).annotations || []
    : [];
  const legacyDirectories = [
    ...(data.sessions || []).map(
      (session) => session.workspacePath || session.workspaces?.[0]?.root,
    ),
    ...notes.map((note) => note.workspacePath),
  ].filter(Boolean);
  for (const directory of legacyDirectories)
    legacyProjectIds[directory] ||= randomUUID();
  for (const session of data.sessions || []) {
    const legacyId =
      legacyProjectIds[session.workspacePath || session.workspaces?.[0]?.root];
    if (!session.projectId && legacyId) session.projectId = legacyId;
  }
  const remap = (value) => legacyProjectIds[value] || value;
  data.pageProjects = Object.fromEntries(
    Object.entries(data.pageProjects || {}).map(([url, id]) => [
      url,
      remap(id),
    ]),
  );
  data.pageProjectChoices = Object.fromEntries(
    Object.entries(data.pageProjectChoices || {}).map(([url, ids]) => [
      url,
      [...new Set(ids.map(remap))],
    ]),
  );
  data.activeProjectId =
    remap(data.activeProjectId || data.activeWorkspacePath) || null;
  delete data.activeWorkspacePath;
  data.projects = projects;
  data.legacyProjectIds = legacyProjectIds;
  data.projectSchemaVersion = 2;
  return true;
}
