/**
 * Monopoly with polynomial demand P(Q) = d₀ + d₁Q + d₂Q² (constant, linear or quadratic), so
 * TR = P·Q and MR = d₀ + 2d₁Q + 3d₂Q² (constant, linear or quadratic), and any cost function from cost.ts.
 * Profit maximisation sets MR = MC (the crossing with the highest profit). The competitive benchmark sets P = MC.
 * A constant "demand" (d₁ = d₂ = 0) is a perfectly elastic demand: MR = P, as for a price taker.
 */
import type { Demand } from './linear';
import { type CostParams, mc, atc, totalCost, variableCost } from './cost';
import { type Pt, findRoots, integrate, sample } from './math';

/** Demand coefficients by power of Q: P = d[0] + d[1]·Q + d[2]·Q². */
export type PolyDemand = number[];

export const linearToPoly = (D: Demand): PolyDemand => [D.a, -D.b];
export const polyPrice = (d: PolyDemand, q: number) => (d[0] ?? 0) + (d[1] ?? 0) * q + (d[2] ?? 0) * q * q;
/** MR coefficients: d(P·Q)/dQ. */
export const mrCoeffs = (d: PolyDemand): number[] => d.map((c, i) => (i + 1) * c);
/** Demand (AR) from MR coefficients: AR = TR/Q with TR = ∫MR. */
export const demandFromMR = (m: number[]): PolyDemand => m.map((c, i) => c / (i + 1));
export const polyMR = (d: PolyDemand, q: number) => polyPrice(mrCoeffs(d), q);
const slopeAt = (d: PolyDemand, q: number) => (d[1] ?? 0) + 2 * (d[2] ?? 0) * q;

export const isHorizontal = (d: PolyDemand) => !(d[1] ?? 0) && !(d[2] ?? 0);

/**
 * End of the economically meaningful part of demand: the first Q > 0 where P reaches 0 or stops falling.
 * Infinity for horizontal demand.
 */
export function demandEnd(d: PolyDemand): number {
  if (isHorizontal(d)) return Infinity;
  const [a, b = 0, c = 0] = d;
  const cands: number[] = [];
  if (c === 0) cands.push(-a / b);
  else {
    const disc = b * b - 4 * c * a;
    if (disc >= 0) for (const r of [(-b - Math.sqrt(disc)) / (2 * c), (-b + Math.sqrt(disc)) / (2 * c)]) cands.push(r);
    cands.push(-b / (2 * c)); // vertex: where a convex demand stops falling
  }
  const pos = cands.filter((x) => x > 1e-9);
  return pos.length ? Math.min(...pos) : Infinity;
}

/** Demand must have a positive price intercept and fall (or be horizontal) over its meaningful range. */
export function isValidDemandPoly(d: PolyDemand): boolean {
  const [a, b = 0, c = 0] = d;
  if (!(a > 0) || d.length > 3) return false;
  if (isHorizontal(d)) return true;
  if (b > 0) return false;
  if (b === 0 && c >= 0) return false;
  return Number.isFinite(demandEnd(d));
}

export const marginalRevenue = (D: Demand, q: number) => D.a - 2 * D.b * q;

export interface MonopolyOutcome {
  qm: number;
  pm: number;
  mcAtQm: number;
  atcAtQm: number;
  profit: number;
  qc: number;
  pc: number;
  cs: number;
  ps: number;
  dwl: number;
  csCompetitive: number;
  psCompetitive: number;
  /** Lerner index (P − MC)/P. */
  lerner: number;
  /** Price elasticity of demand at the monopoly point (−∞ for horizontal demand). */
  elasticity: number;
  /** End of the demand curve used for the search (finite even for horizontal demand). */
  qEnd: number;
  polygons: { cs: Pt[]; ps: Pt[]; dwl: Pt[]; profit: Pt[] };
}

export function monopolyOutcome(demand: Demand | PolyDemand, k: CostParams): MonopolyOutcome {
  const d = Array.isArray(demand) ? demand : linearToPoly(demand);
  const P = (q: number) => polyPrice(d, q);
  const MR = (q: number) => polyMR(d, q);
  // Search range: the end of demand, or (horizontal demand) where MC overtakes the price.
  let qEnd = demandEnd(d);
  if (!Number.isFinite(qEnd)) {
    qEnd = 1;
    while (mc(k, qEnd) <= d[0] && qEnd < 1e7) qEnd *= 2;
  }
  const profitAt = (q: number) => P(q) * q - totalCost(k, q);
  const downs = (f: (q: number) => number) => {
    const h = qEnd * 1e-5;
    return findRoots(f, 1e-9, qEnd, 1200).filter((r) => f(r - h) > 0 || f(r + h) < 0);
  };
  const mrRoots = downs((q) => MR(q) - mc(k, q));
  const qm = mrRoots.length ? mrRoots.reduce((best, q) => (profitAt(q) > profitAt(best) ? q : best)) : 0;
  const pcRoots = downs((q) => P(q) - mc(k, q));
  const qc = pcRoots.length ? pcRoots[pcRoots.length - 1] : 0;
  const pm = qm > 0 ? P(qm) : d[0];
  const pc = qc > 0 ? P(qc) : d[0];
  const mcAtQm = mc(k, qm);
  const hasAtc = k.fc > 0 || k.c !== 0 || k.b !== 0;
  const atcAtQm = qm > 0 && hasAtc ? atc(k, qm) : qm > 0 ? k.a : NaN;
  const profit = qm > 0 ? profitAt(qm) : -k.fc;

  const area = (q: number, p: number) => (q > 0 ? integrate(P, 0, q) - p * q : 0);
  const cs = area(qm, pm);
  const ps = qm > 0 ? pm * qm - variableCost(k, qm) : 0;
  const csCompetitive = area(qc, pc);
  const psCompetitive = qc > 0 ? pc * qc - variableCost(k, qc) : 0;
  const dwl = qc > qm ? integrate((q) => P(q) - mc(k, q), qm, qc) : 0;

  const mcPath = sample((q) => mc(k, q), 0, qm, 60);
  const polygons = {
    cs: qm > 0 && !isHorizontal(d) ? ([...sample(P, 0, qm, 60), [qm, pm], [0, pm]] as Pt[]) : [],
    ps: qm > 0 ? ([[0, pm], [qm, pm], ...mcPath.reverse()] as Pt[]) : [],
    dwl: qc > qm ? ([...sample(P, qm, qc, 40), ...sample((q) => mc(k, q), qc, qm, 60)] as Pt[]) : [],
    profit:
      qm > 0 && Number.isFinite(atcAtQm)
        ? ([
            [0, pm],
            [qm, pm],
            [qm, atcAtQm],
            [0, atcAtQm],
          ] as Pt[])
        : [],
  };

  const slope = slopeAt(d, qm);
  return {
    qm,
    pm,
    mcAtQm,
    atcAtQm,
    profit,
    qc,
    pc,
    cs,
    ps,
    dwl,
    csCompetitive,
    psCompetitive,
    lerner: qm > 0 ? (pm - mcAtQm) / pm : NaN,
    elasticity: qm > 0 ? (slope === 0 ? -Infinity : pm / (qm * slope)) : NaN,
    qEnd,
    polygons,
  };
}
