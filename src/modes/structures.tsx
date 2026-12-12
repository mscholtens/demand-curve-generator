/**
 * Market Structures mode: perfect competition (firm + market side by side, short/long run),
 * monopoly (MR = MC, DWL vs competition) and oligopoly (kinked demand curve).
 */
import type { StructuresState, PerfectState, MonopolyState, OligopolyState, CartelState, Updater } from '../state/types';
import type { AnalysisSection, AreaSpec, CurveSpec, ModeOutput, PointSpec, TextSpec } from '../render/types';
import { intersect, demandQuantity, demandEquation, supplyEquation, priceEquation, type Demand, type Supply } from '../model/linear';
import { type CostParams, mc, atc, qMinATC, minATC, priceTakerOutcome } from '../model/cost';
import { monopolyOutcome } from '../model/monopoly';
import { cartelOutcome, industryMC } from '../model/cartel';
import { kinkedDemand, kinkedOutcome, mrUpper, mrLower, gapTop, gapBottom, lowerChoke } from '../model/kinked';
import { fmt, roundTo, sample } from '../model/math';
import { demandLine, supplyLine, line, hline, dragDemand, dragSupply, dragVertical, pair, pct, change } from './common';
import { costCurves, profitArea, polyString, CostParamsControls } from './costs';
import { Group, Param, Toggle, Segmented, Readout, NumberInput, AxesControls } from '../ui/controls';

export function buildStructures(s: StructuresState, update: Updater<StructuresState>): ModeOutput {
  switch (s.kind) {
    case 'perfect':
      return buildPerfect(s.perfect, (fn) => update((st) => ({ ...st, perfect: fn(st.perfect) })));
    case 'monopoly':
      return buildMonopoly(s.monopoly, (fn) => update((st) => ({ ...st, monopoly: fn(st.monopoly) })));
    case 'oligopoly':
      return buildOligopoly(s.oligopoly, (fn) => update((st) => ({ ...st, oligopoly: fn(st.oligopoly) })));
  }
}

// ---- Perfect competition -----------------------------------------------------------

function buildPerfect(s: PerfectState, update: Updater<PerfectState>): ModeOutput {
  const k = s.cost;
  const Y = s.yMax;
  const D = s.demand;
  const S = s.supply;
  const e = intersect(D, S);
  const P = e?.p ?? 0;
  const firm = priceTakerOutcome(k, P);
  const pLR = minATC(k);
  const qLR = qMinATC(k);
  const QLR = demandQuantity(D, pLR);
  const SLR: Supply = { c: pLR - S.d * QLR, d: S.d };
  const LR = s.longRun;

  // Market graph
  const mCurves: CurveSpec[] = [
    { id: 'D', label: 'D', points: demandLine(D, s.marketXMax), color: 'demand', drag: dragDemand(D, (demand) => update((st) => ({ ...st, demand }))) },
    {
      id: 'S',
      label: LR ? 'S_SR' : 'S',
      points: supplyLine(S, s.marketXMax),
      color: 'supply',
      faded: LR,
      drag: dragSupply(S, (supply) => update((st) => ({ ...st, supply }))),
    },
  ];
  const mPoints: PointSpec[] = [];
  if (e) mPoints.push({ id: 'E', label: LR ? 'E_SR' : 'E', x: e.q, y: e.p, guides: true, xTag: 'Q*', yTag: 'P*' });
  if (LR && QLR > 0) {
    mCurves.push({ id: 'SLR', label: 'S_LR', points: supplyLine(SLR, s.marketXMax), color: 'supply' });
    mPoints.push({ id: 'ELR', label: 'E_LR', x: QLR, y: pLR, guides: true, xTag: 'Q_LR', yTag: 'P_LR' });
  }

  // Firm graph
  const fCurves = costCurves(k, s.firmXMax, Y, { mc: true, atc: true, avc: s.show.avc });
  fCurves.push({ id: 'p', label: 'P = MR = AR', points: hline(P, 0, s.firmXMax * 1.5), color: 'price', faded: LR });
  const fAreas: AreaSpec[] = [];
  const fPoints: PointSpec[] = [];
  if (!LR) {
    if (s.show.profit) {
      const a = profitArea(firm.q, P, firm.atcAtQ, firm.profit);
      if (a) fAreas.push(a);
    }
    if (firm.q > 0) fPoints.push({ id: 'opt', label: 'MR = MC', x: firm.q, y: P, guides: true, xTag: 'q*', anchor: 'nw' });
  } else {
    fCurves.push({ id: 'pLR', label: 'P_LR = MR', points: hline(pLR, 0, s.firmXMax * 1.5), color: 'price' });
    fPoints.push({ id: 'lr', label: 'P = MC = min ATC', x: qLR, y: pLR, guides: true, xTag: 'q_LR', anchor: 'se' });
  }

  const firms = firm.q > 0 && e ? (e.q * 1000) / firm.q : NaN;
  const firmsLR = qLR > 0 ? (QLR * 1000) / qLR : NaN;

  const analysis: AnalysisSection[] = [
    {
      title: 'Market',
      rows: [
        { label: 'Demand', value: demandEquation(D, 'price') },
        { label: 'Supply', value: supplyEquation(S, 'price') },
        { label: 'Short-run equilibrium', value: e ? pair(e.q, e.p) : 'none' },
      ],
    },
    {
      title: 'Firm (short run)',
      rows: [
        { label: 'Price = MR = AR', value: fmt(P) },
        { label: 'Output q* (P = MC)', value: fmt(firm.q) },
        { label: 'ATC at q*', value: fmt(firm.atcAtQ) },
        { label: firm.profit >= 0 ? 'Economic profit' : 'Loss', value: fmt(firm.profit), emphasis: true },
        { label: 'Status', value: firm.status },
        { label: 'Implied number of firms', value: Number.isFinite(firms) ? fmt(firms, 0) : '—', hint: 'Market Q (thousands) × 1000 / q*' },
      ],
    },
    {
      title: 'Long run',
      rows: [
        { label: 'Long-run price (min ATC)', value: fmt(pLR), emphasis: true },
        { label: 'Firm output (efficient scale)', value: fmt(qLR) },
        { label: 'Market quantity', value: fmt(QLR) },
        { label: 'Long-run supply shift', value: supplyEquation(SLR, 'price') },
        { label: 'Number of firms', value: Number.isFinite(firmsLR) ? `${Number.isFinite(firms) ? fmt(firms, 0) : '—'} → ${fmt(firmsLR, 0)}` : '—' },
        {
          label: 'Adjustment',
          value: P > pLR + 1e-9 ? 'Profits → entry → supply shifts right' : P < pLR - 1e-9 ? 'Losses → exit → supply shifts left' : 'Already in long-run equilibrium',
        },
      ],
      notes: ['Long-run equilibrium: P = MR = MC = min ATC, zero economic profit, productive and allocative efficiency.'],
    },
  ];

  return {
    graphs: [
      { id: 'pc-firm', title: 'Firm', xLabel: 'Quantity (q)', yLabel: 'Price, cost', xMax: s.firmXMax, yMax: Y, areas: fAreas, curves: fCurves, points: fPoints },
      { id: 'pc-market', title: 'Market', xLabel: 'Quantity (Q, thousands)', yLabel: 'Price (P)', xMax: s.marketXMax, yMax: Y, areas: [], curves: mCurves, points: mPoints },
    ],
    analysis,
  };
}

// ---- Monopoly -------------------------------------------------------------------------

const monopolyCost = (s: MonopolyState): CostParams => (s.costType === 'constant' ? { fc: 0, a: s.constantMC, b: 0, c: 0 } : s.cost);

function buildMonopoly(s: MonopolyState, update: Updater<MonopolyState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const D = s.demand;
  const k = monopolyCost(s);
  const o = monopolyOutcome(D, k);
  const constant = s.costType === 'constant';

  const curves: CurveSpec[] = [
    { id: 'D', label: 'D = AR', points: demandLine(D, X), color: 'demand', drag: dragDemand(D, (demand) => update((st) => ({ ...st, demand }))) },
    { id: 'MR', label: 'MR', points: line(D.a, -2 * D.b, X), color: 'mr' },
  ];
  if (constant) {
    curves.push({
      id: 'MC',
      label: 'MC = ATC',
      points: hline(s.constantMC, 0, X * 1.5),
      color: 'mc',
      drag: dragVertical(s.constantMC, (v) => update((st) => ({ ...st, constantMC: Math.max(0, v) }))),
    });
  } else {
    curves.push(...costCurves(k, X, Y, { mc: true, atc: s.show.atc, avc: false }));
  }

  const areas: AreaSpec[] = [];
  if (s.show.cs) areas.push({ id: 'cs', label: 'CS', points: o.polygons.cs, color: 'cs', value: o.cs });
  if (s.show.ps) areas.push({ id: 'ps', label: 'PS', points: o.polygons.ps, color: 'ps', value: o.ps });
  if (s.show.profit && !(constant && s.show.ps) && (constant || s.show.atc)) {
    areas.push({ id: 'profit', label: o.profit >= 0 ? 'Profit' : 'Loss', points: o.polygons.profit, color: o.profit >= 0 ? 'profit' : 'loss', value: Math.abs(o.profit) });
  }
  if (s.show.dwl) areas.push({ id: 'dwl', label: 'DWL', points: o.polygons.dwl, color: 'dwl', value: o.dwl });

  const points: PointSpec[] = [];
  if (o.qm > 0) {
    points.push({ id: 'm', label: 'Monopoly', x: o.qm, y: o.pm, guides: true, xTag: 'Q_m', yTag: 'P_m', anchor: 'ne' });
    points.push({ id: 'mrmc', label: 'MR = MC', x: o.qm, y: o.mcAtQm, anchor: 'sw', color: 'mr' });
  }
  if (s.show.competitive && o.qc > 0) {
    points.push({ id: 'c', label: 'Competitive', x: o.qc, y: o.pc, guides: true, xTag: 'Q_c', yTag: 'P_c', anchor: 'ne', color: 'mc' });
  }

  const analysis: AnalysisSection[] = [
    {
      title: 'Curves',
      rows: [
        { label: 'Demand (AR)', value: demandEquation(D, 'price') },
        { label: 'Marginal revenue', value: priceEquation(D.a, -2 * D.b, 'MR') },
        { label: 'Marginal cost', value: constant ? `MC = ${fmt(s.constantMC)}` : `MC = ${polyString([k.a, -2 * k.b, 3 * k.c])}` },
      ],
      notes: ['With linear demand, MR has the same intercept and twice the slope.'],
    },
    {
      title: 'Monopoly outcome (MR = MC)',
      rows: [
        { label: 'Quantity Q_m', value: fmt(o.qm), emphasis: true },
        { label: 'Price P_m (from demand)', value: fmt(o.pm), emphasis: true },
        { label: 'MC at Q_m', value: fmt(o.mcAtQm) },
        { label: 'ATC at Q_m', value: fmt(o.atcAtQm) },
        { label: o.profit >= 0 ? 'Profit' : 'Loss', value: fmt(o.profit) },
        { label: 'Lerner index (P − MC)/P', value: fmt(o.lerner, 3) },
        { label: 'Demand elasticity at P_m', value: fmt(o.elasticity), hint: 'A monopolist always produces on the elastic part of demand' },
      ],
    },
    {
      title: 'Compared with perfect competition (P = MC)',
      rows: [
        { label: 'Competitive Q_c, P_c', value: pair(o.qc, o.pc) },
        { label: 'Consumer surplus', value: change(o.csCompetitive, o.cs) },
        { label: 'Producer surplus', value: change(o.psCompetitive, o.ps) },
        { label: 'Deadweight loss', value: fmt(o.dwl), emphasis: true },
        { label: 'Output restriction', value: o.qc > 0 ? pct((o.qc - o.qm) / o.qc) : '—' },
      ],
      notes: ['Monopoly restricts output and raises price; part of the lost consumer surplus becomes profit and the rest is deadweight loss.'],
    },
  ];

  return {
    graphs: [{ id: 'monopoly', title: 'Monopoly', xLabel: 'Quantity (Q)', yLabel: 'Price, cost', xMax: X, yMax: Y, areas, curves, points }],
    analysis,
  };
}

// ---- Oligopoly: cartel ----------------------------------------------------------------------

function buildOligopoly(s: OligopolyState, update: Updater<OligopolyState>): ModeOutput {
  return s.model === 'cartel'
    ? buildCartel(s.cartel, (fn) => update((st) => ({ ...st, cartel: fn(st.cartel) })))
    : buildKinked(s, update);
}

function buildCartel(s: CartelState, update: Updater<CartelState>): ModeOutput {
  const D = s.demand;
  const k = s.cost;
  const n = Math.max(1, Math.round(s.firms));
  const Y = s.yMax;
  const XI = s.industryXMax;
  const XF = s.firmXMax;
  const o = cartelOutcome(D, k, n);
  const q0 = XF / 500;

  // Industry graph
  const iCurves: CurveSpec[] = [
    { id: 'D', label: 'D', points: demandLine(D, XI), color: 'demand', drag: dragDemand(D, (demand) => update((st) => ({ ...st, demand }))) },
    { id: 'MR', label: 'MR', points: line(D.a, -2 * D.b, XI), color: 'mr' },
    { id: 'MCi', label: 'ΣMC', points: sample((Q) => industryMC(k, n, Q), (q0 * n), XI * 1.05), color: 'mc' },
  ];
  const iAreas: AreaSpec[] = [];
  if (s.show.cs) iAreas.push({ id: 'cs', label: 'CS', points: o.polygons.cs, color: 'cs', value: o.cs });
  if (s.show.ps) iAreas.push({ id: 'ps', label: 'PS', points: o.polygons.ps, color: 'ps', value: o.ps });
  if (s.show.dwl) iAreas.push({ id: 'dwl', label: 'DWL', points: o.polygons.dwl, color: 'dwl', value: o.dwl });
  const iPoints: PointSpec[] = [];
  if (o.Q > 0) {
    iPoints.push({ id: 'cartel', label: 'Cartel', x: o.Q, y: o.p, guides: true, xTag: 'Q*_fix', yTag: 'p*_fix', anchor: 'ne' });
    iPoints.push({ id: 'mrmc', label: 'MR = ΣMC', x: o.Q, y: o.mcAtQuota, color: 'mr', anchor: 'sw' });
  }
  if (s.show.competitive && o.Qc > 0) {
    iPoints.push({ id: 'comp', label: 'Competitive', x: o.Qc, y: o.pc, guides: true, xTag: 'Q_c', yTag: 'P_c', color: 'mc', anchor: 'ne' });
  }

  // Firm graph
  const fCurves: CurveSpec[] = [{ id: 'mc', label: 'MC', points: sample((q) => mc(k, q), q0, XF * 1.05), color: 'mc' }];
  if (s.show.atc) fCurves.push({ id: 'atc', label: 'ATC', points: sample((q) => atc(k, q), Math.max(q0, k.fc / (Y * 3)), XF * 1.05), color: 'atc' });
  fCurves.push({ id: 'p', label: 'p*_fix = MR', points: hline(o.p, 0, XF * 1.5), color: 'price' });
  const fAreas: AreaSpec[] = [];
  if (s.show.profit && s.show.atc) {
    const a = profitArea(o.q, o.p, o.atcAtQuota, o.profitQuota);
    if (a) fAreas.push({ ...a, label: o.profitQuota >= 0 ? 'Profit (quota)' : 'Loss (quota)' });
  }
  if (s.show.cheat) fAreas.push({ id: 'cheat', label: 'Incentive to cheat', points: o.polygons.cheat, color: 'cheat', value: o.cheatGain });
  const fPoints: PointSpec[] = [];
  if (o.q > 0) fPoints.push({ id: 'quota', label: 'Quota', x: o.q, y: o.p, guides: true, xTag: 'q*_fix', yTag: 'p*_fix', anchor: 'nw' });
  if (s.show.cheat && o.qCheat > o.q) {
    fPoints.push({ id: 'cheatq', label: 'Cheat: p = MC', x: o.qCheat, y: o.p, guides: true, xTag: 'q_cheat', color: 'mc', anchor: 'ne' });
  }

  const analysis: AnalysisSection[] = [
    {
      title: 'Cartel (industry)',
      rows: [
        { label: 'Market demand', value: demandEquation(D, 'price') },
        { label: 'Cartel MR', value: priceEquation(D.a, -2 * D.b, 'MR') },
        { label: 'Industry MC (ΣMC)', value: `MC_firm(Q/${n})` },
        { label: 'Number of firms', value: String(n) },
        { label: 'Cartel output Q*_fix (MR = ΣMC)', value: fmt(o.Q), emphasis: true },
        { label: 'Cartel price p*_fix', value: fmt(o.p), emphasis: true },
        { label: 'Quota per firm q*_fix', value: fmt(o.q) },
        { label: 'Joint profit', value: fmt(o.industryProfit) },
      ],
      notes: ['The cartel acts like a monopolist: it sets MR = ΣMC and shares the output as quotas.'],
    },
    {
      title: 'Compared with competition (P = ΣMC)',
      rows: [
        { label: 'Competitive Q_c, P_c', value: pair(o.Qc, o.pc) },
        { label: 'Consumer surplus', value: change(o.csCompetitive, o.cs) },
        { label: 'Producer surplus', value: change(o.psCompetitive, o.ps) },
        { label: 'Deadweight loss', value: fmt(o.dwl), emphasis: true },
      ],
    },
    {
      title: 'Individual firm: incentive to cheat',
      rows: [
        { label: 'MC at quota', value: fmt(o.mcAtQuota), hint: 'Below p*_fix: one extra unit would add profit' },
        { label: 'Profit at quota', value: fmt(o.profitQuota) },
        { label: 'Output if cheating (p*_fix = MC)', value: fmt(o.qCheat) },
        { label: 'Profit if cheating', value: fmt(o.profitCheat) },
        { label: 'Incentive to cheat (extra profit)', value: `+${fmt(o.cheatGain)}`, emphasis: true },
      ],
      notes: [
        'A single cheater treats p*_fix as its MR and produces where p*_fix = MC, as long as the others keep to their quotas.',
        'If every firm cheats, total output rises, the price falls towards P_c and the cartel collapses (prisoner’s dilemma).',
      ],
    },
  ];

  return {
    graphs: [
      { id: 'cartel-industry', title: 'Cartel (industry)', xLabel: 'Quantity (Q)', yLabel: 'Price, cost', xMax: XI, yMax: Y, areas: iAreas, curves: iCurves, points: iPoints },
      { id: 'cartel-firm', title: 'Individual firm', xLabel: 'Quantity (q)', yLabel: 'Price, cost', xMax: XF, yMax: Y, areas: fAreas, curves: fCurves, points: fPoints },
    ],
    analysis,
  };
}

// ---- Oligopoly: kinked demand ------------------------------------------------------------

function buildKinked(s: OligopolyState, update: Updater<OligopolyState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const K = s.kink;
  const k0 = s.cost;
  const k: CostParams = { ...k0, a: k0.a + s.mcShift };
  const ko = kinkedOutcome(K, (q) => mc(k, q));
  const top = gapTop(K);
  const bottom = gapBottom(K);
  const qEnd = Math.max(X * 1.5, lowerChoke(K));
  const q0 = X / 500;

  const curves: CurveSpec[] = [
    {
      id: 'D',
      label: 'D',
      points: [
        [0, kinkedDemand(K, 0)],
        [K.q, K.p],
        [qEnd, kinkedDemand(K, qEnd)],
      ],
      color: 'demand',
    },
    {
      id: 'MRu',
      group: 'MR',
      label: 'MR',
      points: [
        [0, mrUpper(K, 0)],
        [K.q, top],
      ],
      color: 'mr',
      labelAt: 'start',
    },
    {
      id: 'MRgap',
      group: 'MR',
      points: [
        [K.q, top],
        [K.q, bottom],
      ],
      color: 'mr',
      dashed: true,
    },
    {
      id: 'MRl',
      group: 'MR',
      points: [
        [K.q, bottom],
        [qEnd, mrLower(K, qEnd)],
      ],
      color: 'mr',
    },
  ];
  if (s.mcShift !== 0) {
    curves.push({ id: 'MC0', label: 'MC_0', points: sample((q) => mc(k0, q), q0, X * 1.05), color: 'mc', faded: true });
  }
  curves.push({
    id: 'MC',
    label: s.mcShift !== 0 ? 'MC_1' : 'MC',
    points: sample((q) => mc(k, q), q0, X * 1.05),
    color: 'mc',
    drag: dragVertical(s.mcShift, (v) => update((st) => ({ ...st, mcShift: v }))),
  });
  if (s.show.atc) {
    const qAtc = Math.max(q0, k.fc / (Y * 3));
    curves.push({ id: 'ATC', label: 'ATC', points: sample((q) => atc(k, q), qAtc, X * 1.05), color: 'atc' });
  }

  const areas: AreaSpec[] = [];
  if (s.show.profit && s.show.atc) {
    const profit = (ko.p - atc(k, ko.q)) * ko.q;
    const a = profitArea(ko.q, ko.p, atc(k, ko.q), profit);
    if (a) areas.push(a);
  }

  const points: PointSpec[] = [
    { id: 'kink', label: 'Kink', x: K.q, y: K.p, guides: true, xTag: 'Q*', yTag: 'P*', anchor: 'ne' },
    { id: 'gt', label: '', x: K.q, y: top, color: 'mr' },
    { id: 'gb', label: '', x: K.q, y: bottom, color: 'mr' },
  ];
  if (!ko.inGap) {
    points.push({ id: 'new', label: ko.regime === 'raise' ? 'New price (higher)' : 'New price (lower)', x: ko.q, y: ko.p, guides: true, xTag: 'Q_1', yTag: 'P_1', color: 'mc', anchor: 'ne' });
  }

  const texts: TextSpec[] = [];
  if (s.show.segmentLabels) {
    const xu = K.q * 0.15;
    const xl = K.q + (lowerChoke(K) - K.q) * 0.3;
    texts.push({ x: xu, y: kinkedDemand(K, xu) + Y * 0.05, text: 'Elastic: rivals ignore a price rise', color: 'demand', anchor: 'start', italic: true });
    texts.push({ x: xl, y: kinkedDemand(K, xl) + Y * 0.05, text: 'Inelastic: rivals match a price cut', color: 'demand', anchor: 'start', italic: true });
    texts.push({ x: K.q + X * 0.015, y: (top + bottom) / 2, text: 'MR gap', color: 'mr', anchor: 'start', italic: true });
  }

  const verdict =
    ko.regime === 'kink'
      ? 'MC passes through the MR gap → price stays at P* (price rigidity)'
      : ko.regime === 'raise'
        ? 'MC is above the gap → output falls and price rises'
        : 'MC is below the gap → output rises and price falls';

  const analysis: AnalysisSection[] = [
    {
      title: 'Kinked demand',
      rows: [
        { label: 'Kink (Q*, P*)', value: pair(K.q, K.p) },
        { label: 'Upper demand (Q < Q*)', value: priceEquation(K.p + K.bUpper * K.q, -K.bUpper) },
        { label: 'Lower demand (Q > Q*)', value: priceEquation(K.p + K.bLower * K.q, -K.bLower) },
        { label: 'Upper MR', value: priceEquation(K.p + K.bUpper * K.q, -2 * K.bUpper, 'MR') },
        { label: 'Lower MR', value: priceEquation(K.p + K.bLower * K.q, -2 * K.bLower, 'MR') },
        { label: 'MR gap at Q*', value: `${fmt(bottom)} to ${fmt(top)}`, emphasis: true },
      ],
    },
    {
      title: 'Profit maximization',
      rows: [
        { label: 'MC at Q*', value: fmt(ko.mcAtKink) },
        { label: 'MC shift', value: fmt(s.mcShift) },
        { label: 'Chosen Q, P', value: pair(ko.q, ko.p), emphasis: true },
        { label: 'Verdict', value: verdict },
        ...(s.show.atc ? [{ label: 'Profit', value: fmt((ko.p - atc(k, ko.q)) * ko.q) }] : []),
      ],
      notes: ['Rivals match price cuts but not price rises, so firms keep prices stable even when costs change within the gap.'],
    },
  ];

  return {
    graphs: [{ id: 'kinked', title: 'Oligopoly: kinked demand curve', xLabel: 'Quantity (Q)', yLabel: 'Price, cost', xMax: X, yMax: Y, areas, curves, points, texts }],
    analysis,
  };
}

// ---- Controls --------------------------------------------------------------------------

function DemandParams({ D, onChange, title = 'Demand: P = a − bQ', maxA = 200 }: { D: Demand; onChange: (D: Demand) => void; title?: string; maxA?: number }) {
  return (
    <Group title={title}>
      <Param label="a" value={D.a} min={1} max={Math.max(maxA, D.a)} step={1} inputMax={1e6} onChange={(a) => onChange({ ...D, a })} />
      <Param label="b" value={D.b} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(b) => onChange({ ...D, b })} />
    </Group>
  );
}

export function StructuresControls({ s, update }: { s: StructuresState; update: Updater<StructuresState> }) {
  if (s.kind === 'perfect') {
    const p = s.perfect;
    const set = (patch: Partial<PerfectState>) => update((st) => ({ ...st, perfect: { ...st.perfect, ...patch } }));
    return (
      <>
        <DemandParams D={p.demand} onChange={(demand) => set({ demand })} title="Market demand: P = a − bQ" />
        <Group title="Market supply: P = c + dQ">
          <Param label="c" value={p.supply.c} min={0} max={p.yMax} step={1} inputMax={1e6} onChange={(c) => set({ supply: { ...p.supply, c } })} />
          <Param label="d" value={p.supply.d} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(d) => set({ supply: { ...p.supply, d } })} />
        </Group>
        <CostParamsControls k={p.cost} onChange={(cost) => set({ cost })} title="Firm costs" />
        <Group title="Analysis">
          <Segmented
            small
            value={p.longRun ? 'long' : 'short'}
            onChange={(v) => set({ longRun: v === 'long' })}
            options={[
              { value: 'short', label: 'Short run' },
              { value: 'long', label: 'Long run' },
            ]}
          />
          <Toggle label="AVC" checked={p.show.avc} onChange={(avc) => set({ show: { ...p.show, avc } })} />
          <Toggle label="Profit / loss area" checked={p.show.profit} onChange={(profit) => set({ show: { ...p.show, profit } })} />
        </Group>
        <Group title="Axes">
          <label className="param compact">
            <span className="param-label">Firm q max</span>
            <NumberInput value={p.firmXMax} min={1} onChange={(firmXMax) => set({ firmXMax })} />
          </label>
          <label className="param compact">
            <span className="param-label">Market Q max</span>
            <NumberInput value={p.marketXMax} min={1} onChange={(marketXMax) => set({ marketXMax })} />
          </label>
          <label className="param compact">
            <span className="param-label">P max</span>
            <NumberInput value={p.yMax} min={1} onChange={(yMax) => set({ yMax })} />
          </label>
        </Group>
      </>
    );
  }

  if (s.kind === 'monopoly') {
    const m = s.monopoly;
    const set = (patch: Partial<MonopolyState>) => update((st) => ({ ...st, monopoly: { ...st.monopoly, ...patch } }));
    const show = (key: keyof MonopolyState['show']) => (v: boolean) => set({ show: { ...m.show, [key]: v } });
    return (
      <>
        <DemandParams D={m.demand} onChange={(demand) => set({ demand })} />
        <Group title="Costs">
          <Segmented
            small
            value={m.costType}
            onChange={(costType) => set({ costType })}
            options={[
              { value: 'constant', label: 'Constant MC' },
              { value: 'cubic', label: 'U-shaped (cubic TC)' },
            ]}
          />
          {m.costType === 'constant' && (
            <Param label="MC = ATC" value={m.constantMC} min={0} max={m.axes.yMax} step={0.5} inputMax={1e6} onChange={(constantMC) => set({ constantMC })} />
          )}
        </Group>
        {m.costType === 'cubic' && <CostParamsControls k={m.cost} onChange={(cost) => set({ cost })} />}
        <Group title="Show">
          <Toggle label="Consumer surplus" checked={m.show.cs} onChange={show('cs')} />
          <Toggle label="Producer surplus" checked={m.show.ps} onChange={show('ps')} />
          <Toggle label="Profit" checked={m.show.profit} onChange={show('profit')} />
          <Toggle label="Deadweight loss" checked={m.show.dwl} onChange={show('dwl')} />
          <Toggle label="Competitive outcome" checked={m.show.competitive} onChange={show('competitive')} />
          {m.costType === 'cubic' && <Toggle label="ATC" checked={m.show.atc} onChange={show('atc')} />}
        </Group>
        <AxesSimple axes={m.axes} onChange={(axes) => set({ axes })} />
      </>
    );
  }

  const o = s.oligopoly;
  const set = (patch: Partial<OligopolyState>) => update((st) => ({ ...st, oligopoly: { ...st.oligopoly, ...patch } }));
  const modelPicker = (
    <Group title="Oligopoly model">
      <Segmented
        small
        value={o.model}
        onChange={(model) => set({ model })}
        options={[
          { value: 'cartel', label: 'Cartel (collusion)' },
          { value: 'kinked', label: 'Kinked demand' },
        ]}
      />
    </Group>
  );
  if (o.model === 'cartel') {
    const c = o.cartel;
    const setC = (patch: Partial<CartelState>) => set({ cartel: { ...c, ...patch } });
    const showC = (key: keyof CartelState['show']) => (v: boolean) => setC({ show: { ...c.show, [key]: v } });
    return (
      <>
        {modelPicker}
        <DemandParams D={c.demand} onChange={(demand) => setC({ demand })} title="Market demand: P = a − bQ" />
        <Group title="Cartel members">
          <Param label="Number of firms" value={c.firms} min={1} max={10} step={1} inputMax={100} onChange={(firms) => setC({ firms: Math.max(1, Math.round(firms)) })} />
        </Group>
        <CostParamsControls k={c.cost} onChange={(cost) => setC({ cost })} title="Firm costs" />
        <Group title="Show">
          <Toggle label="Consumer surplus" checked={c.show.cs} onChange={showC('cs')} />
          <Toggle label="Producer surplus" checked={c.show.ps} onChange={showC('ps')} />
          <Toggle label="Deadweight loss" checked={c.show.dwl} onChange={showC('dwl')} />
          <Toggle label="Competitive outcome" checked={c.show.competitive} onChange={showC('competitive')} />
          <Toggle label="ATC (firm)" checked={c.show.atc} onChange={showC('atc')} />
          <Toggle label="Profit at quota" checked={c.show.profit} onChange={showC('profit')} disabled={!c.show.atc} />
          <Toggle label="Incentive to cheat" checked={c.show.cheat} onChange={showC('cheat')} />
        </Group>
        <Group title="Axes">
          <label className="param compact">
            <span className="param-label">Industry Q max</span>
            <NumberInput value={c.industryXMax} min={1} onChange={(industryXMax) => setC({ industryXMax })} />
          </label>
          <label className="param compact">
            <span className="param-label">Firm q max</span>
            <NumberInput value={c.firmXMax} min={1} onChange={(firmXMax) => setC({ firmXMax })} />
          </label>
          <label className="param compact">
            <span className="param-label">P max</span>
            <NumberInput value={c.yMax} min={1} onChange={(yMax) => setC({ yMax })} />
          </label>
        </Group>
      </>
    );
  }
  const setK = (patch: Partial<OligopolyState['kink']>) => set({ kink: { ...o.kink, ...patch } });
  const show = (key: keyof OligopolyState['show']) => (v: boolean) => set({ show: { ...o.show, [key]: v } });
  return (
    <>
      {modelPicker}
      <Group title="Kinked demand">
        <Param label="P* (kink price)" value={o.kink.p} min={1} max={o.axes.yMax} step={1} inputMax={1e6} onChange={(p) => setK({ p })} />
        <Param label="Q* (kink quantity)" value={o.kink.q} min={0.5} max={o.axes.xMax} step={0.5} inputMax={1e6} onChange={(q) => setK({ q })} />
        <Param label="Upper slope (elastic)" value={o.kink.bUpper} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(bUpper) => setK({ bUpper })} />
        <Param label="Lower slope (inelastic)" value={o.kink.bLower} min={0.05} max={20} step={0.05} inputMin={0.001} onChange={(bLower) => setK({ bLower })} />
        {o.kink.bLower <= o.kink.bUpper && <p className="warn">The lower segment should be steeper than the upper one.</p>}
        <Readout label="MR gap" value={`${fmt(gapBottom(o.kink))} – ${fmt(gapTop(o.kink))}`} />
      </Group>
      <Group title="Marginal cost">
        <Param label="MC shift" value={o.mcShift} min={-40} max={40} step={0.5} inputMin={-1e6} inputMax={1e6} onChange={(mcShift) => set({ mcShift: roundTo(mcShift, 0.5) })} />
        <button className="btn small" onClick={() => set({ mcShift: 0 })}>
          Reset shift
        </button>
      </Group>
      <CostParamsControls k={o.cost} onChange={(cost) => set({ cost })} />
      <Group title="Show">
        <Toggle label="ATC" checked={o.show.atc} onChange={show('atc')} />
        <Toggle label="Profit area (needs ATC)" checked={o.show.profit} onChange={show('profit')} disabled={!o.show.atc} />
        <Toggle label="Segment labels" checked={o.show.segmentLabels} onChange={show('segmentLabels')} />
      </Group>
      <AxesSimple axes={o.axes} onChange={(axes) => set({ axes })} />
    </>
  );
}

function AxesSimple({ axes, onChange }: { axes: { xMax: number; yMax: number }; onChange: (a: { xMax: number; yMax: number }) => void }) {
  return <AxesControls xMax={axes.xMax} yMax={axes.yMax} onChange={(xMax, yMax) => onChange({ xMax, yMax })} />;
}
