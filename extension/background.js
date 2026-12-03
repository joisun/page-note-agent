// Pinpoint background service worker.
// Responsibilities: crop screenshots (persisted by the MCP process), talk to the local
// bridge, keep the toolbar badge in sync, and long-poll the bridge for changes so pins added or
// resolved anywhere show up in every open tab without a reload.

// Safari and Firefox expose the promise-based extension API as `browser`; Chrome only has
// `chrome`. Prefer `browser` where it exists so every `await chrome.…` below works on all three.
// Not named `chrome`: at the top level of a classic script that redeclares the global, and some
// Chrome builds refuse it ("Identifier 'chrome' has already been declared"), which kills the worker.
const api = globalThis.browser ?? globalThis.chrome;

// pinpointRedact, for page context. A Firefox build lists redact.js in background.scripts instead.
// pinpointSourceMap, for the source-hint fallback; Firefox lists it in background.scripts too.
if (typeof importScripts === "function") { importScripts("theme.js"); try { importScripts("redact.js"); } catch {} try { importScripts("sourcemap.js"); } catch {} }

const DEFAULT_PORT = 7331;
const WATCH_ALARM = "pinpoint-watch";

// Pinpoint is a tool for the app you are building, not a thing that follows you around the web.
// It runs on local development pages only; anywhere else you have to turn it on deliberately,
// per tab, from the toolbar.
function isLocalDev(url) {
  if (!url) return false;
  let u;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol === "file:") return true;
  if (!/^https?:$/.test(u.protocol)) return false;      // chrome://, devtools://, about:, extensions
  const h = u.hostname;
  return h === "localhost" || h.endsWith(".localhost") ||
    h === "0.0.0.0" || h === "[::1]" || h === "::1" ||
    /^127\./.test(h) ||                                  // the whole loopback range
    /^10\./.test(h) ||                                   // private LAN, for testing on a phone
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h.endsWith(".local") || h.endsWith(".test") || h.endsWith(".localhost");
}

const isBrowserPage = (url) => /^(chrome|edge|brave|about|devtools|view-source|chrome-extension|moz-extension|safari-web-extension|favorites):/.test(url || "");

async function whyNot(url) {
  if (!url) return "Open a page first.";
  if (isBrowserPage(url)) {
    return "Browsers don't let extensions run on browser pages like this one.";
  }
  // Chrome keeps file:// access off per-extension, and off is the default. Without it we are never
  // injected into a file:// page at all — so name the switch instead of claiming the page is fine.
  // api.extension.isAllowedFileSchemeAccess is Chrome's switch — Safari has no api.extension, and
  // Firefox has the function but no such per-extension switch to point at, so ask only where the
  // answer can be acted on.
  const firefox = api.runtime.getURL("").startsWith("moz-extension:");
  const fileAccess = firefox ? null : api.extension?.isAllowedFileSchemeAccess;
  if (url.startsWith("file:") && fileAccess && !(await fileAccess.call(api.extension))) {
    return 'Turn on "Allow access to file URLs" for Pinpoint on chrome://extensions, then reload this page.';
  }
  return "Pinpoint runs on local development pages — localhost, 127.0.0.1, a .local/.test host, or a file:// page.";
}

async function getPort() {
  const { port } = await api.storage.sync.get({ port: DEFAULT_PORT });
  return port;
}

let rpcSequence = 0;
const mcpConnections = new Map();
async function mcpRequest(port, method, params, notification = false, signal) {
  const response = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: "POST", signal,
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", ...(notification ? {} : { id: ++rpcSequence }), method, params }),
  });
  if (response.status === 202) return null;
  const message = await response.json();
  if (!response.ok || message.error) throw new Error(message.error?.message || `MCP ${response.status}`);
  return message.result;
}
async function mcpCall(name, args = {}, portOverride, signal) {
  const port = portOverride || await getPort();
  try {
    if (!mcpConnections.has(port)) {
      const connection = (async () => {
        await mcpRequest(port, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "page-note-agent-extension", version: "0.7.2" } }, false, signal || AbortSignal.timeout(1200));
        await mcpRequest(port, "notifications/initialized", {}, true, signal || AbortSignal.timeout(1200));
      })();
      mcpConnections.set(port, connection);
    }
    await mcpConnections.get(port);
    const result = await mcpRequest(port, "tools/call", { name, arguments: args }, false, signal);
    if (result.isError) throw new Error(result.content?.find((item) => item.type === "text")?.text || "MCP 调用失败。");
    return result.structuredContent;
  } catch (error) { mcpConnections.delete(port); throw error; }
}

// ---------- finding the bridge on another port ----------
// `--port 7332` in a terminal and 7331 in the popup is the commonest "it's not working". When the
// saved port does not answer, look at its neighbours for the bridge and move there if there is
// exactly one — several means several projects, and that is the developer's choice, not ours. Only
// when the saved port is itself in that range: a deliberate custom port is left alone.
const SCAN = Array.from({ length: 10 }, (_, i) => DEFAULT_PORT + i);
let lastScan = 0;
async function findBridges(except) {
  const probe = async (port) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 400);
    try {
      const h = await mcpCall("get_status", {}, port, ctl.signal);
      return h?.service === "page-note-agent" ? { port, project: h.project || null } : null;
    } catch { return null; } finally { clearTimeout(t); }
  };
  return (await Promise.all(SCAN.filter((p) => p !== except).map(probe))).filter(Boolean);
}
async function discoverPort() {
  const current = await getPort();
  if (!SCAN.includes(current) || Date.now() - lastScan < 5000) return null;
  lastScan = Date.now();
  const found = await findBridges(current);
  if (found.length === 1) await api.storage.sync.set({ port: found[0].port });
  return found;
}

// Any server can sit on 7331; only ours answers with this marker. Without the check the popup
// would show a green dot for an unrelated dev server and every send would fail.
async function health() {
  const h = await mcpCall("get_status");
  if (!h || h.service !== "page-note-agent") throw new Error("Another server is on this port");
  return h;
}
const TAB_PROJECT = (id) => "page-note-project:" + id;
const projectSelections = new Map();
function pageOrigin(url) { try { const page = new URL(url); return page.protocol === "file:" ? page.href.split("#")[0] : page.origin; } catch { return ""; } }
async function messageTab(sender, msg) {
  const fromPopup = sender.url?.split(/[?#]/)[0] === api.runtime.getURL("popup.html");
  if (fromPopup && Number.isInteger(msg.tabId)) return api.tabs.get(msg.tabId);
  if (sender.tab) return sender.tab;
  return (await api.tabs.query({ active: true, currentWindow: true }))[0];
}
async function bindTabProject(tab, projectId) {
  if (!tab?.id || !/^(https?|file):/.test(tab.url || "")) return;
  await api.storage.session.set({ [TAB_PROJECT(tab.id)]: { projectId, origin: pageOrigin(tab.url) } });
  await api.tabs.sendMessage(tab.id, { type: "reloadPins" }).catch(() => {});
}
async function projectScope(tab, projectId) {
  const stored = !projectId && tab?.id ? (await api.storage.session.get(TAB_PROJECT(tab.id)))[TAB_PROJECT(tab.id)] : null;
  const status = await health();
  if (!status.projectIds) throw new Error("当前MCP不支持独立项目，请在空闲时重新连接Page Note MCP。");
  if (projectId) return { projectId };
  if (stored && stored.origin === pageOrigin(tab.url)) {
    const result = await mcpCall("get_session_context", stored.projectId ? { projectId: stored.projectId } : { workspacePath: stored.workspacePath });
    if (!result.project) throw new Error("项目已不存在，请重新选择。");
    if (!stored.projectId) await bindTabProject(tab, result.project.id);
    return { projectId: result.project.id, workspacePath: result.project.workspacePath, legacyWorkspacePath: result.project.legacyWorkspacePath };
  }
  const url = /^(https?|file):/.test(tab?.url || "") ? tab.url : undefined;
  const result = await mcpCall("get_session_context", url ? { url } : {});
  if (!result.project) throw new Error("请先为当前页面选择项目。");
  return { projectId: result.project.id, workspacePath: result.project.workspacePath, legacyWorkspacePath: result.project.legacyWorkspacePath };
}
api.tabs.onRemoved.addListener((id) => api.storage.session.remove(TAB_PROJECT(id)).catch(() => {}));
api.tabs.onActivated.addListener(() => refreshBadge());
api.tabs.onUpdated.addListener((_id, change, tab) => { if (change.url && tab.active) refreshBadge(); });

async function updateBadge(count) {
  try {
    await api.action.setBadgeText({ text: count > 0 ? String(count) : "" });
  } catch {}
}

async function refreshTheme() {
  const theme = globalThis.pageNoteTheme;
  const { accentColor } = await api.storage.sync.get({ accentColor: theme.DEFAULT_ACCENT });
  const colors = theme.palette(accentColor);
  await api.action.setBadgeBackgroundColor({ color: colors.accent });
  await api.action.setBadgeTextColor?.({ color: colors.ink });
  const icons = {};
  for (const size of [16, 32, 48]) {
    const canvas = new OffscreenCanvas(size, size), ctx = canvas.getContext("2d");
    ctx.scale(size / 32, size / 32); ctx.fillStyle = colors.accent; ctx.fill(new Path2D(theme.PIN_PATH));
    ctx.fillStyle = colors.ink; ctx.beginPath(); ctx.arc(16, 13, 4.5, 0, Math.PI * 2); ctx.fill();
    icons[size] = ctx.getImageData(0, 0, size, size);
  }
  await api.action.setIcon({ imageData: icons });
}
api.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && Object.hasOwn(changes, "accentColor")) refreshTheme().catch(() => {});
});
refreshTheme().catch(() => {});

let badgeGeneration = 0;
async function refreshBadge() {
  const generation = ++badgeGeneration;
  try {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    const { annotations } = await mcpCall("browser_annotations", { status: "open", ...await projectScope(tab) });
    const [active] = await api.tabs.query({ active: true, currentWindow: true });
    if (generation !== badgeGeneration || active?.id !== tab?.id) return annotations;
    await updateBadge(annotations.filter((note) => note.status !== "draft").length);
    return annotations;
  } catch {
    if (generation === badgeGeneration) await updateBadge(0);
    return null;
  }
}

// Tell every tab (and every frame in it) to re-read its pins from the bridge.
async function broadcastReload() {
  // Every tab: one we were opted into by hand needs this as much as a localhost one, and a tab with
  // no content script simply refuses the message.
  const tabs = await api.tabs.query({});
  await Promise.all(tabs.map((t) => t.id && api.tabs.sendMessage(t.id, { type: "reloadPins" }).catch(() => {})));
}

// ---------- change watcher ----------
// A pending fetch keeps the service worker alive; the alarm restarts the loop if Chrome
// still evicts us (or if the bridge was down and has come back).
let watching = false;
async function watch() {
  if (watching) return;
  watching = true;
  try {
    let since = (await api.storage.session.get({ storeVersion: 0 })).storeVersion;
    let first = true;
    for (;;) {
      let res;
      try {
        res = await mcpCall("watch_annotations", { since, timeout: 25000 });
      } catch {
        await updateBadge(0);
        return; // bridge down: the alarm will try again shortly
      }
      // Something that is not our bridge answers instantly with no version, which turned this loop
      // into a busy spin against it. Only our /events has a numeric version.
      if (typeof res?.version !== "number") { await updateBadge(0); return; }
      if (first) { first = false; broadcastReload(); }   // tell open tabs the bridge is up
      if (res.rechecks?.length) for (const r of res.rechecks) answerRecheck(r);
      if (res.version !== since) {
        since = res.version;
        await api.storage.session.set({ storeVersion: since });
        await refreshBadge();
        await broadcastReload();
      }
    }
  } finally {
    watching = false;
  }
}

api.alarms.create(WATCH_ALARM, { periodInMinutes: 0.5 });
api.alarms.onAlarm.addListener((a) => a.name === WATCH_ALARM && watch());
api.runtime.onStartup.addListener(() => { refreshBadge(); watch(); });
api.runtime.onInstalled.addListener(() => { refreshBadge(); watch(); });
watch();

// ---------- page context: failed requests ----------
// Per tab, in memory only: method, URL without its query, and the status or network error. Never a
// body or a header. Only requests a local dev page made, so ordinary browsing is never collected.
// ponytail: lost when the worker is evicted; storage.session if notes ever miss requests because of it.
const failedRequests = new Map();
function noteRequest(d, outcome) {
  if (d.tabId < 0 || !isLocalDev(d.initiator || d.documentUrl || d.originUrl || d.url)) return;
  const list = failedRequests.get(d.tabId) || [];
  list.push({ at: Date.now(), method: d.method, url: String(d.url).split(/[?#]/)[0].slice(0, 400), ...outcome });
  if (list.length > 30) list.shift();
  failedRequests.set(d.tabId, list);
}
if (api.webRequest?.onCompleted) {
  api.webRequest.onCompleted.addListener((d) => {
    if (d.type === "main_frame") failedRequests.delete(d.tabId); // a new page starts with a clean slate
    if (d.statusCode >= 400) noteRequest(d, { status: d.statusCode });
  }, { urls: ["<all_urls>"] });
  api.webRequest.onErrorOccurred.addListener((d) => {
    if (d.error !== "net::ERR_ABORTED") noteRequest(d, { error: d.error }); // aborted = navigated away, not a bug
  }, { urls: ["<all_urls>"] });
  api.tabs.onRemoved.addListener((id) => failedRequests.delete(id));
}

// The last minute of errors (from the page, via the content script — untrusted) and failed requests
// (ours), checked and redacted. Without the redactor nothing goes: fail closed.
function pageContext(tabId, fromPage) {
  const R = globalThis.pinpointRedact;
  if (!R) return undefined;
  const now = Date.now(), since = now - 60000;
  const fresh = (t) => typeof t === "number" && t >= since && t <= now + 1000;
  const errors = (Array.isArray(fromPage?.errors) ? fromPage.errors : []).filter((e) => e && fresh(e.at)).slice(-20)
    .map((e) => ({ message: R(e.message), stack: (Array.isArray(e.stack) ? e.stack : []).slice(0, 3).map(R), at: new Date(e.at).toISOString() }));
  const requests = (failedRequests.get(tabId) || []).filter((r) => fresh(r.at)).slice(-20)
    .map((r) => ({ method: r.method, url: R(r.url), ...(r.status ? { status: r.status } : { error: R(r.error) }), at: new Date(r.at).toISOString() }));
  return errors.length || requests.length ? { errors, requests } : undefined;
}

// Freeze the frame at Chrome's native resolution; only the final selected region is cropped.
async function captureFrame(windowId) {
  const dataUrl = await api.tabs.captureVisibleTab(windowId, { format: "png" });
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const result = { base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return result;
}

// Crop the visible tab to `rect` (CSS px, top-document viewport coordinates) at ratio `dpr`.
async function captureElement(windowId, rect, dpr, pad = 8, max = 1200) {
  const dataUrl = await api.tabs.captureVisibleTab(windowId, { format: "png" });
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);

  const sx = Math.max(0, Math.floor((rect.x - pad) * dpr));
  const sy = Math.max(0, Math.floor((rect.y - pad) * dpr));
  const sw = Math.min(bitmap.width - sx, Math.ceil((rect.width + pad * 2) * dpr));
  const sh = Math.min(bitmap.height - sy, Math.ceil((rect.height + pad * 2) * dpr));
  if (sw <= 0 || sh <= 0) { bitmap.close(); return null; }

  const scale = Math.min(1, max / Math.max(sw, sh));
  const canvas = new OffscreenCanvas(Math.round(sw * scale), Math.round(sh * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const out = await canvas.convertToBlob({ type: "image/png" });
  const bytes = new Uint8Array(await out.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { base64: btoa(binary), width: canvas.width, height: canvas.height };
}

// Chrome rate-limits captureVisibleTab (a couple of calls a second) and simply throws past that,
// so captures are serialised with a small gap and retried once. Annotating three things quickly
// must not cost you three screenshots.
let captureChain = Promise.resolve();
let lastCaptureAt = 0, capturesQueued = 0;
const MIN_GAP_MS = 650;
// Queued, running, or so recent that the next one would have to wait.
const captureBusy = () => capturesQueued > 0 || Date.now() - lastCaptureAt < MIN_GAP_MS;

function queueCapture(fn) {
  capturesQueued++;
  const run = captureChain.then(async () => {
    const wait = Math.max(0, MIN_GAP_MS - (Date.now() - lastCaptureAt));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try { return await fn(); } finally { lastCaptureAt = Date.now(); capturesQueued--; }
  });
  captureChain = run.catch(() => {});
  return run;
}

// A queued capture must never photograph a different page: if the tab has navigated, been closed,
// or is no longer the visible one, we skip the picture rather than attach a misleading one.
async function tabState(tab, expectedUrl) {
  try {
    const t = await api.tabs.get(tab.id);
    if (!t) return "gone";
    const want = (expectedUrl || "").split("#")[0];
    if ((t.url || "").split("#")[0] !== want) return "navigated";
    // Leaving, not yet gone (Chrome's pendingUrl): the next page can land mid-capture. Whether the
    // picture came out right depended on how fast the machine was; now leaving always skips it.
    if (t.pendingUrl && t.pendingUrl.split("#")[0] !== want) return "navigated";
    return t.active ? "ready" : "hidden";
  } catch {
    return "gone";
  }
}

// captureVisibleTab photographs whichever tab is visible, so we can only shoot while ours is.
// Switching to your editor the moment you hit Send is the most natural thing in the world, so
// wait a few seconds for the tab to come back rather than silently dropping the picture.
async function waitUntilCapturable(tab, expectedUrl, ms = 5000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const state = await tabState(tab, expectedUrl);
    if (state !== "hidden") return state;
    if (Date.now() > deadline) return "hidden";
    await new Promise((r) => setTimeout(r, 200));
  }
}

// capture.rect was measured when it was asked for; the queue may have waited since, and the page may
// have scrolled. Re-derive the rect from document space, which does not move. Returns { rect } or
// { why } when the element is no longer where a picture of it could be taken.
async function rectNow(tab, capture, expectedUrl) {
  if (!capture.doc) return { rect: capture.rect };
  // frameId 0 — the top document. Without it this goes to every frame and an iframe can answer
  // first, reporting its own scroll and its own URL.
  const vp = await api.tabs.sendMessage(tab.id, { type: "viewportNow" }, { frameId: 0 }).catch(() => null);
  if (!vp) return { rect: capture.rect };
  // This round trip is itself a window in which the page can navigate. The content script reports
  // the URL it is actually on, so a navigation during the query is caught rather than widened.
  if (expectedUrl && vp.url && vp.url.split("#")[0] !== expectedUrl.split("#")[0]) return { why: "the page changed before it could be taken" };
  const left = capture.doc.x - vp.x, top = capture.doc.y - vp.y;
  // The visible part only: clamping just the origin kept the full size, so an element half off the
  // top was cropped together with whatever sat below it.
  const w = Math.min(vp.w, left + capture.doc.width) - Math.max(0, left);
  const h = Math.min(vp.h, top + capture.doc.height) - Math.max(0, top);
  if (left > vp.w - 2 || top > vp.h - 2 || left + capture.doc.width < 2 || top + capture.doc.height < 2 || w < 2 || h < 2) {
    return { why: "the page scrolled away from it before the picture could be taken" };
  }
  return { rect: { x: Math.max(0, left), y: Math.max(0, top), width: w, height: h } };
}

async function finishCapture(tab, capture, id, expectedUrl, projectId) {
  try {
    let why = null;
    const shot = await queueCapture(async () => {
      const state = await waitUntilCapturable(tab, expectedUrl);
      if (state !== "ready") {
        why = { navigated: "the page changed before it could be taken", gone: "the tab was closed", hidden: "the tab stayed in the background" }[state];
        return null;
      }
      // Give the compositor a frame to paint without our overlay before grabbing the pixels.
      await new Promise((r) => setTimeout(r, 60));
      const where = await rectNow(tab, capture, expectedUrl);
      if (where.why) { why = where.why; return null; }
      const rect = where.rect;
      const win = (await api.tabs.get(tab.id).catch(() => null))?.windowId ?? tab.windowId;
      try {
        return await captureElement(win, rect, capture.dpr);
      } catch {
        await new Promise((r) => setTimeout(r, 700));
        return captureElement(win, rect, capture.dpr);
      }
    });
    // Either way the bridge is told, so nothing silently pretends a picture exists.
    await mcpCall("browser_annotation_action", { action: "screenshot", id, projectId, data: shot || { skipped: why || "the screenshot could not be taken" } });
  } catch (e) {
    console.warn("[pinpoint] screenshot not attached:", e);
    await mcpCall("browser_annotation_action", { action: "screenshot", id, projectId, data: { skipped: String(e.message || e) } }).catch(() => {});
  } finally {
    // Let the page show its overlay again (harmless if the tab has already gone).
    api.tabs.sendMessage(tab.id, { type: "captureDone" }).catch(() => {});
  }
}

// ---------- recording a flow ----------
// Per tab in storage.session: it outlives the worker being suspended and the page navigating, and
// goes with the browser session. Every step is redacted here, like page context; without the
// redactor its text and URL are dropped (fail closed).
const REC = (tabId) => "rec:" + tabId;
const MAX_STEPS = 10;
let recChain = Promise.resolve();
const withRec = (fn) => { const run = recChain.then(fn); recChain = run.catch(() => {}); return run; };
const getRec = async (tabId, projectId) => {
  if (!projectId) ({ projectId } = await projectScope(await api.tabs.get(tabId)));
  const storageKey = REC(tabId) + ":" + projectId;
  const record = (await api.storage.session.get(storageKey))[storageKey];
  return record ? { ...record, storageKey } : null;
};
api.tabs.onRemoved.addListener(async (id) => {
  const stored = await api.storage.session.get(null);
  await api.storage.session.remove(Object.keys(stored).filter((key) => key.startsWith(REC(id) + ":")));
});

function cleanStep(s) {
  const R = globalThis.pinpointRedact || (() => "");
  const at = Date.parse(s?.at);
  return {
    selector: String(s?.selector ?? "").slice(0, 300),
    describe: R(s?.describe).slice(0, 120),
    text: R(s?.text).slice(0, 120),
    url: R(s?.url),
    at: new Date(Number.isFinite(at) ? at : Date.now()).toISOString(),
  };
}

// The crop of a step is a convenience. When another picture is queued or running, the step is kept
// without one rather than queued: captureVisibleTab allows about two a second, and a queued crop
// taken after a click has navigated would show the wrong page anyway.
async function recordStep(tab, msg) {
  const { projectId } = await projectScope(tab);
  const shoot = !!msg.capture?.rect && !captureBusy();
  // Claimed now, before the storage round trip, so a second click a moment later sees it.
  const shot = shoot ? queueCapture(async () => {
    if ((await tabState(tab, msg.step?.url)) !== "ready") return null;
    return captureElement(tab.windowId, msg.capture.rect, msg.capture.dpr, 8, 600);
  }).catch(() => null) : Promise.resolve(null);
  return withRec(async () => {
    const rec = await getRec(tab.id, projectId);
    if (!rec) return { ok: false };
    if (rec.steps.length >= MAX_STEPS) return { ok: false, full: true, n: rec.steps.length };
    const step = cleanStep(msg.step);
    step.screenshot = await shot;
    if (!step.screenshot) step.screenshotSkipped = shoot ? "the picture could not be taken" : "no crop — another picture was being taken";
    rec.steps.push(step);
    await api.storage.session.set({ [rec.storageKey]: rec });
    return { ok: true, n: rec.steps.length, full: rec.steps.length >= MAX_STEPS };
  });
}

// ---------- re-checking a pin against the live page ----------
// An agent asked whether an element is still what the developer marked. Only the page can answer,
// so this finds a tab showing it, has the content script re-identify the element, and crops it
// again — reusing the same capture chain as a first screenshot, including its honesty about a tab
// that is not in front.
const answering = new Set();

async function answerRecheck({ reqId, id, url, projectId }) {
  if (answering.has(reqId)) return;
  answering.add(reqId);
  const send = (data) => mcpCall("browser_annotation_action", { action: "recheck_result", id: reqId, projectId, data }).catch(() => {});
  try {
    const bits = await annotationBits(id, projectId);
    if (!bits.selector) return void (await send({ status: "no_answer", error: "could not read the annotation from the bridge" }));
    // An element inside an iframe has the frame's url; the tab shows the top page's.
    const tabUrl = (bits.topUrl || url).split("#")[0];
    const tabs = [];
    for (const candidate of (await api.tabs.query({})).filter((t) => (t.url || "").split("#")[0] === tabUrl)) {
      try { if ((await projectScope(candidate)).projectId === bits.projectId) tabs.push(candidate); } catch {}
    }
    if (!tabs.length) return void (await send({ status: "no_tab" }));
    // Prefer a tab that is in front: only a visible tab can be photographed.
    const tab = tabs.find((t) => t.active) || tabs[0];

    const { frameId } = bits;
    const ask = { selector: bits.selector, fingerprint: bits.fingerprint, region: bits.region, elements: bits.elements };
    const askFrame = (f) => api.tabs.sendMessage(tab.id, { type: "recheck", ...ask }, { frameId: f }).catch(() => null);
    // Frame ids do not survive a reload; if that frame is gone, the top document is the best guess.
    const found = (frameId ? await askFrame(frameId) : null) || await askFrame(0);
    if (!found) return void (await send({ status: "no_answer" }));
    if (!found.found) return void (await send({ status: "ok", element: null, url: found.url }));

    let screenshot = null, screenshotSkipped = null;
    // An older content script sends no `hide`: hide, as before.
    const hide = found.hide !== false;
    if (found.capture) {
      if (hide) await api.tabs.sendMessage(tab.id, { type: "hideForCapture" }).catch(() => {});
      try {
        const shot = await queueCapture(async () => {
          const state = await waitUntilCapturable(tab, tab.url, 2000);
          if (state !== "ready") return { skipped: { navigated: "the page changed", gone: "the tab was closed", hidden: "the tab was not in front" }[state] };
          await new Promise((r) => setTimeout(r, 60));
          const where = await rectNow(tab, found.capture, tab.url);
          if (where.why) return { skipped: where.why };
          const win = (await api.tabs.get(tab.id).catch(() => null))?.windowId ?? tab.windowId;
          return { shot: await captureElement(win, where.rect, found.capture.dpr) };
        });
        screenshot = shot.shot || null;
        screenshotSkipped = shot.skipped || null;
      } catch (e) {
        screenshotSkipped = "the picture could not be taken";
      }
      if (hide) api.tabs.sendMessage(tab.id, { type: "captureDone" }).catch(() => {});
    } else {
      screenshotSkipped = found.busy ? "Pinpoint's own panel was in front of it" : "the element is not visible on screen";
    }
    await send({ status: "ok", element: found.element, selectorStillMatches: found.selectorStillMatches, url: found.url, screenshot, screenshotSkipped });
  } catch (e) {
    await send({ status: "no_answer", error: String(e.message || e) });
  } finally {
    answering.delete(reqId);
  }
}

// The page needs the selector and identity card to look with; ask the bridge for them rather than
// carrying a copy of the annotation around.
async function annotationBits(id, projectId) {
  try {
    const { annotation } = await mcpCall("browser_annotation_action", { action: "get", id, projectId });
    return {
      selector: annotation.element?.selector, fingerprint: annotation.element?.fingerprint, region: annotation.region || null,
      elements: annotation.elements?.map(({ element }) => ({ selector: element.selector, fingerprint: element.fingerprint })),
      projectId: annotation.projectId,
      topUrl: annotation.page.topUrl || null, frameId: annotation.page.frameId || 0,
    };
  } catch {
    return {};
  }
}

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    const fromPopup = sender.url?.split(/[?#]/)[0] === api.runtime.getURL("popup.html");
    switch (msg.type) {
      case "allNotes": {
        if (!fromPopup) return { error: "请在插件 popover 中查看全部 note。" };
        const result = await mcpCall("browser_annotations", { status: "all", ...await projectScope(await messageTab(sender, msg), msg.projectId) });
        refreshBadge();
        return result;
      }
      case "openNote": {
        if (!fromPopup) return { error: "请在插件 popover 中打开 note。" };
        const { annotation } = await mcpCall("browser_annotation_action", { action: "get", id: String(msg.id), ...await projectScope(await messageTab(sender, msg), msg.projectId) });
        return openNotePage(annotation);
      }
      case "capture": {
        const windowId = sender.tab ? sender.tab.windowId : api.windows.WINDOW_ID_CURRENT;
        if (msg.imageCapture) return captureFrame(windowId);
        return captureElement(windowId, msg.rect, msg.dpr);
      }
      // Two-phase send: the comment is stored first so nothing is lost if the page navigates
      // while the screenshot is being taken.
      case "draftScope": return projectScope(sender.tab);
      case "submit": {
        if ((msg.annotation?.kind === "image" || msg.annotation?.attachments?.length) && !(await mcpCall("get_status")).imageAttachments) throw new Error("当前MCP尚未加载图片附件功能，请在空闲时更新连接。");
        if (msg.annotation?.elements?.length > 1 && !(await mcpCall("get_status")).multiElementAnnotations) {
          throw new Error("当前 MCP 不支持多元素标注，请在设置中断开后重新连接。");
        }
        const scope = await projectScope(sender.tab);
        if (msg.annotation.projectId && msg.annotation.projectId !== scope.projectId) throw new Error("项目已切换，请切回草稿所属项目后发送。");
        msg.annotation.projectId = scope.projectId;
        if (sender.tab) msg.annotation.page = { ...msg.annotation.page, topUrl: sender.tab.url || null, frameId: sender.frameId || 0 };
        msg.annotation.context = pageContext(sender.tab?.id, msg.annotation.context);
        // The page handed over its source-map probe instead of waiting for it, so a navigation right
        // after Send can't lose the note. Resolved here (this worker outlives the page), same rules
        // as the "sourcemap" message: local dev pages only, origin from the browser, never the page.
        const targets = msg.annotation.elements || [msg.annotation];
        for (const target of targets) {
          const probe = target.mapProbe;
          delete target.mapProbe;
          if (probe && typeof probe.snippet === "string" && Array.isArray(probe.scripts) && sender.url && isLocalDev(sender.url) && globalThis.pinpointSourceMap) {
            const r = await globalThis.pinpointSourceMap.resolve({ snippet: probe.snippet.slice(0, 400), scripts: probe.scripts.slice(0, 30) }, sender.url).catch(() => null);
            globalThis.pinpointSourceMap.applyToNote(target, r, typeof probe.name === "string" ? probe.name : null);
          }
        }
        delete msg.annotation.mapProbe;
        if (msg.annotation.elements?.length) msg.annotation.source = targets[0].source;
        const result = await mcpCall("submit_annotation", { annotation: msg.annotation });
        refreshBadge();
        // The crop is taken and attached HERE, in the worker, after we have already answered.
        // The page can navigate or reload the instant it sees "Sent ✓" and both the comment and
        // its screenshot still arrive.
        if (msg.capture && sender.tab) {
          // Compare against the TAB's url, not the annotation's — an element inside an iframe
          // has the frame's url but is captured from the top-level tab.
          setTimeout(() => finishCapture(sender.tab, msg.capture, result.id, sender.tab.url, scope.projectId), 0);
        }
        return result;
      }
      // A pin telling us the page has moved underneath it. Fire and forget: the bridge stores it
      // without bumping its version, so this can never turn into a reload loop.
      // Only the top frame of a tab records; the steps are the worker's, not the page's.
      case "recordStart": {
        if (!sender.tab?.id || sender.frameId) return { ok: false };
        const { projectId } = await projectScope(sender.tab);
        await withRec(() => api.storage.session.set({ [REC(sender.tab.id) + ":" + projectId]: { steps: [], startedAt: Date.now() } }));
        return { ok: true };
      }
      case "recordState": {
        if (!sender.tab?.id) return { recording: false };
        const { projectId } = await projectScope(sender.tab);
        const rec = await withRec(() => getRec(sender.tab.id, projectId));
        return { recording: !!rec, n: rec?.steps.length || 0 };
      }
      case "recordStep": {
        if (!sender.tab?.id || sender.frameId) return { ok: false };
        return recordStep(sender.tab, msg);
      }
      // Done hands the steps back for the note; Esc just throws them away.
      case "recordStop": {
        if (!sender.tab?.id) return { ok: false };
        const { projectId } = await projectScope(sender.tab);
        return withRec(async () => {
          const rec = await getRec(sender.tab.id, projectId);
          if (rec) await api.storage.session.remove(rec.storageKey);
          return { ok: true, steps: msg.keep ? rec?.steps || [] : [] };
        });
      }
      case "elementState": {
        try {
          await mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "element_state", id: msg.id, data: { state: msg.state, url: msg.url, at: new Date().toISOString() } });
        } catch {}
        return { ok: true };
      }
      case "attachScreenshot": {
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "screenshot", id: msg.id, data: msg.screenshot });
      }
      case "list": {
        const status = ["resolved", "open"].includes(msg.status) ? msg.status : "pending";
        return mcpCall("browser_annotations", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), status, ...(msg.url ? { url: msg.url } : {}) });
      }
      case "delete": {
        const r = await mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "delete", id: msg.id });
        refreshBadge();
        return r;
      }
      // You answering the agent, or reopening a finished note with a follow-up.
      case "answer": {
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "answer", id: msg.id, text: String(msg.text || ""), data: { attachments: msg.attachments || [] } });
      }
      // The panel: a done note's before/after pictures, and a request for an after it has not got.
      case "get": {
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "get", id: String(msg.id) });
      }
      case "after": {
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "after", id: String(msg.id) });
      }
      case "retry": {
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "retry", id: String(msg.id) });
      }
      case "refreshResult": {
        const status = await mcpCall("get_status", {});
        if (!status.resultRecovery) throw new Error("当前 MCP 尚未加载结果读取功能，请在空闲时加载新版 MCP。现有配置会保留。");
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "refresh_result", id: String(msg.id) });
      }
      case "accept": {
        return mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "accept", id: msg.id });
      }
      case "sendDrafts": {
        const r = await mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "send_drafts", ...(msg.url ? { url: msg.url } : {}) });
        refreshBadge();
        return r;
      }
      case "clear": {
        const r = await mcpCall("browser_annotation_action", { ...await projectScope(await messageTab(sender, msg), fromPopup ? msg.projectId : undefined), action: "clear" });
        refreshBadge();
        return r;
      }
      case "pickerShortcut": {
        const commands = await api.commands.getAll();
        return { shortcut: commands.find((item) => item.name === "toggle-picker")?.shortcut || "" };
      }
      case "health": {
        try {
          const h = await health();
          watch();
          return { ok: true, ...h };
        } catch (e) {
          // Nothing answered at all: the service may simply be
          // on a neighbouring port.
          if (!e.code && !/Another server/.test(e.message || "")) {
            const found = await discoverPort();
            if (found?.length === 1) {
              try { const h = await health(); watch(); return { ok: true, movedTo: h.port, ...h }; } catch {}
            }
            if (found?.length > 1) return { ok: false, error: String(e.message || e), code: "several", candidates: found };
          }
          return { ok: false, error: String(e.message || e), code: e.code || null };
        }
      }
      case "openControl": {
        await api.action.openPopup();
        return { ok: true };
      }
      case "disconnectMcp": {
        if (!fromPopup) return { ok: false, error: "请在插件 popover 中断开MCP。" };
        const result = await mcpCall("disconnect_mcp");
        mcpConnections.clear();
        await updateBadge(0);
        return result;
      }
      case "deleteProject": {
        if (!fromPopup) return { ok: false, error: "请在插件 popover 中删除项目。" };
        const result = await mcpCall("delete_project", { projectId: msg.data.projectId });
        const saved = await api.storage.session.get(null);
        const keys = Object.entries(saved).filter(([key, value]) => key.startsWith("page-note-project:") && value?.projectId === result.projectId).map(([key]) => key);
        if (keys.length) await api.storage.session.remove(keys);
        for (const [id, selection] of projectSelections) projectSelections.set(id, selection + 1);
        await refreshBadge();
        return result;
      }
      case "renameProject":
      case "manageProject":
      case "sessionContext":
      case "listProjects":
      case "selectProject":
      case "configureSession":
      case "modelOptions":
      case "resizeThreads":
      case "syncForkStatus":
      {
        if (!fromPopup) return { ok: false, error: "请在插件 popover 中配置。" };
        const names = { renameProject: "rename_project", manageProject: "manage_project", sessionContext: "get_session_context", listProjects: "list_projects", selectProject: "select_project", configureSession: "configure_session", modelOptions: "list_models", resizeThreads: "resize_threads", syncForkStatus: "sync_fork_status" };
        const data = { ...msg.data };
        const tab = await messageTab(sender, msg);
        const routing = ["configureSession", "selectProject"].includes(msg.type);
        const selection = (projectSelections.get(tab?.id) || 0) + 1;
        if (routing) projectSelections.set(tab?.id, selection);
        const url = data.url;
        if (msg.type === "configureSession") delete data.url;
        if (msg.type === "sessionContext" && !data.projectId && !data.sessionId) {
          const stored = tab?.id ? (await api.storage.session.get(TAB_PROJECT(tab.id)))[TAB_PROJECT(tab.id)] : null;
          if (stored && stored.origin === pageOrigin(tab.url)) Object.assign(data, stored.projectId ? { projectId: stored.projectId } : { workspacePath: stored.workspacePath });
        }
        let result = await mcpCall(names[msg.type], data);
        if (routing && projectSelections.get(tab?.id) === selection && result.project) {
          if (msg.type === "configureSession") result = await mcpCall("select_project", { projectId: result.project.id, ...(url ? { url } : {}) });
          if (projectSelections.get(tab?.id) === selection) { await bindTabProject(tab, result.project.id); refreshBadge(); }
        }
        return result;
      }
      case "refreshBadge":
        return refreshBadge();
      // A frame that changed picking asks us to mirror it into sibling frames.
      case "mirrorPicking": {
        if (sender.tab?.id) {
          api.tabs.sendMessage(sender.tab.id, { type: "setPicking", picking: msg.picking, from: sender.frameId ?? 0, src: msg.src }).catch(() => {});
        }
        return { ok: true };
      }
      case "pick": {
        const [tab] = await api.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return { ok: false, error: "No active tab." };
        return togglePicker(tab, true, msg.command === "imageNote" ? "imageNote" : undefined);
      }
      // The source-hint fallback (sourcemap.js). Here, not in the page: the page's CSP and any fetch
      // it has wrapped do not apply, and the page never sees the requests. The origin checked is the
      // asking frame's own, from the browser — never one the message names.
      case "sourcemap": {
        if (!sender.url || !isLocalDev(sender.url) || !globalThis.pinpointSourceMap) return null;
        return globalThis.pinpointSourceMap.resolve({ snippet: msg.snippet, scripts: msg.scripts }, sender.url);
      }
      case "canRun": {
        const [tab] = await api.tabs.query({ active: true, currentWindow: true });
        const reason = await whyNot(tab?.url);
        const code = isBrowserPage(tab?.url) ? "browser_page" : /Allow access to file URLs/.test(reason) ? "file_access" : null;
        // A file:// page without file access is "local" but unreachable: say so, with the switch.
        return { url: tab?.url || null, local: isLocalDev(tab?.url) && code !== "file_access", reason, code };
      }
      default:
        return { error: `unknown message ${msg.type}` };
    }
  })()
    .then(sendResponse)
    .catch((e) => sendResponse({ error: String(e.message || e) }));
  return true; // async response
});

// The keyboard command and the popup button both go to every frame, so elements inside
// iframes can be picked too.
async function loadedTab(tabId) {
  return new Promise((resolve, reject) => {
    const finish = (error, tab) => { clearTimeout(timer); api.tabs.onUpdated.removeListener(updated); error ? reject(error) : resolve(tab); };
    const updated = (id, change, tab) => { if (id === tabId && change.status === "complete") finish(null, tab); };
    const timer = setTimeout(() => finish(new Error("来源页面尚未加载完成，仍可在插件列表查看或回复 note。")), 10000);
    api.tabs.onUpdated.addListener(updated);
    api.tabs.get(tabId).then((tab) => { if (tab.status === "complete") finish(null, tab); }).catch(finish);
  });
}
async function openNotePage(note) {
  const url = note.page.topUrl || note.page.url;
  if (!/^(https?|file):/.test(url || "")) throw new Error("该 note 没有可打开的网页地址。");
  let existing;
  for (const tab of (await api.tabs.query({})).filter((tab) => tab.url === url)) {
    try { if ((await projectScope(tab)).projectId === note.projectId) { existing = tab; break; } } catch {}
  }
  const target = existing ? await api.tabs.update(existing.id, { active: true }) : await api.tabs.create({ url });
  await bindTabProject(target, note.projectId);
  await api.windows.update(target.windowId, { focused: true });
  await loadedTab(target.id);
  const message = { type: "showNotes", id: note.id };
  try { return await api.tabs.sendMessage(target.id, message, { frameId: 0 }); } catch {}
  try {
    await api.scripting.executeScript({ target: { tabId: target.id, allFrames: true }, files: ["inspector.js"], world: "MAIN" });
    await api.scripting.executeScript({ target: { tabId: target.id, allFrames: true }, files: ["theme.js", "drawing.js", "note-panel.js", "content.js"] });
    await api.scripting.insertCSS({ target: { tabId: target.id, allFrames: true }, files: ["content.css"] });
    return await api.tabs.sendMessage(target.id, message, { frameId: 0 });
  } catch { throw new Error("来源页面已打开，但无法显示标注；仍可在插件列表查看或回复 note。"); }
}

async function togglePicker(tab, force, command) {
  const msg = { type: command || (force ? "startPicker" : "togglePicker") };
  try {
    await api.tabs.sendMessage(tab.id, { type: "showDock" }, { frameId: 0 });
    await api.tabs.sendMessage(tab.id, msg);
    return { ok: true };
  } catch {}
  // Not injected yet — either the page pre-dates the extension, or the user is opting in on a
  // page outside the local-dev list (the toolbar click grants us this one tab).
  try {
    await api.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["inspector.js"], world: "MAIN" });
    await api.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["theme.js", "drawing.js", "note-panel.js", "content.js"] });
    await api.scripting.insertCSS({ target: { tabId: tab.id, allFrames: true }, files: ["content.css"] });
    await api.tabs.sendMessage(tab.id, { type: "showDock" }, { frameId: 0 });
    await api.tabs.sendMessage(tab.id, msg);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: await whyNot(tab.url) };
  }
}

api.commands.onCommand.addListener(async (command) => {
  if (!["toggle-picker", "screenshot-note"].includes(command)) return;
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) togglePicker(tab, false, command === "screenshot-note" ? "screenshotNote" : undefined).catch(() => {});
});
