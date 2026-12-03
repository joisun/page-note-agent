// Coordinates and padding are in source-image pixels; clamp after expanding the bounds.
export const AUTO_CAPTURE_PADDING = 32;
export function captureBounds(bounds, image, padding = AUTO_CAPTURE_PADDING) {
  if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return null;
  const left = Math.max(0, Math.min(image.width, Math.floor(bounds.x - padding)));
  const top = Math.max(0, Math.min(image.height, Math.floor(bounds.y - padding)));
  const right = Math.max(0, Math.min(image.width, Math.ceil(bounds.x + bounds.width + padding)));
  const bottom = Math.max(0, Math.min(image.height, Math.ceil(bounds.y + bounds.height + padding)));
  if (right <= left || bottom <= top) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Resize in source pixels, preserving the opposite edges and preventing inverted rectangles.
export function resizeCaptureRegion(region, edge, dx, dy, image, minimum = 4) {
  let left = region.x, top = region.y, right = region.x + region.width, bottom = region.y + region.height;
  const minWidth = Math.min(minimum, image.width), minHeight = Math.min(minimum, image.height);
  if (edge.includes('w')) left = Math.max(0, Math.min(right - minWidth, Math.round(left + dx)));
  if (edge.includes('e')) right = Math.min(image.width, Math.max(left + minWidth, Math.round(right + dx)));
  if (edge.includes('n')) top = Math.max(0, Math.min(bottom - minHeight, Math.round(top + dy)));
  if (edge.includes('s')) bottom = Math.min(image.height, Math.max(top + minHeight, Math.round(bottom + dy)));
  return { x: left, y: top, width: right - left, height: bottom - top };
}
