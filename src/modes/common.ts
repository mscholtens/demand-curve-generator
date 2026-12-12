/** Helpers shared by the mode builders. */
import type { Demand, Supply } from '../model/linear';
import { roundTo, fmt, type Pt } from '../model/math';
import type { DragSpec } from '../render/types';

/** A straight line P = intercept + slope·Q over [0, xMax]; drawing is clipped to the plot. */
export const line = (intercept: number, slope: number, xMax: number): Pt[] => [
  [0, intercept],
  [xMax * 1.5, intercept + slope * xMax * 1.5],
];
export const demandLine = (D: Demand, xMax: number) => line(D.a, -D.b, xMax);
export const supplyLine = (S: Supply, xMax: number) => line(S.c, S.d, xMax);
export const hline = (y: number, x0: number, x1: number): Pt[] => [
  [x0, y],
  [x1, y],
];

/** Drag handler that moves a demand curve in parallel; `apply` writes the new curve to state. */
export function dragDemand(D: Demand, apply: (D: Demand) => void): DragSpec {
  return {
    begin: () => {
      const a0 = D.a;
      return (dx, dy) => apply({ a: Math.max(0.5, roundTo(a0 + dy + D.b * dx, 0.5)), b: D.b });
    },
  };
}

/** Drag handler that moves a supply curve in parallel (price intercept kept ≥ 0). */
export function dragSupply(S: Supply, apply: (S: Supply) => void): DragSpec {
  return {
    begin: () => {
      const c0 = S.c;
      // Keep the intercept ≥ 0 unless it already was negative (e.g. typed as a formula).
      return (dx, dy) => apply({ c: Math.max(Math.min(0, c0), roundTo(c0 + dy - S.d * dx, 0.5)), d: S.d });
    },
  };
}

/** Vertical-only drag (price lines, MC shifts). */
export function dragVertical(value: number, apply: (v: number) => void, step = 0.5): DragSpec {
  return {
    cursor: 'ns-resize',
    begin: () => {
      const v0 = value;
      return (_dx, dy) => apply(roundTo(v0 + dy, step));
    },
  };
}

export const pair = (q: number, p: number) => `Q = ${fmt(q)}, P = ${fmt(p)}`;
export const pct = (x: number) => (Number.isFinite(x) ? `${fmt(x * 100, 1)}%` : '—');
export const change = (before: number, after: number) => `${fmt(before)} → ${fmt(after)}`;

/** Short unique id for list items (shifts, areas). */
export const makeId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
