import { describe, it, expect } from 'vitest';
import { parseLinear, parseDemand, parseSupply, FormulaError } from './parse';
import { cartelOutcome } from './cartel';
import { mc } from './cost';
import { marketOutcome, producerSurplus } from './market';

describe('formula parser', () => {
  it.each([
    ['P = 100 - 2Q', 100, -2],
    ['P = 100 − 2Q', 100, -2],
    ['Qd = 50 - 0.5P', 100, -2],
    ['Q = 50 - P/2', 100, -2],
    ['2P = 200 - 4Q', 100, -2],
    ['P = 2(50 - Q)', 100, -2],
    ['100 - 2*Q', 100, -2],
    ['p = 100 - 2q', 100, -2],
    ['Qs = -10 + P', 10, 1],
    ['Ps = 10 + Q', 10, 1],
    ['Q = 2P - 20', 10, 0.5],
    ['P - 10 = Q', 10, 1],
  ])('%s', (src, intercept, slope) => {
    const r = parseLinear(src);
    expect(r.intercept).toBeCloseTo(intercept);
    expect(r.slope).toBeCloseTo(slope);
  });
  it('rejects non-linear, vertical, horizontal and malformed input', () => {
    for (const bad of ['P = Q*Q', 'Q = 5', 'P = 5', 'P = 100 - 2X', 'P = (100 - 2Q', 'P = 1 = 2', '']) {
      expect(() => parseLinear(bad), bad).toThrow(FormulaError);
    }
  });
  it('checks the slope direction', () => {
    expect(parseDemand('Qd = 50 - 0.5P')).toEqual({ a: 100, b: 2 });
    expect(() => parseDemand('P = 10 + Q')).toThrow(/downward/);
    expect(parseSupply('Qs = 10 + P')).toEqual({ c: -10, d: 1 });
    expect(() => parseSupply('P = 100 - 2Q')).toThrow(/upward/);
  });
});

describe('producer surplus with a supply curve starting below P = 0', () => {
  it('counts only the area above the quantity axis', () => {
    // S: P = −10 + Q (Qs = 10 + P), D: P = 100 − Q → Q = 55, P = 45
    const S = { c: -10, d: 1 };
    const ps = producerSurplus(S, 45, 55);
    expect(ps.value).toBeCloseTo(45 * 10 + 0.5 * 45 * 45);
    expect(marketOutcome({ a: 100, b: 1 }, S, 'none', 0).ps).toBeCloseTo(ps.value);
  });
});

describe('cartel', () => {
  const k = { fc: 100, a: 30, b: 4, c: 0.25 };
  const o = cartelOutcome({ a: 100, b: 1.25 }, k, 4);
  it('sets cartel MR equal to industry MC', () => {
    expect(100 - 2.5 * o.Q).toBeCloseTo(mc(k, o.Q / 4), 4);
    expect(o.q).toBeCloseTo(o.Q / 4);
    expect(o.p).toBeCloseTo(100 - 1.25 * o.Q);
  });
  it('gives each member an incentive to cheat', () => {
    expect(o.mcAtQuota).toBeLessThan(o.p);
    expect(mc(k, o.qCheat)).toBeCloseTo(o.p, 4);
    expect(o.qCheat).toBeGreaterThan(o.q);
    expect(o.cheatGain).toBeGreaterThan(0);
    expect(o.cheatGain).toBeCloseTo(o.profitCheat - o.profitQuota);
  });
  it('restricts output compared with competition', () => {
    expect(o.Qc).toBeGreaterThan(o.Q);
    expect(o.dwl).toBeGreaterThan(0);
    expect(o.cs).toBeLessThan(o.csCompetitive);
  });
});
