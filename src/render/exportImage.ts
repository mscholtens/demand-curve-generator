/**
 * Image export (PNG and SVG) of one or more rendered graph SVGs, placed side by side.
 * Graph SVGs use inline attributes only (no CSS classes), so they look the same outside the app.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

interface ExportOptions {
  background?: string;
  /** Space between graphs, in SVG units. */
  gap?: number;
}

/** Standalone copy of a graph SVG: on-screen-only parts removed, explicit size and namespace. */
function prepareClone(svg: SVGSVGElement): { clone: SVGSVGElement; w: number; h: number } {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll('[data-export="exclude"]').forEach((el) => el.remove());
  const vb = svg.viewBox.baseVal;
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('width', String(vb.width));
  clone.setAttribute('height', String(vb.height));
  return { clone, w: vb.width, h: vb.height };
}

function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const withExt = (name: string, ext: string) => (name.endsWith(`.${ext}`) ? name : `${name}.${ext}`);

function svgToImage(svg: SVGSVGElement): Promise<{ img: HTMLImageElement; w: number; h: number }> {
  const { clone, w, h } = prepareClone(svg);
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ img, w, h });
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

/** Raster export at `scale`× resolution. */
export async function exportSvgsToPng(svgs: SVGSVGElement[], filename: string, options: ExportOptions & { scale?: number } = {}): Promise<void> {
  if (!svgs.length) return;
  const { scale = 2, background = '#ffffff', gap = 24 } = options;
  const images = await Promise.all(svgs.map(svgToImage));
  const width = images.reduce((s, i) => s + i.w, 0) + gap * (images.length - 1);
  const height = Math.max(...images.map((i) => i.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(scale, scale);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  let x = 0;
  for (const { img, w, h } of images) {
    ctx.drawImage(img, x, 0, w, h);
    x += w + gap;
  }
  const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('PNG encoding failed');
  downloadBlob(blob, withExt(filename, 'png'));
}

/** Combined vector document: background rect plus one nested <svg> per graph. */
export function buildCombinedSvg(svgs: SVGSVGElement[], options: ExportOptions = {}): string {
  const { background = '#ffffff', gap = 24 } = options;
  const parts = svgs.map(prepareClone);
  const width = parts.reduce((s, p) => s + p.w, 0) + gap * (parts.length - 1);
  const height = Math.max(...parts.map((p) => p.h));
  const root = document.createElementNS(SVG_NS, 'svg');
  root.setAttribute('xmlns', SVG_NS);
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('width', String(width));
  bg.setAttribute('height', String(height));
  bg.setAttribute('fill', background);
  root.appendChild(bg);
  let x = 0;
  for (const { clone, w } of parts) {
    clone.removeAttribute('xmlns');
    clone.setAttribute('x', String(x));
    clone.setAttribute('y', '0');
    root.appendChild(clone);
    x += w + gap;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(root)}\n`;
}

export function exportSvgsToSvg(svgs: SVGSVGElement[], filename: string, options: ExportOptions = {}): void {
  if (!svgs.length) return;
  const xml = buildCombinedSvg(svgs, options);
  downloadBlob(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }), withExt(filename, 'svg'));
}

export function timestampedName(base: string, ext: 'png' | 'svg' = 'png'): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'graph'}-${stamp}.${ext}`;
}
