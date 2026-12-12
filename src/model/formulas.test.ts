import { describe, expect, it } from 'vitest';
import { FormulaError, parseCurve, parseNamed, parseDemand } from './parse';
import { costFromMC, costFromTC, firmSupply, isValidCost, mc, minATC, qMinATC, atc } from './cost';
import { demandEnd, demandFromMR, isValidDemandPoly, monopolyOutcome, mrCoeffs, polyPrice } from './monopoly';
import { longRunPath, shortRunPath } from './longrun';
import { minATC as minATCOf } from './cost';

const close = (a: number, b: number, eps = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe('polynomial formulas', () => {
  it('reads named curves with powers of Q', () => {
    expect(parseCurve('MR = 100 - 4Q')).toEqual({ name: 'MR', coeffs: [100, -4] });
    expect(parseCurve('TC = 100 + 30q - 4q² + 0.25q³')).toEqual({ name: 'TC', coeffs: [100, 30, -4, 0.25] });
    expect(parseCurve('P = 120 - 2Q + 0.01Q^2').coeffs).toEqual([120, -2, 0.01]);
    expect(parseCurve('MC = 20').coeffs).toEqual([20]);
    expect(parseCurve('MC = (Q - 10)^2 + 5').coeffs).toEqual([105, -20, 1]);
    expect(parseCurve('2P = 200 - Q*Q').coeffs).toEqual([100, 0, -0.5]);
  });
  it('rejects unsupported formulas with a message', () => {
    expect(() => parseCurve('MC = Q^4')).toThrow(FormulaError);
    expect(() => parseCurve('P = 100 / Q')).toThrow(/Division by P or Q/);
    expect(() => parseCurve('P*Q = 100')).toThrow(/P·Q/);
    expect(() => parseCurve('P = 100 - MC')).toThrow(/left of "="/);
    expect(() => parseNamed('MC = 10 + Q^3', ['MC'], 2)).toThrow(/At most/);
    expect(() => parseNamed('XYZ = 10', ['MC'], 2)).toThrow(/Unknown curve/);
    expect(() => parseDemand('P = 100 - Q^2')).toThrow(/linear/);
  });
});

describe('typed cost functions', () => {
  it('maps MC and TC formulas onto the cubic cost parameters', () => {
    const k = costFromMC([10, 2, 0.3], 50); // MC = 10 + 2q + 0.3q²
    close(mc(k, 4), 10 + 8 + 0.3 * 16);
    expect(costFromTC([100, 30, -4, 0.25])).toEqual({ fc: 100, a: 30, b: 4, c: 0.25 });
  });
  it('handles linear MC for a price taker', () => {
    const k = costFromMC([10, 2], 100); // MC = 10 + 2q, ATC = 100/q + 10 + q
    expect(isValidCost(k)).toBe(true);
    close(firmSupply(k, 30), 10); // 30 = 10 + 2q
    close(qMinATC(k), 10); // √(FC/1)
    close(minATC(k), atc(k, 10));
    expect(firmSupply(k, 5)).toBe(0);
    expect(isValidCost(costFromMC([20], 0))).toBe(false); // constant MC: no supply curve
  });
});

describe('monopoly with constant, linear and quadratic MR', () => {
  const constMC = costFromMC([20], 0);
  it('derives demand from MR and back', () => {
    expect(demandFromMR([100, -4])).toEqual([100, -2]);
    expect(mrCoeffs([120, -2, 0.01])).toEqual([120, -4, 0.03]);
  });
  it('linear demand matches the textbook result', () => {
    const o = monopolyOutcome([100, -2], constMC); // MR = 100 − 4Q = 20 → Q = 20, P = 60
    close(o.qm, 20, 1e-4);
    close(o.pm, 60, 1e-4);
    close(o.dwl, 0.5 * 20 * 40, 1e-2);
  });
  it('quadratic demand: MR = MC on the quadratic MR curve', () => {
    const d = [100, 0, -0.1]; // P = 100 − 0.1Q², MR = 100 − 0.3Q²
    expect(isValidDemandPoly(d)).toBe(true);
    const o = monopolyOutcome(d, constMC); // 100 − 0.3Q² = 20 → Q = √(800/3)
    close(o.qm, Math.sqrt(800 / 3), 1e-4);
    close(o.pm, polyPrice(d, o.qm), 1e-9);
    close(o.qc, Math.sqrt(800), 1e-4); // P = MC
    expect(o.dwl).toBeGreaterThan(0);
  });
  it('convex demand stops where it would start rising', () => {
    close(demandEnd([100, -4, 0.04]), 50); // vertex (and root) at Q = 50
    expect(isValidDemandPoly([100, 2])).toBe(false);
  });
  it('constant MR (horizontal demand) acts like a price taker with no DWL', () => {
    const o = monopolyOutcome([50], costFromMC([10, 2], 0)); // MR = 50 = 10 + 2Q → Q = 20
    close(o.qm, 20, 1e-4);
    close(o.pm, 50);
    close(o.qc, o.qm, 1e-4);
    close(o.dwl, 0, 1e-6);
  });
});

describe('long-run adjustment with demand, supply and cost shocks', () => {
  const k = { fc: 100, a: 30, b: 4, c: 0.25 }; // min ATC = 25 at q = 10
  const D0 = { a: 80, b: 2 };
  it('starts at the long-run equilibrium, then B (short run) and C (entry)', () => {
    const S0 = { c: -2.5, d: 1 }; // crosses D0 at P = 25, Q = 27.5
    const path = longRunPath(D0, S0, k, [{ name: 'D_1', kind: 'demand', dq: 10, dVC: 0 }]);
    close(path.pLR, minATCOf(k));
    expect(path.initialIsLR).toBe(true);
    close(path.a!.q, 27.5);
    const st = path.stages[0];
    // D_1: P = 100 − 2Q; B = D_1 ∩ S0: 100 − 2Q = −2.5 + Q → Q = 34.17, P = 31.67
    close(st.sr!.q, 102.5 / 3);
    expect(st.sr!.p).toBeGreaterThan(path.pLR);
    expect(st.firmSR!.profit).toBeGreaterThan(0);
    // C: back at P_LR with more output, on a supply curve shifted right
    close(st.lr!.p, path.pLR);
    close(st.lr!.q, 37.5);
    expect(st.sLR.c).toBeLessThan(S0.c);
  });
  it('adjusts a starting point that is not a long-run equilibrium, and handles decreases', () => {
    const path = longRunPath(D0, { c: 10, d: 1 }, k, [{ name: 'D_1', kind: 'demand', dq: -5, dVC: 0 }]);
    expect(path.initialIsLR).toBe(false);
    close(path.a!.p, 25);
    const st = path.stages[0];
    expect(st.sr!.p).toBeLessThan(25);
    expect(st.firmSR!.profit).toBeLessThan(0);
    close(st.lr!.q, path.a!.q - 5);
  });
  const S0 = { c: -2.5, d: 1 };
  it('cost increase: supply moves up, losses at B, exit to the new min ATC at C', () => {
    const path = longRunPath(D0, S0, k, [{ name: 'ΔVC_1', kind: 'cost', dq: 0, dVC: 5 }]);
    const st = path.stages[0];
    close(st.pLR, 30);
    close(st.qLR, path.qLR); // a per-unit cost does not move the efficient scale
    close(st.sSR.c, 2.5);
    // B: 80 − 2Q = 2.5 + Q → Q = 25.83, P = 28.33 < 30: losses
    close(st.sr!.q, 77.5 / 3);
    expect(st.firmSR!.profit).toBeLessThan(0);
    close(st.lr!.p, 30);
    close(st.lr!.q, 25);
  });
  it('supply increase: lower price at B, exit back to A at C', () => {
    const path = longRunPath(D0, S0, k, [{ name: 'ΔS_1', kind: 'supply', dq: 10, dVC: 0 }]);
    const st = path.stages[0];
    // B: 80 − 2Q = −12.5 + Q → Q = 30.83, P = 18.33
    close(st.sr!.q, 92.5 / 3);
    expect(st.firmSR!.profit).toBeLessThan(0);
    close(st.lr!.q, 27.5);
    close(st.lr!.p, 25);
    close(st.sLR.c, S0.c);
  });
  it('mixed shocks: costs are relative to the base, supply to the previous long-run supply', () => {
    const path = longRunPath(D0, S0, k, [
      { name: 'ΔVC_1', kind: 'cost', dq: 0, dVC: 5 },
      { name: 'ΔVC_2', kind: 'cost', dq: 0, dVC: 2 },
      { name: 'D_1', kind: 'demand', dq: 10, dVC: 0 },
    ]);
    close(path.stages[1].pLR, 27);
    expect(path.stages[1].firmSR!.profit).toBeGreaterThan(0); // costs fell back: profits, entry
    close(path.stages[2].lr!.q, (100 - 27) / 2);
  });
  it('SRE → LRE → SRE: a shock without entry/exit stops at B, and the next shock starts there', () => {
    const path = longRunPath(D0, { c: 10, d: 1 }, k, [{ name: 'D_1', kind: 'demand', dq: 10, dVC: 0, adjust: false }]);
    expect(path.initialIsLR).toBe(false); // SRE
    close(path.a!.p, 25); // → LRE
    const st = path.stages[0]; // → SRE
    expect(st.adjust).toBe(false);
    expect(st.lr).toBeNull();
    expect(st.sr!.p).toBeGreaterThan(25);
    expect(st.sLR).toEqual(st.sSR);
    const two = longRunPath(D0, S0, k, [
      { name: 'D_1', kind: 'demand', dq: 10, dVC: 0, adjust: false },
      { name: 'ΔS_1', kind: 'supply', dq: 5, dVC: 0 },
    ]);
    // ΔS_1 starts from S0 (no entry after D_1): 100 − 2Q = −7.5 + Q → Q = 35.83
    close(two.stages[1].sr!.q, 107.5 / 3);
    close(two.stages[1].lr!.q, 37.5);
  });
  it('short run only: no entry or exit', () => {
    const pts = shortRunPath(D0, S0, k, [
      { name: 'D_1', kind: 'demand', dq: 10, dVC: 0 },
      { name: 'ΔVC_1', kind: 'cost', dq: 0, dVC: 5 },
    ]);
    close(pts[1].eq!.q, 102.5 / 3);
    close(pts[2].eq!.q, 32.5); // 100 − 2Q = 2.5 + Q
    close(pts[2].eq!.p, 35);
    close(pts[2].k.a, k.a + 5);
  });
});

describe('monopoly with constant, linear and quadratic MC', () => {
  const D = [100, -5]; // MR = 100 − 10Q
  it('constant MC', () => {
    const o = monopolyOutcome(D, costFromMC([20], 0)); // 100 − 10Q = 20 → Q = 8, P = 60
    close(o.qm, 8, 1e-4);
    close(o.pm, 60, 1e-4);
  });
  it('linear MC', () => {
    const o = monopolyOutcome(D, costFromMC([10, 2], 0)); // 100 − 10Q = 10 + 2Q → Q = 7.5, P = 62.5
    close(o.qm, 7.5, 1e-4);
    close(o.pm, 62.5, 1e-4);
    close(o.qc, 90 / 7, 1e-4); // P = MC: 100 − 5Q = 10 + 2Q
  });
  it('quadratic MC', () => {
    const o = monopolyOutcome(D, costFromMC([40, -6, 0.6], 100)); // 100 − 10Q = 40 − 6Q + 0.6Q² → 0.6Q² + 4Q − 60 = 0
    close(o.qm, (-4 + Math.sqrt(16 + 144)) / 1.2, 1e-4);
    close(o.profit, o.pm * o.qm - (100 + 40 * o.qm - 3 * o.qm ** 2 + 0.2 * o.qm ** 3), 1e-6);
  });
});
