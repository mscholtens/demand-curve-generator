/** Single reducer for the whole app, plus localStorage persistence. */
import type { AppState, ModeId, ModeStates, PaneState } from './types';
import type { CustomArea } from '../render/types';
import type { StyleSettings } from './style';
import { DEFAULT_MODES, defaultState } from './defaults';
import { DEFAULT_STYLE } from './style';

export type Action =
  | { type: 'setMode'; pane: number; mode: ModeId }
  | { type: 'update'; pane: number; mode: ModeId; fn: (s: never) => unknown }
  | { type: 'resetMode'; pane: number; mode: ModeId; graphIds?: string[] }
  | { type: 'toggleHidden'; pane: number; graphId: string; key: string }
  | { type: 'setHidden'; pane: number; hidden: Record<string, string[]> }
  /** Rename a label (text null: back to the default). */
  | { type: 'setLabel'; pane: number; graphId: string; key: string; text: string | null }
  | { type: 'resetLabels'; pane: number; graphId: string }
  /** Remove legend toggles, renamed labels and area markings of the given graphs. */
  | { type: 'clearGraphs'; pane: number; graphIds: string[] }
  | { type: 'setLayout'; layout: AppState['layout'] }
  | { type: 'setActive'; pane: number }
  | { type: 'copyPane'; from: number; to: number }
  | { type: 'setStyle'; fn: (s: StyleSettings) => StyleSettings }
  | { type: 'resetStyle' }
  | { type: 'addArea'; pane: number; graphId: string; area: CustomArea }
  | { type: 'updateArea'; pane: number; graphId: string; id: string; patch: Partial<CustomArea> }
  | { type: 'removeArea'; pane: number; graphId: string; id: string }
  | { type: 'clearAreas'; pane: number }
  | { type: 'resetAll' };

function updatePane(state: AppState, i: number, fn: (p: PaneState) => PaneState): AppState {
  const panes = state.panes.slice();
  panes[i] = fn(panes[i]);
  return { ...state, panes };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'setMode':
      return updatePane(state, action.pane, (p) => ({ ...p, mode: action.mode }));
    case 'update':
      return updatePane(state, action.pane, (p) => ({
        ...p,
        [action.mode]: (action.fn as (s: ModeStates[ModeId]) => ModeStates[ModeId])(p[action.mode]),
      }));
    case 'resetMode': {
      const reset = updatePane(state, action.pane, (p) => ({ ...p, [action.mode]: structuredClone(DEFAULT_MODES[action.mode]) }));
      return action.graphIds ? reducer(reset, { type: 'clearGraphs', pane: action.pane, graphIds: action.graphIds }) : reset;
    }
    case 'toggleHidden':
      return updatePane(state, action.pane, (p) => {
        const cur = p.hidden[action.graphId] ?? [];
        const next = cur.includes(action.key) ? cur.filter((k) => k !== action.key) : [...cur, action.key];
        return { ...p, hidden: { ...p.hidden, [action.graphId]: next } };
      });
    case 'setHidden':
      return updatePane(state, action.pane, (p) => ({ ...p, hidden: { ...p.hidden, ...action.hidden } }));
    case 'clearGraphs':
      return updatePane(state, action.pane, (p) => {
        const hidden = { ...p.hidden };
        const customAreas = { ...p.customAreas };
        const labels = { ...p.labels };
        for (const id of action.graphIds) {
          delete hidden[id];
          delete customAreas[id];
          delete labels[id];
        }
        return { ...p, hidden, customAreas, labels };
      });
    case 'setLabel':
      return updatePane(state, action.pane, (p) => {
        const cur = { ...(p.labels[action.graphId] ?? {}) };
        if (action.text === null) delete cur[action.key];
        else cur[action.key] = action.text;
        return { ...p, labels: { ...p.labels, [action.graphId]: cur } };
      });
    case 'resetLabels':
      return updatePane(state, action.pane, (p) => {
        const labels = { ...p.labels };
        delete labels[action.graphId];
        return { ...p, labels };
      });
    case 'setLayout':
      return { ...state, layout: action.layout };
    case 'setActive':
      return { ...state, active: action.pane };
    case 'copyPane':
      return updatePane(state, action.to, () => structuredClone(state.panes[action.from]));
    case 'setStyle':
      return { ...state, style: action.fn(state.style) };
    case 'resetStyle':
      return { ...state, style: structuredClone(DEFAULT_STYLE) };
    case 'addArea':
      return updatePane(state, action.pane, (p) => ({
        ...p,
        customAreas: { ...p.customAreas, [action.graphId]: [...(p.customAreas[action.graphId] ?? []), action.area] },
      }));
    case 'updateArea':
      return updatePane(state, action.pane, (p) => ({
        ...p,
        customAreas: {
          ...p.customAreas,
          [action.graphId]: (p.customAreas[action.graphId] ?? []).map((a) => (a.id === action.id ? { ...a, ...action.patch } : a)),
        },
      }));
    case 'removeArea':
      return updatePane(state, action.pane, (p) => ({
        ...p,
        customAreas: { ...p.customAreas, [action.graphId]: (p.customAreas[action.graphId] ?? []).filter((a) => a.id !== action.id) },
      }));
    case 'clearAreas':
      return updatePane(state, action.pane, (p) => ({ ...p, customAreas: {} }));
    case 'resetAll':
      return defaultState();
  }
}

// ---- Persistence -------------------------------------------------------------------

const KEY = 'demand-curve-generator/v1';

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Merge saved data onto defaults: keeps only known keys with matching types, so older or
 * corrupted saves can't break the app. Empty default objects (dynamic records) take the saved value.
 */
export function mergeDefaults<T>(defaults: T, saved: unknown): T {
  if (isPlainObject(defaults)) {
    if (!isPlainObject(saved)) return defaults;
    if (Object.keys(defaults).length === 0) return saved as T;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(defaults)) out[k] = k in saved ? mergeDefaults(v, saved[k]) : v;
    return out as T;
  }
  if (Array.isArray(defaults)) return (Array.isArray(saved) ? saved : defaults) as T;
  if (typeof saved === typeof defaults && !(typeof saved === 'number' && !Number.isFinite(saved))) return saved as T;
  return defaults;
}

export function loadState(): AppState {
  const def = defaultState();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return def;
    const saved = JSON.parse(raw);
    const merged = mergeDefaults(def, saved);
    const panes = def.panes.map((p, i) => mergeDefaults(p, Array.isArray(saved?.panes) ? saved.panes[i] : undefined));
    return { ...merged, panes, active: Math.min(Math.max(0, merged.active), panes.length - 1) };
  } catch {
    return def;
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full or disabled: the app keeps working without persistence.
  }
}
