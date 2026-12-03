import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { resolveExecutionSettings } from "../model-options.js";

const workspaceSchema = z.object({ path: z.string(), newWorktree: z.boolean().optional(), branch: z.string().optional(), baseBranch: z.string().optional() });
export function createControlServer({ api, tasks, describeSession, modelOptions, keyOf, getPort, disconnect }) {
  const server = new McpServer({ name: "page-note-agent-control", version: "0.13.0" });
  function tool(name, description, schema, handler) {
    server.registerTool(name, { description, inputSchema: schema }, async (input, extra) => {
      try {
        const result = await handler(input, extra);
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) { return { content: [{ type: "text", text: error.message }], isError: true }; }
    });
  }
  const projectRef = input => input.projectId || input.workspacePath;
  const projectSchema = { projectId: z.string().optional(), workspacePath: z.string().optional() };
  async function sourceWorkspaces(id) {
    const metadata = await describeSession(id);
    const owned = tasks.sessions().find((session) => session.threadId === id);
    const paths = owned?.workspaces.map((item) => item.path) || [metadata.cwd];
    if (paths.some((directory) => !directory)) throw new Error("这个 session-id 没有可读取的 workspace，请检查会话。");
    return [...new Set(paths.map(keyOf))].map((directory) => ({ path: directory, inheritDirectory: true }));
  }
  async function sessionContext(project) {
    if (!project) return { project: null, session: null, sessions: [], workers: [], queue: 0 };
    const sessions = tasks.sessions().filter((item) => tasks.sessionProject(item) === project.id);
    return { project, session: sessions.find((item) => item.id === project.activeSessionId) || null, sessions, ...await tasks.poolContext(project.id), management: await tasks.projectManagement(project.id) };
  }
  function browserProject(workspacePath, url) {
    const config = workspacePath ? tasks.project(workspacePath) : tasks.context(url);
    if (workspacePath && !config) throw new Error("项目不存在，请先配置项目。");
    return config;
  }
  tool("list_projects", "List saved projects without changing sessions or configuration.", {}, async () => ({ projects: tasks.projects() }));
  tool("list_models", "Read available Codex models, supported reasoning efforts and optional source-session defaults without starting a turn.", { sessionId: z.string().optional() }, input => modelOptions(input));
  tool("select_project", "Select a project by its stable projectId; workspace directories are not project identities.", { ...projectSchema, url: z.string().optional() }, async input => sessionContext(tasks.selectProject(projectRef(input), input.url)));
  tool("rename_project", "Rename a project without changing workspaces, sessions or pending tasks.", { projectId: z.string(), name: z.string().trim().min(1) }, async ({ projectId, name }) => {
    const project = tasks.renameProject(projectId, name);
    return sessionContext(project);
  });
  tool("manage_project", "Inspect, pause or resume only the identified project's workers. Stop and image cleanup require explicit user confirmation.", { ...projectSchema, action: z.enum(["inspect", "stop", "resume", "clean_images"]) }, async input => {
    const project = tasks.project(projectRef(input));
    if (!project) throw new Error("项目不存在。");
    if (input.action === "clean_images") await api.cleanImages(project.id, true);
    if (input.action === "stop") await tasks.stopProject(project.id);
    if (input.action === "resume") tasks.resumeProject(project.id);
    return sessionContext(tasks.project(project.id));
  });
  tool("delete_project", "Delete one identified project only after explicit confirmation. Stop its active workers first with separate confirmation. Preserve native sessions, source files and note text; remove only this project's bindings and managed images.", projectSchema, async input => tasks.deleteProject(projectRef(input)));
  tool("get_status", "Browser connection status of Page Note Agent.", {}, async () => ({ service: "page-note-agent", version: "0.13.0", modelSelection: true, resultRecovery: true, parallelThreads: true, projectIsolation: true, projectIds: true, deferredNoteDeletion: true, sharedSessionSync: true, multiElementAnnotations: true, statusSync: true, deleteProject: true, projectManagement: true, sharedSessions: true, sharedSessionPools: true, imageAttachments: true, disconnectMcp: !!disconnect, ok: true, port: getPort(), pid: process.pid, pending: (await api.db()).annotations.filter((note) => note.status === "pending" && !note.deletedAt).length, agent: api.agent(), agents: api.agents(), storeVersion: api.version() }));
  tool("get_session_context", "Read a project by projectId or infer directories from sessionId. workspacePath is only accepted for unambiguous legacy project bindings.", { ...projectSchema, url: z.string().optional(), sessionId: z.string().optional() }, async input => {
    if (input.sessionId) return { workspaces: await sourceWorkspaces(input.sessionId) };
    return sessionContext(projectRef(input) ? tasks.project(projectRef(input)) : tasks.context(input.url));
  });
  tool("configure_session", "Configure browser task routing. New sessions require a workspace and may set Git options. Inherited sessions infer directories and permissions from a source session-id; model and reasoningEffort may be independently overridden. Git overrides remain unavailable. Shared mode accepts sessionId or sessionIds in the same workspaces and balances new notes across their queues without forking or taking over sessions. Recreate only when explicitly requested.", {
    projectId: z.string().optional(), name: z.string().optional(), model: z.string().trim().min(1).nullable().optional(), reasoningEffort: z.string().trim().min(1).nullable().optional(), syncSessionIds: z.array(z.string()).optional(), mode: z.enum(["new", "inherit", "shared"]), newProject: z.boolean().optional(), workspacePath: z.string().optional(), sessionId: z.string().optional(), sessionIds: z.array(z.string()).optional(), url: z.string().optional(), create: z.boolean().optional(), maxThreads: z.number().int().safe().positive().optional(),
    newWorktree: z.boolean().optional(), branch: z.string().optional(), extraWorkspaces: z.array(workspaceSchema).optional(),
  }, async ({ projectId, name, model, reasoningEffort, syncSessionIds = [], mode, newProject, workspacePath, sessionId, sessionIds, url, create = true, maxThreads, newWorktree = false, branch, extraWorkspaces = [] }) => {
    if (mode === "shared" && (model || reasoningEffort)) throw new Error("共用模式使用原聊天的模型和 effort，请在原聊天中调整。");
    if (mode !== "shared" && sessionIds !== undefined) throw new Error("多个session-id仅用于共用模式。");
    const ids = mode === "shared" ? [...new Set((sessionIds ?? [sessionId || ""]).map(id => id.trim()).filter(Boolean))] : [];
    if (mode === "shared" && !ids.length || mode === "inherit" && !sessionId?.trim()) throw new Error("请填写 session-id。");
    if (mode !== "new" && (workspacePath?.trim() || newWorktree || branch?.trim() || extraWorkspaces.length)) throw new Error("继承或共用会话只需 session-id，不能覆盖 workspace、分支或 worktree 配置。");
    if (mode === "new" && !workspacePath?.trim()) throw new Error("新建会话需要 workspace。");
    const bindings = mode === "shared" ? await Promise.all(ids.map(sourceWorkspaces)) : [];
    const sources = mode === "shared" ? bindings[0] : mode === "inherit" ? await sourceWorkspaces(sessionId.trim()) : [{ path: keyOf(workspacePath) }];
    const roots = specs => specs.map(item => item.path).sort().join("\0");
    if (bindings.some(specs => roots(specs) !== roots(sources))) throw new Error("共用会话的workspace不一致，请按项目分别绑定。");
    if (mode === "shared" && maxThreads !== undefined && maxThreads !== 1) throw new Error("共用模式直接绑定已有会话，不设置新建worker并发数。");
    if (newProject && !name?.trim()) throw new Error("请填写项目名。");
    if (newProject && projectId) throw new Error("新增项目不能指定已有projectId。");
    if (syncSessionIds.some(id => !ids.includes(id))) throw new Error("同步目标必须是已绑定的共用会话。");
    const workspaces = mode !== "new" ? sources : sources.map((item) => {
      if (newWorktree) return { path: item.path, newWorktree: true, baseBranch: branch || "" };
      if (branch) return { path: item.path, branch };
      return item;
    }).concat(extraWorkspaces);
    const previous = projectId ? tasks.project(projectId) : newProject ? null : tasks.project(workspaces[0].path);
    const selection = { model: model === undefined ? previous?.model ?? null : model, reasoningEffort: reasoningEffort === undefined ? previous?.reasoningEffort ?? null : reasoningEffort };
    if (mode !== "shared" && (selection.model || selection.reasoningEffort)) resolveExecutionSettings(selection, await modelOptions({ ...(mode === "inherit" ? { sessionId: sessionId.trim() } : {}) }));
    const project = tasks.saveProject(workspaces[0].path, { projectId, newProject, name, ...selection, syncSessionIds, mode, baseSessionId: mode === "inherit" ? sessionId : null, sharedSessionId: ids[0] || null, sharedSessionIds: ids, workspaces, extraWorkspaces, url, maxThreads });
    if (create) await tasks.create(project.id);
    return sessionContext(tasks.project(project.id));
  });
  tool("resize_threads", "Set this project's worker concurrency without changing note ownership.", { ...projectSchema, maxThreads: z.number().int().safe().positive() }, async input => {
    await tasks.resize(projectRef(input), input.maxThreads);
    return sessionContext(tasks.project(projectRef(input)));
  });
  tool("sync_fork_status", "Queue concise completed changes to the fork source or opted-in shared recipients. Does not interrupt conversations; unknown deliveries are not replayed.", projectSchema, async input => ({ statusSync: true, sync: await tasks.syncReports(projectRef(input)) }));
  tool("disconnect_mcp", "Release the shared Page Note MCP process and its port so a new agent session can start it again. Keep all notes and sessions. Refuse while work or report delivery is active. Only call when explicitly requested.", {}, async (_, extra) => {
    if (!disconnect) throw new Error("当前运行入口不支持主动断开MCP。");
    await disconnect(extra.requestId);
    return { ok: true, disconnected: true };
  });
  tool("submit_annotation", "Submit a browser annotation with an explicit annotation.projectId. The extension derives it from the tab's selected project.", { annotation: z.record(z.unknown()) }, async ({ annotation }) => {
    if (!annotation.projectId) throw new Error("请先为当前页面选择项目。");
    if (!Array.isArray(annotation.attachments)) annotation.attachments = [];
    if (annotation.attachments.length > 8) throw new Error("最多添加8张图片。");
    if (!annotation.element?.selector && !annotation.attachments.length) throw new Error("请选择元素或添加图片。");
    if (!annotation.comment?.trim() && !annotation.attachments.length) throw new Error("请描述问题或添加图片。");
    if (!annotation.element?.selector) { annotation.kind = "image"; delete annotation.element; }
    annotation.comment = annotation.comment?.trim() || "请根据附图处理问题。";
    const saved = await api.add(annotation); return { ok: true, id: saved.id, number: saved.number, projectId: saved.projectId, workspacePath: saved.workspacePath };
  });
  tool("browser_annotations", "Read annotation cards in one project. Supply projectId or an unambiguously bound URL. Worker agents use their assigned scoped note tools instead.", { ...projectSchema, status: z.enum(["pending", "resolved", "all", "open"]).optional(), url: z.string().optional() }, async ({ projectId, workspacePath, status = "pending", url }) => {
    if (!projectId && !workspacePath && !url) throw new Error("请先选择项目。");
    const config = browserProject(projectId || workspacePath, url);
    const db = await api.db();
    const annotations = db.annotations.filter((note) => config && tasks.noteProject(note) === config.id && (status === "all" || (!note.deletedAt && (status === "open" ? note.status !== "resolved" : note.status === status))) && (!url || (note.page.topUrl || note.page.url).split("#")[0] === url.split("#")[0])).map((note) => {
      const result = { ...note, canRefreshResult: !!tasks.findSession(note.workSessionId) && tasks.findSession(note.workSessionId).mode !== "shared", projectId: tasks.noteProject(note), attachments: (note.attachments || []).map(image => ({ width: image.width, height: image.height })), screenshot: note.screenshot ? { width: note.screenshot.width, height: note.screenshot.height } : null, hasScreenshot: !!note.screenshot };
      if (note.steps) result.steps = note.steps.map((step) => ({ ...step, screenshot: step.screenshot ? { width: step.screenshot.width, height: step.screenshot.height } : null }));
      if (note.after) result.after = { ...note.after, screenshot: note.after.screenshot ? { width: note.after.screenshot.width, height: note.after.screenshot.height } : null };
      return result;
    });
    const agent = api.agent();
    return { annotations, version: api.version(), agent: config && db.annotations.some((note) => note.id === agent?.id && tasks.noteProject(note) === config.id) ? agent : null };
  });
  tool("browser_annotation_action", "Browser note actions in an explicit projectId. For shared-session notes, use reply with text to ask the user or resolve with text describing completed changes. Reject foreign note IDs; draft sending and clearing affect only that project.", {
    action: z.enum(["get", "delete", "answer", "screenshot", "element_state", "after", "accept", "send_drafts", "clear", "recheck_result", "retry", "refresh_result", "reply", "resolve"]),
    ...projectSchema, id: z.string().optional(), text: z.string().optional(), url: z.string().optional(), data: z.record(z.unknown()).optional(),
  }, async ({ projectId, workspacePath, action, id, text, url, data }) => {
    if (!projectId && !workspacePath) throw new Error("请先选择项目。");
    if (["send_drafts", "clear"].includes(action)) {
      if (!projectId && !workspacePath) throw new Error("请先选择项目。");
      const config = browserProject(projectId || workspacePath, url);
      const ids = (await api.db()).annotations.filter((note) => tasks.noteProject(note) === config.id).map((note) => note.id);
      if (action === "send_drafts") return { ok: true, sent: await api.sendDrafts(url, ids, config.workspacePath) };
      await api.clear(ids); return { ok: true };
    }
    if (!id) throw new Error("缺少 note ID。");
    if (projectId || workspacePath) {
      const config = browserProject(projectId || workspacePath, url);
      const noteId = action === "recheck_result" ? api.openRechecks().find((request) => request.reqId === id)?.id : id;
      const note = (await api.db()).annotations.find((note) => note.id === noteId);
      if (!note || tasks.noteProject(note) !== config.id) throw new Error("该note不属于当前项目。");
    }
    if (action === "reply" || action === "resolve") return { ok: await tasks.sharedFeedback(id, action, text) };
    if (action === "get") { const annotation = (await api.db()).annotations.find((note) => note.id === id); if (!annotation) throw new Error("Note 不存在。"); return { annotation: { ...(api.hydrate ? api.hydrate(annotation) : annotation), projectId: tasks.noteProject(annotation) } }; }
    if (action === "delete") {
      const ok = await api.remove(id);
      const retained = (await api.db()).annotations.find(note => note.id === id);
      return { ok, deferred: !!(retained?.deletedAt && !retained.attachmentsCleaned) };
    }
    if (action === "answer") { if (!text?.trim() && !data?.attachments?.length) throw new Error("请填写回答或添加图片。"); return { ok: await api.answer(id, text, data?.attachments || []) }; }
    if (action === "screenshot") { if (!data?.base64 && !data?.skipped) throw new Error("缺少截图。"); return { ok: await api.attachScreenshot(id, data) }; }
    if (action === "element_state") return { ok: await api.setElementState(id, data) };
    if (action === "accept") return { ok: await api.accept(id) };
    if (action === "recheck_result") return { ok: api.completeRecheck(id, data) };
    if (action === "retry") { await tasks.retry(id); return { ok: true }; }
    if (action === "refresh_result") return tasks.refreshResult(id);
    // Capture-after runs asynchronously; the worker must remain free to answer the recheck.
    api.captureAfter(id).catch(() => {}); return { ok: true };
  });
  tool("watch_annotations", "Wait for browser annotation status changes and element rechecks.", { since: z.number(), timeout: z.number().min(0).max(25000).optional() }, async ({ since, timeout = 25000 }) => {
    const version = await api.waitForVersion(since, timeout);
    const notes = (await api.db()).annotations;
    return { version, rechecks: api.openRechecks().flatMap((request) => {
      const note = notes.find((note) => note.id === request.id);
      return note && tasks.noteProject(note) ? [{ ...request, projectId: tasks.noteProject(note) }] : [];
    }) };
  });
  return server;
}
