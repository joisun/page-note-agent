import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

export async function shareStdio(port) {
  const endpoint = `http://127.0.0.1:${port}/mcp`;
  let ownerPid;
  async function forward(message, signal) {
    const response = await fetch(endpoint, { method: "POST", signal, headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25", ...(ownerPid ? { "x-page-note-pid": String(ownerPid) } : {}) }, body: JSON.stringify(message) });
    if (!response.ok) throw new Error("共享MCP连接已断开。");
    if (response.status === 202) return null;
    return response.json();
  }
  const identity = await forward({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "page-note-agent-shared-transport", version: "0.2.0" } } });
  if (identity?.result?.serverInfo?.name !== "page-note-agent-control") throw new Error(`端口 ${port} 已被其他程序占用。`);
  await forward({ jsonrpc: "2.0", method: "notifications/initialized" });
  const probe = () => forward({ jsonrpc: "2.0", id: 0, method: "tools/call", params: { name: "get_status", arguments: {} } }, AbortSignal.timeout(2000));
  ownerPid = (await probe()).result.structuredContent.pid;
  if (!Number.isSafeInteger(ownerPid)) throw new Error("无法确认共享MCP进程。");
  const transport = new StdioServerTransport();
  let finish;
  let closed = false;
  const ended = new Promise((resolve) => { finish = resolve; });
  const close = () => { closed = true; finish(); };
  transport.onmessage = async (message) => {
    if (closed) return;
    try { const response = await forward(message); if (response && message.id !== undefined) await transport.send(response); }
    catch (error) {
      if (message.id !== undefined) await transport.send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: error.message } }).catch(() => {});
      close();
    }
  };
  await transport.start();
  let probing = false;
  const heartbeat = setInterval(async () => {
    if (closed || probing) return;
    probing = true;
    try { if ((await probe()).result.structuredContent.pid !== ownerPid) close(); }
    catch { close(); }
    finally { probing = false; }
  }, 1000);
  console.error(`Page Note Agent MCP: reuse ${endpoint}`);
  process.stdin.once("end", close);
  await ended;
  clearInterval(heartbeat); process.stdin.off("end", close);
  await transport.close();
}
