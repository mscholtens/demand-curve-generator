/**
 * Undo/redo: a history layer around the app reducer. The reducer itself stays unaware of it.
 *
 * - Every state-changing action creates one undo step, except:
 *   - `setActive` (only selects a pane) is applied without a step;
 *   - bursts of related changes are merged into one step: actions with the same coalesce key
 *     within COALESCE_MS of each other (slider movements, typing in number fields, color pickers),
 *     and everything during a gesture (a curve drag), however long it takes.
 * - History lives in memory only; localStorage persists just `present`.
 */
import type { AppState } from './types';
import { reducer, type Action } from './reducer';

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 800;

export interface History {
  past: AppState[];
  present: AppState;
  future: AppState[];
  /** Coalesce key of the last recorded change (null: the next change starts a new step). */
  group: string | null;
  lastAt: number;
  /** A drag is in progress. */
  gesture: boolean;
  /** The current gesture already created its undo step. */
  gestureStep: boolean;
}

export type HistoryAction =
  | { type: 'do'; action: Action; at: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'gesture'; on: boolean };

export function initHistory(present: AppState): History {
  return { past: [], present, future: [], group: null, lastAt: -Infinity, gesture: false, gestureStep: false };
}

function coalesceKey(a: Action): string | null {
  switch (a.type) {
    case 'update':
      return `update:${a.pane}:${a.mode}`;
    case 'setStyle':
      return 'style';
    case 'updateArea':
      return `area:${a.pane}:${a.graphId}:${a.id}`;
    default:
      return null;
  }
}

export function historyReducer(h: History, ha: HistoryAction): History {
  switch (ha.type) {
    case 'do': {
      const next = reducer(h.present, ha.action);
      if (next === h.present) return h;
      if (ha.action.type === 'setActive') return { ...h, present: next };
      const key = coalesceKey(ha.action);
      // Discrete actions (clicks) that change nothing, e.g. selecting the current mode, make no step.
      if (key === null && !h.gesture && JSON.stringify(next) === JSON.stringify(h.present)) return h;
      const merge = h.gesture ? h.gestureStep : key !== null && key === h.group && ha.at - h.lastAt <= COALESCE_MS;
      if (merge) return { ...h, present: next, lastAt: ha.at, group: h.gesture ? h.group : key };
      return {
        ...h,
        past: [...h.past, h.present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
        group: key,
        lastAt: ha.at,
        gestureStep: h.gesture,
      };
    }
    case 'undo': {
      if (!h.past.length) return h;
      const prev = h.past[h.past.length - 1];
      return { ...h, past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future], group: null };
    }
    case 'redo': {
      if (!h.future.length) return h;
      const [next, ...rest] = h.future;
      return { ...h, past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: rest, group: null };
    }
    case 'gesture':
      if (ha.on === h.gesture) return h;
      return { ...h, gesture: ha.on, gestureStep: false, group: null };
  }
}
