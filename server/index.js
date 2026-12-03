import os from "node:os";
import path from "node:path";
import { createState, workspaceKey } from "./state/index.js";
import { prepareWorkspaces } from "./git/index.js";
import { CodexClient } from "./codex/index.js";
import { createTasks } from "./tasks/index.js";
import { createControlServer } from "./control/index.js";
import { shareStdio } from "./shared-stdio/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const directory = process.env.PNA_DATA_DIR || path.join(os.homedir(), ".config", "page-note-agent");
process.env.PINPOINT_HOME = directory;
const { startDaemon } = await import("./pinpoint/daemon.js");
const { createMcpServer } = await import("./pinpoint/mcp.js");
const { toMarkdown } = await import("./pinpoint/store.js");
let state;
const codex = new CodexClient();
let actualPort = Number(process.env.PNA_PORT || 7331);
let tasks;
let daemon;
const controls = (disconnect) => createControlServer({ api: daemon.api, tasks, describeSession: (id) => codex.describe(id), modelOptions: options => codex.modelOptions(options), keyOf: workspaceKey, getPort: () => actualPort, disconnect });
function prepareDisconnect() {
  tasks.prepareDisconnect();
  setTimeout(stop, 5000).unref(); // Bound shutdown if the client never reads its receipt.
}

async function handleRoute(req, res, { json, readBody }) {
  const route = new URL(req.url, "http://127.0.0.1").pathname;
  if (req.headers["x-page-note-pid"] && req.headers["x-page-note-pid"] !== String(process.pid)) { json(res, 409, { error: "原MCP已断开，请建立新连接。" }); return true; }
  const scoped = route.match(/^\/mcp\/([^/]+)$/);
  if (route !== "/mcp" && !scoped) { json(res, 404, { error: "请在插件 popover 中配置；连接入口为 /mcp。" }); return true; }
  if (scoped && !tasks.findSession(scoped[1])) { json(res, 404, { error: "工作会话不存在。" }); return true; }
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  let disconnectRequested = false;
  const mcp = scoped ? createMcpServer(tasks.scopedApi(scoped[1])) : controls(() => { prepareDisconnect(); disconnectRequested = true; });
  res.once("finish", () => { if (disconnectRequested) setImmediate(stop); });
  res.on("close", () => { transport.close(); mcp.close(); });
  await mcp.connect(transport);
  await transport.handleRequest(req, res, req.method === "POST" ? await readBody(req) : undefined);
  return true;
}

try {
  daemon = await startDaemon({ port: actualPort, quiet: true, project: null, restartable: false, beforeAdd: (note) => tasks.beforeAdd(note), onChange: () => tasks?.schedule(), annotationProject: (note) => tasks.noteProject(note), handleRoute });
} catch (error) {
  if (error.code !== "EADDRINUSE") throw error;
  await shareStdio(actualPort);
  process.exit(0);
}
actualPort = daemon.server.address().port;
state = createState(directory);
tasks = createTasks({ state, codex, prepare: prepareWorkspaces, getMcpUrl: (id) => `http://127.0.0.1:${actualPort}/mcp/${id}`, formatNote: toMarkdown, keyOf: workspaceKey });
tasks.attach(daemon.api);
await tasks.recover();
const stdio = new StdioServerTransport();
let disconnectRequestId;
const sendStdio = stdio.send.bind(stdio);
stdio.send = async (message) => {
  await sendStdio(message);
  if (message.id !== disconnectRequestId || disconnectRequestId === undefined) return;
  await new Promise((resolve, reject) => process.stdout.write("", (error) => error ? reject(error) : resolve()));
  await stop();
};
await controls((id) => { prepareDisconnect(); disconnectRequestId = id; }).connect(stdio);
console.error(`Page Note Agent MCP: http://127.0.0.1:${actualPort}/mcp`);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  codex.close(); daemon.server.closeAllConnections?.(); await daemon.close(); process.exit(0);
}
process.stdin.once("end", stop);
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
