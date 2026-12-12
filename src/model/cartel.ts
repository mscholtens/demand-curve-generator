/**
 * Cartel (collusive oligopoly) with n identical firms.
 *   Market demand P = a − b·Q, cartel MR = a − 2b·Q.
 *   Industry MC = horizontal sum of the firms' MC with output split equally: MC_ind(Q) = MC_firm(Q/n).
 *   The cartel sets MR = MC_ind  →  Q*_fix, then p*_fix from demand; each firm gets quota q*_fix = Q*_fix/n.
 *   A single firm that cheats (while the others keep to their quota) takes p*_fix as given (MR = p*_fix)
 *   and produces where p*_fix = MC_firm → q_cheat > q*_fix. The extra profit is the incentive to cheat.
 */
import { Demand, demandPrice } from './linear';
import { CostParams, mc, atc, totalCost, variableCost, firmSupply } from './cost';
import { Pt, downCrossing, integrate, sample } from './math';
import { marginalRevenue } from './monopoly';

export interface CartelOutcome {
  /** Cartel output (industry) and price. */
  Q: number;
  p: number;
  /** Quota per firm. */
  q: number;
  mcAtQuota: number;
  atcAtQuota: number;
  profitQuota: number;
  /** Output and profit of a single firm that cheats at p*_fix. */
  qCheat: number;
  profitCheat: number;
  cheatGain: number;
  /** Competitive benchmark: P = industry MC. */
  Qc: number;
  pc: number;
  cs: number;
  ps: number;
  dwl: number;
  csCompetitive: number;
  psCompetitive: number;
  industryProfit: number;
  polygons: { cs: Pt[]; ps: Pt[]; dwl: Pt[]; profit: Pt[]; cheat: Pt[] };
}

export const industryMC = (k: CostParams, n: number, Q: number) => mc(k, Q / n);

export function cartelOutcome(D: Demand, k: CostParams, n: number): CartelOutcome {
  const mcInd = (Q: number) => industryMC(k, n, Q);
  const Q = downCrossing((x) => marginalRevenue(D, x) - mcInd(x), 1e-9, D.a / (2 * D.b)) ?? 0;
  const Qc = downCrossing((x) => demandPrice(D, x) - mcInd(x), 1e-9, D.a / D.b) ?? 0;
  const p = Q > 0 ? demandPrice(D, Q) : D.a;
  const pc = Qc > 0 ? demandPrice(D, Qc) : D.a;
  const q = Q / n;
  const atcAtQuota = q > 0 ? atc(k, q) : NaN;
  const profitQuota = q > 0 ? p * q - totalCost(k, q) : -k.fc;
  const supplied = firmSupply(k, p);
  const qCheat = Number.isFinite(supplied) && supplied > q ? supplied : q;
  const profitCheat = qCheat > 0 ? p * qCheat - totalCost(k, qCheat) : -k.fc;

  const cs = 0.5 * (D.a - p) * Q;
  const ps = Q > 0 ? p * Q - n * variableCost(k, q) : 0;
  const csCompetitive = 0.5 * (D.a - pc) * Qc;
  const psCompetitive = Qc > 0 ? pc * Qc - n * variableCost(k, Qc / n) : 0;
  const dwl = Qc > Q ? integrate((x) => demandPrice(D, x) - mcInd(x), Q, Qc) : 0;

  const polygons = {
    cs: Q > 0 ? ([[0, D.a], [0, p], [Q, p]] as Pt[]) : [],
    ps: Q > 0 ? ([[0, p], [Q, p], ...sample(mcInd, Q, 0, 60)] as Pt[]) : [],
    dwl: Qc > Q ? ([...sample((x) => demandPrice(D, x), Q, Qc, 40), ...sample(mcInd, Qc, Q, 60)] as Pt[]) : [],
    profit: q > 0 && Number.isFinite(atcAtQuota) ? ([[0, p], [q, p], [q, atcAtQuota], [0, atcAtQuota]] as Pt[]) : [],
    cheat: qCheat > q ? ([[q, p], [qCheat, p], ...sample((x) => mc(k, x), qCheat, q, 60)] as Pt[]) : [],
  };

  return {
    Q,
    p,
    q,
    mcAtQuota: mc(k, q),
    atcAtQuota,
    profitQuota,
    qCheat,
    profitCheat,
    cheatGain: profitCheat - profitQuota,
    Qc,
    pc,
    cs,
    ps,
    dwl,
    csCompetitive,
    psCompetitive,
    industryProfit: n * profitQuota,
    polygons,
  };
}
