import { describe, expect, it } from 'vitest';
import { loadView, stepZoom, wheelZoom, ZOOM_STEPS } from './view';

describe('zoom steps', () => {
  it('steps from any factor (e.g. a fitted 79%) to the next step', () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(0.79, -1)).toBe(0.75);
    expect(stepZoom(0.79, 1)).toBe(0.8);
  });
  it('stays within the range', () => {
    expect(stepZoom(ZOOM_STEPS[0], -1)).toBe(ZOOM_STEPS[0]);
    expect(stepZoom(2, 1)).toBe(2);
  });
});

describe('view preferences', () => {
  it('falls back to defaults without storage or with bad data', () => {
    // No localStorage in the test environment: loadView must not throw.
    expect(loadView()).toEqual({ controlsOpen: true, analysisOpen: true, zoom: 'fit', controlsHeight: 0 });
  });
});

describe('wheel zoom', () => {
  it('zooms in on wheel up and out on wheel down, about 14% per notch', () => {
    expect(wheelZoom(1, -100)).toBeCloseTo(1.16, 2);
    expect(wheelZoom(1, 100)).toBeCloseTo(0.86, 2);
    expect(wheelZoom(1, 3, 1)).toBeCloseTo(0.86, 2); // Firefox line mode
  });
  it('clamps to the zoom range', () => {
    expect(wheelZoom(1.95, -1000)).toBe(2);
    expect(wheelZoom(0.55, 1000)).toBe(0.5);
  });
});
