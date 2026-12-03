const SHAPES = 'path,line,rect,ellipse,circle,polyline,polygon,text';

export function annotationNodes(svg) {
  function visit(node) {
    if (node.matches('defs,marker,clipPath,mask,pattern')) return [];
    if (node.hasAttribute('data-pna-object')) return [node];
    if (node.matches('g')) {
      // Older Drauu arrows group the line and marker definitions together.
      if (node.querySelector(':scope > defs') && node.querySelector(':scope > [marker-end]')) return [node];
      return Array.from(node.children).flatMap(visit);
    }
    return node.matches(SHAPES) ? [node] : [];
  }
  return Array.from(svg.children).flatMap(visit);
}

export function hitAnnotation(svg, event) {
  const nodes = annotationNodes(svg).reverse();
  const painted = nodes.find(node => node === event.target || node.contains(event.target));
  if (painted) return painted;
  return nodes.find(node => {
    const box = node.getBoundingClientRect(), padding = 6;
    return event.clientX >= box.left - padding && event.clientX <= box.right + padding && event.clientY >= box.top - padding && event.clientY <= box.bottom + padding;
  }) || null;
}

export function translationWithinImage(box, image, dx, dy) {
  const clamp = (value, min, max) => min <= max ? Math.max(min, Math.min(max, value)) : value;
  return { x: clamp(dx, image.left - box.left, image.right - box.right), y: clamp(dy, image.top - box.top, image.bottom - box.bottom) };
}
