import { panelBounds, resizePanel } from "./note-panel-model.js";

// One geometry preference per project and site. Window resizing only clamps the view.
export function attachPanelLayout(panel, runtime, report) {
  let preference = null,
    storageKey = null,
    generation = 0,
    layoutGeneration = 0,
    interaction = 0,
    dragging = null;
  const viewport = () => ({ width: innerWidth, height: innerHeight });
  const bounds = () => panelBounds(preference, viewport());
  const paint = () => {
    const box = bounds();
    Object.assign(panel.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      right: "auto",
      bottom: "auto",
    });
    panel.querySelectorAll('[role="separator"]').forEach((handle) => {
      handle.setAttribute("aria-valuenow", String(Math.round(box.width)));
      handle.setAttribute(
        "aria-valuemin",
        String(Math.min(320, Math.max(0, innerWidth - 16))),
      );
      handle.setAttribute(
        "aria-valuemax",
        String(Math.min(960, Math.max(0, innerWidth - 16))),
      );
    });
  };
  const save = () =>
    storageKey &&
    chrome.storage.local
      .set({ [storageKey]: preference })
      .catch(() => report("面板布局未能保存，请重试"));
  async function refreshScope() {
    const token = ++generation;
    try {
      const scope = await runtime.sendMessage({ type: "draftScope" });
      if (token !== generation || !scope?.projectId || scope.error) return;
      const key =
        "page-note-panel:" +
        JSON.stringify([scope.projectId, location.origin]);
      if (storageKey === key) return;
      storageKey = key;
      const layout = ++layoutGeneration;
      preference = null;
      paint();
      const revision = interaction;
      const saved = await chrome.storage.local.get(key);
      if (
        layout === layoutGeneration &&
        storageKey === key &&
        revision === interaction
      ) {
        preference = saved[key] || null;
        if (!preference && scope.legacyWorkspacePath) {
          const legacyKey = "page-note-panel:" + JSON.stringify([scope.legacyWorkspacePath, location.origin]);
          const old = await chrome.storage.local.get(legacyKey);
          if (layout !== layoutGeneration || revision !== interaction) return;
          preference = old[legacyKey] || null;
          if (preference) save();
        }
        paint();
      }
    } catch {
      /* An unavailable MCP does not prevent moving or reading the panel. */
    }
  }
  const finish = (event) => {
    if (
      !dragging ||
      (event?.pointerId != null && event.pointerId !== dragging.id)
    )
      return;
    const current = dragging;
    dragging = null;
    panel.classList.remove("adjusting");
    if (current.target.hasPointerCapture?.(current.id))
      current.target.releasePointerCapture(current.id);
    save();
  };
  const begin = (event) => {
    if (
      event.button !== 0 ||
      event.target.closest("button, input, textarea, a")
    )
      return;
    const target = event.currentTarget;
    if (target.dataset.edge) target.focus({ preventScroll: true });
    if (!storageKey) refreshScope();
    interaction++;
    dragging = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      start: bounds(),
      edge: target.dataset.edge,
      target,
    };
    target.setPointerCapture(event.pointerId);
    panel.classList.add("adjusting");
    event.preventDefault();
  };
  const move = (event) => {
    if (!dragging || event.pointerId !== dragging.id) return;
    const { start, x, y, edge } = dragging;
    preference = edge
      ? resizePanel(start, edge, event.clientX - x, viewport())
      : panelBounds(
          {
            ...start,
            left: start.left + event.clientX - x,
            top: start.top + event.clientY - y,
          },
          viewport(),
        );
    paint();
  };
  for (const target of panel.querySelectorAll(".panel-drag, .panel-resize")) {
    target.addEventListener("pointerdown", begin);
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", finish);
    target.addEventListener("pointercancel", finish);
    target.addEventListener("lostpointercapture", finish);
  }
  panel.querySelectorAll(".panel-resize").forEach((handle) =>
    handle.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      interaction++;
      if (event.key === "Home") preference = null;
      else
        preference = resizePanel(
          bounds(),
          handle.dataset.edge,
          (event.key === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 40 : 16),
          viewport(),
        );
      paint();
      save();
    }),
  );
  panel.querySelector(".panel-reset").addEventListener("click", () => {
    interaction++;
    preference = null;
    paint();
    save();
  });
  addEventListener("resize", paint);
  addEventListener("blur", () => finish());
  paint();
  return { refreshScope };
}
