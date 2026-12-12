/**
 * Firm cost curves.
 *
 * Short run: cubic total cost   TC(q) = FC + a·q − b·q² + c·q³
 *   VC  = a·q − b·q² + c·q³
 *   AFC = FC/q,  AVC = a − b·q + c·q²,  ATC = AFC + AVC
 *   MC  = a − 2b·q + 3c·q²
 * With c > 0 and a > b²/(3c), MC stays positive and MC, AVC and ATC are all U-shaped.
 * Setting b = c = 0 gives constant MC (= a), used by the monopoly "constant MC" option.
 *
 * Long run: LRATC(q) = A − B·q + C·q² (economies, then diseconomies of scale).
 *   Each plant size q_k has a short-run ATC tangent to LRATC at q_k:
 *   SRATC_k(q) = LRATC(q) + λ·(q − q_k)²/q   (≥ LRATC, equal and tangent at q_k, → ∞ as q → 0)
 */
import { bisect, goldenMin } from './math';

export interface CostParams {
  fc: number;
  a: number;
  b: number;
  c: number;
}

export const variableCost = (k: CostParams, q: number) => k.a * q - k.b * q * q + k.c * q * q * q;
export const totalCost = (k: CostParams, q: number) => k.fc + variableCost(k, q);
export const afc = (k: CostParams, q: number) => k.fc / q;
export const avc = (k: CostParams, q: number) => k.a - k.b * q + k.c * q * q;
export const atc = (k: CostParams, q: number) => afc(k, q) + avc(k, q);
export const mc = (k: CostParams, q: number) => k.a - 2 * k.b * q + 3 * k.c * q * q;

/** True when the parameters give U-shaped curves with positive MC. */
export function isValidCubic(k: CostParams): boolean {
  return k.c > 0 && k.b >= 0 && k.a - (k.b * k.b) / (3 * k.c) > 0 && k.fc >= 0;
}

export const qMinMC = (k: CostParams) => (k.c > 0 ? Math.max(0, k.b / (3 * k.c)) : 0);
export const qMinAVC = (k: CostParams) => (k.c > 0 ? Math.max(0, k.b / (2 * k.c)) : 0);
export const minAVC = (k: CostParams) => avc(k, qMinAVC(k));
export const minMC = (k: CostParams) => mc(k, qMinMC(k));

/**
 * Quantity at minimum ATC (the break-even point, where MC = ATC).
 * Solves dATC/dq = 0  ⇔  2c·q³ − b·q² − FC = 0. Returns NaN when ATC has no minimum.
 */
export function qMinATC(k: CostParams): number {
  if (k.fc <= 0) return qMinAVC(k);
  if (k.c <= 0) return NaN;
  const g = (q: number) => 2 * k.c * q ** 3 - k.b * q * q - k.fc;
  let hi = 1;
  while (g(hi) < 0 && hi < 1e7) hi *= 2;
  return bisect(g, 1e-9, hi) ?? NaN;
}
export const minATC = (k: CostParams) => atc(k, qMinATC(k));

/**
 * Short-run supply of a price-taking firm: produce where P = MC on the rising part of MC,
 * provided P ≥ min AVC; otherwise shut down (q = 0).
 */
export function firmSupply(k: CostParams, p: number): number {
  if (k.c <= 0) return NaN;
  if (p < minAVC(k) - 1e-12) return 0;
  // 3c·q² − 2b·q + (a − p) = 0, larger root
  const disc = 4 * k.b * k.b - 12 * k.c * (k.a - p);
  if (disc < 0) return 0;
  return (2 * k.b + Math.sqrt(disc)) / (6 * k.c);
}

export type FirmStatus = 'profit' | 'break-even' | 'loss (operate)' | 'shut down';

export interface PriceTakerOutcome {
  p: number;
  q: number;
  revenue: number;
  cost: number;
  variableCost: number;
  profit: number;
  atcAtQ: number;
  avcAtQ: number;
  status: FirmStatus;
}

export function priceTakerOutcome(k: CostParams, p: number): PriceTakerOutcome {
  const q = firmSupply(k, p);
  const produces = q > 0;
  const revenue = produces ? p * q : 0;
  const vc = produces ? variableCost(k, q) : 0;
  const cost = k.fc + vc;
  const profit = revenue - cost;
  const scale = Math.max(1, Math.abs(cost));
  let status: FirmStatus;
  if (!produces) status = 'shut down';
  else if (Math.abs(profit) < 1e-6 * scale) status = 'break-even';
  else status = profit > 0 ? 'profit' : 'loss (operate)';
  return {
    p,
    q,
    revenue,
    cost,
    variableCost: vc,
    profit,
    atcAtQ: produces ? atc(k, q) : NaN,
    avcAtQ: produces ? avc(k, q) : NaN,
    status,
  };
}

// ---- Long run ---------------------------------------------------------------------

export interface LongRunParams {
  A: number;
  B: number;
  C: number;
  /** Curvature of the short-run ATC curves around their tangency point. */
  lambda: number;
}

export const lratc = (lr: LongRunParams, q: number) => lr.A - lr.B * q + lr.C * q * q;
export const lrmc = (lr: LongRunParams, q: number) => lr.A - 2 * lr.B * q + 3 * lr.C * q * q;
/** Minimum efficient scale. */
export const qMinLRATC = (lr: LongRunParams) => lr.B / (2 * lr.C);
export const minLRATC = (lr: LongRunParams) => lratc(lr, qMinLRATC(lr));
export const sratc = (lr: LongRunParams, q: number, qk: number) => lratc(lr, q) + (lr.lambda * (q - qk) ** 2) / q;
export const srmc = (lr: LongRunParams, q: number, qk: number) => lrmc(lr, q) + 2 * lr.lambda * (q - qk);

export function isValidLongRun(lr: LongRunParams): boolean {
  return lr.C > 0 && lr.B >= 0 && minLRATC(lr) > 0 && lr.lambda > 0;
}

/** Long-run output of a price-taking firm: P = LRMC (rising part) if P ≥ min LRATC, else exit (0). */
export function longRunSupply(lr: LongRunParams, p: number): number {
  if (p < minLRATC(lr) - 1e-12) return 0;
  const disc = 4 * lr.B * lr.B - 12 * lr.C * (lr.A - p);
  if (disc < 0) return 0;
  return (2 * lr.B + Math.sqrt(disc)) / (6 * lr.C);
}

/** Plant sizes (tangency quantities) for drawing `n` SRATC curves around the minimum efficient scale. */
export function plantSizes(lr: LongRunParams, n: number): number[] {
  const qm = qMinLRATC(lr);
  if (n <= 1) return [qm];
  return Array.from({ length: n }, (_, i) => qm * (0.35 + (1.5 * i) / (n - 1)));
}

/** Numeric minimum of any function, exposed for tests and generic use. */
export const argMin = goldenMin;
