// Resolution lives separately from thread until the note is reopened.
export function conversationView(note) {
  const messages = (note.thread || []).map((message, index) => ({
    ...message,
    key: `thread-${index}`,
  }));
  if (note.status === "pending" && ["attention", "failed", "interrupted"].includes(note.executionStatus) && note.executionResult?.text && messages.at(-1)?.text !== note.executionResult.text) {
    messages.push({ by: "agent", name: "会话最终回复 · 未确认", ...note.executionResult, key: "execution-result" });
  }
  if (note.status === "resolved" && note.resolution) {
    const last = messages.at(-1);
    if (
      !(
        last?.by === "agent" &&
        last.kind === "resolution" &&
        last.text === note.resolution &&
        last.at === note.resolvedAt
      )
    ) {
      messages.push({
        by: "agent",
        name: note.resolvedBy || "agent",
        text: note.resolution,
        at: note.resolvedAt,
        kind: "resolution",
        key: "resolution",
      });
    }
  }
  let latest = messages.findLastIndex((message) => message.by !== "you");
  if (latest < 0) latest = 0;
  return { history: messages.slice(0, latest), recent: messages.slice(latest) };
}

export function panelBounds(saved, viewport) {
  const margin = 8;
  const availableWidth = Math.max(0, viewport.width - margin * 2);
  const width = Math.min(
    availableWidth,
    Math.max(
      Math.min(320, availableWidth),
      Math.min(960, Number.isFinite(saved?.width) ? saved.width : 480),
    ),
  );
  const height = Math.min(720, Math.max(0, viewport.height - margin * 2));
  const left = Number.isFinite(saved?.left)
    ? saved.left
    : (viewport.width - width) / 2;
  const top = Number.isFinite(saved?.top)
    ? saved.top
    : Math.max(margin, (viewport.height - height) / 2);
  return {
    width,
    height,
    left: Math.max(margin, Math.min(left, viewport.width - width - margin)),
    top: Math.max(margin, Math.min(top, viewport.height - height - margin)),
  };
}

export function resizePanel(start, edge, delta, viewport) {
  const minimum = Math.min(320, Math.max(0, viewport.width - 16));
  const right = start.left + start.width;
  if (edge === "left") {
    const left = Math.max(8, Math.min(right - minimum, start.left + delta));
    return panelBounds(
      {
        ...start,
        left: Math.max(left, right - 960),
        width: Math.min(960, right - left),
      },
      viewport,
    );
  }
  return panelBounds(
    {
      ...start,
      width: Math.max(
        minimum,
        Math.min(960, viewport.width - start.left - 8, start.width + delta),
      ),
    },
    viewport,
  );
}
