import { describe, expect, it } from 'vitest';
import { COALESCE_MS, HISTORY_LIMIT, historyReducer, initHistory, type History, type HistoryAction } from './history';
import type { Action } from './reducer';
import { defaultState } from './defaults';
import type { MarketState } from './types';

const setA = (a: number): Action => ({
  type: 'update',
  pane: 0,
  mode: 'market',
  fn: ((s: MarketState) => ({ ...s, demand: { ...s.demand, a } })) as (s: never) => unknown,
});
const run = (h: History, ...actions: HistoryAction[]) => actions.reduce(historyReducer, h);
const doAt = (action: Action, at: number): HistoryAction => ({ type: 'do', action, at });
const demandA = (h: History) => h.present.panes[0].market.demand.a;

describe('undo/redo history', () => {
  it('undoes and redoes exact states, and a new change clears redo', () => {
    const h0 = initHistory(defaultState());
    const h1 = run(h0, doAt({ type: 'setLayout', layout: 'double' }, 0), doAt({ type: 'setMode', pane: 0, mode: 'costs' }, 5000));
    expect(h1.past).toHaveLength(2);
    const u = run(h1, { type: 'undo' });
    expect(u.present.panes[0].mode).toBe('market');
    expect(u.present.layout).toBe('double');
    const uu = run(u, { type: 'undo' });
    expect(uu.present).toBe(h0.present);
    const r = run(uu, { type: 'redo' }, { type: 'redo' });
    expect(r.present).toBe(h1.present);
    const branched = run(u, doAt(setA(90), 9000));
    expect(branched.future).toHaveLength(0);
    expect(run(branched, { type: 'redo' })).toBe(branched);
  });

  it('merges a burst of the same kind of update into one step', () => {
    const h = run(initHistory(defaultState()), doAt(setA(101), 0), doAt(setA(102), 100), doAt(setA(103), 100 + COALESCE_MS));
    expect(h.past).toHaveLength(1);
    expect(demandA(h)).toBe(103);
    const later = run(h, doAt(setA(104), 200 + 3 * COALESCE_MS));
    expect(later.past).toHaveLength(2);
    expect(demandA(run(later, { type: 'undo' }))).toBe(103);
    expect(demandA(run(later, { type: 'undo' }, { type: 'undo' }))).toBe(defaultState().panes[0].market.demand.a);
  });

  it('does not merge different kinds of action', () => {
    const h = run(initHistory(defaultState()), doAt(setA(101), 0), doAt({ type: 'setStyle', fn: (s) => ({ ...s, lineWidth: 5 }) }, 10), doAt(setA(102), 20));
    expect(h.past).toHaveLength(3);
  });

  it('groups a whole drag gesture into one step, however long it takes', () => {
    const h = run(
      initHistory(defaultState()),
      { type: 'gesture', on: true },
      doAt(setA(110), 0),
      doAt(setA(120), 10 * COALESCE_MS),
      doAt(setA(130), 20 * COALESCE_MS),
      { type: 'gesture', on: false },
      doAt(setA(140), 20 * COALESCE_MS + 1),
    );
    expect(h.past).toHaveLength(2);
    expect(demandA(run(h, { type: 'undo' }))).toBe(130);
  });

  it('records no step for selecting a pane or for actions that change nothing', () => {
    const h0 = initHistory(defaultState());
    const h = run(h0, doAt({ type: 'setActive', pane: 1 }, 0), doAt({ type: 'setMode', pane: 0, mode: 'market' }, 10));
    expect(h.past).toHaveLength(0);
    expect(h.present.active).toBe(1);
  });

  it('caps the history', () => {
    let h = initHistory(defaultState());
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = run(h, doAt(setA(50 + i), i * 10 * COALESCE_MS));
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });

  it('can undo Reset all', () => {
    const h = run(initHistory(defaultState()), doAt(setA(77), 0), doAt({ type: 'resetAll' }, 5000));
    expect(demandA(h)).toBe(defaultState().panes[0].market.demand.a);
    expect(demandA(run(h, { type: 'undo' }))).toBe(77);
  });
});
