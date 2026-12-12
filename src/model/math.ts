/** Numeric helpers shared by the economic model. Pure functions, no React. */

export type Pt = [number, number];

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Round to a given step (default 0.1), avoiding floating-point noise like 2.3000000004. */
export function roundTo(x: number, step = 0.1): number {
  const r = Math.round(x / step) * step;
  return Number(r.toFixed(10));
}

/** Bisection on [lo, hi]; returns null when f has no sign change on the interval. */
export function bisect(f: (x: number) => number, lo: number, hi: number, iters = 100): number | null {
  let flo = f(lo);
  let fhi = f(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  if (flo === 0) return lo;
  if (fhi === 0) return hi;
  if (flo * fhi > 0) return null;
  for (let i = 0; i < iters; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (fm === 0) return mid;
    if (flo * fm < 0) {
      hi = mid;
      fhi = fm;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

/** All roots of f on [lo, hi], found by scanning for sign changes and then bisecting. */
export function findRoots(f: (x: number) => number, lo: number, hi: number, samples = 600): number[] {
  const roots: number[] = [];
  let x0 = lo;
  let f0 = f(x0);
  for (let i = 1; i <= samples; i++) {
    const x1 = lo + ((hi - lo) * i) / samples;
    const f1 = f(x1);
    if (Number.isFinite(f0) && Number.isFinite(f1)) {
      if (f0 === 0) roots.push(x0);
      else if (f0 * f1 < 0) {
        const r = bisect(f, x0, x1);
        if (r !== null) roots.push(r);
      }
    }
    x0 = x1;
    f0 = f1;
  }
  if (f0 === 0) roots.push(x0);
  return roots;
}

/**
 * The root where f changes from positive to negative (e.g. MR − MC, D − MC).
 * If there are several, the largest one is returned.
 */
export function downCrossing(f: (x: number) => number, lo: number, hi: number): number | null {
  const roots = findRoots(f, lo, hi);
  const h = (hi - lo) * 1e-4;
  const down = roots.filter((r) => f(r - h) > 0 || f(r + h) < 0);
  return down.length ? down[down.length - 1] : null;
}

/** Golden-section minimisation of a unimodal function on [lo, hi]. */
export function goldenMin(f: (x: number) => number, lo: number, hi: number, iters = 120): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  for (let i = 0; i < iters; i++) {
    if (f(c) < f(d)) b = d;
    else a = c;
    c = b - g * (b - a);
    d = a + g * (b - a);
  }
  return (a + b) / 2;
}

/** Simpson's rule on [a, b] (n is rounded up to an even number). */
export function integrate(f: (x: number) => number, a: number, b: number, n = 400): number {
  if (a === b) return 0;
  const m = n % 2 === 0 ? n : n + 1;
  const h = (b - a) / m;
  let s = f(a) + f(b);
  for (let i = 1; i < m; i++) s += f(a + i * h) * (i % 2 === 0 ? 2 : 4);
  return (s * h) / 3;
}

/** Sample y = f(x) on [x0, x1], skipping non-finite values. */
export function sample(f: (x: number) => number, x0: number, x1: number, n = 160): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = f(x);
    if (Number.isFinite(y)) pts.push([x, y]);
  }
  return pts;
}

/** A "nice" tick step (1, 2, 2.5 or 5 times a power of 10) giving about `target` ticks over the range. */
export function niceStep(range: number, target = 8): number {
  if (!(range > 0)) return 1;
  const raw = range / target;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * pow;
}

/** Round x up to a "nice" axis maximum. */
export function niceCeil(x: number): number {
  if (!(x > 0)) return 10;
  const step = niceStep(x, 5);
  return Math.ceil(x / step) * step;
}

/** Format a number for display: at most `digits` decimals, trailing zeros removed, proper minus sign. */
export function fmt(x: number | null | undefined, digits = 2): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return '—';
  let s = x.toFixed(digits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s.replace('-', '−');
}

/** Signed area of a polygon (shoelace formula); absolute value is the area. */
export function polygonArea(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Area centroid of a polygon; falls back to the vertex average for degenerate shapes. */
export function polygonCentroid(pts: Pt[]): Pt {
  const a = polygonArea(pts);
  if (Math.abs(a) < 1e-9) {
    const n = pts.length || 1;
    return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const k = x1 * y2 - x2 * y1;
    cx += (x1 + x2) * k;
    cy += (y1 + y2) * k;
  }
  return [cx / (6 * a), cy / (6 * a)];
}
