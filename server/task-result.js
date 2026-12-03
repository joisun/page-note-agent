export function taskResult(turn, capturedMessage) {
  const messages = (turn.items || []).filter(item => item.type === "agentMessage");
  const final = messages.findLast(item => item.phase === "final_answer") || capturedMessage || messages.findLast(item => !item.phase);
  const text = final?.text?.trim();
  const at = new Date(final?.completedAtMs ?? (turn.completedAt ? turn.completedAt * 1000 : Date.now())).toISOString();
  return text ? { text, turnId: turn.id, at } : null;
}

export function unconfirmedResultError(result) {
  if (/codex-code-mode-host/i.test(result?.text || "") && /缺少|找不到|无法启动|No such file|failed to spawn/i.test(result.text)) return "Codex 执行环境不可用。请确认 Codex 安装完整后继续处理；修复尚未确认。";
  return result ? "会话已结束，但尚未通过标注工具确认修复。请查看下方最终回复。" : "会话已结束，尚未收到修复确认。可先读取会话结果，再决定是否继续处理。";
}
