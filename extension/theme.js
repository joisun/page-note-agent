(() => {
  if (globalThis.pageNoteTheme) return;
  const DEFAULT_ACCENT = '#67d9ff';
  const PRESETS = [
    { name: '荧光蓝', color: DEFAULT_ACCENT }, { name: '荧光青', color: '#64ffd5' },
    { name: '荧光绿', color: '#c6f432' }, { name: '荧光黄', color: '#ffe85c' },
    { name: '荧光粉', color: '#ff72cf' }, { name: '荧光紫', color: '#c68cff' },
  ];
  const PIN_PATH = 'M16 2C8.8 2 4 7.2 4 13.4C4 21 16 31 16 31S28 21 28 13.4C28 7.2 23.2 2 16 2Z';
  const isColor = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const rgb = (color) => color.slice(1).match(/../g).map((value) => parseInt(value, 16));
  function hue(color) {
    const [r, g, b] = rgb(color), max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    if (!delta) return null;
    let value = (r - g) / delta + 4;
    if (max === r) value = (g - b) / delta;
    else if (max === g) value = (b - r) / delta + 2;
    return (value * 60 + 360) % 360;
  }
  function normalize(value) {
    if (!isColor(value)) return DEFAULT_ACCENT;
    const color = value.toLowerCase();
    if (PRESETS.some((preset) => preset.color === color)) return color;
    // Existing 0.7.0 custom colors keep their hue while joining the fluorescent palette.
    const originalHue = hue(color);
    if (originalHue === null) return DEFAULT_ACCENT;
    const distance = (preset) => { const delta = Math.abs(originalHue - hue(preset.color)); return Math.min(delta, 360 - delta); };
    return PRESETS.reduce((closest, preset) => distance(preset) < distance(closest) ? preset : closest).color;
  }
  const luminance = (color) => rgb(color).map((value) => { const channel = value / 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
  function palette(value) {
    const accent = normalize(value);
    const ink = contrast(accent, '#000000') >= contrast(accent, '#ffffff') ? '#000000' : '#ffffff';
    return { accent, ink, text: accent };
  }

  function marker(fill, center) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="${PIN_PATH}" fill="${fill}"/><circle cx="16" cy="13" r="4.5" fill="${center}"/></svg>`;
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }
  function cursor(value) {
    const colors = palette(value);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><path d="M5.5 3.2V21.5L10.2 16.8L13.4 23.6L16.6 22.1L13.4 15.6H20Z" fill="white" stroke="#17191d" stroke-width="1.5"/><circle cx="22" cy="8" r="6" fill="${colors.accent}" stroke="white" stroke-width="1.5"/><path d="M19 8h6M22 5v6" stroke="${colors.ink}" stroke-width="1.5"/></svg>`;
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '") 5 3, crosshair';
  }
  function apply(root, value) {
    const colors = palette(value);
    for (const [key, color] of Object.entries({ '--accent': colors.accent, '--accent-hi': colors.text, '--accent-ink': colors.ink, '--agent': colors.accent, '--mark-src': marker(colors.accent, colors.ink), '--mark-armed': marker(colors.ink, colors.accent) })) root.style.setProperty(key, color);
    return colors;
  }
  async function watch(root, onChange = () => {}, api = globalThis.browser ?? globalThis.chrome) {
    const update = (value) => onChange(apply(root, value));
    update(DEFAULT_ACCENT);
    let changed = false;
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync' || !Object.hasOwn(changes, 'accentColor')) return;
      changed = true; update(changes.accentColor.newValue);
    });
    try { const saved = await api.storage.sync.get({ accentColor: DEFAULT_ACCENT }); if (!changed) update(saved.accentColor); } catch {}
  }
  globalThis.pageNoteTheme = { DEFAULT_ACCENT, PRESETS, PIN_PATH, normalize, palette, cursor, apply, watch };
})();
