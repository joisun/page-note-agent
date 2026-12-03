import { createDrauu } from 'drauu';
import { drawingIcons } from './drawing-icons.js';
import { createNoteId } from './note-id.js';
import { captureBounds, resizeCaptureRegion, AUTO_CAPTURE_PADDING } from './capture-bounds.js';
import { annotationNodes, hitAnnotation, translationWithinImage } from './annotation-selection.js';
const icon = name => drawingIcons[name];
const SVG_NS = 'http://www.w3.org/2000/svg';
const css = `
.pna-image-dialog { --image-accent:var(--accent,#67d9ff); --image-ink:#0c1013; position:fixed;inset:0;box-sizing:border-box;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:transparent;color:#eff1f4;pointer-events:auto;font:13px/1.5 system-ui,sans-serif; }
.pna-image-dialog::backdrop {background:transparent}
.pna-image-header {position:absolute;inset:0 0 auto;display:flex;align-items:center;justify-content:space-between;padding:16px 22px;z-index:2;background:none;pointer-events:none}
.pna-image-title {display:flex;align-items:center;gap:10px;font-weight:600;background:#1e2228ed;border:1px solid #383d45;border-radius:9px;padding:8px 10px}.pna-image-title small {color:#868d98;font-weight:400;margin-left:4px}
.pna-image-dialog button,.pna-image-dialog select {font:inherit}.pna-image-dialog button {display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:none;width:34px;height:34px;padding:0;border:1px solid transparent;border-radius:7px;background:transparent;color:#aeb5bf;cursor:pointer;pointer-events:auto;transition:background .12s,color .12s;}
.pna-image-dialog button:hover {background:#30353e;color:#fff}.pna-image-dialog button:focus-visible,.pna-image-dialog select:focus-visible {outline:2px solid var(--image-accent);outline-offset:2px}.pna-image-dialog button[aria-pressed=true] {background:var(--image-accent);color:var(--image-ink)}
.pna-image-dialog button:disabled {opacity:.25;cursor:default}.pna-image-dialog .pna-complete {width:auto;padding:0 12px;background:var(--image-accent);color:var(--image-ink);font-weight:600}.pna-image-dialog .pna-complete:hover {background:var(--image-accent);filter:brightness(1.08)}
.pna-image-viewport {position:absolute;inset:65px 24px 110px;display:flex;align-items:center;justify-content:center;overflow:auto}
.pna-image-stage {position:relative;flex:none;line-height:0;box-shadow:0 4px 40px #0006;touch-action:none;user-select:none}
.pna-image-stage>img {display:block;width:100%;height:100%;max-width:none;pointer-events:none}.pna-image-stage>svg {position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair}
.pna-image-toolbar {position:absolute;bottom:28px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:4px;width:max-content;max-width:calc(100vw - 32px);flex-wrap:wrap;justify-content:center;padding:7px;border:1px solid #383d45;border-radius:12px;background:#1e2228f5;box-shadow:0 8px 40px #0006;backdrop-filter:blur(16px);z-index:3}
.pna-image-toolbar [data-grip] {cursor:grab;touch-action:none;color:#636b77;width:22px}.pna-image-divider {width:1px;height:22px;background:#383d45;margin:0 5px}.pna-image-tools {display:flex;gap:3px;align-items:center}
.pna-image-tools button{position:relative}.pna-image-tools sub{position:absolute;right:3px;bottom:2px;font:9px/1 system-ui;opacity:.7;pointer-events:none}
.pna-image-dialog select {height:30px;min-width:52px;border:0;border-radius:5px;padding:0 5px;color:#d2d7de;background:#292e36;cursor:pointer}
.pna-image-dialog .pna-color {width:24px;height:24px;border-radius:50%;padding:3px}.pna-color i {width:14px;height:14px;border-radius:50%;background:var(--swatch)}.pna-image-dialog .pna-color[aria-pressed=true] {background:transparent;outline:1px solid var(--swatch);color:inherit}
.pna-image-hint {position:absolute;bottom:5px;left:0;right:0;text-align:center;color:#737c89;font-size:11px;pointer-events:none}.pna-text-input {position:absolute;box-sizing:border-box;min-width:100px;max-width:80%;min-height:38px;padding:4px 6px;line-height:1.35;resize:both;outline:1px solid var(--image-accent);border:0;border-radius:3px;background:#171b22e6;color:var(--image-accent);z-index:1;user-select:text}
.pna-crop-box {position:absolute;border:1px solid var(--image-accent);box-shadow:0 0 0 9999px #0009;pointer-events:none;display:none}.pna-crop-box span {position:absolute;top:-27px;left:0;background:#1d222a;color:#fff;padding:2px 6px;border-radius:4px;font:12px/20px system-ui;white-space:nowrap}.pna-image-error {color:#ff91a3}
.pna-frozen,.pna-frozen::backdrop {background:transparent}.pna-frozen .pna-image-viewport {inset:0;overflow:hidden}.pna-frozen .pna-image-stage{box-shadow:none}.pna-frozen .pna-image-header {background:none;padding:12px;align-items:flex-start}.pna-frozen .pna-image-title {background:#1e2228ed;border:1px solid #383d45;border-radius:9px;padding:8px 10px}.pna-frozen .pna-image-hint {left:50%;right:auto;transform:translateX(-50%);bottom:4px;white-space:nowrap;background:#1e2228ed;border-radius:5px;padding:2px 8px;color:#c2c9d3}
.pna-region-modes {display:flex;gap:2px;padding:4px;border:1px solid #383d45;border-radius:9px;background:#1e2228ed;pointer-events:auto;margin-left:auto;margin-right:8px}.pna-region-modes button {width:auto;padding:0 9px;font-size:12px;height:30px}.pna-image-header>button{width:40px;height:40px;border-radius:9px;background:#1e2228ed;border:1px solid #383d45}.pna-image-header>button svg{width:16px;height:16px}
.pna-object-selection{position:absolute;display:none;box-sizing:border-box;border:1px solid var(--image-accent);outline:2px solid #10151c80;pointer-events:none;border-radius:2px}.pna-region-guide{position:absolute;border:1px dashed var(--image-accent);pointer-events:none;box-sizing:border-box;display:none}.pna-region-guide>span {position:absolute;bottom:calc(100% + 5px);left:0;white-space:nowrap;padding:2px 6px;border-radius:4px;background:#1e2228ed;color:#dbe3ec;font:11px/18px system-ui}.pna-region-guide[data-selecting=true],.pna-region-guide[data-adjusted=true]{border-style:solid}
.pna-region-guide .pna-region-handle{position:absolute;pointer-events:auto;touch-action:none;box-sizing:border-box;outline:none}
.pna-region-handle:focus-visible{outline:2px solid #fff;outline-offset:2px}
.pna-region-handle[data-edge=n],.pna-region-handle[data-edge=s]{left:6px;right:6px;height:12px;cursor:ns-resize}
.pna-region-handle[data-edge=n]{top:-6px}.pna-region-handle[data-edge=s]{bottom:-6px}
.pna-region-handle[data-edge=w],.pna-region-handle[data-edge=e]{top:6px;bottom:6px;width:12px;cursor:ew-resize}
.pna-region-handle[data-edge=w]{left:-6px}.pna-region-handle[data-edge=e]{right:-6px}
.pna-region-handle[data-edge=n]::after,.pna-region-handle[data-edge=s]::after{content:'';position:absolute;width:18px;height:4px;border-radius:3px;background:var(--image-accent);left:50%;top:4px;transform:translateX(-50%)}
.pna-region-handle[data-edge=w]::after,.pna-region-handle[data-edge=e]::after{content:'';position:absolute;width:4px;height:18px;border-radius:3px;background:var(--image-accent);top:50%;left:4px;transform:translateY(-50%)}
.pna-region-handle[data-edge=nw],.pna-region-handle[data-edge=ne],.pna-region-handle[data-edge=sw],.pna-region-handle[data-edge=se]{width:10px;height:10px;border:1px solid #10151c;border-radius:3px;background:var(--image-accent);z-index:1}
.pna-region-handle[data-edge=nw]{top:-5px;left:-5px;cursor:nwse-resize}.pna-region-handle[data-edge=ne]{top:-5px;right:-5px;cursor:nesw-resize}
.pna-region-handle[data-edge=sw]{bottom:-5px;left:-5px;cursor:nesw-resize}.pna-region-handle[data-edge=se]{bottom:-5px;right:-5px;cursor:nwse-resize}
@media(max-width:700px){.pna-frozen .pna-image-title{display:none}.pna-frozen .pna-image-viewport{inset:0}}
@media(max-width:700px){.pna-image-viewport{inset:60px 12px 150px}.pna-image-toolbar{bottom:28px;width:max-content}.pna-image-title small{display:none}}
@media(prefers-reduced-motion:reduce){.pna-image-dialog button{transition:none}}
`;
function shell(shadow, title, detail) {
  const dialog = document.createElement('dialog'); dialog.className = 'pna-image-dialog'; dialog.setAttribute('aria-label', title);
  const style = document.createElement('style'); style.textContent = css; dialog.append(style);
  const header = document.createElement('header'); header.className = 'pna-image-header';
  const label = document.createElement('div'); label.className = 'pna-image-title'; label.innerHTML = icon('image'); label.append(document.createTextNode(title));
  const size = document.createElement('small'); size.textContent = detail; label.append(size);
  header.append(label); dialog.append(header);
  const viewport = document.createElement('div'); viewport.className = 'pna-image-viewport'; dialog.append(viewport);
  const toolbar = document.createElement('div'); toolbar.className = 'pna-image-toolbar'; toolbar.setAttribute('role', 'toolbar'); toolbar.setAttribute('aria-label', title + '工具'); dialog.append(toolbar);
  const hint = document.createElement('div'); hint.className = 'pna-image-hint'; dialog.append(hint);
  shadow.append(dialog); dialog.showModal();
  return { dialog, header, viewport, toolbar, hint };
}
function button(parent, name, label, action) {
  const node = document.createElement('button'); node.type = 'button'; node.title = label; node.setAttribute('aria-label', label); node.innerHTML = icon(name); node.onclick = action; parent.append(node); return node;
}
function divider(parent) { const node = document.createElement('span'); node.className = 'pna-image-divider'; node.setAttribute('aria-hidden', 'true'); parent.append(node); }
function stageFor(viewport, bitmap, frozen = false) {
  const stage = document.createElement('div'); stage.className = 'pna-image-stage';
  function fit() {
    const area = viewport.getBoundingClientRect();
    const scale = Math.min(frozen ? Infinity : 1, area.width / bitmap.width, area.height / bitmap.height);
    stage.style.width = bitmap.width * scale + 'px'; stage.style.height = bitmap.height * scale + 'px';
  }
  viewport.append(stage); fit();
  const observer = new ResizeObserver(fit); observer.observe(viewport); stage.dispose = () => observer.disconnect();
  return stage;
}
async function bitmapOf(image) { return createImageBitmap(await (await fetch('data:image/png;base64,' + image.base64)).blob()); }

async function edit(image, shadow, { frozen = false } = {}) {
  const original = image.originalBase64 || image.base64;
  const bitmap = await bitmapOf({ base64: original });
  const { dialog, header, viewport, toolbar, hint } = shell(shadow, '图片标注', `${bitmap.width} × ${bitmap.height}`);
  if (frozen) dialog.classList.add('pna-frozen');
  const stage = stageFor(viewport, bitmap, frozen), preview = document.createElement('img'); preview.src = 'data:image/png;base64,' + original; stage.append(preview);
  const svg = document.createElementNS(SVG_NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${bitmap.width} ${bitmap.height}`); svg.setAttribute('width', bitmap.width); svg.setAttribute('height', bitmap.height); stage.append(svg);
  let captureMode = frozen ? 'auto' : 'full', manualRegion = null, regionOrigin = null, selectingRegion = false, adjustedRegion = null, regionResize = null;
  const regionModes = document.createElement('div'); regionModes.className = 'pna-region-modes'; regionModes.setAttribute('role', 'group'); regionModes.setAttribute('aria-label', '截图范围'); header.append(regionModes);
  const regionButtons = new Map();
  for (const [key, name, label] of [['auto', 'capture', '自动区域'], ['manual', 'crop', '框选'], ['full', 'full', '全屏']]) {
    const node = button(regionModes, name, label, () => { stopKeyboardDrawing(); commitText(); captureMode = key; if (key === 'auto') adjustedRegion = null; selectingRegion = key === 'manual'; svg.style.cursor = selectingRegion ? 'crosshair' : (mode === 'text' ? 'text' : 'crosshair'); regionOrigin = null; updateGuide(); refresh(); });
    node.append(document.createTextNode(label)); regionButtons.set(key, node);
  }
  const guide = document.createElement('div'); guide.className = 'pna-region-guide'; const guideSize = document.createElement('span'); guide.append(guideSize); stage.append(guide);
  const draw = createDrauu({ el: svg, brush: { mode: 'rectangle', color: '#ff537a', size: 3 * bitmap.width / svg.getBoundingClientRect().width } });
  if (image.drawing) draw.load(image.drawingWidth === bitmap.width ? image.drawing : `<g transform="scale(${bitmap.width / image.drawingWidth})">${image.drawing}</g>`);
  let selectedAnnotation = null, objectDrag = null;
  const objectOutline = document.createElement('div'); objectOutline.className = 'pna-object-selection'; objectOutline.setAttribute('aria-hidden', 'true'); stage.append(objectOutline);
  let mode = 'rectangle', color = '#ff537a', size = 3, textInput, saving = false;
  let history = [draw.dump()], historyIndex = 0;
  let pencilHeld = false, keyboardStroke = null, hoverPoint = null;
  const keyboardEvents = new AbortController();
  const tools = new Map(), colors = new Map();
  const grip = button(toolbar, 'grip', '拖动工具栏', () => {}); grip.dataset.grip = '';
  let dragOrigin;
  grip.onpointerdown = e => { const r = toolbar.getBoundingClientRect(); dragOrigin = { x: e.clientX - r.left, y: e.clientY - r.top }; grip.setPointerCapture(e.pointerId); };
  grip.onpointermove = e => { if (!dragOrigin) return; Object.assign(toolbar.style, { transform: 'none', bottom: 'auto', left: Math.max(8, Math.min(innerWidth - toolbar.offsetWidth - 8, e.clientX - dragOrigin.x)) + 'px', top: Math.max(8, Math.min(innerHeight - toolbar.offsetHeight - 8, e.clientY - dragOrigin.y)) + 'px' }); };
  grip.onpointerup = grip.onpointercancel = () => { dragOrigin = null; };
  const group = document.createElement('div'); group.className = 'pna-image-tools'; group.setAttribute('role', 'group'); group.setAttribute('aria-label', '标注工具'); toolbar.append(group);
  const modes = [['select', '选择 / 移动', null], ['pencil', '画笔', 'stylus'], ['arrow', '箭头', 'line'], ['rectangle', '矩形', 'rectangle'], ['ellipse', '椭圆', 'ellipse'], ['text', '文字', null], ['erase', '橡皮擦', 'eraseLine']];
  for (const [index, [key, label, drawingMode]] of modes.entries()) {
    const shortcut = String(index + 1);
    const node = button(group, key, label, () => { stopKeyboardDrawing(); commitText(); clearSelection(); selectingRegion = false; mode = key; draw.mode = drawingMode || 'stylus'; draw.brush.arrowEnd = key === 'arrow'; svg.style.cursor = key === 'text' ? 'text' : key === 'select' ? 'default' : 'crosshair'; refresh(); updateGuide(); });
    node.title = `${label} (${shortcut})`; node.setAttribute('aria-keyshortcuts', shortcut);
    const hint = document.createElement('sub'); hint.textContent = shortcut; hint.setAttribute('aria-hidden', 'true'); node.append(hint);
    tools.set(key, node);
  }
  function strokeEvent(type, point) {
    svg.dispatchEvent(new PointerEvent(type, { ...point, bubbles: true, composed: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, pressure: type === 'pointerup' ? 0 : .5, isPrimary: true }));
  }
  function finishKeyboardStroke() {
    if (!keyboardStroke) return;
    const last = keyboardStroke; keyboardStroke = null;
    strokeEvent('pointerup', last);
  }
  function stopKeyboardDrawing() { pencilHeld = false; finishKeyboardStroke(); }
  svg.addEventListener('pointermove', e => {
    if (!e.isTrusted || e.pointerType !== 'mouse') return;
    const previous = hoverPoint;
    hoverPoint = { clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: e.pointerType };
    if (!pencilHeld || mode !== 'pencil' || selectingRegion || saving || e.buttons) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!keyboardStroke) {
      keyboardStroke = previous || hoverPoint;
      strokeEvent('pointerdown', keyboardStroke);
    }
    keyboardStroke = hoverPoint; strokeEvent('pointermove', keyboardStroke);
  }, true);
  svg.addEventListener('pointerdown', e => { if (e.isTrusted) finishKeyboardStroke(); }, true);
  svg.addEventListener('pointerleave', () => { finishKeyboardStroke(); hoverPoint = null; });
  window.addEventListener('keydown', e => {
    const target = shadow.activeElement || e.target;
    if (!dialog.open || saving || regionResize || textInput || e.isComposing || target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable=false])') || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const index = ['1', '2', '3', '4', '5', '6', '7'].indexOf(e.key);
    if (index < 0) return;
    e.preventDefault(); e.stopPropagation();
    if (e.repeat || (draw.drawing && !keyboardStroke)) return;
    tools.get(modes[index][0]).click();
    pencilHeld = e.key === '2';
  }, { capture: true, signal: keyboardEvents.signal });
  window.addEventListener('keyup', e => {
    if (!pencilHeld || !['2', 'Digit2', 'Numpad2'].some(key => key === e.key || key === e.code)) return;
    e.preventDefault(); e.stopPropagation(); stopKeyboardDrawing();
  }, { capture: true, signal: keyboardEvents.signal });
  window.addEventListener('blur', stopKeyboardDrawing, { signal: keyboardEvents.signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopKeyboardDrawing(); }, { signal: keyboardEvents.signal });
  divider(toolbar);
  for (const value of ['#ff537a', '#ffcc45', '#5ef0bc', '#67d9ff', '#ffffff']) {
    const node = document.createElement('button'); node.type = 'button'; node.className = 'pna-color'; node.style.setProperty('--swatch', value); node.title = `颜色 ${value}`; node.setAttribute('aria-label', node.title); const dot = document.createElement('i'); node.append(dot); toolbar.append(node); colors.set(value, node);
    node.onclick = () => { color = value; draw.brush.color = value; if (textInput) textInput.style.color = value; refresh(); };
  }
  const width = document.createElement('select'); width.setAttribute('aria-label', '笔画粗细');
  for (const [value, label] of [[2, '细'], [3, '中'], [6, '粗']]) { const option = document.createElement('option'); option.value = value; option.textContent = label; width.append(option); } width.value = '3'; width.onchange = () => { size = Number(width.value); draw.brush.size = size; }; toolbar.append(width);
  divider(toolbar);
  const undo = button(toolbar, 'undo', '撤销', () => restore(-1));
  const redo = button(toolbar, 'redo', '重做', () => restore(1));
  const clear = button(toolbar, 'clear', '清空标注', () => { stopKeyboardDrawing(); commitText(); clearSelection(); draw.clear(); record(); });
  divider(toolbar);
  function refresh() {
    hint.classList.remove('pna-image-error');
    for (const [key, node] of tools) node.setAttribute('aria-pressed', String(mode === key));
    for (const [value, node] of colors) node.setAttribute('aria-pressed', String(color === value));
    undo.disabled = historyIndex === 0; redo.disabled = historyIndex === history.length - 1; clear.disabled = !draw.dump();
    for (const [key, node] of regionButtons) node.setAttribute('aria-pressed', String(captureMode === key));
    if (captureMode === 'auto' && adjustedRegion) { hint.textContent = '拖动边缘调整范围 · 点击自动区域重新计算'; return; }
    if (selectingRegion) { hint.textContent = '拖动框选截图范围 · Esc 取消框选'; return; }
    if (mode === 'select') { hint.textContent = '拖动调整位置 · 双击文字编辑 · 方向键微调 · Delete 删除'; return; }
    if (mode === 'pencil') { hint.textContent = '按住 2 移动指针绘制 · 松开停止 · 也可按压拖动'; return; }
    hint.textContent = mode === 'text' ? '点击图片输入文字 · ⌘/Ctrl+Enter 确认 · 点击已有文字编辑' : '拖动工具栏调整位置 · ⌘/Ctrl+Z 撤销';
  }
  function record() { const current = draw.dump(); if (current === history[historyIndex]) return; history = [...history.slice(0, historyIndex + 1), current]; historyIndex++; refresh(); updateGuide(); }
  function restore(delta) { stopKeyboardDrawing(); commitText(); const next = historyIndex + delta; if (next < 0 || next >= history.length) return; historyIndex = next; clearSelection(); draw.load(history[next]); refresh(); updateGuide(); }
  function outputRegion() {
    if (captureMode === 'full') return { x: 0, y: 0, width: bitmap.width, height: bitmap.height };
    if (captureMode === 'manual') return manualRegion?.width >= 4 && manualRegion?.height >= 4 ? manualRegion : null;
    if (adjustedRegion) return adjustedRegion;
    if (!annotationNodes(svg).length) return null;
    const padding = AUTO_CAPTURE_PADDING * bitmap.width / svg.getBoundingClientRect().width;
    return captureBounds(svg.getBBox(), bitmap, padding);
  }
  function updateGuide() {
    paintObjectSelection();
    const region = outputRegion();
    if (!region || captureMode === 'full') { guide.style.display = 'none'; return; }
    for (const handle of guide.querySelectorAll('.pna-region-handle')) handle.style.display = captureMode === 'auto' ? '' : 'none';
    const scale = svg.getBoundingClientRect().width / bitmap.width;
    Object.assign(guide.style, { display: 'block', left: region.x * scale + 'px', top: region.y * scale + 'px', width: region.width * scale + 'px', height: region.height * scale + 'px' });
    guide.dataset.selecting = String(selectingRegion);
    guide.dataset.adjusted = String(!!adjustedRegion && captureMode === 'auto');
    guide.title = '拖动边缘调整截图范围';
    const regionLabel = captureMode === 'auto' ? '自动区域' : '框选';
    guideSize.textContent = `${guide.dataset.adjusted === 'true' ? '已调整区域' : regionLabel} · ${region.width} × ${region.height}`;
  }
  function finishRegionResize(cancel = false) {
    if (!regionResize) return;
    const drag = regionResize; regionResize = null;
    if (cancel) adjustedRegion = drag.previous;
    if (drag.handle.hasPointerCapture(drag.id)) drag.handle.releasePointerCapture(drag.id);
    updateGuide(); refresh();
  }
  const regionEdges = { n: '上边缘', s: '下边缘', w: '左边缘', e: '右边缘', nw: '左上角', ne: '右上角', sw: '左下角', se: '右下角' };
  for (const [edge, label] of Object.entries(regionEdges)) {
    const handle = document.createElement('div'); handle.className = 'pna-region-handle'; handle.dataset.edge = edge;
    handle.tabIndex = 0; handle.setAttribute('role', 'button'); handle.setAttribute('aria-label', '调整截图' + label); handle.title = '拖动调整' + label;
    guide.append(handle);
    handle.addEventListener('pointerdown', event => {
      if (event.button !== 0 || captureMode !== 'auto' || regionResize || saving) return;
      event.preventDefault(); event.stopPropagation(); stopKeyboardDrawing(); commitText(); clearSelection();
      const region = outputRegion(); if (!region) return;
      regionResize = { id: event.pointerId, handle, edge, origin: regionPoint(event), region, previous: adjustedRegion };
      handle.focus({ preventScroll: true }); handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', event => {
      if (!regionResize || regionResize.id !== event.pointerId) return;
      event.preventDefault(); event.stopPropagation(); const point = regionPoint(event), drag = regionResize;
      adjustedRegion = resizeCaptureRegion(drag.region, drag.edge, point.x - drag.origin.x, point.y - drag.origin.y, bitmap);
      updateGuide();
    });
    handle.addEventListener('pointerup', event => { if (regionResize?.id === event.pointerId) { event.preventDefault(); event.stopPropagation(); finishRegionResize(); } });
    handle.addEventListener('pointercancel', () => finishRegionResize(true));
    handle.addEventListener('lostpointercapture', () => finishRegionResize(true));
    handle.addEventListener('keydown', event => {
      if (captureMode !== 'auto' || regionResize || saving) return;
      const step = (event.shiftKey ? 10 : 1) * bitmap.width / svg.getBoundingClientRect().width;
      const directions = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (!directions[event.key]) return;
      event.preventDefault(); event.stopPropagation(); const region = outputRegion(); if (!region) return;
      const [dx, dy] = directions[event.key]; adjustedRegion = resizeCaptureRegion(region, edge, dx, dy, bitmap); updateGuide(); refresh();
    });
  }
  window.addEventListener('blur', () => finishRegionResize(true), { signal: keyboardEvents.signal });
  const guideObserver = new ResizeObserver(updateGuide); guideObserver.observe(stage);
  draw.on('changed', updateGuide);
  draw.on('committed', node => { if (node) node.dataset.pnaObject = ''; record(); });
  draw.on('start', () => { draw.brush.size = size * bitmap.width / svg.getBoundingClientRect().width; });
  function commitText(cancel = false) {
    if (!textInput) return;
    const input = textInput; textInput = null;
    const text = input.value.trim();
    if (text && !cancel) {
      const node = input.targetNode || document.createElementNS(SVG_NS, 'text'); node.replaceChildren();
      const fontSize = input.originalFontSize || (size * 4 + 16) * bitmap.width / svg.getBoundingClientRect().width;
      for (const [index, line] of text.split('\n').entries()) { const span = document.createElementNS(SVG_NS, 'tspan'); span.setAttribute('x', input.dataset.x); span.setAttribute('dy', index ? '1.35em' : '0'); span.textContent = line; node.append(span); }
      node.setAttribute('x', input.dataset.x); node.setAttribute('y', Number(input.dataset.y) + fontSize); node.setAttribute('fill', color); node.setAttribute('font-size', fontSize); node.setAttribute('font-family', 'system-ui, sans-serif'); node.dataset.pnaText = ''; node.dataset.pnaObject = '';
      node.style.visibility = "";
      if (!input.targetNode) svg.append(node);
      selectedAnnotation = node; mode = 'select'; svg.style.cursor = 'default'; record(); refresh(); paintObjectSelection();
    }
    if (input.targetNode) input.targetNode.style.visibility = '';
    input.remove();
  }
  function startText(e, existing) {
    e.preventDefault(); e.stopImmediatePropagation(); commitText(); clearSelection();
    const r = svg.getBoundingClientRect(), scale = bitmap.width / r.width;
    const x = existing ? Number(existing.getAttribute('x')) : Math.min(bitmap.width - 24, Math.max(0, (e.clientX - r.left) * scale));
    const y = existing ? Number(existing.getAttribute('y')) - Number(existing.getAttribute('font-size')) : Math.max(0, (e.clientY - r.top) * scale);
    const input = document.createElement('textarea'); input.className = 'pna-text-input'; input.setAttribute('aria-label', '标注文字'); input.placeholder = '输入文字…'; input.dataset.x = x; input.dataset.y = y;
    let displayPoint = { x, y };
    if (existing) {
      const matrix = svg.getScreenCTM().inverse().multiply(existing.getScreenCTM());
      displayPoint = new DOMPoint(x, y).matrixTransform(matrix);
      input.originalFontSize = Number(existing.getAttribute('font-size'));
      color = existing.getAttribute('fill') || color;
    }
    input.style.left = displayPoint.x / scale + 'px'; input.style.top = Math.min(r.height - 40, displayPoint.y / scale) + 'px'; input.style.fontSize = size * 4 + 16 + 'px'; input.style.color = color;
    if (existing) input.style.fontSize = input.originalFontSize * Math.hypot(existing.getScreenCTM().a, existing.getScreenCTM().b) + 'px';
    if (existing) { input.value = [...existing.querySelectorAll('tspan')].map(span => span.textContent).join('\n'); input.targetNode = existing; existing.style.visibility = 'hidden'; }
    stage.append(input); textInput = input;
    input.onblur = () => commitText(); input.onkeydown = event => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); commitText(true); } else if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); commitText(); } };
    input.focus();
  }
  function paintObjectSelection() {
    if (!selectedAnnotation?.isConnected || mode !== 'select') { objectOutline.style.display = 'none'; return; }
    const box = selectedAnnotation.getBoundingClientRect(), frame = stage.getBoundingClientRect();
    Object.assign(objectOutline.style, { display: 'block', left: box.left - frame.left - 4 + 'px', top: box.top - frame.top - 4 + 'px', width: box.width + 8 + 'px', height: box.height + 8 + 'px' });
  }
  function clearSelection() { selectedAnnotation = null; objectDrag = null; objectOutline.style.display = 'none'; }
  function finishObjectMove(cancel = false) {
    if (!objectDrag) return;
    const drag = objectDrag; objectDrag = null;
    if (cancel) {
      if (drag.transform === null) drag.node.removeAttribute('transform');
      else drag.node.setAttribute('transform', drag.transform);
    } else record();
    updateGuide();
  }
  function moveObject(node, dx, dy, transform = node.getAttribute('transform')) {
    const matrix = node.parentElement.getScreenCTM().inverse();
    const origin = new DOMPoint(0, 0).matrixTransform(matrix), end = new DOMPoint(dx, dy).matrixTransform(matrix);
    node.setAttribute('transform', `translate(${end.x - origin.x} ${end.y - origin.y}) ${transform || ''}`.trim());
    updateGuide();
  }
  svg.addEventListener('pointerdown', e => {
    if (mode !== 'select' || selectingRegion || e.button !== 0) return;
    e.preventDefault(); e.stopImmediatePropagation(); commitText();
    selectedAnnotation = hitAnnotation(svg, e); paintObjectSelection();
    if (!selectedAnnotation) return;
    objectDrag = { node: selectedAnnotation, x: e.clientX, y: e.clientY, box: selectedAnnotation.getBoundingClientRect(), transform: selectedAnnotation.getAttribute('transform') };
    svg.setPointerCapture(e.pointerId);
  }, true);
  svg.addEventListener('pointermove', e => {
    if (!objectDrag) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const delta = translationWithinImage(objectDrag.box, svg.getBoundingClientRect(), e.clientX - objectDrag.x, e.clientY - objectDrag.y);
    if (!delta.x && !delta.y && objectDrag.node.getAttribute('transform') === objectDrag.transform) return;
    moveObject(objectDrag.node, delta.x, delta.y, objectDrag.transform);
  }, true);
  svg.addEventListener('pointerup', e => { if (!objectDrag) return; e.preventDefault(); e.stopImmediatePropagation(); finishObjectMove(); }, true);
  svg.addEventListener('pointercancel', () => finishObjectMove(true));
  svg.addEventListener('dblclick', e => { if (mode === 'select') { const node = hitAnnotation(svg, e), text = node?.matches('text[data-pna-text]') ? node : null; if (text) startText(e, text); } });
  dialog.addEventListener('keydown', e => {
    if (textInput || e.target.closest?.('input,textarea,select') || mode !== 'select' || !selectedAnnotation) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finishObjectMove(true); clearSelection(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); selectedAnnotation.remove(); clearSelection(); record(); return; }
    const step = e.shiftKey ? 10 : 1, directions = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!directions[e.key]) return;
    e.preventDefault(); e.stopPropagation();
    const [dx, dy] = directions[e.key], delta = translationWithinImage(selectedAnnotation.getBoundingClientRect(), svg.getBoundingClientRect(), dx, dy);
    if (delta.x || delta.y) { moveObject(selectedAnnotation, delta.x, delta.y); record(); }
  });
  function regionPoint(e) {
    const rect = svg.getBoundingClientRect(), scale = bitmap.width / rect.width;
    return { x: Math.max(0, Math.min(bitmap.width, (e.clientX - rect.left) * scale)), y: Math.max(0, Math.min(bitmap.height, (e.clientY - rect.top) * scale)) };
  }
  svg.addEventListener('pointerdown', e => {
    if (!selectingRegion || e.button !== 0) return;
    e.preventDefault(); e.stopImmediatePropagation(); regionOrigin = regionPoint(e); svg.setPointerCapture(e.pointerId);
  }, true);
  svg.addEventListener('pointermove', e => {
    if (!regionOrigin) return;
    e.preventDefault(); e.stopImmediatePropagation(); const end = regionPoint(e);
    manualRegion = captureBounds({ x: Math.min(regionOrigin.x, end.x), y: Math.min(regionOrigin.y, end.y), width: Math.abs(end.x - regionOrigin.x), height: Math.abs(end.y - regionOrigin.y) }, bitmap, 0); updateGuide();
  }, true);
  svg.addEventListener('pointerup', e => {
    if (!regionOrigin) return;
    e.preventDefault(); e.stopImmediatePropagation(); regionOrigin = null;
    if (manualRegion && manualRegion.width >= 4 && manualRegion.height >= 4) selectingRegion = false;
    updateGuide(); refresh();
  }, true);
  svg.addEventListener('pointercancel', () => { regionOrigin = null; });
  svg.addEventListener('pointerdown', e => { if (selectingRegion || mode === 'select') return; if (mode === 'text') startText(e, e.target.closest('text[data-pna-text]')); else if (mode === 'erase') { const text = e.target.closest('text[data-pna-text]'); if (text) { e.preventDefault(); e.stopImmediatePropagation(); text.remove(); record(); } } }, true);
  dialog.addEventListener('keydown', e => { if (textInput) return; if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); restore(e.shiftKey ? 1 : -1); } });
  return new Promise(resolve => {
    function close(result) { if (saving) return; stopKeyboardDrawing(); finishRegionResize(true); keyboardEvents.abort(); commitText(true); draw.unmount(); guideObserver.disconnect(); stage.dispose(); bitmap.close(); dialog.close(); dialog.remove(); resolve(result); }
    button(header, 'cancel', '取消标注', () => close(frozen ? null : image));
    dialog.addEventListener('cancel', e => { e.preventDefault(); if (regionResize) finishRegionResize(true); else if (textInput) commitText(true); else if (selectedAnnotation) { finishObjectMove(true); clearSelection(); } else if (selectingRegion) { selectingRegion = false; regionOrigin = null; refresh(); } else close(frozen ? null : image); });
    const done = button(toolbar, 'done', '完成标注', async () => {
      if (saving) return; stopKeyboardDrawing(); commitText(); finishRegionResize();
      const region = outputRegion();
      if (!region) { hint.textContent = captureMode === 'auto' ? '请先标注，或选择框选 / 全屏模式' : '请先拖动框选截图范围'; hint.classList.add('pna-image-error'); return; }
      saving = true; done.disabled = true;
      const drawing = draw.dump();
      const serialized = `<svg xmlns="${SVG_NS}" width="${bitmap.width}" height="${bitmap.height}" viewBox="0 0 ${bitmap.width} ${bitmap.height}">${drawing}</svg>`;
      const url = URL.createObjectURL(new Blob([serialized], { type: 'image/svg+xml' }));
      try {
        const overlay = new Image(); overlay.src = url; await overlay.decode();
        const canvas = document.createElement('canvas'); canvas.width = region.width; canvas.height = region.height;
        const raw = document.createElement('canvas'); raw.width = region.width; raw.height = region.height;
        raw.getContext('2d').drawImage(bitmap, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
        const ctx = canvas.getContext('2d'); ctx.drawImage(raw, 0, 0); ctx.drawImage(overlay, region.x, region.y, region.width, region.height, 0, 0, region.width, region.height);
        const translatedDrawing = region.x || region.y ? `<g transform="translate(${-region.x} ${-region.y})">${drawing}</g>` : drawing;
        saving = false; close({ ...image, width: region.width, height: region.height, captureMode, originalBase64: raw.toDataURL('image/png').split(',')[1], drawing: translatedDrawing, drawingWidth: region.width, base64: canvas.toDataURL('image/png').split(',')[1] });
      } catch (error) { hint.textContent = '图片合成失败，请重试：' + error.message; hint.classList.add('pna-image-error'); saving = false; done.disabled = false; }
      finally { URL.revokeObjectURL(url); }
    });
    done.className = 'pna-complete'; done.append(document.createTextNode('完成'));
    refresh(); updateGuide();
  });
}
globalThis.PNADrawing = { edit, icon, newId: createNoteId };
