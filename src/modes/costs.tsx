/**
 * Costs & Firm mode.
 * Short run: AFC/AVC/ATC/MC from a cubic TC, price-taker profit maximization, shutdown & break-even.
 * Long run: LRATC envelope of SRATC curves, LRMC, minimum efficient scale, entry/exit logic.
 */
import { MAX_SHIFTS, type CostsState, type Updater } from '../state/types';
import type { AnalysisSection, AreaSpec, CurveSpec, GraphSpec, ModeOutput, PointSpec, TextSpec } from '../render/types';
import {
  type CostParams,
  type LongRunParams,
  afc,
  avc,
  atc,
  mc,
  totalCost,
  variableCost,
  isValidCost,
  costFromMC,
  costFromTC,
  tcCoeffs,
  qMinAVC,
  minAVC,
  qMinATC,
  minATC,
  qMinMC,
  minMC,
  priceTakerOutcome,
  lratc,
  lrmc,
  sratc,
  qMinLRATC,
  minLRATC,
  longRunSupply,
  plantSizes,
  isValidLongRun,
} from '../model/cost';
import { fmt, niceCeil, sample, roundTo } from '../model/math';
import { hline, dragVertical, makeId } from './common';
import { Group, Param, Toggle, AxesControls, NumberInput, FormulaInput } from '../ui/controls';
import { FormulaError, formulaError, parseNamed } from '../model/parse';

/** "100 + 30q − 4q² + 0.25q³" */
export function polyString(coeffs: number[], v = 'q'): string {
  const sup = ['', '', '²', '³'];
  const parts: string[] = [];
  coeffs.forEach((c, i) => {
    if (Math.abs(c) < 1e-12) return;
    const abs = Math.abs(c);
    const body = i === 0 ? fmt(abs, 3) : `${abs === 1 ? '' : fmt(abs, 3)}${v}${sup[i]}`;
    if (!parts.length) parts.push(c < 0 ? `−${body}` : body);
    else parts.push(`${c < 0 ? '−' : '+'} ${body}`);
  });
  return parts.length ? parts.join(' ') : '0';
}

export const costCurves = (k: CostParams, X: number, Y: number, show: { mc: boolean; atc: boolean; avc: boolean; afc?: boolean }): CurveSpec[] => {
  const q0 = X / 500;
  const qAtc = Math.max(q0, k.fc / (Y * 3));
  const curves: CurveSpec[] = [];
  if (show.afc) curves.push({ id: 'afc', label: 'AFC', points: sample((q) => afc(k, q), qAtc, X * 1.05), color: 'afc' });
  if (show.avc) curves.push({ id: 'avc', label: 'AVC', points: sample((q) => avc(k, q), q0, X * 1.05), color: 'avc' });
  if (show.atc) curves.push({ id: 'atc', label: 'ATC', points: sample((q) => atc(k, q), qAtc, X * 1.05), color: 'atc' });
  if (show.mc) curves.push({ id: 'mc', label: 'MC', points: sample((q) => mc(k, q), q0, X * 1.05), color: 'mc' });
  return curves;
};

export function profitArea(q: number, p: number, avgCost: number, profit: number): AreaSpec | null {
  if (!(q > 0) || !Number.isFinite(avgCost) || Math.abs(profit) < 1e-9) return null;
  return {
    id: 'profit',
    label: profit > 0 ? 'Profit' : 'Loss',
    points: [
      [0, p],
      [q, p],
      [q, avgCost],
      [0, avgCost],
    ],
    color: profit > 0 ? 'profit' : 'loss',
    value: Math.abs(profit),
  };
}

export function buildCosts(s: CostsState, update: Updater<CostsState>): ModeOutput {
  return s.run === 'short' ? buildShortRun(s, update) : buildLongRun(s, update);
}

// ---- Shift scenarios ---------------------------------------------------------------

export interface CostScenario {
  /** 0 = base, otherwise the 1-based position of the shift in the list. */
  n: number;
  name: string;
  k: CostParams;
  lr: LongRunParams;
  p: number;
  dFC: number;
  dVC: number;
  dP: number;
}

/** Base scenario followed by every active shift (each relative to the base). The last one is current. */
export function costScenarios(s: CostsState): CostScenario[] {
  const base: CostScenario = { n: 0, name: 'Base', k: s.cost, lr: s.longRun, p: s.price, dFC: 0, dVC: 0, dP: 0 };
  const out = [base];
  s.shifts.forEach((sh, i) => {
    if (!sh.on) return;
    out.push({
      n: i + 1,
      name: `Shift ${i + 1}`,
      k: { ...s.cost, fc: Math.max(0, s.cost.fc + sh.dFC), a: s.cost.a + sh.dVC },
      lr: { ...s.longRun, A: s.longRun.A + sh.dVC },
      p: Math.max(0, s.price + sh.dP),
      dFC: sh.dFC,
      dVC: sh.dVC,
      dP: sh.dP,
    });
  });
  return out;
}

type CurveKind = 'afc' | 'avc' | 'atc' | 'mc';
const CURVE_LABEL: Record<CurveKind, string> = { afc: 'AFC', avc: 'AVC', atc: 'ATC', mc: 'MC' };
/** Which parameters a curve depends on: a scenario only gets its own curve when those changed. */
const depends = (kind: CurveKind | 'price', sc: CostScenario) =>
  kind === 'price' ? sc.dP !== 0 : kind === 'afc' ? sc.dFC !== 0 : kind === 'atc' ? sc.dFC !== 0 || sc.dVC !== 0 : sc.dVC !== 0;
const sig = (kind: CurveKind | 'price', sc: CostScenario) =>
  kind === 'price' ? `${sc.p}` : kind === 'afc' ? `${sc.k.fc}` : kind === 'atc' ? `${sc.k.fc}|${sc.k.a}` : `${sc.k.a}`;

/**
 * Curves of one kind for all scenarios: the base version plus one per scenario that changes it
 * (deduplicated). The current scenario's version is solid, the others are faded.
 */
function scenarioCurves(
  kind: CurveKind | 'price',
  scs: CostScenario[],
  make: (sc: CostScenario) => Omit<CurveSpec, 'id' | 'label' | 'faded'> & { label?: string },
  baseLabel: string,
): CurveSpec[] {
  const current = scs[scs.length - 1];
  const versions: CostScenario[] = [];
  for (const sc of scs) {
    if (sc.n !== 0 && !depends(kind, sc)) continue;
    if (versions.some((v) => sig(kind, v) === sig(kind, sc))) continue;
    versions.push(sc);
  }
  const currentSig = sig(kind, current);
  const multi = versions.length > 1;
  return versions.map((sc) => ({
    ...make(sc),
    id: `${kind}-${sc.n}`,
    group: `${kind}-${sc.n}`,
    label: multi ? `${baseLabel}_${sc.n}` : baseLabel,
    faded: multi && sig(kind, sc) !== currentSig,
  }));
}

function buildShortRun(s: CostsState, update: Updater<CostsState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const scs = costScenarios(s);
  const cur = scs[scs.length - 1];
  const k = cur.k;
  const P = cur.p;
  const o = priceTakerOutcome(k, P);
  const valid = isValidCost(k);
  const q0 = X / 500;

  const curves: CurveSpec[] = [];
  const kinds: CurveKind[] = ['afc', 'avc', 'atc', 'mc'];
  for (const kind of kinds) {
    if (!s.show[kind]) continue;
    curves.push(
      ...scenarioCurves(
        kind,
        scs,
        (sc) => {
          const qStart = kind === 'afc' || kind === 'atc' ? Math.max(q0, sc.k.fc / (Y * 3)) : q0;
          const f = kind === 'afc' ? afc : kind === 'avc' ? avc : kind === 'atc' ? atc : mc;
          return { points: sample((q) => f(sc.k, q), qStart, X * 1.05), color: kind };
        },
        CURVE_LABEL[kind],
      ),
    );
  }
  if (s.show.price) {
    curves.push(
      ...scenarioCurves(
        'price',
        scs,
        (sc) => ({
          points: hline(sc.p, 0, X * 1.5),
          color: 'price',
          drag:
            sc.n === 0
              ? dragVertical(s.price, (v) => update((st) => ({ ...st, price: Math.max(0, v) })))
              : dragVertical(sc.dP, (v) => update((st) => ({ ...st, shifts: st.shifts.map((x, i) => (i === sc.n - 1 ? { ...x, dP: v } : x)) }))),
        }),
        'P',
      ).map((c) => ({ ...c, label: `${c.label} = MR` })),
    );
  }

  const areas: AreaSpec[] = [];
  if (s.show.profit && s.show.price) {
    const a = profitArea(o.q, P, o.atcAtQ, o.profit);
    if (a) areas.push(a);
  }

  const points: PointSpec[] = [];
  if (s.show.price && o.q > 0) {
    points.push({ id: 'opt', label: 'MR = MC', x: o.q, y: P, guides: true, xTag: 'q*', anchor: 'nw' });
    if (s.show.atc) points.push({ id: 'atcq', label: '', x: o.q, y: o.atcAtQ, guides: true, yTag: 'ATC(q*)', color: 'atc' });
  }
  if (s.show.keyPoints && valid) {
    points.push({ id: 'sd', label: 'Shutdown', x: qMinAVC(k), y: minAVC(k), color: 'avc', anchor: 'se' });
    points.push({ id: 'be', label: 'Break-even', x: qMinATC(k), y: minATC(k), color: 'atc', anchor: 'e' });
  }
  const texts: TextSpec[] = [];
  if (s.show.price && o.status === 'shut down') {
    texts.push({ x: X * 0.5, y: Math.min(Y * 0.95, P + Y * 0.05), text: 'P < min AVC → shut down (loss = FC)', color: 'loss' });
  }

  const graphs: GraphSpec[] = [
    {
      id: 'costs',
      title: 'Short-run costs & profit maximization',
      xLabel: 'Quantity (q)',
      yLabel: 'Price, cost',
      xMax: X,
      yMax: Y,
      areas,
      curves,
      points,
      texts,
    },
  ];

  if (s.show.totals) {
    const TY = niceCeil(Math.max(totalCost(k, X), s.show.price ? P * X : 0, k.fc * 2) * 1.05);
    const tCurves: CurveSpec[] = [
      { id: 'tc', label: 'TC', points: sample((q) => totalCost(k, q), 0, X * 1.05), color: 'tc' },
      { id: 'vc', label: 'VC', points: sample((q) => variableCost(k, q), 0, X * 1.05), color: 'vc' },
      { id: 'fc', label: 'FC', points: hline(k.fc, 0, X * 1.5), color: 'fc', dashed: true },
    ];
    const tPoints: PointSpec[] = [];
    if (s.show.price) {
      tCurves.push({
        id: 'tr',
        label: 'TR',
        points: [
          [0, 0],
          [X * 1.5, P * X * 1.5],
        ],
        color: 'tr',
      });
      if (o.q > 0) {
        tCurves.push({
          id: 'pi',
          label: o.profit >= 0 ? 'π' : '−π',
          points: [
            [o.q, totalCost(k, o.q)],
            [o.q, o.revenue],
          ],
          color: o.profit >= 0 ? 'profit' : 'loss',
          weight: 1.8,
        });
        tPoints.push({ id: 'trq', label: '', x: o.q, y: o.revenue, guides: true, xTag: 'q*', color: 'tr' });
        tPoints.push({ id: 'tcq', label: '', x: o.q, y: totalCost(k, o.q), color: 'tc' });
      }
    }
    graphs.push({
      id: 'totals',
      title: scs.length > 1 ? `Total cost & revenue (${cur.name})` : 'Total cost & revenue',
      xLabel: 'Quantity (q)',
      yLabel: 'Cost, revenue',
      xMax: X,
      yMax: TY,
      areas: [],
      curves: tCurves,
      points: tPoints,
    });
  }

  const statusText: Record<string, string> = {
    profit: 'P > ATC → economic profit',
    'break-even': 'P = ATC → zero economic profit',
    'loss (operate)': 'AVC ≤ P < ATC → operate at a loss (loss < FC)',
    'shut down': 'P < min AVC → shut down (loss = FC)',
  };
  const suffix = scs.length > 1 ? ` (${cur.name})` : '';

  const analysis: AnalysisSection[] = [
    {
      title: `Cost functions${suffix}`,
      rows: [
        { label: 'TC', value: polyString([k.fc, k.a, -k.b, k.c]) },
        { label: 'VC', value: polyString([0, k.a, -k.b, k.c]) },
        { label: 'AVC', value: polyString([k.a, -k.b, k.c]) },
        { label: 'AFC', value: `${fmt(k.fc)}/q` },
        { label: 'MC', value: polyString([k.a, -2 * k.b, 3 * k.c]) },
      ],
      notes: valid ? undefined : [COST_INVALID],
    },
    {
      title: `Key points${suffix}`,
      rows: [
        { label: 'Minimum MC', value: `q = ${fmt(qMinMC(k))}, MC = ${fmt(minMC(k))}` },
        { label: 'Shutdown point (min AVC)', value: `q = ${fmt(qMinAVC(k))}, P = ${fmt(minAVC(k))}`, emphasis: true },
        { label: 'Break-even point (min ATC)', value: `q = ${fmt(qMinATC(k))}, P = ${fmt(minATC(k))}`, emphasis: true },
      ],
      notes: ['MC crosses AVC and ATC at their minimum points.'],
    },
    {
      title: `Profit maximization at P = ${fmt(P)}${suffix}`,
      rows: [
        { label: 'Output q* (P = MC)', value: fmt(o.q), emphasis: true },
        { label: 'Total revenue', value: fmt(o.revenue) },
        { label: 'Total cost (FC + VC)', value: `${fmt(o.cost)} (${fmt(k.fc)} + ${fmt(o.variableCost)})` },
        { label: 'ATC / AVC at q*', value: o.q > 0 ? `${fmt(o.atcAtQ)} / ${fmt(o.avcAtQ)}` : '—' },
        { label: o.profit >= 0 ? 'Economic profit' : 'Loss', value: fmt(o.profit), emphasis: true },
        { label: 'Decision', value: statusText[o.status] },
      ],
      notes: ['Produce where P = MR = MC on the rising part of MC.', 'Short-run supply curve = MC above min AVC.'],
    },
  ];
  if (scs.length > 1) analysis.push(scenarioSection(scs));

  return { graphs, analysis };
}

function describeShift(sc: CostScenario): string {
  const parts = [];
  if (sc.dFC) parts.push(`ΔFC ${sc.dFC > 0 ? '+' : ''}${fmt(sc.dFC)}`);
  if (sc.dVC) parts.push(`ΔVC/unit ${sc.dVC > 0 ? '+' : ''}${fmt(sc.dVC)}`);
  if (sc.dP) parts.push(`ΔP ${sc.dP > 0 ? '+' : ''}${fmt(sc.dP)}`);
  return parts.join(', ') || 'no change';
}

function scenarioSection(scs: CostScenario[]): AnalysisSection {
  const rows = scs.flatMap((sc) => {
    const o = priceTakerOutcome(sc.k, sc.p);
    return [
      {
        label: sc.n === 0 ? 'Base' : `${sc.name}: ${describeShift(sc)}`,
        value: `P = ${fmt(sc.p)} → q* = ${fmt(o.q)}`,
        emphasis: sc === scs[scs.length - 1],
      },
      { label: '  Profit / status', value: `${fmt(o.profit)} (${o.status})` },
      { label: '  Shutdown / break-even price', value: `${fmt(minAVC(sc.k))} / ${fmt(minATC(sc.k))}` },
    ];
  });
  return {
    title: 'Shift comparison',
    rows,
    notes: [
      'A change in fixed cost moves ATC and AFC but not MC or AVC, so q* and the shutdown point stay the same.',
      'A change in variable cost per unit moves MC, AVC and ATC up or down.',
    ],
  };
}

function buildLongRun(s: CostsState, update: Updater<CostsState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const scs = costScenarios(s);
  const cur = scs[scs.length - 1];
  const lr = cur.lr;
  const P = cur.p;
  const qMes = qMinLRATC(lr);
  const pMin = minLRATC(lr);
  const plants = plantSizes(lr, s.plantCount);
  const q0 = X / 500;

  const curves: CurveSpec[] = plants.map((qk, i) => ({
    id: `srac${i}`,
    label: s.plantCount > 1 ? `SRATC_${i + 1}` : 'SRATC',
    labelAt: 'start' as const,
    points: sample((q) => sratc(lr, q, qk), Math.max(q0, qk / 6), X * 1.05),
    color: 'sratc' as const,
    weight: 0.7,
  }));
  curves.push(
    ...scenarioCurves('mc', scs, (sc) => ({ points: sample((q) => lratc(sc.lr, q), q0, X * 1.05), color: 'lratc', weight: 1.4 }), 'LRATC').map(
      (c) => ({
        ...c,
        id: `l${c.id}`,
        group: `l${c.group}`,
      }),
    ),
  );
  if (s.show.lrmc) curves.push({ id: 'lrmc', label: 'LRMC', points: sample((q) => lrmc(lr, q), q0, X * 1.05), color: 'lrmc' });
  if (s.show.price) {
    curves.push(
      ...scenarioCurves(
        'price',
        scs,
        (sc) => ({
          points: hline(sc.p, 0, X * 1.5),
          color: 'price',
          drag:
            sc.n === 0
              ? dragVertical(s.price, (v) => update((st) => ({ ...st, price: Math.max(0, v) })))
              : dragVertical(sc.dP, (v) => update((st) => ({ ...st, shifts: st.shifts.map((x, i) => (i === sc.n - 1 ? { ...x, dP: v } : x)) }))),
        }),
        'P',
      ).map((c) => ({ ...c, label: `${c.label} = MR` })),
    );
  }

  const q = longRunSupply(lr, P);
  const profit = q > 0 ? (P - lratc(lr, q)) * q : 0;
  const areas: AreaSpec[] = [];
  if (s.show.profit && s.show.price) {
    const a = profitArea(q, P, lratc(lr, q), profit);
    if (a) areas.push(a);
  }

  const points: PointSpec[] = [
    { id: 'mes', label: 'LR equilibrium', x: qMes, y: pMin, guides: true, xTag: 'q_MES', yTag: 'min LRATC', color: 'lratc', anchor: 'se' },
  ];
  if (s.show.price && q > 0 && Math.abs(P - pMin) > 1e-6) {
    points.push({ id: 'opt', label: 'P = LRMC', x: q, y: P, guides: true, xTag: 'q*', anchor: 'nw' });
  }
  for (const [i, qk] of plants.entries()) points.push({ id: `tan${i}`, label: '', x: qk, y: lratc(lr, qk), color: 'sratc' });

  const texts: TextSpec[] = [];
  if (s.show.scaleLabels) {
    const xl = qMes * 0.45;
    const xr = qMes * 1.6;
    texts.push({ x: xl, y: lratc(lr, xl) - Y * 0.07, text: 'Economies of scale', color: 'lratc', italic: true });
    texts.push({ x: xr, y: lratc(lr, xr) - Y * 0.07, text: 'Diseconomies of scale', color: 'lratc', italic: true });
  }

  let verdict: string;
  if (Math.abs(P - pMin) < 1e-6) verdict = 'P = min LRATC → long-run equilibrium, zero economic profit';
  else if (P > pMin) verdict = 'P > min LRATC → profits attract entry; market supply rises until P = min LRATC';
  else verdict = 'P < min LRATC → losses cause exit; market supply falls until P = min LRATC';
  const suffix = scs.length > 1 ? ` (${cur.name})` : '';

  const analysis: AnalysisSection[] = [
    {
      title: `Long-run cost functions${suffix}`,
      rows: [
        { label: 'LRATC', value: polyString([lr.A, -lr.B, lr.C]) },
        { label: 'LRMC', value: polyString([lr.A, -2 * lr.B, 3 * lr.C]) },
        { label: 'SRATC_k', value: `LRATC + ${fmt(lr.lambda)}·(q − q_k)²/q` },
        { label: 'Plant sizes q_k', value: plants.map((p) => fmt(p, 1)).join(', ') },
      ],
      notes: isValidLongRun(lr) ? undefined : ['⚠ Invalid parameters: need C > 0, λ > 0 and min LRATC > 0.'],
    },
    {
      title: `Long-run equilibrium${suffix}`,
      rows: [
        { label: 'Minimum efficient scale', value: fmt(qMes), emphasis: true },
        { label: 'Long-run price (min LRATC)', value: fmt(pMin), emphasis: true },
        { label: 'Economic profit in LR equilibrium', value: '0' },
      ],
      notes: ['In the long run all costs are variable, so there is no separate shutdown point: firms exit when P < min LRATC.'],
    },
    {
      title: `Firm at P = ${fmt(P)}`,
      rows: [
        { label: 'Output (P = LRMC)', value: q > 0 ? fmt(q) : '0 (exit)' },
        { label: 'LRATC at q', value: q > 0 ? fmt(lratc(lr, q)) : '—' },
        { label: profit >= 0 ? 'Economic profit' : 'Loss', value: fmt(profit), emphasis: true },
        { label: 'Adjustment', value: verdict },
      ],
    },
  ];
  if (scs.length > 1) {
    analysis.push({
      title: 'Shift comparison',
      rows: scs.map((sc) => ({
        label: sc.n === 0 ? 'Base' : `${sc.name}: ${describeShift(sc)}`,
        value: `min LRATC = ${fmt(minLRATC(sc.lr))}, P = ${fmt(sc.p)}`,
        emphasis: sc === cur,
      })),
      notes: ['In the long run, ΔFC has no effect (all costs are variable); ΔVC per unit shifts LRATC and LRMC.'],
    });
  }

  return {
    graphs: [
      {
        id: 'longrun',
        title: 'Long-run average cost',
        xLabel: 'Quantity (q)',
        yLabel: 'Price, cost',
        xMax: X,
        yMax: Y,
        areas,
        curves,
        points,
        texts,
      },
    ],
    analysis,
  };
}

/** "Clear graph": hide every curve and remove the shifts; switch curves back on under "Curves". */
export function clearCosts(s: CostsState): CostsState {
  const show = Object.fromEntries(Object.keys(s.show).map((k) => [k, false])) as CostsState['show'];
  return { ...s, shifts: [], show };
}

// ---- Controls ------------------------------------------------------------------

const COST_INVALID = '⚠ MC must be positive and rise with q (c > 0 with a > b²/(3c), or c = 0 with b < 0) for a price-taking firm.';

/**
 * Read a typed cost formula: "TC = …" (up to q³; the constant is FC), "VC = …" (keeps FC) or "MC = …"
 * (up to q², keeps FC). `allowFlatMC` (monopoly) accepts constant, rising or falling MC; otherwise MC must rise eventually.
 */
export function parseCostFormula(text: string, current: CostParams, allowFlatMC = false): CostParams {
  const r = parseNamed(text, ['TC', 'VC', 'MC'], 3, false);
  let k: CostParams;
  if (r.name === 'MC') {
    if (r.coeffs.length > 3) throw new FormulaError('MC can be at most quadratic (up to q²)');
    k = costFromMC(r.coeffs, current.fc);
  } else if (r.name === 'VC') {
    if (Math.abs(r.coeffs[0]) > 1e-12) throw new FormulaError('VC has no constant term (that is FC)');
    k = costFromTC([current.fc, ...r.coeffs.slice(1)]);
  } else k = costFromTC(r.coeffs);
  if (k.fc < 0) throw new FormulaError('Fixed cost cannot be negative');
  // A monopolist only needs a sensible MC (constant, rising or falling, starting at or above 0, not bending
  // downward); a price taker also needs MC to rise, or it has no supply curve.
  const monopolyOk = k.a >= 0 && k.c >= 0;
  if (allowFlatMC ? !monopolyOk : !isValidCost(k)) {
    throw new FormulaError(
      allowFlatMC
        ? 'MC must start at or above 0 and may not bend downward (no negative q² term)'
        : 'MC must stay positive and rise with q (a price-taking firm needs a supply curve)',
    );
  }
  return k;
}

export function CostParamsControls({
  k,
  onChange,
  title = 'Cost function',
  formula = true,
  allowFlatMC = false,
}: {
  k: CostParams;
  onChange: (k: CostParams) => void;
  title?: string;
  /** Show the TC/MC formula field. */
  formula?: boolean;
  allowFlatMC?: boolean;
}) {
  return (
    <Group title={`${title}: TC = FC + aq − bq² + cq³`}>
      {formula && <CostFormulaInput k={k} onChange={onChange} allowFlatMC={allowFlatMC} />}
      <Param label="FC" value={k.fc} min={0} max={Math.max(500, k.fc)} step={5} inputMax={1e6} onChange={(fc) => onChange({ ...k, fc })} />
      <Param label="a" value={k.a} min={0} max={Math.max(100, k.a)} step={0.5} inputMax={1e6} onChange={(a) => onChange({ ...k, a })} />
      <Param
        label="b"
        value={k.b}
        min={Math.min(-5, k.b)}
        max={Math.max(20, k.b)}
        step={0.1}
        inputMin={-1e6}
        inputMax={1e6}
        onChange={(b) => onChange({ ...k, b })}
      />
      <Param label="c" value={k.c} min={0} max={Math.max(2, k.c)} step={0.01} inputMin={0} inputMax={1e6} onChange={(c) => onChange({ ...k, c })} />
      {!isValidCost(k) && !(allowFlatMC && k.b === 0 && k.c === 0) && <p className="warn">{COST_INVALID.slice(2)}</p>}
    </Group>
  );
}

/** Formula field for a cost function: shows the current TC and accepts TC, VC or MC formulas. */
export function CostFormulaInput({ k, onChange, allowFlatMC = false }: { k: CostParams; onChange: (k: CostParams) => void; allowFlatMC?: boolean }) {
  return (
    <FormulaInput
      ariaLabel="Cost formula"
      width={250}
      value={`TC = ${polyString(tcCoeffs(k))}`}
      placeholder="TC = 100 + 30q − 4q² + 0.25q³ or MC = 10 + 2q"
      onCommit={(text) => {
        try {
          onChange(parseCostFormula(text, k, allowFlatMC));
          return null;
        } catch (e) {
          return formulaError(e);
        }
      }}
    />
  );
}

export function CostsControls({ s, update }: { s: CostsState; update: Updater<CostsState> }) {
  const set = (patch: Partial<CostsState>) => update((st) => ({ ...st, ...patch }));
  const show = (k: keyof CostsState['show']) => (v: boolean) => update((st) => ({ ...st, show: { ...st.show, [k]: v } }));
  const Y = s.axes.yMax;
  const k = s.cost;
  const lr = s.longRun;

  const priceGroup = (
    <Group title="Market price (price taker)">
      <Param label="P" value={s.price} min={0} max={Y} step={0.5} inputMax={1e6} onChange={(price) => set({ price })} />
      {s.run === 'short' ? (
        <div className="row">
          <button className="btn small" onClick={() => set({ price: roundTo(minATC(k) * 1.4, 0.5) })}>
            Profit
          </button>
          <button className="btn small" onClick={() => set({ price: roundTo((minAVC(k) + minATC(k)) / 2, 0.5) })}>
            Loss
          </button>
          <button className="btn small" onClick={() => set({ price: roundTo(minATC(k), 0.01) })}>
            Break-even
          </button>
          <button className="btn small" onClick={() => set({ price: roundTo(minAVC(k) * 0.8, 0.5) })}>
            Shutdown
          </button>
        </div>
      ) : (
        <div className="row">
          <button className="btn small" onClick={() => set({ price: roundTo(minLRATC(lr), 0.01) })}>
            Set P = min LRATC
          </button>
        </div>
      )}
    </Group>
  );

  const setShift = (i: number, patch: Partial<CostsState['shifts'][number]>) =>
    update((st) => ({ ...st, shifts: st.shifts.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const shiftsGroup = (
    <Group title={`Shifts (${s.shifts.length}/${MAX_SHIFTS})`} wide>
      <div className="shift-list">
        {s.shifts.map((sh, i) => (
          <div className="shift-row" key={sh.id}>
            <input type="checkbox" checked={sh.on} aria-label="Shift on/off" onChange={(e) => setShift(i, { on: e.target.checked })} />
            <span className="name">{i + 1}</span>
            <span className="hint" title="Change in fixed cost: moves ATC and AFC">
              ΔFC
            </span>
            <NumberInput value={sh.dFC} step={10} width={60} ariaLabel="Change in fixed cost" onChange={(dFC) => setShift(i, { dFC })} />
            <span className="hint" title="Change in variable cost per unit: moves MC, AVC and ATC">
              ΔVC/unit
            </span>
            <NumberInput value={sh.dVC} step={1} width={56} ariaLabel="Change in variable cost per unit" onChange={(dVC) => setShift(i, { dVC })} />
            <span className="hint" title="Change in market price">
              ΔP
            </span>
            <NumberInput value={sh.dP} step={1} width={56} ariaLabel="Change in price" onChange={(dP) => setShift(i, { dP })} />
            <button
              className="btn icon"
              title="Remove shift"
              onClick={() => update((st) => ({ ...st, shifts: st.shifts.filter((x) => x.id !== sh.id) }))}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button
          className="btn small"
          disabled={s.shifts.length >= MAX_SHIFTS}
          onClick={() =>
            update((st) =>
              st.shifts.length >= MAX_SHIFTS ? st : { ...st, shifts: [...st.shifts, { id: makeId(), on: true, dFC: 0, dVC: 5, dP: 0 }] },
            )
          }
        >
          ＋ Add shift
        </button>
        {s.shifts.length > 0 && (
          <button className="btn small" onClick={() => set({ shifts: [] })}>
            Remove all
          </button>
        )}
      </div>
      <span className="hint">Each shift is relative to the base. The last active shift is the current scenario.</span>
    </Group>
  );

  if (s.run === 'long') {
    const setLr = (patch: Partial<typeof lr>) => set({ longRun: { ...lr, ...patch } });
    return (
      <>
        <Group title="LRATC = A − Bq + Cq²">
          <FormulaInput
            ariaLabel="LRATC formula"
            width={230}
            value={`LRATC = ${polyString([lr.A, -lr.B, lr.C])}`}
            placeholder="LRATC = 50 − 4q + 0.2q²"
            onCommit={(text) => {
              try {
                const c = parseNamed(text, ['LRATC', 'LAC', 'ATC'], 2, false).coeffs;
                const next = { ...lr, A: c[0] ?? 0, B: -(c[1] ?? 0), C: c[2] ?? 0 };
                if (!isValidLongRun(next)) throw new FormulaError('LRATC must be U-shaped (positive q² term) with a positive minimum');
                setLr(next);
                return null;
              } catch (e) {
                return formulaError(e);
              }
            }}
          />
          <Param label="A" value={lr.A} min={1} max={200} step={1} inputMax={1e6} onChange={(A) => setLr({ A })} />
          <Param label="B" value={lr.B} min={0} max={20} step={0.1} inputMax={1e6} onChange={(B) => setLr({ B })} />
          <Param label="C" value={lr.C} min={0.01} max={2} step={0.01} inputMin={0.0001} inputMax={1e6} onChange={(C) => setLr({ C })} />
          {!isValidLongRun(lr) && <p className="warn">Need C &gt; 0 and min LRATC &gt; 0.</p>}
        </Group>
        <Group title="Short-run plants">
          <Param
            label="Number of SRATC"
            value={s.plantCount}
            min={1}
            max={7}
            step={1}
            onChange={(plantCount) => set({ plantCount: Math.round(plantCount) })}
          />
          <Param label="Curvature λ" value={lr.lambda} min={0.1} max={5} step={0.1} inputMin={0.01} onChange={(lambda) => setLr({ lambda })} />
        </Group>
        {priceGroup}
        {shiftsGroup}
        <Group title="Show">
          <Toggle label="LRMC" checked={s.show.lrmc} onChange={show('lrmc')} />
          <Toggle label="Price line" checked={s.show.price} onChange={show('price')} />
          <Toggle label="Profit / loss area" checked={s.show.profit} onChange={show('profit')} />
          <Toggle label="Economies of scale labels" checked={s.show.scaleLabels} onChange={show('scaleLabels')} />
        </Group>
        <AxesControls xMax={s.axes.xMax} yMax={Y} xLabel="q max" yLabel="P max" onChange={(xMax, yMax) => set({ axes: { xMax, yMax } })} />
      </>
    );
  }

  return (
    <>
      <CostParamsControls k={k} onChange={(cost) => set({ cost })} />
      {priceGroup}
      {shiftsGroup}
      <Group title="Curves">
        <Toggle label="MC" checked={s.show.mc} onChange={show('mc')} />
        <Toggle label="ATC" checked={s.show.atc} onChange={show('atc')} />
        <Toggle label="AVC" checked={s.show.avc} onChange={show('avc')} />
        <Toggle label="AFC" checked={s.show.afc} onChange={show('afc')} />
        <Toggle label="Price line (P = MR)" checked={s.show.price} onChange={show('price')} />
      </Group>
      <Group title="Analysis">
        <Toggle label="Profit / loss area" checked={s.show.profit} onChange={show('profit')} />
        <Toggle label="Shutdown & break-even points" checked={s.show.keyPoints} onChange={show('keyPoints')} />
        <Toggle label="Total cost graph (side by side)" checked={s.show.totals} onChange={show('totals')} />
      </Group>
      <AxesControls xMax={s.axes.xMax} yMax={Y} xLabel="q max" yLabel="P max" onChange={(xMax, yMax) => set({ axes: { xMax, yMax } })} />
    </>
  );
}
