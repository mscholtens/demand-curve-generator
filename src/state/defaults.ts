/** Default scenarios. Numbers are chosen so key results are round (see model.test.ts). */
import type { AppState, ModeStates, PaneState } from './types';
import { DEFAULT_STYLE } from './style';

const COST = { fc: 100, a: 30, b: 4, c: 0.25 }; // min AVC = 14 at q = 8, min ATC = 25 at q = 10

export const DEFAULT_MODES: ModeStates = {
  market: {
    equationForm: 'price',
    demand: { a: 100, b: 2 },
    supply: { c: 10, d: 1 },
    curvesOn: { demand: true, supply: true },
    shifts: [],
    intervention: { type: 'none', amount: 15 },
    show: { cs: true, ps: true, dwl: true, wedge: true, incidence: false, elasticity: false, probe: false, trBox: false },
    probePrice: 70,
    axes: { xMax: 60, yMax: 120 },
  },
  costs: {
    run: 'short',
    cost: COST,
    longRun: { A: 40, B: 4, C: 0.25, lambda: 1.2 },
    plantCount: 4,
    price: 40,
    shifts: [],
    show: {
      mc: true,
      atc: true,
      avc: true,
      afc: false,
      price: true,
      profit: true,
      keyPoints: true,
      totals: false,
      lrmc: true,
      scaleLabels: true,
    },
    axes: { xMax: 16, yMax: 80 },
  },
  structures: {
    kind: 'perfect',
    perfect: {
      demand: { a: 80, b: 2 },
      supply: { c: 10, d: 1 },
      cost: COST,
      longRun: false,
      shifts: [],
      show: { avc: true, profit: true },
      firmXMax: 16,
      marketXMax: 40,
      yMax: 80,
    },
    monopoly: {
      demand: [100, -5],
      entry: 'demand',
      mcKind: 'constant',
      // Quadratic: U-shaped MC with its minimum (25) at Q = 5.
      mc: { constant: [20], linear: [10, 2], quadratic: [40, -6, 0.6] },
      fc: 0,
      show: { cs: true, ps: false, dwl: true, profit: true, competitive: true, atc: true },
      axes: { xMax: 20, yMax: 100 },
    },
    oligopoly: {
      model: 'cartel',
      cartel: {
        demand: { a: 100, b: 1.25 },
        firms: 4,
        cost: COST,
        show: { cs: true, ps: false, dwl: true, competitive: true, profit: true, cheat: true, atc: true },
        industryXMax: 80,
        firmXMax: 16,
        yMax: 100,
      },
      kink: { p: 60, q: 10, bUpper: 1, bLower: 4 },
      cost: COST,
      mcShift: 0,
      show: { atc: false, profit: false, segmentLabels: true },
      axes: { xMax: 20, yMax: 100 },
    },
  },
  externalities: {
    type: 'negative',
    demand: { a: 100, b: 2 },
    supply: { c: 10, d: 1 },
    e0: 15,
    e1: 0,
    show: { dwl: true, external: false, correction: false },
    axes: { xMax: 60, yMax: 120 },
  },
};

export const defaultPane = (): PaneState => ({
  mode: 'market',
  ...structuredClone(DEFAULT_MODES),
  customAreas: {},
  hidden: {},
  labels: {},
});

export const defaultState = (): AppState => ({
  version: 1,
  layout: 'single',
  active: 0,
  panes: [defaultPane(), defaultPane()],
  style: structuredClone(DEFAULT_STYLE),
});
