/**
 * Externalities with linear private curves.
 *   Demand = MPB:  P = a − b·Q        Supply = MPC:  P = c + d·Q
 * External cost (negative) or external benefit (positive) per unit: e(Q) = e0 + e1·Q
 *   Negative: MSC = MPC + e(Q) = (c + e0) + (d + e1)·Q,  MSB = MPB
 *   Positive: MSB = MPB + e(Q) = (a + e0) − (b − e1)·Q,  MSC = MPC
 * Market outcome: MPB = MPC. Social optimum: MSB = MSC.
 * A Pigouvian tax (negative) or subsidy (positive) equal to e(Q*) gets the market to Q*.
 */
import { Demand, Supply, Point, intersect, demandPrice, supplyPrice } from './linear';
import { Pt, integrate } from './math';

export type ExternalityType = 'negative' | 'positive';

export interface ExternalityInput {
  type: ExternalityType;
  demand: Demand;
  supply: Supply;
  e0: number;
  e1: number;
}

export interface ExternalityOutcome {
  msb: Demand;
  msc: Supply;
  market: Point | null;
  social: Point | null;
  /** Marginal external cost/benefit at the market quantity and at the optimum. */
  externalAtMarket: number;
  externalAtOptimum: number;
  /** Total external cost/benefit at the market quantity. */
  totalExternal: number;
  pigouvian: number;
  dwl: number;
  /** 'over' = market produces too much, 'under' = too little. */
  production: 'over' | 'under' | 'optimal';
  polygons: { dwl: Pt[]; external: Pt[] };
}

export const externalPerUnit = (x: ExternalityInput, q: number) => x.e0 + x.e1 * q;

export function externalityOutcome(x: ExternalityInput): ExternalityOutcome {
  const { demand: D, supply: S } = x;
  const msb: Demand = x.type === 'positive' ? { a: D.a + x.e0, b: D.b - x.e1 } : D;
  const msc: Supply = x.type === 'negative' ? { c: S.c + x.e0, d: S.d + x.e1 } : S;
  const market = intersect(D, S);
  const social = intersect(msb, msc);
  const qm = market?.q ?? 0;
  const qs = social?.q ?? 0;
  const externalAtMarket = externalPerUnit(x, qm);
  const externalAtOptimum = externalPerUnit(x, qs);
  const totalExternal = integrate((q) => externalPerUnit(x, q), 0, qm, 40);

  let dwl = 0;
  let dwlPoly: Pt[] = [];
  if (market && social) {
    if (x.type === 'negative' && qm > qs) {
      dwlPoly = [[qs, social.p], [qm, supplyPrice(msc, qm)], [qm, market.p]];
      dwl = 0.5 * (supplyPrice(msc, qm) - market.p) * (qm - qs);
    } else if (x.type === 'positive' && qs > qm) {
      dwlPoly = [[qm, demandPrice(msb, qm)], [qm, market.p], [qs, social.p]];
      dwl = 0.5 * (demandPrice(msb, qm) - market.p) * (qs - qm);
    }
  }

  const external: Pt[] =
    qm > 0
      ? x.type === 'negative'
        ? [[0, S.c], [qm, supplyPrice(S, qm)], [qm, supplyPrice(msc, qm)], [0, msc.c]]
        : [[0, D.a], [qm, demandPrice(D, qm)], [qm, demandPrice(msb, qm)], [0, msb.a]]
      : [];

  const eps = 1e-9;
  const production = Math.abs(qm - qs) < eps ? 'optimal' : qm > qs ? 'over' : 'under';

  return {
    msb,
    msc,
    market,
    social,
    externalAtMarket,
    externalAtOptimum,
    totalExternal,
    pigouvian: externalAtOptimum,
    dwl,
    production,
    polygons: { dwl: dwlPoly, external },
  };
}
