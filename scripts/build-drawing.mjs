import { build } from 'vite';
import { writeFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MousePointer2, Pencil, ArrowUpRight, Square, Circle, Type, Eraser, Undo2, Redo2, Trash2, X, Check, GripVertical, ImagePlus, Scan, Link, Unlink, Copy, Send, FileCheck, Mic, Maximize, Scissors } from 'lucide-react';

const icons = { select: MousePointer2, pencil: Pencil, arrow: ArrowUpRight, rectangle: Square, ellipse: Circle, text: Type, erase: Eraser, undo: Undo2, redo: Redo2, clear: Trash2, cancel: X, done: Check, grip: GripVertical, image: ImagePlus, capture: Scan, link: Link, unlink: Unlink, copy: Copy, send: Send, draft: FileCheck, mic: Mic, full: Maximize, crop: Scissors };
const markup = Object.fromEntries(Object.entries(icons).map(([name, Icon]) => [name, renderToStaticMarkup(createElement(Icon, { size: 18, strokeWidth: 1.7, 'aria-hidden': true }))]));
writeFileSync('extension/drawing-icons.js', '// Generated from lucide-react (ISC). Rebuild with npm run build.\nexport const drawingIcons = ' + JSON.stringify(markup) + ';\n');
await build({ configFile: false, build: { outDir: 'extension', emptyOutDir: false, lib: { entry: 'extension/drawing-entry.js', name: 'PNADrawingBundle', formats: ['iife'], fileName: () => 'drawing.js' } } });
