/**
 * Monopoly with linear demand P = a − b·Q, so MR = a − 2b·Q, and any cost function from cost.ts.
 * Profit maximisation sets MR = MC. The competitive benchmark sets P = MC.
 */
import { Demand, demandPrice } from './linear';
import { CostParams, mc, atc, totalCost, variableCost } from './cost';
import { Pt, downCrossing, integrate, sample } from './math';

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
  /** Price elasticity of demand at the monopoly point. */
  elasticity: number;
  polygons: { cs: Pt[]; ps: Pt[]; dwl: Pt[]; profit: Pt[] };
}

export function monopolyOutcome(D: Demand, k: CostParams): MonopolyOutcome {
  const qChoke = D.a / D.b;
  const qm = downCrossing((q) => marginalRevenue(D, q) - mc(k, q), 1e-9, D.a / (2 * D.b)) ?? 0;
  const qc = downCrossing((q) => demandPrice(D, q) - mc(k, q), 1e-9, qChoke) ?? 0;
  const pm = qm > 0 ? demandPrice(D, qm) : D.a;
  const pc = qc > 0 ? demandPrice(D, qc) : D.a;
  const mcAtQm = mc(k, qm);
  const hasAtc = k.fc > 0 || k.c > 0 || k.b !== 0;
  const atcAtQm = qm > 0 && hasAtc ? atc(k, qm) : qm > 0 ? k.a : NaN;
  const profit = qm > 0 ? pm * qm - totalCost(k, qm) : -k.fc;

  const cs = 0.5 * (D.a - pm) * qm;
  const ps = qm > 0 ? pm * qm - variableCost(k, qm) : 0;
  const csCompetitive = 0.5 * (D.a - pc) * qc;
  const psCompetitive = qc > 0 ? pc * qc - variableCost(k, qc) : 0;
  const dwl = qc > qm ? integrate((q) => demandPrice(D, q) - mc(k, q), qm, qc) : 0;

  const mcPath = sample((q) => mc(k, q), 0, qm, 60);
  const polygons = {
    cs: qm > 0 ? ([[0, D.a], [0, pm], [qm, pm]] as Pt[]) : [],
    ps: qm > 0 ? ([[0, pm], [qm, pm], ...mcPath.reverse()] as Pt[]) : [],
    dwl:
      qc > qm
        ? ([...sample((q) => demandPrice(D, q), qm, qc, 40), ...sample((q) => mc(k, q), qc, qm, 60)] as Pt[])
        : [],
    profit:
      qm > 0 && Number.isFinite(atcAtQm)
        ? ([[0, pm], [qm, pm], [qm, atcAtQm], [0, atcAtQm]] as Pt[])
        : [],
  };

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
    elasticity: qm > 0 ? -pm / (D.b * qm) : NaN,
    polygons,
  };
}
