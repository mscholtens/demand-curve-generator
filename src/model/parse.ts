/**
 * Parser for curve formulas typed by the user.
 *
 * Linear curves (Market, Perfect competition, Cartel, Externalities):
 *   "P = 100 - 2Q", "Qd = 50 - 0.5P", "Qs = -10 + P", "2P = 200 - 4Q", "P = 2(50 - Q)", "100 - 2Q"
 * Polynomial curves (monopoly demand/MR, cost functions):
 *   "MR = 100 - 4Q", "P = 120 - 2Q + 0.01Q^2", "MC = 10 + 2q", "TC = 100 + 30q - 4q² + 0.25q³", "LRATC = 50 - 4q + 0.2q^2"
 *
 * Variables: P (also Pd, Ps) and Q (also Qd, Qs, q), case-insensitive. A named left-hand side
 * (MR, MC, TC, VC, AR, ATC, LRATC, MEC, MEB, …) stands for the curve itself. Without "=", the text is read as "P = …".
 * Supports + − * / ^ ² ³ parentheses, implicit multiplication ("2Q", "0.5(…)", "Q(…)") and the Unicode minus sign.
 * P may only appear linearly (no P·Q or P²), and the result is solved for P (or the name) as a polynomial in Q.
 */
import type { Demand, Supply } from './linear';

/** Highest supported power of Q. */
const MAX_DEGREE = 3;

/** An expression p·P + Σ q[i]·Q^i. */
interface Expr {
  p: number;
  q: number[];
}

type Token = { t: 'num'; v: number } | { t: 'var'; v: 'P' | 'Q' } | { t: 'name'; v: string } | { t: 'op'; v: string };

export class FormulaError extends Error {}

const VAR_NAMES: Record<string, 'P' | 'Q'> = { P: 'P', PD: 'P', PS: 'P', Q: 'Q', QD: 'Q', QS: 'Q' };

function tokenize(src: string): Token[] {
  const s = src.replace(/[−–]/g, '-').replace(/[·×]/g, '*').replace(/,/g, '.').replace(/²/g, '^2').replace(/³/g, '^3');
  const out: Token[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (/[0-9.]/.test(ch)) {
      const m = /^[0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?|^[0-9]+\.?/i.exec(s.slice(i));
      if (!m) throw new FormulaError(`Invalid number at "${s.slice(i)}"`);
      out.push({ t: 'num', v: parseFloat(m[0]) });
      i += m[0].length;
    } else if (/[a-z]/i.test(ch)) {
      const m = /^[a-z_]+/i.exec(s.slice(i))!;
      const word = m[0].replace(/_/g, '').toUpperCase();
      i += m[0].length;
      if (VAR_NAMES[word]) out.push({ t: 'var', v: VAR_NAMES[word] });
      else out.push({ t: 'name', v: word });
    } else if ('+-*/()=^'.includes(ch)) {
      out.push({ t: 'op', v: ch });
      i++;
    } else {
      throw new FormulaError(`Unexpected "${ch}". Use P, Q, numbers and + − * / ^ ( ).`);
    }
  }
  return out;
}

const constant = (c: number): Expr => ({ p: 0, q: [c] });
const isConst = (x: Expr) => x.p === 0 && x.q.every((c, i) => i === 0 || c === 0);
const degree = (q: number[]) => {
  for (let i = q.length - 1; i > 0; i--) if (q[i] !== 0) return i;
  return 0;
};

function add(a: Expr, b: Expr, sign = 1): Expr {
  const n = Math.max(a.q.length, b.q.length);
  return { p: a.p + sign * b.p, q: Array.from({ length: n }, (_, i) => (a.q[i] ?? 0) + sign * (b.q[i] ?? 0)) };
}

function mul(a: Expr, b: Expr): Expr {
  if (a.p !== 0 && b.p !== 0) throw new FormulaError('P may only appear linearly (no P² or P·P)');
  if (a.p !== 0 && !isConst(b)) throw new FormulaError('P·Q terms are not supported');
  if (b.p !== 0 && !isConst(a)) throw new FormulaError('P·Q terms are not supported');
  const q = new Array(a.q.length + b.q.length - 1).fill(0);
  a.q.forEach((x, i) => b.q.forEach((y, j) => (q[i + j] += x * y)));
  if (degree(q) > MAX_DEGREE) throw new FormulaError(`Powers of Q above ${MAX_DEGREE} are not supported`);
  return { p: a.p * b.q[0] + b.p * a.q[0], q };
}

function div(a: Expr, b: Expr): Expr {
  if (!isConst(b)) throw new FormulaError('Division by P or Q is not supported');
  if (b.q[0] === 0) throw new FormulaError('Division by zero');
  return { p: a.p / b.q[0], q: a.q.map((x) => x / b.q[0]) };
}

class Parser {
  i = 0;
  constructor(private toks: Token[]) {}
  peek() {
    return this.toks[this.i];
  }
  eat(v?: string) {
    const t = this.toks[this.i];
    if (v !== undefined && !(t && t.t === 'op' && t.v === v)) throw new FormulaError(`Expected "${v}"`);
    this.i++;
    return t;
  }
  done() {
    return this.i >= this.toks.length;
  }
  expr(): Expr {
    let left = this.term();
    for (;;) {
      const t = this.peek();
      if (t?.t === 'op' && (t.v === '+' || t.v === '-')) {
        this.eat();
        left = add(left, this.term(), t.v === '+' ? 1 : -1);
      } else return left;
    }
  }
  term(): Expr {
    let left = this.unary();
    for (;;) {
      const t = this.peek();
      if (t?.t === 'op' && (t.v === '*' || t.v === '/')) {
        this.eat();
        const r = this.unary();
        left = t.v === '*' ? mul(left, r) : div(left, r);
      } else if (t && (t.t === 'num' || t.t === 'var' || (t.t === 'op' && t.v === '('))) {
        left = mul(left, this.power()); // implicit multiplication: 2Q, 3(…), Q(…)
      } else return left;
    }
  }
  unary(): Expr {
    const t = this.peek();
    if (t?.t === 'op' && (t.v === '-' || t.v === '+')) {
      this.eat();
      const r = this.unary();
      return t.v === '-' ? { p: -r.p, q: r.q.map((x) => -x) } : r;
    }
    return this.power();
  }
  power(): Expr {
    const base = this.atom();
    const t = this.peek();
    if (!(t?.t === 'op' && t.v === '^')) return base;
    this.eat();
    const e = this.unary();
    if (!isConst(e)) throw new FormulaError('Exponents must be numbers');
    const n = e.q[0];
    if (!Number.isInteger(n) || n < 0 || n > MAX_DEGREE) throw new FormulaError(`Use whole exponents from 0 to ${MAX_DEGREE}`);
    let r = constant(1);
    for (let k = 0; k < n; k++) r = mul(r, base);
    return r;
  }
  atom(): Expr {
    const t = this.eat();
    if (!t) throw new FormulaError('The formula ends too early');
    if (t.t === 'num') return constant(t.v);
    if (t.t === 'var') return t.v === 'P' ? { p: 1, q: [0] } : { p: 0, q: [0, 1] };
    if (t.t === 'name') throw new FormulaError(`"${t.v}" can only stand alone on the left of "=" (e.g. MC = 10 + 2Q)`);
    if (t.v === '(') {
      const e = this.expr();
      this.eat(')');
      return e;
    }
    throw new FormulaError(`Unexpected "${t.v}"`);
  }
}

function side(src: string): Expr {
  const toks = tokenize(src);
  if (!toks.length) throw new FormulaError('Empty side of the equation');
  const p = new Parser(toks);
  const e = p.expr();
  if (!p.done()) throw new FormulaError('Could not read the whole formula');
  return e;
}

/** Name on the left of "=" when it is a single word other than P or Q (e.g. "MC"), else null. */
function leftName(lhsText: string): string | null {
  const toks = tokenize(lhsText);
  return toks.length === 1 && toks[0].t === 'name' ? toks[0].v : null;
}

export interface ParsedCurve {
  /** The named left-hand side ("MR", "MC", "TC", …), or null when the formula is in P. */
  name: string | null;
  /** Coefficients by power of Q: value = coeffs[0] + coeffs[1]·Q + coeffs[2]·Q² + … (trailing zeros trimmed). */
  coeffs: number[];
}

/** Solve any formula for P (or the named curve) as a polynomial in Q. */
export function parseCurve(input: string): ParsedCurve {
  const text = input.trim();
  if (!text) throw new FormulaError('Enter a formula, e.g. P = 100 − 2Q');
  const parts = text.split('=');
  if (parts.length > 2) throw new FormulaError('Use a single "="');
  const name = parts.length === 2 ? leftName(parts[0]) : null;
  const lhs = parts.length === 2 && !name ? side(parts[0]) : { p: 1, q: [0] };
  const rhs = side(parts.length === 2 ? parts[1] : parts[0]);
  // lhs − rhs = 0  →  α·P + Σ β_i·Q^i = 0  →  P = −Σ β_i/α · Q^i
  const diff = add(lhs, rhs, -1);
  if (Math.abs(diff.p) < 1e-12) throw new FormulaError('The formula must contain P (vertical curves are not supported)');
  const coeffs = diff.q.map((b) => (Math.abs(b) < 1e-15 ? 0 : -b / diff.p));
  return { name, coeffs: coeffs.slice(0, degree(coeffs) + 1) };
}

const NAME_HINT = (allowed: string[]) => (allowed.length ? ` Start with ${allowed.map((n) => `${n} =`).join(' or ')}.` : '');

/**
 * Parse a curve and check its name and degree. `names` lists the accepted left-hand names; null (a formula in P)
 * is accepted when `allowP` is true.
 */
export function parseNamed(input: string, names: string[], maxDegree: number, allowP = true): ParsedCurve {
  const r = parseCurve(input);
  if (r.name === null ? !allowP : !names.includes(r.name)) throw new FormulaError(`Unknown curve "${r.name ?? 'P'}".${NAME_HINT(names)}`);
  if (r.coeffs.length - 1 > maxDegree) throw new FormulaError(`At most Q${maxDegree === 2 ? '²' : maxDegree === 3 ? '³' : ''} is allowed here`);
  return r;
}

/** Solve any linear formula for P = intercept + slope·Q. */
export function parseLinear(input: string): { intercept: number; slope: number } {
  const { name, coeffs } = parseCurve(input);
  if (name) throw new FormulaError(`Write the formula in P and Q (e.g. P = 100 − 2Q), not ${name}`);
  if (coeffs.length > 2) throw new FormulaError('The formula must be linear (no Q² terms)');
  const slope = coeffs[1] ?? 0;
  if (Math.abs(slope) < 1e-12) throw new FormulaError('The formula must contain Q (horizontal curves are not supported)');
  return { intercept: coeffs[0], slope };
}

export function parseDemand(input: string): Demand {
  const { intercept, slope } = parseLinear(input);
  if (slope >= 0) throw new FormulaError('Demand must slope downward (P falls as Q rises)');
  if (intercept <= 0) throw new FormulaError('Demand needs a positive price intercept');
  return { a: intercept, b: -slope };
}

export function parseSupply(input: string): Supply {
  const { intercept, slope } = parseLinear(input);
  if (slope <= 0) throw new FormulaError('Supply must slope upward (P rises as Q rises)');
  return { c: intercept, d: slope };
}

/** Error message for display next to a formula field. */
export const formulaError = (e: unknown) => (e instanceof FormulaError ? e.message : 'Could not read this formula');
