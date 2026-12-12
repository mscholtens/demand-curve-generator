import { describe, it, expect } from 'vitest';
import { mergeDefaults, reducer } from './reducer';
import { defaultState } from './defaults';

describe('mergeDefaults (loading saved state)', () => {
  it('keeps defaults for missing or mistyped keys', () => {
    const def = { a: 1, b: { c: 'x', d: true }, list: [1, 2] };
    const merged = mergeDefaults(def, { a: 'oops', b: { c: 'y' }, extra: 5, list: [9] });
    expect(merged).toEqual({ a: 1, b: { c: 'y', d: true }, list: [9] });
  });
  it('rejects non-finite numbers', () => {
    expect(mergeDefaults({ n: 3 }, { n: null })).toEqual({ n: 3 });
  });
  it('accepts dynamic records for empty default objects', () => {
    expect(mergeDefaults({ rec: {} as Record<string, number> }, { rec: { g1: 2 } })).toEqual({ rec: { g1: 2 } });
  });
});

describe('reducer', () => {
  it('updates one mode of one pane without touching the other pane', () => {
    const s0 = defaultState();
    const s1 = reducer(s0, {
      type: 'update',
      pane: 1,
      mode: 'market',
      fn: ((m: typeof s0.panes[0]['market']) => ({ ...m, probePrice: 5 })) as (s: never) => unknown,
    });
    expect(s1.panes[1].market.probePrice).toBe(5);
    expect(s1.panes[0].market.probePrice).toBe(70);
  });
  it('adds and removes custom areas', () => {
    let s = defaultState();
    s = reducer(s, { type: 'addArea', pane: 0, graphId: 'market', area: { id: 'x', label: 'A', color: '#f00', points: [[0, 0], [1, 0], [0, 1]] } });
    expect(s.panes[0].customAreas.market).toHaveLength(1);
    s = reducer(s, { type: 'removeArea', pane: 0, graphId: 'market', id: 'x' });
    expect(s.panes[0].customAreas.market).toHaveLength(0);
  });
  it('copies a pane as an independent clone', () => {
    let s = defaultState();
    s = reducer(s, { type: 'setMode', pane: 0, mode: 'costs' });
    s = reducer(s, { type: 'copyPane', from: 0, to: 1 });
    expect(s.panes[1].mode).toBe('costs');
    expect(s.panes[1]).not.toBe(s.panes[0]);
  });
});

describe('legend visibility and clearing', () => {
  it('toggles hidden keys and clears them with markings', () => {
    let s = defaultState();
    s = reducer(s, { type: 'toggleHidden', pane: 0, graphId: 'market', key: 'c:D0' });
    expect(s.panes[0].hidden.market).toEqual(['c:D0']);
    s = reducer(s, { type: 'toggleHidden', pane: 0, graphId: 'market', key: 'c:D0' });
    expect(s.panes[0].hidden.market).toEqual([]);
    s = reducer(s, { type: 'setHidden', pane: 0, hidden: { market: ['c:S0'] } });
    s = reducer(s, { type: 'addArea', pane: 0, graphId: 'market', area: { id: 'x', label: 'A', color: '#f00', points: [] } });
    s = reducer(s, { type: 'resetMode', pane: 0, mode: 'market', graphIds: ['market'] });
    expect(s.panes[0].hidden.market).toBeUndefined();
    expect(s.panes[0].customAreas.market).toBeUndefined();
  });
});

describe('renamed labels', () => {
  it('sets, restores and resets labels per graph, and clears them with the graph', () => {
    let s = reducer(defaultState(), { type: 'setLabel', pane: 0, graphId: 'market', key: 'curve:D0', text: 'Demand' });
    s = reducer(s, { type: 'setLabel', pane: 0, graphId: 'market', key: 'point:E0', text: 'A' });
    expect(s.panes[0].labels.market).toEqual({ 'curve:D0': 'Demand', 'point:E0': 'A' });
    expect(s.panes[1].labels).toEqual({});
    s = reducer(s, { type: 'setLabel', pane: 0, graphId: 'market', key: 'curve:D0', text: null });
    expect(s.panes[0].labels.market).toEqual({ 'point:E0': 'A' });
    expect(reducer(s, { type: 'resetLabels', pane: 0, graphId: 'market' }).panes[0].labels.market).toBeUndefined();
    expect(reducer(s, { type: 'clearGraphs', pane: 0, graphIds: ['market'] }).panes[0].labels.market).toBeUndefined();
  });
});
