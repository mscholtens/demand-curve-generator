/**
 * Competitive market: taxes and subsidies, incidence, welfare (consumer surplus, producer surplus,
 * deadweight loss) and elasticity. All formulas assume linear curves (see linear.ts).
 *
 * A per-unit tax t is modelled on sellers, so supply shifts up to P = (c + t) + d·Q.
 * A per-unit subsidy s shifts supply down to P = (c − s) + d·Q.
 * Incidence does not depend on who is legally taxed, so this gives the same split.
 */
import { Demand, Supply, Point, intersect, demandPrice, supplyPrice } from './linear';
import { Pt } from './math';

export type InterventionType = 'none' | 'tax' | 'subsidy';

export interface MarketOutcome {
  /** Equilibrium without the intervention (null = curves don't cross). */
  base: Point | null;
  type: InterventionType;
  amount: number;
  /** Traded quantity with the intervention. */
  q: number;
  /** Price paid by buyers. */
  pBuyer: number;
  /** Price received by sellers. */
  pSeller: number;
  cs: number;
  ps: number;
  /** Tax revenue (0 unless tax). */
  revenue: number;
  /** Government cost of a subsidy (0 unless subsidy). */
  govCost: number;
  dwl: number;
  /** CS + PS + revenue − government cost. */
  totalSurplus: number;
  /** Surplus values without the intervention, for comparison. */
  cs0: number;
  ps0: number;
  /** Per-unit burden (tax) or benefit (subsidy) on each side, as positive numbers. */
  buyerIncidence: number;
  sellerIncidence: number;
  /** Shares of the tax/subsidy borne/received by buyers and sellers (0–1). */
  buyerShare: number;
  sellerShare: number;
  polygons: {
    cs: Pt[];
    ps: Pt[];
    wedge: Pt[]; // tax revenue or subsidy cost rectangle
    buyerPart: Pt[]; // part of the wedge between pBuyer and the old price
    sellerPart: Pt[]; // part of the wedge between the old price and pSeller
    dwl: Pt[];
  };
}

/**
 * Producer surplus at seller price pS and quantity q. When supply starts below P = 0 (c < 0),
 * only the part above the quantity axis counts: the first −c/d units are supplied at a price of 0.
 */
export function producerSurplus(S: Supply, pS: number, q: number): { value: number; polygon: Pt[] } {
  if (!(q > 0)) return { value: 0, polygon: [] };
  if (S.c >= 0) return { value: 0.5 * (pS - S.c) * q, polygon: [[0, pS], [q, pS], [0, S.c]] };
  const q0 = Math.min(q, -S.c / S.d);
  return {
    value: pS * q0 + 0.5 * pS * (q - q0),
    polygon: [[0, pS], [q, pS], [q0, 0], [0, 0]],
  };
}

const rect = (q: number, y1: number, y2: number): Pt[] => [
  [0, y1],
  [q, y1],
  [q, y2],
  [0, y2],
];

export function marketOutcome(D: Demand, S: Supply, type: InterventionType, amount: number): MarketOutcome {
  const base = intersect(D, S);
  const t = type === 'none' ? 0 : Math.max(0, amount);
  const q0 = base?.q ?? 0;
  const p0 = base?.p ?? 0;
  const cs0 = base ? 0.5 * (D.a - p0) * q0 : 0;
  const ps0 = base ? producerSurplus(S, p0, q0).value : 0;

  // Effective supply curve faced by buyers.
  const Seff: Supply = { c: type === 'subsidy' ? S.c - t : S.c + t, d: S.d };
  const e = intersect(D, Seff);
  const q = e?.q ?? 0;
  const pBuyer = e ? e.p : D.a;
  const pSeller = e ? supplyPrice(S, q) : S.c;

  const cs = 0.5 * (D.a - pBuyer) * q;
  const psCalc = producerSurplus(S, pSeller, q);
  const ps = psCalc.value;
  const revenue = type === 'tax' ? t * q : 0;
  const govCost = type === 'subsidy' ? t * q : 0;
  const totalSurplus = cs + ps + revenue - govCost;
  const dwl = Math.max(0, cs0 + ps0 - totalSurplus);

  const buyerIncidence = type === 'subsidy' ? p0 - pBuyer : pBuyer - p0;
  const sellerIncidence = type === 'subsidy' ? pSeller - p0 : p0 - pSeller;
  const share = D.b / (D.b + S.d); // buyers' share for linear curves
  const buyerShare = t > 0 ? share : 0;
  const sellerShare = t > 0 ? 1 - share : 0;

  const polygons: MarketOutcome['polygons'] = {
    cs: q > 0 ? [[0, D.a], [0, pBuyer], [q, pBuyer]] : [],
    ps: psCalc.polygon,
    wedge: q > 0 && t > 0 ? rect(q, pBuyer, pSeller) : [],
    buyerPart: q > 0 && t > 0 ? rect(q, pBuyer, p0) : [],
    sellerPart: q > 0 && t > 0 ? rect(q, p0, pSeller) : [],
    dwl: [],
  };
  if (base && t > 0) {
    polygons.dwl = q > 0 ? [[q, pBuyer], [q0, p0], [q, pSeller]] : [[0, D.a], [q0, p0], [0, Math.max(0, S.c)]];
  }

  return {
    base,
    type,
    amount: t,
    q,
    pBuyer,
    pSeller,
    cs,
    ps,
    revenue,
    govCost,
    dwl,
    totalSurplus,
    cs0,
    ps0,
    buyerIncidence,
    sellerIncidence,
    buyerShare,
    sellerShare,
    polygons,
  };
}

// ---- Elasticity -----------------------------------------------------------------

/** Point price elasticity of demand at quantity q: (dQ/dP)·(P/Q) = −P/(b·Q). Negative. */
export function demandElasticity(D: Demand, q: number): number {
  const p = demandPrice(D, q);
  return -p / (D.b * q);
}

/** Point price elasticity of supply at quantity q: P/(d·Q). */
export function supplyElasticity(S: Supply, q: number): number {
  const p = supplyPrice(S, q);
  return p / (S.d * q);
}

/** Midpoint (arc) elasticity between two points. */
export function arcElasticity(a: Point, b: Point): number {
  const dq = (b.q - a.q) / ((a.q + b.q) / 2);
  const dp = (b.p - a.p) / ((a.p + b.p) / 2);
  return dq / dp;
}

export type ElasticityClass = 'perfectly inelastic' | 'inelastic' | 'unit elastic' | 'elastic' | 'perfectly elastic';

export function classifyElasticity(e: number): ElasticityClass {
  const m = Math.abs(e);
  if (!Number.isFinite(m)) return 'perfectly elastic';
  if (m < 1e-9) return 'perfectly inelastic';
  if (Math.abs(m - 1) < 1e-6) return 'unit elastic';
  return m > 1 ? 'elastic' : 'inelastic';
}

/** Unit-elastic point of linear demand: the midpoint of the curve. */
export const unitElasticPoint = (D: Demand): Point => ({ q: D.a / (2 * D.b), p: D.a / 2 });
