// This adapter exists only in Vite development; the extension build removes it.
export const isPreview = import.meta.env.DEV && !globalThis.chrome?.runtime?.id;
function createPreviewApi() {
  const primary = "/preview/page-note-agent",
    other = "/preview/another-project";
  const project = (workspacePath: string) => ({
    id: crypto.randomUUID(), name: workspacePath.split("/").at(-1) || "示例项目",
    syncSessionIds: [] as string[],
    workspacePath,
    mode: "inherit",
    baseSessionId: "preview-source",
    sharedSessionId: "",
    sharedSessionIds: [] as string[],
    maxThreads: 3,
    model: null as string | null, reasoningEffort: null as string | null,
    workspaces: [{ path: workspacePath }],
    extraWorkspaces: [],
    paused: false,
  });
  let projects = [project(primary), project(other)];
  let active: string = projects[0].id;
  let notes = [
    {
      id: "preview-running",
      number: 1,
      projectId: projects[0].id, workspacePath: primary,
      status: "pending",
      executionStatus: "running",
      comment:
        "优化卡片标题与操作按钮的布局，让长意见完整换行，并保留清晰的状态层级。",
      page: { url: location.href },
      thread: [] as object[],
    },
    {
      id: "preview-waiting",
      number: 2,
      projectId: projects[0].id, workspacePath: primary,
      status: "waiting",
      executionStatus: "waiting",
      comment: "主题色需要同步到页面标注，不能只改变 popup。",
      page: { url: location.href },
      thread: [
        {
          by: "agent",
          name: "Agent",
          text: "这次需要同时调整工具栏和数字标记吗？",
        },
      ] as object[],
    },
    {
      id: "preview-done",
      number: 3,
      projectId: projects[0].id, workspacePath: primary,
      status: "resolved",
      executionStatus: "done",
      comment: "工作会话与改动同步作为运行状态中的两个子 tab。",
      page: { url: location.href },
      thread: [] as object[],
    },
  ];
  const settings: Record<string, unknown> = { port: 17350, dockPos: "tr" },
    listeners = new Set<Function>();
  const context = (projectId: string) => {
    const p = projects.find((p) => p.id === projectId);
    if (!p)
      return {
        project: null,
        session: null,
        sessions: [],
        workers: [],
        queue: 0,
      };
    const session = {
      id: p.id,
      threadId: p.mode === "shared" ? p.sharedSessionId : "preview-session",
      mode: p.mode,
      sharedSessionIds: p.sharedSessionIds,
      workspaces: p.workspaces,
      status: "ready",
    };
    const workers = Array.from({ length: p.mode === "shared" ? p.sharedSessionIds.length || 1 : p.maxThreads }, (_, i) => ({
      id: p.id + i,
      threadId: p.mode === "shared" ? p.sharedSessionIds[i] || p.sharedSessionId : "preview-worker-" + (i + 1),
      mode: p.mode, pendingNotes: 0, nativeQueued: 0,
      state: p.mode === "shared" ? "shared" : p.paused
        ? "stopped"
        : p.workspacePath === primary && i === 0
          ? "running"
          : "idle",
      enabled: true,
    }));
    return {
      project: p,
      session,
      sessions: [session],
      workers,
      queue: 0,
      management: {
        paused: p.paused,
        running: workers.filter((w) => w.state === "running").length,
        unfinished: notes.filter(
          (n) => n.projectId === projectId && n.status !== "resolved",
        ).length,
      },
      sync: {
        sourceSessionId: p.mode === "shared" ? null : p.baseSessionId,
        targetSessionIds: p.syncSessionIds,
        pending: 1,
        last: {
          id: "preview-report",
          status: "queued",
          text: "[Forked 会话状态同步]\n\n来源会话：preview-worker-1\n- 使用卡片呈现标注，保留长标题与问答。\n- 统一主题色并加入轻量展开动效。",
        },
        issues: [],
      },
    };
  };
  const api = {
    runtime: {
      async sendMessage(m: Record<string, any>) {
        const d = m.data || {};
        switch (m.type) {
          case "health":
            return {
              ok: true,
              projectIsolation: true, projectIds: true, sharedSessionSync: true,
              parallelThreads: true, modelSelection: true,
              sharedSessions: true, sharedSessionPools: true,
              projectManagement: true,
              deleteProject: true,
              disconnectMcp: false,
              version: "样例",
              pid: "—",
            };
          case "pickerShortcut":
            return { shortcut: "⌥⇧P" };
          case "modelOptions":
            return { models: [
              { model: "gpt-6.2-sol", displayName: "GPT-6.2 Sol", isDefault: true, defaultReasoningEffort: "low", supportedReasoningEfforts: ["low", "medium", "high", "xhigh"].map(reasoningEffort => ({ reasoningEffort })) },
              { model: "gpt-6.2-astra", displayName: "GPT-6.2 Astra", defaultReasoningEffort: "medium", supportedReasoningEfforts: ["medium", "high", "xhigh", "max"].map(reasoningEffort => ({ reasoningEffort })) },
            ], defaultModel: d.sessionId ? "gpt-6.2-astra" : "gpt-6.2-sol", defaultReasoningEffort: d.sessionId ? "medium" : "low" };
          case "listProjects":
            return { projects };
          case "sessionContext":
            return context(d.projectId || active);
          case "selectProject":
            active = d.projectId;
            return context(active);
          case "allNotes":
            return {
              annotations: notes.filter(
                (n) => n.projectId === m.projectId,
              ),
            };
          case "pick":
            return {
              error:
                "请使用浏览器工具栏中的 Page Note 或快捷键标注本页；预览中的按钮只演示界面。",
            };
          case "answer": {
            const n = notes.find((n) => n.id === m.id)!;
            n.thread.push({ by: "you", text: m.text });
            n.status = "pending";
            n.executionStatus = "running";
            return { ok: true };
          }
          case "openNote":
            return { ok: true };
          case "retry":
            return { ok: true };
          case "syncForkStatus":
            return { sync: context(d.projectId).sync };
          case "manageProject": {
            const p = projects.find(
              (p) => p.id === d.projectId,
            )!;
            if (d.action === "stop") p.paused = true;
            if (d.action === "resume") p.paused = false;
            return context(p.id);
          }
          case "deleteProject": {
            const c = context(d.projectId);
            if (c.management?.running && !c.project?.paused)
              return { error: "请先停止 worker。" };
            projects = projects.filter(
              (p) => p.id !== d.projectId,
            );
            if (active === d.projectId) active = "";
            return { ok: true, projectId: d.projectId };
          }
          case "configureSession": {
            const path = d.mode !== "new" ? primary : d.workspacePath;
            let selected = !d.newProject ? projects.find(p => p.id === d.projectId) : undefined;
            if (!selected) { selected = { ...project(path), name: d.name }; projects.push(selected); }
            selected.name = d.name || selected.name;
            selected.syncSessionIds = d.syncSessionIds || [];
            selected.mode = d.mode;
            if (d.mode === "shared") { selected.sharedSessionIds = d.sessionIds || [d.sessionId]; selected.sharedSessionId = selected.sharedSessionIds[0]; selected.maxThreads = 1; selected.baseSessionId = ""; }
            active = selected.id;
            return context(active);
          }
          case "resizeThreads": {
            const p = projects.find(
              (p) => p.id === d.projectId,
            )!;
            p.maxThreads = d.maxThreads;
            return context(p.id);
          }
          case "renameProject": {
            const p = projects.find(p => p.id === d.projectId)!; p.name = d.name; return context(p.id);
          }
          default:
            return {};
        }
      },
    },
    storage: {
      sync: {
        async get(defaults: Record<string, unknown>) {
          return { ...defaults, ...settings };
        },
        async set(values: Record<string, unknown>) {
          const changes: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(values)) {
            changes[k] = { oldValue: settings[k], newValue: v };
            settings[k] = v;
          }
          for (const f of listeners) f(changes, "sync");
        },
      },
      local: { async remove() {} },
      onChanged: {
        addListener(fn: Function) {
          listeners.add(fn);
        },
      },
    },
    tabs: {
      async query() {
        return [{ id: 1, url: location.href }];
      },
      async create() {
        return {};
      },
      async sendMessage() {
        return {};
      },
    },
    action: { async setTitle() {} },
  };
  return api as unknown as typeof chrome;
}
export const previewApi = isPreview ? createPreviewApi() : null;
