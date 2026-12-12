/**
 * User-renamed labels. Overrides are stored per pane and graph as `{ [labelKey]: text }` and
 * applied to the GraphSpec before rendering, so the graph, the legend and exports all agree.
 *
 * Label keys: `curve:<curve id>`, `point:<point id>`, `xtag:<point id>`, `ytag:<point id>`.
 */
import type { GraphSpec } from './types';

export type LabelOverrides = Record<string, string>;

export const curveLabelKey = (id: string) => `curve:${id}`;
export const pointLabelKey = (id: string) => `point:${id}`;
export const xTagKey = (id: string) => `xtag:${id}`;
export const yTagKey = (id: string) => `ytag:${id}`;

export function applyLabels(spec: GraphSpec, overrides: LabelOverrides | undefined): GraphSpec {
  if (!overrides || !Object.keys(overrides).length) return spec;
  const pick = (key: string, fallback: string | undefined) => overrides[key] ?? fallback;
  return {
    ...spec,
    curves: spec.curves.map((c) => ({ ...c, label: pick(curveLabelKey(c.id), c.label) })),
    points: spec.points.map((p) => ({
      ...p,
      label: pick(pointLabelKey(p.id), p.label) ?? '',
      xTag: pick(xTagKey(p.id), p.xTag),
      yTag: pick(yTagKey(p.id), p.yTag),
    })),
  };
}

/** Only overrides that still match a label in the spec count (ids can disappear, e.g. a removed shift). */
export function activeOverrideCount(spec: GraphSpec, overrides: LabelOverrides | undefined): number {
  if (!overrides) return 0;
  const keys = new Set<string>();
  for (const c of spec.curves) if (c.label) keys.add(curveLabelKey(c.id));
  for (const p of spec.points) {
    keys.add(pointLabelKey(p.id));
    if (p.xTag) keys.add(xTagKey(p.id));
    if (p.yTag) keys.add(yTagKey(p.id));
  }
  return Object.keys(overrides).filter((k) => keys.has(k)).length;
}
