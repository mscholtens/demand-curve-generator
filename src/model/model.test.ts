import { describe, it, expect } from 'vitest';
import {
  intersect,
  shiftDemand,
  shiftSupply,
  demandFromQForm,
  demandToQForm,
  supplyFromQForm,
  supplyToQForm,
  demandEquation,
  supplyEquation,
} from './linear';
import { marketOutcome, demandElasticity, supplyElasticity, arcElasticity, classifyElasticity, unitElasticPoint } from './market';
import {
  mc,
  atc,
  qMinAVC,
  minAVC,
  qMinATC,
  minATC,
  firmSupply,
  priceTakerOutcome,
  lratc,
  sratc,
  qMinLRATC,
  minLRATC,
  longRunSupply,
} from './cost';
import { monopolyOutcome } from './monopoly';
import { kinkedOutcome, gapTop, gapBottom } from './kinked';
import { externalityOutcome } from './externality';
import { fmt, niceStep, polygonArea } from './math';

const D = { a: 100, b: 2 };
const S = { c: 10, d: 1 };
const cubic = { fc: 100, a: 30, b: 4, c: 0.25 };

describe('linear demand & supply', () => {
  it('finds the equilibrium', () => {
    expect(intersect(D, S)).toEqual({ q: 30, p: 40 });
  });
  it('returns null when curves do not cross at positive Q', () => {
    expect(intersect({ a: 5, b: 1 }, { c: 10, d: 1 })).toBeNull();
  });
  it('shifts curves horizontally', () => {
    expect(intersect(shiftDemand(D, 6), S)).toEqual({ q: 34, p: 44 });
    const e = intersect(D, shiftSupply(S, 9))!;
    expect(e.q).toBeCloseTo(33);
    expect(e.p).toBeCloseTo(34);
  });
  it('converts between price and quantity forms', () => {
    expect(demandToQForm(D)).toEqual({ e: 50, f: 0.5 });
    expect(demandFromQForm(50, 0.5)).toEqual(D);
    expect(supplyToQForm(S)).toEqual({ g: -10, h: 1 });
    expect(supplyFromQForm(-10, 1)).toEqual(S);
  });
  it('formats equations', () => {
    expect(demandEquation(D, 'price')).toBe('P = 100 − 2Q');
    expect(demandEquation(D, 'quantity')).toBe('Qd = 50 − 0.5P');
    expect(supplyEquation(S, 'price')).toBe('P = 10 + Q');
    expect(supplyEquation(S, 'quantity')).toBe('Qs = −10 + P');
  });
});

describe('market interventions', () => {
  it('has no wedge without intervention', () => {
    const o = marketOutcome(D, S, 'none', 0);
    expect(o.q).toBe(30);
    expect(o.cs).toBe(900);
    expect(o.ps).toBe(450);
    expect(o.dwl).toBe(0);
  });
  it('splits a per-unit tax by relative slopes', () => {
    const o = marketOutcome(D, S, 'tax', 15);
    expect(o.q).toBeCloseTo(25);
    expect(o.pBuyer).toBeCloseTo(50);
    expect(o.pSeller).toBeCloseTo(35);
    expect(o.buyerIncidence).toBeCloseTo(10);
    expect(o.sellerIncidence).toBeCloseTo(5);
    expect(o.buyerShare).toBeCloseTo(2 / 3);
    expect(o.revenue).toBeCloseTo(375);
    expect(o.dwl).toBeCloseTo(0.5 * 15 * 5);
    expect(o.cs).toBeCloseTo(0.5 * 50 * 25);
    expect(o.ps).toBeCloseTo(0.5 * 25 * 25);
    expect(Math.abs(polygonArea(o.polygons.dwl))).toBeCloseTo(o.dwl);
  });
  it('handles a subsidy', () => {
    const o = marketOutcome(D, S, 'subsidy', 15);
    expect(o.q).toBeCloseTo(35);
    expect(o.pBuyer).toBeCloseTo(30);
    expect(o.pSeller).toBeCloseTo(45);
    expect(o.govCost).toBeCloseTo(525);
    expect(o.dwl).toBeCloseTo(0.5 * 15 * 5);
    expect(o.buyerIncidence).toBeCloseTo(10);
    expect(o.sellerIncidence).toBeCloseTo(5);
  });
  it('reports no trade when the tax is prohibitive', () => {
    const o = marketOutcome(D, S, 'tax', 200);
    expect(o.q).toBe(0);
    expect(o.dwl).toBeCloseTo(1350);
  });
});

describe('elasticity', () => {
  it('computes point elasticities', () => {
    expect(demandElasticity(D, 30)).toBeCloseTo(-40 / 60);
    expect(supplyElasticity(S, 30)).toBeCloseTo(40 / 30);
  });
  it('is unit elastic at the midpoint of linear demand', () => {
    const m = unitElasticPoint(D);
    expect(demandElasticity(D, m.q)).toBeCloseTo(-1);
    expect(classifyElasticity(demandElasticity(D, 10))).toBe('elastic');
    expect(classifyElasticity(demandElasticity(D, 40))).toBe('inelastic');
  });
  it('computes arc elasticity with the midpoint method', () => {
    expect(arcElasticity({ q: 10, p: 80 }, { q: 20, p: 60 })).toBeCloseTo((10 / 15) / (-20 / 70));
  });
});

describe('short-run costs', () => {
  it('finds the minima', () => {
    expect(qMinAVC(cubic)).toBe(8);
    expect(minAVC(cubic)).toBe(14);
    expect(qMinATC(cubic)).toBeCloseTo(10, 6);
    expect(minATC(cubic)).toBeCloseTo(25, 6);
    // MC crosses ATC and AVC at their minima
    expect(mc(cubic, 10)).toBeCloseTo(atc(cubic, 10));
    expect(mc(cubic, 8)).toBeCloseTo(14);
  });
  it('produces where P = MC above min AVC, shuts down below', () => {
    const q = firmSupply(cubic, 40);
    expect(mc(cubic, q)).toBeCloseTo(40);
    expect(firmSupply(cubic, 13)).toBe(0);
    expect(priceTakerOutcome(cubic, 13).status).toBe('shut down');
    expect(priceTakerOutcome(cubic, 13).profit).toBe(-100);
    expect(priceTakerOutcome(cubic, 20).status).toBe('loss (operate)');
    expect(priceTakerOutcome(cubic, 25).status).toBe('break-even');
    expect(priceTakerOutcome(cubic, 40).status).toBe('profit');
  });
});

describe('long-run costs', () => {
  const lr = { A: 40, B: 4, C: 0.25, lambda: 1.2 };
  it('finds the minimum efficient scale', () => {
    expect(qMinLRATC(lr)).toBe(8);
    expect(minLRATC(lr)).toBe(24);
    expect(longRunSupply(lr, 20)).toBe(0);
    expect(longRunSupply(lr, 24)).toBeCloseTo(8);
  });
  it('builds SRATC curves tangent to LRATC', () => {
    expect(sratc(lr, 6, 6)).toBeCloseTo(lratc(lr, 6));
    for (const q of [2, 4, 8, 12]) expect(sratc(lr, q, 6)).toBeGreaterThanOrEqual(lratc(lr, q));
  });
});

describe('monopoly', () => {
  it('sets MR = MC with constant MC', () => {
    const o = monopolyOutcome({ a: 100, b: 5 }, { fc: 0, a: 20, b: 0, c: 0 });
    expect(o.qm).toBeCloseTo(8);
    expect(o.pm).toBeCloseTo(60);
    expect(o.qc).toBeCloseTo(16);
    expect(o.pc).toBeCloseTo(20);
    expect(o.dwl).toBeCloseTo(160);
    expect(o.profit).toBeCloseTo(320);
    expect(o.lerner).toBeCloseTo(40 / 60);
    expect(Math.abs(polygonArea(o.polygons.dwl))).toBeCloseTo(160, 3);
  });
  it('works with U-shaped costs', () => {
    const o = monopolyOutcome({ a: 100, b: 5 }, cubic);
    expect(100 - 10 * o.qm).toBeCloseTo(mc(cubic, o.qm));
    expect(o.qc).toBeGreaterThan(o.qm);
    expect(o.dwl).toBeGreaterThan(0);
  });
});

describe('kinked demand', () => {
  const K = { p: 60, q: 10, bUpper: 1, bLower: 4 };
  it('keeps the price at the kink when MC is in the gap', () => {
    expect(gapTop(K)).toBe(50);
    expect(gapBottom(K)).toBe(20);
    const o = kinkedOutcome(K, (q) => mc(cubic, q));
    expect(o.inGap).toBe(true);
    expect(o.p).toBe(60);
  });
  it('raises the price when MC rises above the gap', () => {
    const o = kinkedOutcome(K, (q) => mc(cubic, q) + 40);
    expect(o.regime).toBe('raise');
    expect(o.p).toBeGreaterThan(60);
  });
  it('cuts the price when MC falls below the gap', () => {
    const o = kinkedOutcome(K, (q) => mc(cubic, q) - 15);
    expect(o.regime).toBe('cut');
    expect(o.p).toBeLessThan(60);
  });
});

describe('externalities', () => {
  it('negative externality: overproduction and DWL', () => {
    const o = externalityOutcome({ type: 'negative', demand: D, supply: S, e0: 15, e1: 0 });
    expect(o.market).toEqual({ q: 30, p: 40 });
    expect(o.social!.q).toBeCloseTo(25);
    expect(o.social!.p).toBeCloseTo(50);
    expect(o.dwl).toBeCloseTo(37.5);
    expect(o.production).toBe('over');
    expect(o.pigouvian).toBe(15);
  });
  it('positive externality: underproduction', () => {
    const o = externalityOutcome({ type: 'positive', demand: D, supply: S, e0: 15, e1: 0 });
    expect(o.social!.q).toBeCloseTo(35);
    expect(o.dwl).toBeCloseTo(37.5);
    expect(o.production).toBe('under');
  });
  it('Pigouvian tax restores the optimum with a growing external cost', () => {
    const x = { type: 'negative' as const, demand: D, supply: S, e0: 5, e1: 0.5 };
    const o = externalityOutcome(x);
    const taxed = intersect(D, { c: S.c + o.pigouvian, d: S.d })!;
    expect(taxed.q).toBeCloseTo(o.social!.q);
  });
});

describe('helpers', () => {
  it('formats numbers', () => {
    expect(fmt(2.5)).toBe('2.5');
    expect(fmt(-3)).toBe('−3');
    expect(fmt(-0.0001)).toBe('0');
    expect(fmt(NaN)).toBe('—');
  });
  it('picks nice tick steps', () => {
    expect(niceStep(100, 10)).toBe(10);
    expect(niceStep(80, 8)).toBe(10);
    expect(niceStep(16, 8)).toBe(2);
  });
});
