/**
 * Kinked demand curve oligopoly (Sweezy model).
 *
 * Demand kinks at the current price/quantity (Q*, P*):
 *   above P* (Q < Q*): rivals don't follow a price rise → elastic segment, slope bUpper (small)
 *   below P* (Q > Q*): rivals match a price cut → inelastic segment, slope bLower (large)
 * MR has a vertical gap at Q* between P* − bLower·Q* (bottom) and P* − bUpper·Q* (top).
 * If MC passes through the gap, the profit-maximising price stays at P*.
 */
import { bisect } from './math';

export interface KinkedParams {
  p: number;
  q: number;
  bUpper: number;
  bLower: number;
}

export function kinkedDemand(K: KinkedParams, q: number): number {
  return q <= K.q ? K.p - K.bUpper * (q - K.q) : K.p - K.bLower * (q - K.q);
}

/** MR of the upper (elastic) segment, valid for Q < Q*. */
export const mrUpper = (K: KinkedParams, q: number) => K.p + K.bUpper * K.q - 2 * K.bUpper * q;
/** MR of the lower (inelastic) segment, valid for Q > Q*. */
export const mrLower = (K: KinkedParams, q: number) => K.p + K.bLower * K.q - 2 * K.bLower * q;

export const gapTop = (K: KinkedParams) => mrUpper(K, K.q);
export const gapBottom = (K: KinkedParams) => mrLower(K, K.q);
/** Quantity where the lower demand segment reaches P = 0. */
export const lowerChoke = (K: KinkedParams) => K.q + K.p / K.bLower;

export interface KinkedOutcome {
  q: number;
  p: number;
  inGap: boolean;
  mcAtKink: number;
  gapTop: number;
  gapBottom: number;
  /** 'kink', 'raise' (MC above the gap → higher price) or 'cut' (MC below the gap → lower price). */
  regime: 'kink' | 'raise' | 'cut';
}

export function kinkedOutcome(K: KinkedParams, mcFn: (q: number) => number): KinkedOutcome {
  const top = gapTop(K);
  const bottom = gapBottom(K);
  const m = mcFn(K.q);
  if (m <= top + 1e-9 && m >= bottom - 1e-9) {
    return { q: K.q, p: K.p, inGap: true, mcAtKink: m, gapTop: top, gapBottom: bottom, regime: 'kink' };
  }
  if (m > top) {
    const q = bisect((x) => mrUpper(K, x) - mcFn(x), 1e-9, K.q) ?? 0;
    return { q, p: kinkedDemand(K, q), inGap: false, mcAtKink: m, gapTop: top, gapBottom: bottom, regime: 'raise' };
  }
  const q = bisect((x) => mrLower(K, x) - mcFn(x), K.q, lowerChoke(K)) ?? K.q;
  return { q, p: kinkedDemand(K, q), inGap: false, mcAtKink: m, gapTop: top, gapBottom: bottom, regime: 'cut' };
}
