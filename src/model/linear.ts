/**
 * Linear demand and supply.
 *
 * Convention (used everywhere in the app): price as a function of quantity.
 *   Demand: P = a − b·Q   (a = price intercept / choke price, b > 0)
 *   Supply: P = c + d·Q   (c = price intercept ≥ 0, d > 0)
 *
 * The "quantity form" (Qd = e − f·P, Qs = g + h·P) is only a display/input
 * convenience; conversions are below.
 */
import { fmt } from './math';

export interface Demand {
  a: number;
  b: number;
}
export interface Supply {
  c: number;
  d: number;
}
export interface Point {
  q: number;
  p: number;
}

export const demandPrice = (D: Demand, q: number) => D.a - D.b * q;
export const demandQuantity = (D: Demand, p: number) => (D.a - p) / D.b;
export const supplyPrice = (S: Supply, q: number) => S.c + S.d * q;
export const supplyQuantity = (S: Supply, p: number) => (p - S.c) / S.d;

/** Quantity demanded at P = 0. */
export const demandQIntercept = (D: Demand) => D.a / D.b;
/** Quantity supplied at P = 0 (≤ 0 when the supply curve starts at a positive price). */
export const supplyQIntercept = (S: Supply) => -S.c / S.d;

/** Horizontal shift by dq (dq > 0 = rightward = increase in demand). */
export const shiftDemand = (D: Demand, dq: number): Demand => ({ a: D.a + D.b * dq, b: D.b });
/** Horizontal shift by dq (dq > 0 = rightward = increase in supply). */
export const shiftSupply = (S: Supply, dq: number): Supply => ({ c: S.c - S.d * dq, d: S.d });

/** Intersection of demand and supply; null when they don't cross at a positive quantity. */
export function intersect(D: Demand, S: Supply): Point | null {
  const q = (D.a - S.c) / (D.b + S.d);
  if (!(q > 0) || !Number.isFinite(q)) return null;
  return { q, p: demandPrice(D, q) };
}

// ---- Quantity-form conversions ------------------------------------------------

/** Qd = e − f·P */
export const demandToQForm = (D: Demand) => ({ e: D.a / D.b, f: 1 / D.b });
export const demandFromQForm = (e: number, f: number): Demand => ({ a: e / f, b: 1 / f });
/** Qs = g + h·P */
export const supplyToQForm = (S: Supply) => ({ g: -S.c / S.d, h: 1 / S.d });
export const supplyFromQForm = (g: number, h: number): Supply => ({ c: -g / h, d: 1 / h });

// ---- Equation strings ---------------------------------------------------------

function term(coef: number, v: string, first = false): string {
  const sign = coef < 0 ? '−' : '+';
  const abs = Math.abs(coef);
  const c = abs === 1 ? '' : fmt(abs, 3);
  if (first) return `${coef < 0 ? '−' : ''}${c}${v}`;
  return ` ${sign} ${c}${v}`;
}

function linearEq(lhs: string, constant: number, slope: number, v: string): string {
  if (Math.abs(constant) < 1e-12) return `${lhs} = ${term(slope, v, true)}`;
  return `${lhs} = ${fmt(constant, 3)}${term(slope, v)}`;
}

export type EquationForm = 'price' | 'quantity';

export function demandEquation(D: Demand, form: EquationForm, name = 'D'): string {
  if (form === 'price') return linearEq('P', D.a, -D.b, 'Q');
  const { e, f } = demandToQForm(D);
  return linearEq(`Q${name === 'D' ? 'd' : ''}`, e, -f, 'P');
}

export function supplyEquation(S: Supply, form: EquationForm): string {
  if (form === 'price') return linearEq('P', S.c, S.d, 'Q');
  const { g, h } = supplyToQForm(S);
  return linearEq('Qs', g, h, 'P');
}

/** Generic "P = a + b·Q" string for any linear curve given intercept and slope. */
export function priceEquation(intercept: number, slope: number, lhs = 'P'): string {
  return linearEq(lhs, intercept, slope, 'Q');
}
