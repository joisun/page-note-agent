import { createHash, randomUUID } from "node:crypto";

const QUIET_MS = 15000;
const SUMMARY_LIMIT = 240;
export function createReports({ state, codex, readNotes, isBusy, isPaused = () => false, quietMs = QUIET_MS }) {
  state.data.reports ||= [];
  const batches = state.data.reports;
  const activity = new Map();
  const timers = new Map();
  let lock = Promise.resolve();
  let stopped = false;
  let pending = 0;
  for (const batch of batches) {
    if (batch.status === "pending") { batch.status = "failed"; batch.error = "服务在投递前退出，可手动同步。"; state.save(); }
    if (batch.status !== "sending") continue;
    batch.status = "unknown"; batch.error = "服务在投递期间退出，结果不确定，请查看来源会话。";
    state.save();
  }
  const serial = (action) => {
    if (stopped) return Promise.resolve();
    pending++;
    const operation = lock.then(action).finally(() => { pending--; });
    lock = operation.catch(() => {});
    return operation;
  };
  const anchor = (id) => state.data.sessions.find((session) => session.id === id);
  const members = (id) => state.data.sessions.filter((session) => (session.poolId || session.id) === id);
  const groupNotes = (id, notes) => {
    const ids = new Set(members(id).map((session) => session.id));
    return notes.filter((note) => note.poolId === id || ids.has(note.workSessionId));
  };
  const targets = id => {
    const group = anchor(id);
    if (!group || group.projectRemoved) return [];
    if (group.mode !== "shared") return group.baseSessionId ? [group.baseSessionId] : [];
    const project = state.data.projects?.[group.projectId];
    const active = anchor(project?.activeSessionId);
    const policy = active?.mode === "shared" ? active : group;
    return [...new Set(policy.syncSessionIds || [])].filter(target => (policy.sharedSessionIds || [policy.threadId]).includes(target));
  };
  function completed(id, notes, target) {
    const seen = new Set(batches.filter(batch => batch.sourceSessionId === target).flatMap((batch) => batch.items.map((item) => item.revision)));
    return groupNotes(id, notes).filter((note) => note.status === "resolved" && note.executionStatus === "done").flatMap((note) => {
      const worker = anchor(note.workSessionId);
      if (!worker?.threadId || worker.threadId === target) return [];
      const revision = createHash("sha256").update(JSON.stringify([note.id, worker.threadId, note.resolvedAt, note.resolution])).digest("hex");
      if (seen.has(revision)) return [];
      const summary = String(note.resolution || "完成标注：" + note.comment).replace(/\s+/g, " ").replace(/^[-*]\s*/, "").trim();
      return [{ noteId: note.id, revision, sessionId: worker.threadId, summary: summary.length > SUMMARY_LIMIT ? summary.slice(0, SUMMARY_LIMIT) + "…" : summary }];
    });
  }
  function format(items, id) {
    const groups = new Map();
    for (const item of items) {
      if (!groups.has(item.sessionId)) groups.set(item.sessionId, []);
      groups.get(item.sessionId).push("- " + item.summary);
    }
    const heading = anchor(id)?.mode === "shared" ? "[共用会话状态同步]" : "[Forked 会话状态同步]";
    return heading + "\n\n" + [...groups].map(([id, lines]) => "来源会话：" + id + "\n" + lines.join("\n")).join("\n\n");
  }
  async function deliver(batch) {
    batch.status = "sending"; delete batch.error; state.save();
    try {
      const receipt = await codex.enqueueReport(batch.sourceSessionId, batch.text, batch.id);
      batch.status = "queued"; batch.queueId = receipt.id; batch.sentAt = new Date().toISOString();
    } catch (error) {
      // The native queue does not deduplicate client IDs; an uncertain write cannot be replayed.
      batch.status = error.deliveryStatus === "failed" ? "failed" : "unknown";
      batch.error = error.message;
    }
    state.save();
  }
  async function send(id, notes, retry = false) {
    if (isPaused(id)) return;
    for (const sourceSessionId of targets(id)) {
      if (retry) for (const batch of batches.filter(batch => batch.poolId === id && batch.sourceSessionId === sourceSessionId && batch.status === "failed")) await deliver(batch);
      const items = completed(id, notes, sourceSessionId);
      if (!items.length) continue;
      const batch = { id: randomUUID(), projectId: anchor(id)?.projectId, poolId: id, sourceSessionId, items, text: format(items, id), status: "pending", createdAt: new Date().toISOString() };
      batches.push(batch); state.save();
      await deliver(batch);
    }
  }
  async function refresh() {
    const notes = await readNotes();
    for (const group of state.data.sessions.filter((session) => (session.poolId || session.id) === session.id && targets(session.id).length && !session.projectRemoved && !isPaused(session.id))) {
      const id = group.id;
      clearTimeout(timers.get(id)); timers.delete(id);
      const owned = groupNotes(id, notes);
      const fingerprint = JSON.stringify([members(id).filter((worker) => isBusy(worker.id)).map((worker) => worker.id), targets(id), owned.map((note) => [note.id, note.status, note.executionStatus, note.thread?.length, note.resolvedAt])]);
      if (activity.get(id)?.fingerprint !== fingerprint) activity.set(id, { fingerprint, at: Date.now() });
      const occupied = members(id).some((worker) => isBusy(worker.id)) || owned.some((note) => ["running", "queued"].includes(note.executionStatus));
      if (occupied || !targets(id).some(target => completed(id, notes, target).length)) continue;
      const remaining = quietMs - (Date.now() - activity.get(id).at);
      if (remaining <= 0) { await send(id, notes); continue; }
      const timer = setTimeout(() => serial(refresh).catch(() => {}), remaining);
      timer.unref?.(); timers.set(id, timer);
    }
  }
  async function context(id) {
    const targetSessionIds = targets(id);
    const sourceSessionId = anchor(id)?.mode !== "shared" ? targetSessionIds[0] || null : null;
    const last = batches.filter((batch) => batch.poolId === id).at(-1);
    const display = (batch) => ({ id: batch.id, status: batch.status, targetSessionId: batch.sourceSessionId, text: batch.text, error: batch.error, sentAt: batch.sentAt });
    const issues = batches.filter((batch) => batch.poolId === id && ["failed", "unknown"].includes(batch.status));
    const notes = await readNotes();
    return { sourceSessionId, targetSessionIds, deliveries: targetSessionIds.map(target => batches.filter(batch => batch.poolId === id && batch.sourceSessionId === target).at(-1)).filter(Boolean).map(display), pending: new Set(targetSessionIds.flatMap(target => completed(id, notes, target).map(item => item.revision))).size, last: last ? display(last) : null, issues: issues.map(display) };
  }
  return {
    refresh: () => serial(refresh), context, sync: (id) => serial(async () => { await send(id, await readNotes(), true); return context(id); }),
    retire(ids, operation) {
      if (batches.some(batch => ids.has(batch.poolId) && ["pending", "sending"].includes(batch.status))) throw new Error("该项目正在投递汇报，请稍后再删除。");
      return serial(async () => {
        await operation();
        for (const id of ids) { clearTimeout(timers.get(id)); timers.delete(id); activity.delete(id); }
      });
    },
    stop() {
      if (pending) throw new Error("改动汇报正在处理，请完成后再断开MCP。");
      stopped = true;
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    },
  };
}
