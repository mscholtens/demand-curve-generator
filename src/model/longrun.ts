/**
 * Long-run adjustment in a perfectly competitive, constant-cost industry (firm and market side by side).
 *
 * Every firm has the same cost curves, so in the long run entry and exit push the price to min ATC:
 * the long-run supply curve (LRS) is horizontal at P_LR = min ATC. Market supply in the short run is
 * the linear curve S; entry or exit shifts it in parallel.
 *
 *   Start: demand D₀ and supply S₀. If their equilibrium is not at P_LR, firms enter or exit until it is (point A).
 *   Each shock k, applied in order, moves the market from a long-run equilibrium to a short-run one and back:
 *     short run  B_k = D_k ∩ S_SR,k   — the number of firms is fixed; firms earn a profit (or make a loss)
 *     long run   C_k = D_k ∩ LRS_k    — entry (exit) shifts supply to S_k, the price returns to min ATC
 *   Shock kinds:
 *     demand  D_k = D₀ shifted by ΔQ (relative to D₀, like the Market mode); S_SR,k = S_(k−1)
 *     supply  S_SR,k = S_(k−1) shifted by ΔQ (an outside supply shock); demand and costs unchanged
 *     cost    every firm's variable cost per unit is ΔVC above the base cost (relative to the base): MC, AVC and ATC
 *             shift up by ΔVC − ΔVC_prev, so market supply shifts up by the same amount, and LRS moves to the new min ATC
 *   A shock with `adjust: false` stops at B_k (no entry or exit yet); the next shock starts from there. So both
 *   SRE → LRE → SRE (start off the long run, adjust to A, shock, stop at B) and LRE → SRE → LRE can be shown.
 */
import { type Demand, type Supply, type Point, intersect, demandQuantity, shiftDemand, shiftSupply } from './linear';
import { type CostParams, minATC, qMinATC, priceTakerOutcome, type PriceTakerOutcome } from './cost';

export type LRShockKind = 'demand' | 'supply' | 'cost';

export interface LRShift {
  /** Display name, e.g. "D_1". */
  name: string;
  kind: LRShockKind;
  /** Demand: ΔQ relative to D₀. Supply: ΔQ relative to the supply before the shock. */
  dq: number;
  /** Cost: change in variable cost per unit relative to the base cost. */
  dVC: number;
  /**
   * Whether entry/exit follows the shock (default true). When false the market stays at the short-run
   * equilibrium B_k: there is no C_k, and the next shock starts from B_k's supply.
   */
  adjust?: boolean;
}

export interface LRStage extends LRShift {
  D: Demand;
  /** Firm costs and long-run price after the shock. */
  k: CostParams;
  pLR: number;
  qLR: number;
  /** Supply in the short run (after the shock, before entry/exit) and in the long run (after). */
  sSR: Supply;
  sLR: Supply;
  /** Whether entry/exit follows (false: the path stays at B_k, `lr` is null and `sLR` = `sSR`). */
  adjust: boolean;
  /** Short-run equilibrium B_k and long-run equilibrium C_k (null when the curves don't cross or adjust is off). */
  sr: Point | null;
  lr: Point | null;
  /** The firm at the short-run price. */
  firmSR: PriceTakerOutcome | null;
}

export interface LongRunPath {
  /** Long-run price and firm output with the base costs. */
  pLR: number;
  qLR: number;
  /** Initial short-run equilibrium (D₀ ∩ S₀) and whether it is already the long-run equilibrium. */
  initial: Point | null;
  initialIsLR: boolean;
  /** Supply after the initial adjustment, and the long-run starting point A. */
  s0: Supply;
  a: Point | null;
  stages: LRStage[];
}

/** Parallel supply curve (slope of S) that crosses D at price p. */
export function supplyThrough(D: Demand, S: Supply, p: number): { S: Supply; pt: Point | null } {
  const q = demandQuantity(D, p);
  if (!(q > 0)) return { S, pt: null };
  return { S: { c: p - S.d * q, d: S.d }, pt: { q, p } };
}

export const shiftedCost = (k: CostParams, dVC: number): CostParams => ({ ...k, a: k.a + dVC });

export function longRunPath(D0: Demand, S0: Supply, k0: CostParams, shifts: LRShift[]): LongRunPath {
  const pLR = minATC(k0);
  const qLR = qMinATC(k0);
  const initial = intersect(D0, S0);
  const initialIsLR = !!initial && Math.abs(initial.p - pLR) < 1e-6 * Math.max(1, pLR);
  const start = initialIsLR ? { S: S0, pt: initial } : supplyThrough(D0, S0, pLR);
  const stages: LRStage[] = [];
  let D = D0;
  let k = k0;
  let S = start.S;
  for (const sh of shifts) {
    let sSR = S;
    if (sh.kind === 'demand') D = shiftDemand(D0, sh.dq);
    else if (sh.kind === 'supply') sSR = shiftSupply(S, sh.dq);
    else {
      const next = shiftedCost(k0, sh.dVC);
      sSR = { c: S.c + (next.a - k.a), d: S.d }; // every firm's MC moves up by the change, so market supply does too
      k = next;
    }
    const sr = intersect(D, sSR);
    const p = minATC(k);
    const adjust = sh.adjust ?? true;
    const after = adjust ? supplyThrough(D, sSR, p) : { S: sSR, pt: null };
    stages.push({
      ...sh,
      adjust,
      D,
      k,
      pLR: p,
      qLR: qMinATC(k),
      sSR,
      sLR: after.S,
      sr,
      lr: after.pt,
      firmSR: sr ? priceTakerOutcome(k, sr.p) : null,
    });
    S = after.S;
  }
  return { pLR, qLR, initial, initialIsLR, s0: start.S, a: start.pt, stages };
}

/**
 * Short run only (no entry or exit): every shock moves the market to a new short-run equilibrium on the
 * same number of firms. Demand shifts are relative to D₀, supply shocks accumulate, cost shifts move supply up.
 */
export function shortRunPath(D0: Demand, S0: Supply, k0: CostParams, shifts: LRShift[]) {
  let D = D0;
  let S = S0;
  let k = k0;
  const points = [{ D, S, k, eq: intersect(D, S) }];
  for (const sh of shifts) {
    if (sh.kind === 'demand') D = shiftDemand(D0, sh.dq);
    else if (sh.kind === 'supply') S = shiftSupply(S, sh.dq);
    else {
      const next = shiftedCost(k0, sh.dVC);
      S = { c: S.c + (next.a - k.a), d: S.d };
      k = next;
    }
    points.push({ D, S, k, eq: intersect(D, S) });
  }
  return points;
}
