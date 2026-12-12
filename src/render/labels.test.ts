import { describe, expect, it } from 'vitest';
import { activeOverrideCount, applyLabels } from './labels';
import type { GraphSpec } from './types';

const spec: GraphSpec = {
  id: 'g',
  title: 'T',
  xLabel: 'Q',
  yLabel: 'P',
  xMax: 10,
  yMax: 10,
  areas: [],
  curves: [
    { id: 'D0', label: 'D', points: [], color: 'demand' },
    { id: 'S0', label: 'S', points: [], color: 'supply' },
  ],
  points: [{ id: 'E0', label: 'E', x: 1, y: 1, guides: true, xTag: 'Q*', yTag: 'P*' }],
};

describe('label overrides', () => {
  it('replaces only the renamed labels and leaves the spec untouched', () => {
    const out = applyLabels(spec, { 'curve:D0': 'D_old', 'point:E0': 'E_A', 'xtag:E0': 'Q_A' });
    expect(out.curves.map((c) => c.label)).toEqual(['D_old', 'S']);
    expect(out.points[0]).toMatchObject({ label: 'E_A', xTag: 'Q_A', yTag: 'P*' });
    expect(spec.curves[0].label).toBe('D');
    expect(applyLabels(spec, {})).toBe(spec);
  });
  it('counts only overrides that match a label in the graph', () => {
    expect(activeOverrideCount(spec, { 'curve:D0': 'x', 'curve:gone': 'y', 'ytag:E0': 'z' })).toBe(2);
    expect(activeOverrideCount(spec, undefined)).toBe(0);
  });
});
