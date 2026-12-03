export const emptyContext = () => ({
  project: null,
  session: null,
  sessions: [],
  workers: [],
  queue: 0,
  sync: null,
});
export function formFrom(context) {
  const p = context.project,
    primary = p?.workspaces?.[0] || {};
  return {
    projectId: p?.id || null,
    name: p?.name || "",
    sharedSessions: (p?.sharedSessionIds?.length ? p.sharedSessionIds : p?.sharedSessionId ? [p.sharedSessionId] : [""]).map(id => ({ id, receiveSync: !!p?.syncSessionIds?.includes(id) })),
    mode: p?.mode || "new",
    workspacePath: p?.workspacePath || "",
    sessionId: (p?.mode === "shared" ? (p.sharedSessionIds?.length ? p.sharedSessionIds.join("\n") : p.sharedSessionId) : p?.baseSessionId) || "",
    maxThreads: p?.maxThreads ?? 1,
    model: p?.model || "",
    reasoningEffort: p?.reasoningEffort || "",
    newWorktree: !!primary.newWorktree,
    branch: primary.newWorktree
      ? primary.baseBranch || ""
      : primary.branch || "",
    extraWorkspaces: structuredClone(p?.extraWorkspaces || []),
  };
}
export function sessionData(form, creating, url, parallel, shared = false, sharedPools = false) {
  const identity = { ...(form.projectId ? { projectId: form.projectId } : {}), ...(form.name !== undefined ? { name: form.name.trim() } : {}) };
  if (creating && !identity.name) throw Error("请填写项目名。");
  if (form.mode === "shared") {
    if (!shared) throw Error("当前 MCP 尚未加载共用模式，请先加载新版服务。");
    const rows = form.sharedSessions || form.sessionId.split(/[\s,，;；]+/).filter(Boolean).map(id => ({ id, receiveSync: false }));
    const ids = rows.map(row => row.id.trim()).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw Error("共用session-id不能重复。");
    const syncSessionIds = rows.filter(row => row.receiveSync && row.id.trim()).map(row => row.id.trim());
    if (!ids.length) throw Error("请填写共用 session-id。");
    if (ids.length > 1 && !sharedPools) throw Error("当前MCP尚未加载多会话共用，请先加载0.11.0或更新版本。");
    return { ...identity, syncSessionIds, mode: "shared", newProject: creating, ...(ids.length === 1 ? { sessionId: ids[0] } : { sessionIds: ids }), maxThreads: 1, ...(url ? { url } : {}) };
  }
  if (
    !Number.isSafeInteger(Number(form.maxThreads)) ||
    Number(form.maxThreads) < 1
  )
    throw Error("并行会话数必须是正整数。");
  if (Number(form.maxThreads) > 1 && !parallel)
    throw Error("当前 MCP 尚未加载并行功能，请重新连接 Page Note MCP。");
  const data = {
    ...identity,
    mode: form.mode,
    newProject: creating,
    maxThreads: Number(form.maxThreads),
    model: form.model?.trim() || null,
    reasoningEffort: form.reasoningEffort || null,
    ...(url ? { url } : {}),
  };
  if (form.mode === "inherit") {
    if (!form.sessionId.trim()) throw Error("请填写来源 session-id。");
    return { ...data, sessionId: form.sessionId.trim() };
  }
  if (!form.workspacePath.trim()) throw Error("请填写 workspace。");
  return {
    ...data,
    workspacePath: form.workspacePath.trim(),
    newWorktree: form.newWorktree,
    branch: form.branch.trim(),
    extraWorkspaces: form.extraWorkspaces,
  };
}
export function noteStatus(note) {
  if (note.deletedAt) return "已移除";
  if (note.status === "resolved") return "已完成";
  if (note.status === "draft") return "草稿";
  if (note.status === "waiting") return "等待回复";
  return (
    {
      queued: "等待处理",
      sending: "正在入队",
      submitted: "已入队",
      delivery_unknown: "投递待确认",
      running: "处理中",
      failed: "处理失败",
      interrupted: "已中断",
      attention: "需要检查",
    }[note.executionStatus] || "待处理"
  );
}
export function parseForkReport(text) {
  const lines = String(text || "").split(/\r?\n/);
  if (!["[Forked 会话状态同步]", "[共用会话状态同步]"].includes(lines.shift()?.trim())) return null;
  const groups = [];
  let group;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const source = /^来源会话[：:]\s*(.+)$/.exec(line);
    if (source) {
      group = { sessionId: source[1], changes: [] };
      groups.push(group);
    } else if (group && /^-\s+/.test(line))
      group.changes.push(line.replace(/^-\s+/, ""));
    else if (group?.changes.length)
      group.changes[group.changes.length - 1] += "\n" + raw;
    else return null;
  }
  return groups.length && groups.every((g) => g.changes.length) ? groups : null;
}
export const deliveryLabels = {
  sending: "正在投递",
  queued: "已入队（不代表已读）",
  failed: "未能投递，可手动重试",
  unknown: "投递结果不确定，请查看来源会话；不会自动重发",
};
export function createPopupModel(api, close = () => {}) {
  let state = {
    context: emptyContext(),
    projects: [],
    managedProjects: [],
    notes: [],
    health: {},
    executionOptions: { models: [], defaultModel: null, defaultReasoningEffort: null },
    form: formFrom(emptyContext()),
    creating: false,
    sections: [],
    filter: "open",
    runtime: "workers",
    drafts: {},
    expanded: {},
    busy: {},
    message: "",
    error: false,
    port: 7331,
    dock: "tr",
    shortcut: "",
    initialized: false,
  };
  let tab,
    generation = 0,
    polling = false,
    notesRequest = 0;
  const listeners = new Set(),
    operations = new Map();
  const patch = (values) => {
    state = { ...state, ...values };
    listeners.forEach((fn) => fn());
  };
  const ready = () => state.health.ok && state.health.projectIds;
  const send = async (message) => {
    const r = await api.runtime.sendMessage({ ...message, tabId: tab?.id });
    if (r?.error && message.type !== "health") throw Error(r.error);
    return r;
  };
  const pageUrl = () =>
    /^(https?|file):/.test(tab?.url || "") ? tab.url : undefined;
  function setContext(context) {
    patch({
      context,
      form: formFrom(context),
      notes: [],
      runtime: (context.sync?.sourceSessionId || context.sync?.targetSessionIds?.length) ? state.runtime : "workers",
    });
  }
  async function run(key, work) {
    const token = Symbol(),
      current = generation;
    operations.set(key, token);
    patch({ busy: { ...state.busy, [key]: true }, message: "", error: false });
    try {
      return await work(
        () => current === generation && operations.get(key) === token,
      );
    } catch (error) {
      if (current === generation && operations.get(key) === token)
        patch({ message: error.message, error: true });
      return false;
    } finally {
      if (operations.get(key) === token) {
        operations.delete(key);
        patch({ busy: { ...state.busy, [key]: false } });
      }
    }
  }
  async function refreshNotes() {
    const project = state.context.project,
      current = generation,
      request = ++notesRequest;
    if (!project) {
      patch({ notes: [] });
      return;
    }
    const result = await send({
      type: "allNotes",
      projectId: project.id,
    });
    if (
      current === generation &&
      request === notesRequest &&
      project.id === state.context.project?.id
    )
      patch({ notes: result.annotations.slice().reverse() });
  }
  async function refresh() {
    const current = generation,
      health = await send({ type: "health" });
    if (current !== generation) return;
    patch({ health, ...(health.movedTo ? { port: health.movedTo } : {}) });
    if (!ready()) return;
    const result = await send({ type: "listProjects" });
    if (current !== generation) return;
    patch({ projects: result.projects });
    if (state.creating) return;
    const context = await send({
      type: "sessionContext",
      data: { ...(pageUrl() ? { url: pageUrl() } : {}) },
    });
    if (current !== generation) return;
    setContext(context);
    await refreshNotes();
    if (current === generation && context.project && !context.session)
      patch({ sections: [...new Set([...state.sections, "session"])] });
  }
  const model = {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getSnapshot: () => state,
    patch,
    ready,
    run,
    refreshNotes,
    refresh,
    editForm(values) {
      const form = { ...state.form, ...values };
      if (Object.hasOwn(values, "model") && form.reasoningEffort) {
        const selected = state.executionOptions.models.find(item => item.model === (form.model || state.executionOptions.defaultModel));
        if (selected && !selected.supportedReasoningEfforts.some(item => item.reasoningEffort === form.reasoningEffort)) form.reasoningEffort = "";
      }
      patch({ form });
    },
    loadModels() {
      if (!ready() || !state.health.modelSelection || state.form.mode === "shared") return;
      const mode = state.form.mode;
      const sessionId = mode === "inherit" ? state.form.sessionId.trim() : "";
      return run("models", async valid => {
        const options = await send({ type: "modelOptions", data: { ...(sessionId ? { sessionId } : {}) } });
        if (valid() && state.form.mode === mode && (mode !== "inherit" || state.form.sessionId.trim() === sessionId)) patch({ executionOptions: options });
      });
    },
    draftKey(note) {
      return JSON.stringify([
        note.projectId || state.context.project?.id,
        note.id,
      ]);
    },
    async boot() {
      try {
        [tab] = await api.tabs.query({ active: true, currentWindow: true });
        const settings = await api.storage.sync.get({
          port: 7331,
          dockPos: "tr",
        });
        patch({ port: settings.port, dock: settings.dockPos });
        const { shortcut } = await send({ type: "pickerShortcut" });
        patch({ shortcut });
        await api.action.setTitle({
          title: shortcut ? "Page Note Agent · " + shortcut : "Page Note Agent",
        });
        await refresh();
      } catch (error) {
        patch({ health: {}, message: error.message, error: true });
      } finally {
        patch({ initialized: true });
      }
    },
    async poll() {
      if (polling) return;
      polling = true;
      const current = generation;
      try {
        const health = await send({ type: "health" });
        if (current !== generation) return;
        const wasReady = ready();
        patch({ health });
        if (!ready()) return;
        if (!wasReady) {
          await refresh();
          return;
        }
        const projectId = state.context.project?.id;
        if (!projectId || state.creating) return;
        const latest = await send({
          type: "sessionContext",
          data: { projectId },
        });
        if (
          current !== generation ||
          projectId !== state.context.project?.id
        )
          return;
        patch({
          context: {
            ...state.context,
            workers: latest.workers,
            queue: latest.queue,
            sync: latest.sync,
          },
          runtime: (latest.sync?.sourceSessionId || latest.sync?.targetSessionIds?.length) ? state.runtime : "workers",
        });
        if (state.sections.includes("notes")) await refreshNotes();
      } catch {
        if (current === generation) patch({ health: {} });
      } finally {
        polling = false;
      }
    },
    selectProject(projectId) {
      generation++;
      patch({
        creating: false,
        notes: [],
        sections: state.sections.filter((x) => x !== "session"),
        busy: {},
      });
      return run("project", async (valid) => {
        const result = await send({
          type: "selectProject",
          data: { projectId, ...(pageUrl() ? { url: pageUrl() } : {}) },
        });
        if (!valid()) return;
        setContext(result);
        await refreshNotes();
      });
    },
    newProject() {
      generation++;
      patch({
        creating: true,
        context: emptyContext(),
        form: formFrom(emptyContext()),
        notes: [],
        sections: ["session"],
        busy: {},
        message: "",
      });
    },
    cancelProject() {
      if (state.busy.apply) return;
      generation++;
      patch({
        creating: false,
        sections: state.sections.filter((x) => x !== "session"),
        busy: {},
      });
      return run("cancel", refresh);
    },
    renameProject(projectId = state.context.project?.id, value = state.form.name) {
      return run("rename", async valid => {
        const name = value.trim();
        if (!projectId || !name) throw Error("请填写项目名。");
        const result = await send({ type: "renameProject", data: { projectId, name } });
        if (valid()) patch({
          projects: state.projects.map(item => item.id === projectId ? { ...item, name } : item),
          managedProjects: state.managedProjects.map(item => item.project.id === projectId ? { ...item, project: { ...item.project, name } } : item),
          ...(state.context.project?.id === projectId ? { context: { ...state.context, project: { ...state.context.project, name } }, form: { ...state.form, name } } : {}),
        });
        return result;
      });
    },
    configure() {
      return run("apply", async (valid) => {
        if (!ready() || !state.sections.includes("session")) return;
        if (state.form.mode !== "shared" && (state.form.model || state.form.reasoningEffort) && !state.health.modelSelection) throw Error("当前 MCP 尚未加载模型选择功能，请在空闲后加载0.13.0或更新版本。");
        const data = sessionData(
          state.form,
          state.creating,
          pageUrl(),
          state.health.parallelThreads,
          state.health.sharedSessions,
          state.health.sharedSessionPools,
        );
        await send({ type: "configureSession", data });
        if (!valid()) return;
        patch({
          creating: false,
          sections: state.sections.filter((x) => x !== "session"),
        });
        await refresh();
      });
    },
    resize() {
      const projectId = state.context.project?.id;
      return run("resize", async (valid) => {
        const data = sessionData(
          { ...state.form, mode: "new" },
          false,
          undefined,
          state.health.parallelThreads,
        );
        const result = await send({
          type: "resizeThreads",
          data: { projectId, maxThreads: data.maxThreads },
        });
        if (valid()) {
          patch({ context: result, form: formFrom(result) });
        }
      });
    },
    noteAction(note, type, text) {
      const projectId = state.context.project.id,
        key = model.draftKey(note);
      return run("note:" + key, async (valid) => {
        if (type === "answer" && !text?.trim()) throw Error("请填写回复。");
        const result = await send({
          type,
          id: note.id,
          projectId,
          ...(text ? { text: text.trim() } : {}),
        });
        if (type === "openNote") {
          close();
          return;
        }
        if (!valid()) return;
        if (result?.deferred) patch({ message: "标注已移除；已入队任务继续，图片将在完成后清理。", error: false });
        if (type === "answer")
          patch({ drafts: { ...state.drafts, [key]: "" } });
        await refreshNotes();
      });
    },
    sync() {
      return run("sync", async (valid) => {
        const result = await send({
          type: "syncForkStatus",
          data: { projectId: state.context.project.id },
        });
        if (!valid()) return;
        patch({
          context: { ...state.context, sync: result.sync },
          message:
            result.sync.last?.status === "queued"
              ? "汇报已入队，不代表来源会话已读。"
              : result.sync.last?.error || "暂无新的完成项可同步。",
          error: ["unknown", "failed"].includes(result.sync.last?.status),
        });
      });
    },
    disconnect() {
      return run("connection", async (valid) => {
        await send({ type: "disconnectMcp" });
        if (valid()) {
          generation++;
          patch({
            health: {},
            context: emptyContext(),
            notes: [],
            sections: state.sections.filter((x) => x !== "session"),
            message: "已断开。请在新 agent 会话中连接，再刷新。",
          });
        }
      });
    },
    loadManagement() {
      return run("manager", async (valid) => {
        if (!ready()) throw Error("请先连接 Page Note MCP。");
        const { projects } = await send({ type: "listProjects" });
        const contexts = await Promise.all(
          projects.map((project) =>
            send({
              type: "sessionContext",
              data: { projectId: project.id },
            }),
          ),
        );
        if (valid()) patch({ projects, managedProjects: contexts });
      });
    },
    inspectProject(projectId) {
      return run("inspect", async (valid) => {
        const value = await send({
          type: "sessionContext",
          data: { projectId },
        });
        return valid() ? value : false;
      });
    },
    manageProject(projectId, action) {
      return run("manage", async (valid) => {
        if (!state.health.projectManagement)
          throw Error(
            "当前运行的服务尚未加载项目管理接口，需要首次部署这版代码。日常管理不需要断开MCP。",
          );
        const value = await send({
          type: "manageProject",
          data: { projectId, action },
        });
        if (!valid()) return false;
        patch({
          managedProjects: state.managedProjects.map((item) =>
            item.project.id === projectId ? value : item,
          ),
        });
        if (state.context.project?.id === projectId)
          patch({ context: value });
        return value;
      });
    },
    deleteProject(directory) {
      const projectId = directory || state.context.project?.id;
      return run("delete", async (valid) => {
        if (!projectId) return false;
        await send({ type: "deleteProject", data: { projectId } });
        if (!valid()) return false;
        const currentProject =
          state.context.project?.id === projectId;
        if (currentProject)
          patch({
            context: emptyContext(),
            notes: [],
            creating: false,
            sections: state.sections.filter((x) => x !== "session"),
          });
        if (currentProject) await refresh();
        else
          patch({ projects: (await send({ type: "listProjects" })).projects });
        return true;
      });
    },
    setPort(port) {
      return run("port", async () => {
        const n = Number(port);
        if (!Number.isInteger(n) || n < 1024 || n > 65535)
          throw Error("端口应在1024到65535之间。");
        await api.storage.sync.set({ port: n });
        patch({ port: n });
        await refresh();
      });
    },
    setDock(dock) {
      return run("dock", async () => {
        await api.storage.sync.set({ dockPos: dock });
        patch({ dock });
        if (tab?.url)
          await api.storage.local.remove("dockXY:" + new URL(tab.url).origin);
        if (tab?.id)
          await api.tabs
            .sendMessage(tab.id, { type: "showDock" })
            .catch(() => {});
      });
    },
    shortcuts() {
      return api.tabs.create({ url: "chrome://extensions/shortcuts" });
    },
    pick(command) {
      return run("pick", async () => {
        const result = await send({ type: "pick", command });
        if (result?.ok === false) throw Error(result.error);
        close();
      });
    },
  };
  return model;
}
