/**
 * Parser for linear curve formulas typed by the user, e.g.
 *   "P = 100 - 2Q", "Qd = 50 - 0.5P", "Qs = -10 + P", "2P = 200 - 4Q", "P = 2(50 - Q)", "100 - 2Q"
 * Variables: P (also Pd, Ps) and Q (also Qd, Qs), case-insensitive. Without "=", the text is read as "P = …".
 * Supports + − * / parentheses, implicit multiplication ("2Q", "0.5(…)") and the Unicode minus sign.
 * The equation must be linear in P and Q; it is solved for P = intercept + slope·Q.
 */
import type { Demand, Supply } from './linear';

/** A linear expression p·P + q·Q + c. */
interface Lin {
  p: number;
  q: number;
  c: number;
}

type Token = { t: 'num'; v: number } | { t: 'var'; v: 'P' | 'Q' } | { t: 'op'; v: string };

export class FormulaError extends Error {}

function tokenize(src: string): Token[] {
  const s = src.replace(/[−–]/g, '-').replace(/[·×]/g, '*').replace(/,/g, '.');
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
    } else if (/[pq]/i.test(ch)) {
      const v = ch.toUpperCase() as 'P' | 'Q';
      i++;
      if (/[ds]/i.test(s[i] ?? '') && !/[a-z]/i.test(s[i + 1] ?? '')) i++; // Qd, Qs, Pd, Ps
      out.push({ t: 'var', v });
    } else if ('+-*/()='.includes(ch)) {
      out.push({ t: 'op', v: ch });
      i++;
    } else {
      throw new FormulaError(`Unexpected "${ch}". Use P, Q, numbers and + − * / ( ).`);
    }
  }
  return out;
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
  expr(): Lin {
    let left = this.term();
    for (;;) {
      const t = this.peek();
      if (t?.t === 'op' && (t.v === '+' || t.v === '-')) {
        this.eat();
        const r = this.term();
        const s = t.v === '+' ? 1 : -1;
        left = { p: left.p + s * r.p, q: left.q + s * r.q, c: left.c + s * r.c };
      } else return left;
    }
  }
  term(): Lin {
    let left = this.unary();
    for (;;) {
      const t = this.peek();
      if (t?.t === 'op' && (t.v === '*' || t.v === '/')) {
        this.eat();
        const r = this.unary();
        left = t.v === '*' ? mul(left, r) : div(left, r);
      } else if (t && (t.t === 'num' || t.t === 'var' || (t.t === 'op' && t.v === '('))) {
        left = mul(left, this.unary()); // implicit multiplication: 2Q, 3(…), Q(…)
      } else return left;
    }
  }
  unary(): Lin {
    const t = this.peek();
    if (t?.t === 'op' && (t.v === '-' || t.v === '+')) {
      this.eat();
      const r = this.unary();
      return t.v === '-' ? { p: -r.p, q: -r.q, c: -r.c } : r;
    }
    return this.atom();
  }
  atom(): Lin {
    const t = this.eat();
    if (!t) throw new FormulaError('The formula ends too early');
    if (t.t === 'num') return { p: 0, q: 0, c: t.v };
    if (t.t === 'var') return t.v === 'P' ? { p: 1, q: 0, c: 0 } : { p: 0, q: 1, c: 0 };
    if (t.v === '(') {
      const e = this.expr();
      this.eat(')');
      return e;
    }
    throw new FormulaError(`Unexpected "${t.v}"`);
  }
}

const isConst = (x: Lin) => x.p === 0 && x.q === 0;
function mul(a: Lin, b: Lin): Lin {
  if (isConst(a)) return { p: a.c * b.p, q: a.c * b.q, c: a.c * b.c };
  if (isConst(b)) return { p: b.c * a.p, q: b.c * a.q, c: b.c * a.c };
  throw new FormulaError('The formula must be linear (no P·Q or Q² terms)');
}
function div(a: Lin, b: Lin): Lin {
  if (!isConst(b)) throw new FormulaError('Division by P or Q is not supported');
  if (b.c === 0) throw new FormulaError('Division by zero');
  return { p: a.p / b.c, q: a.q / b.c, c: a.c / b.c };
}

function side(src: string): Lin {
  const toks = tokenize(src);
  if (!toks.length) throw new FormulaError('Empty side of the equation');
  const p = new Parser(toks);
  const e = p.expr();
  if (!p.done()) throw new FormulaError('Could not read the whole formula');
  return e;
}

/** Solve any linear formula for P = intercept + slope·Q. */
export function parseLinear(input: string): { intercept: number; slope: number } {
  const text = input.trim();
  if (!text) throw new FormulaError('Enter a formula, e.g. P = 100 − 2Q');
  const parts = text.split('=');
  if (parts.length > 2) throw new FormulaError('Use a single "="');
  const lhs = parts.length === 2 ? side(parts[0]) : { p: 1, q: 0, c: 0 };
  const rhs = side(parts.length === 2 ? parts[1] : parts[0]);
  // lhs − rhs = 0  →  α·P + β·Q + γ = 0
  const alpha = lhs.p - rhs.p;
  const beta = lhs.q - rhs.q;
  const gamma = lhs.c - rhs.c;
  if (Math.abs(alpha) < 1e-12) throw new FormulaError('The formula must contain P (vertical curves are not supported)');
  const intercept = -gamma / alpha;
  const slope = -beta / alpha;
  if (Math.abs(slope) < 1e-12) throw new FormulaError('The formula must contain Q (horizontal curves are not supported)');
  return { intercept, slope };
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
