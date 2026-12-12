/** Application state. Everything here is plain JSON so it can be saved to localStorage. */
import type { Demand, Supply, EquationForm } from '../model/linear';
import type { InterventionType } from '../model/market';
import type { CostParams, LongRunParams } from '../model/cost';
import type { KinkedParams } from '../model/kinked';
import type { ExternalityType } from '../model/externality';
import type { CustomArea } from '../render/types';
import type { StyleSettings } from './style';

export type ModeId = 'market' | 'costs' | 'structures' | 'externalities';

export interface Axes {
  xMax: number;
  yMax: number;
}

/** Maximum number of shifts per mode. */
export const MAX_SHIFTS = 5;

/**
 * A shifted demand or supply curve. 'parallel' = the base curve moved by ΔQ (> 0 = increase,
 * follows the base curve when that changes); 'formula' = an independent line P = p0 + slope·Q.
 */
export interface MarketShift {
  id: string;
  target: 'demand' | 'supply';
  on: boolean;
  kind: 'parallel' | 'formula';
  dq: number;
  custom: { p0: number; slope: number };
}

export interface MarketState {
  equationForm: EquationForm;
  demand: Demand;
  supply: Supply;
  /** Whether the base curves are drawn and used ("Clear graph" switches both off). */
  curvesOn: { demand: boolean; supply: boolean };
  /** Up to MAX_SHIFTS shifts, applied in order (each new stage gives a new equilibrium). */
  shifts: MarketShift[];
  intervention: { type: InterventionType; amount: number };
  show: {
    cs: boolean;
    ps: boolean;
    dwl: boolean;
    wedge: boolean;
    incidence: boolean;
    elasticity: boolean;
    probe: boolean;
    trBox: boolean;
  };
  probePrice: number;
  axes: Axes;
}

/** A cost/price scenario relative to the base: ΔFC, Δ per-unit variable cost (shifts MC, AVC, ATC) and ΔP. */
export interface CostShift {
  id: string;
  on: boolean;
  dFC: number;
  dVC: number;
  dP: number;
}

export interface CostsState {
  run: 'short' | 'long';
  cost: CostParams;
  longRun: LongRunParams;
  plantCount: number;
  price: number;
  /** Up to MAX_SHIFTS cost/price shifts; the last active one is the current scenario. */
  shifts: CostShift[];
  show: {
    mc: boolean;
    atc: boolean;
    avc: boolean;
    afc: boolean;
    price: boolean;
    profit: boolean;
    keyPoints: boolean;
    totals: boolean;
    lrmc: boolean;
    scaleLabels: boolean;
  };
  axes: Axes;
}

export type PerfectShockKind = 'demand' | 'supply' | 'cost';

/**
 * A shock in perfect competition. `target` is missing in states saved before supply and cost shocks
 * existed: treat that as 'demand'.
 *   demand: ΔQ relative to the base demand D₀ (> 0 = increase)
 *   supply: ΔQ of market supply relative to the supply before the shock (> 0 = to the right)
 *   cost:   dVC, the change in each firm's variable cost per unit relative to the base costs
 */
export interface PerfectShift {
  id: string;
  on: boolean;
  target?: PerfectShockKind;
  dq: number;
  dVC?: number;
  /** Long run: entry/exit follows this shock (missing = true). Off: the path stops at the short-run equilibrium B. */
  adjust?: boolean;
}

export interface PerfectState {
  demand: Demand;
  supply: Supply;
  cost: CostParams;
  longRun: boolean;
  /** Up to MAX_SHIFTS shocks, applied in order (long run: short-run point B, then entry/exit to C). */
  shifts: PerfectShift[];
  show: { avc: boolean; profit: boolean };
  firmXMax: number;
  marketXMax: number;
  yMax: number;
}

export type MCKind = 'constant' | 'linear' | 'quadratic';

export interface MonopolyState {
  /** Demand (AR) coefficients by power of Q: P = d₀ + d₁Q + d₂Q² (constant, linear or quadratic). */
  demand: number[];
  /** Which curve the formula field shows and edits: demand (AR) or MR (the other is derived). */
  entry: 'demand' | 'mr';
  /** Shape of marginal cost. Each shape keeps its own coefficients, so switching back and forth loses nothing. */
  mcKind: MCKind;
  /** MC coefficients by power of Q per shape: constant [m₀], linear [m₀, m₁], quadratic [m₀, m₁, m₂]. */
  mc: Record<MCKind, number[]>;
  /** Fixed cost (only affects ATC and profit). */
  fc: number;
  show: { cs: boolean; ps: boolean; dwl: boolean; profit: boolean; competitive: boolean; atc: boolean };
  axes: Axes;
}

export interface CartelState {
  demand: Demand;
  firms: number;
  cost: CostParams;
  show: { cs: boolean; ps: boolean; dwl: boolean; competitive: boolean; profit: boolean; cheat: boolean; atc: boolean };
  industryXMax: number;
  firmXMax: number;
  yMax: number;
}

export interface OligopolyState {
  model: 'cartel' | 'kinked';
  cartel: CartelState;
  kink: KinkedParams;
  cost: CostParams;
  mcShift: number;
  show: { atc: boolean; profit: boolean; segmentLabels: boolean };
  axes: Axes;
}

export interface StructuresState {
  kind: 'perfect' | 'monopoly' | 'oligopoly';
  perfect: PerfectState;
  monopoly: MonopolyState;
  oligopoly: OligopolyState;
}

export interface ExternalitiesState {
  type: ExternalityType;
  demand: Demand;
  supply: Supply;
  e0: number;
  e1: number;
  show: { dwl: boolean; external: boolean; correction: boolean };
  axes: Axes;
}

export interface ModeStates {
  market: MarketState;
  costs: CostsState;
  structures: StructuresState;
  externalities: ExternalitiesState;
}

export interface PaneState extends ModeStates {
  mode: ModeId;
  /** User-drawn areas keyed by graph id. */
  customAreas: Record<string, CustomArea[]>;
  /** Legend toggles: hidden element keys per graph id ('c:<curve>', 'a:<area>', 'p:*' for points & notes). */
  hidden: Record<string, string[]>;
  /** Renamed labels per graph id: { 'curve:<id>' | 'point:<id>' | 'xtag:<id>' | 'ytag:<id>': text } (render/labels.ts). */
  labels: Record<string, Record<string, string>>;
}

export interface AppState {
  version: 1;
  layout: 'single' | 'double';
  active: number;
  panes: PaneState[];
  style: StyleSettings;
}

/** Updater given to modes: apply a pure function to the mode's own state. */
export type Updater<S> = (fn: (s: S) => S) => void;
