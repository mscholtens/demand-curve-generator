/**
 * View preferences (panel visibility, zoom). Kept apart from AppState on purpose: they describe the
 * screen, not the diagram, so they are not part of undo/redo or "Reset all", and they are saved
 * under their own localStorage key.
 */
import { useCallback, useEffect, useState } from 'react';
import { mergeDefaults } from './reducer';

/** 'fit': graphs shrink so each fits the visible area (never larger than 100%). A number: fixed zoom factor. */
export type Zoom = 'fit' | number;

export interface ViewPrefs {
  controlsOpen: boolean;
  analysisOpen: boolean;
  zoom: Zoom;
  /** Maximum height of the controls panel in px, set with its drag handle (0: default, 40% of the window). */
  controlsHeight: number;
}

export const DEFAULT_VIEW: ViewPrefs = { controlsOpen: true, analysisOpen: true, zoom: 'fit', controlsHeight: 0 };

/** Fit never shrinks graphs below this width (px): smaller is unreadable, so the graph area scrolls instead. */
export const FIT_MIN_WIDTH = 450;

export const ZOOM_STEPS = [0.5, 0.6, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/** Next zoom step above (dir 1) or below (dir -1) the current effective factor. */
export function stepZoom(current: number, dir: 1 | -1): number {
  const eps = 0.005;
  if (dir > 0) return ZOOM_STEPS.find((z) => z > current + eps) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((z) => z < current - eps) ?? ZOOM_STEPS[0];
}

/**
 * Zoom factor after one wheel event. Smooth (not stepped), so trackpad pinches feel natural;
 * one mouse-wheel notch (~100px) is about ±14%.
 */
export function wheelZoom(current: number, deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 400 : deltaY; // lines / pages → px
  const next = current * Math.exp(-px * 0.0015);
  return Math.round(Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], Math.max(ZOOM_STEPS[0], next)) * 100) / 100;
}

/** "⌘" on Apple platforms, "Ctrl" elsewhere. */
export const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

const KEY = 'demand-curve-generator/view';

export function loadView(): ViewPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const base = mergeDefaults({ controlsOpen: true, analysisOpen: true, controlsHeight: 0 }, saved);
    const z = saved?.zoom;
    const zoom: Zoom = typeof z === 'number' && z >= ZOOM_STEPS[0] && z <= ZOOM_STEPS[ZOOM_STEPS.length - 1] ? z : 'fit';
    return { ...base, zoom };
  } catch {
    return { ...DEFAULT_VIEW };
  }
}

export function useViewPrefs(): [ViewPrefs, (patch: Partial<ViewPrefs>) => void] {
  const [view, setView] = useState<ViewPrefs>(loadView);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(view));
    } catch {
      // Storage unavailable: preferences last for this session only.
    }
  }, [view]);
  const update = useCallback((patch: Partial<ViewPrefs>) => setView((v) => ({ ...v, ...patch })), []);
  return [view, update];
}
