/**
 * Market mode: demand & supply from formulas or sliders, up to 5 shifts (each giving a new
 * equilibrium stage), intercepts, elasticity, taxes/subsidies with incidence, and welfare.
 */
import { MAX_SHIFTS, type MarketShift, type MarketState, type Updater } from '../state/types';
import type { AnalysisRow, AnalysisSection, AreaSpec, CurveSpec, ModeOutput, PointSpec, TextSpec } from '../render/types';
import {
  type Demand,
  type Supply,
  type Point,
  intersect,
  shiftDemand,
  shiftSupply,
  demandEquation,
  supplyEquation,
  priceEquation,
  demandPrice,
  demandQuantity,
  demandToQForm,
  demandFromQForm,
  supplyToQForm,
  supplyFromQForm,
} from '../model/linear';
import {
  marketOutcome,
  demandElasticity,
  supplyElasticity,
  arcElasticity,
  classifyElasticity,
  unitElasticPoint,
  type InterventionType,
} from '../model/market';
import { parseDemand, parseSupply, FormulaError } from '../model/parse';
import { fmt, niceCeil, roundTo } from '../model/math';
import { demandLine, supplyLine, dragDemand, dragSupply, pair, pct, change, makeId } from './common';
import { Group, Param, Toggle, Segmented, Readout, AxesControls, FormulaInput, NumberInput } from '../ui/controls';

// ---- Shift helpers ----------------------------------------------------------------

export const shiftedDemand = (D0: Demand, sh: MarketShift): Demand =>
  sh.kind === 'parallel' ? shiftDemand(D0, sh.dq) : { a: sh.custom.p0, b: -sh.custom.slope };
export const shiftedSupply = (S0: Supply, sh: MarketShift): Supply =>
  sh.kind === 'parallel' ? shiftSupply(S0, sh.dq) : { c: sh.custom.p0, d: sh.custom.slope };

/** "D_1", "S_2": numbered per curve type in list order (stable while toggling). */
export function shiftName(shifts: MarketShift[], sh: MarketShift): string {
  const n = shifts.filter((x) => x.target === sh.target).indexOf(sh) + 1;
  return `${sh.target === 'demand' ? 'D' : 'S'}_${n}`;
}

interface Stage {
  D: Demand | null;
  S: Supply | null;
  /** Which curve changed to reach this stage (null for the start). */
  changed: 'demand' | 'supply' | null;
  via: string;
  eq: Point | null;
}

/** Equilibrium stages: start with the base curves, then apply each active shift in order. */
export function marketStages(s: MarketState): Stage[] {
  let D: Demand | null = s.curvesOn.demand ? s.demand : null;
  let S: Supply | null = s.curvesOn.supply ? s.supply : null;
  const stages: Stage[] = [{ D, S, changed: null, via: '', eq: D && S ? intersect(D, S) : null }];
  for (const sh of s.shifts) {
    if (!sh.on) continue;
    if (sh.target === 'demand') D = shiftedDemand(s.demand, sh);
    else S = shiftedSupply(s.supply, sh);
    stages.push({ D, S, changed: sh.target, via: shiftName(s.shifts, sh), eq: D && S ? intersect(D, S) : null });
  }
  return stages;
}

// ---- Build ------------------------------------------------------------------------

export function buildMarket(s: MarketState, update: Updater<MarketState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const D0 = s.demand;
  const S0 = s.supply;
  const form = s.equationForm;
  const active = s.shifts.filter((sh) => sh.on);
  const dShifts = active.filter((sh) => sh.target === 'demand');
  const sShifts = active.filter((sh) => sh.target === 'supply');
  const stages = marketStages(s);
  const final = stages[stages.length - 1];
  const Dn = final.D;
  const Sn = final.S;
  const iv = s.intervention;
  const hasIv = iv.type !== 'none' && iv.amount > 0 && !!Dn && !!Sn;
  const out = Dn && Sn ? marketOutcome(Dn, Sn, iv.type, iv.amount) : null;
  const multiStage = stages.length > 1;

  // ---- Curves ----
  const curves: CurveSpec[] = [];
  if (s.curvesOn.demand) {
    curves.push({
      id: 'D0',
      label: dShifts.length ? 'D_0' : 'D',
      points: demandLine(D0, X),
      color: 'demand',
      faded: dShifts.length > 0,
      drag: dragDemand(D0, (demand) => update((st) => ({ ...st, demand }))),
    });
  }
  if (s.curvesOn.supply) {
    curves.push({
      id: 'S0',
      label: sShifts.length ? 'S_0' : 'S',
      points: supplyLine(S0, X),
      color: 'supply',
      faded: sShifts.length > 0,
      drag: dragSupply(S0, (supply) => update((st) => ({ ...st, supply }))),
    });
  }
  for (const sh of active) {
    const isDemand = sh.target === 'demand';
    const list = isDemand ? dShifts : sShifts;
    const latest = list[list.length - 1] === sh;
    const setShift = (patch: Partial<MarketShift>) =>
      update((st) => ({ ...st, shifts: st.shifts.map((x) => (x.id === sh.id ? { ...x, ...patch } : x)) }));
    curves.push({
      id: `sh-${sh.id}`,
      label: shiftName(s.shifts, sh),
      points: isDemand ? demandLine(shiftedDemand(D0, sh), X) : supplyLine(shiftedSupply(S0, sh), X),
      color: isDemand ? 'demand' : 'supply',
      faded: !latest,
      drag: {
        begin: () => {
          const dq0 = sh.dq;
          const c0 = sh.custom;
          return (dx, dy) => {
            if (sh.kind === 'parallel') {
              const shiftDq = isDemand ? dx + dy / D0.b : dx - dy / S0.d;
              setShift({ dq: roundTo(dq0 + shiftDq, 0.5) });
            } else {
              setShift({ custom: { ...c0, p0: roundTo(c0.p0 + dy - c0.slope * dx, 0.5) } });
            }
          };
        },
      },
    });
  }
  if (hasIv && Sn) {
    const sign = iv.type === 'tax' ? 1 : -1;
    curves.push({
      id: 'Siv',
      label: iv.type === 'tax' ? 'S + tax' : 'S − subsidy',
      points: supplyLine({ c: Sn.c + sign * iv.amount, d: Sn.d }, X),
      color: 'taxed',
      dashed: true,
      drag: {
        cursor: 'ns-resize',
        begin: () => {
          const a0 = iv.amount;
          return (_dx, dy) =>
            update((st) => ({ ...st, intervention: { ...st.intervention, amount: Math.max(0, roundTo(a0 + sign * dy, 0.5)) } }));
        },
      },
    });
  }

  // ---- Areas ----
  const areas: AreaSpec[] = [];
  if (out) {
    if (s.show.cs) areas.push({ id: 'cs', label: 'CS', points: out.polygons.cs, color: 'cs', value: out.cs });
    if (s.show.ps) areas.push({ id: 'ps', label: 'PS', points: out.polygons.ps, color: 'ps', value: out.ps });
    if (hasIv && s.show.wedge) {
      if (s.show.incidence) {
        areas.push({ id: 'buyer', label: 'Buyers', points: out.polygons.buyerPart, color: 'buyer', value: out.buyerIncidence * out.q });
        areas.push({ id: 'seller', label: 'Sellers', points: out.polygons.sellerPart, color: 'seller', value: out.sellerIncidence * out.q });
      } else if (iv.type === 'tax') {
        areas.push({ id: 'rev', label: 'Tax revenue', points: out.polygons.wedge, color: 'revenue', value: out.revenue });
      } else {
        areas.push({ id: 'gov', label: 'Subsidy cost', points: out.polygons.wedge, color: 'govcost', value: out.govCost, hatched: true });
      }
    }
    if (hasIv && s.show.dwl) areas.push({ id: 'dwl', label: 'DWL', points: out.polygons.dwl, color: 'dwl', value: out.dwl });
  }

  // ---- Points: one equilibrium per stage ----
  const points: PointSpec[] = [];
  const seen: Point[] = [];
  stages.forEach((st, k) => {
    if (!st.eq) return;
    if (seen.some((e) => Math.abs(e.q - st.eq!.q) < 1e-9 && Math.abs(e.p - st.eq!.p) < 1e-9)) return;
    seen.push(st.eq);
    const single = !multiStage && !hasIv;
    points.push({
      id: `E${k}`,
      label: single ? 'E' : `E_${k}`,
      x: st.eq.q,
      y: st.eq.p,
      guides: !hasIv || k === stages.length - 1,
      xTag: single ? 'Q*' : `Q_${k}`,
      yTag: single ? 'P*' : `P_${k}`,
    });
  });
  if (hasIv && out && out.q > 0) {
    points.push({ id: 'pb', label: '', x: out.q, y: out.pBuyer, guides: true, color: 'taxed', yTag: 'P_b', xTag: iv.type === 'tax' ? 'Q_t' : 'Q_s' });
    points.push({ id: 'ps', label: '', x: out.q, y: out.pSeller, guides: true, color: 'taxed', yTag: 'P_s' });
  }

  // ---- Elasticity overlay ----
  const texts: TextSpec[] = [];
  if (s.show.elasticity && Dn) {
    const m = unitElasticPoint(Dn);
    points.push({ id: 'unit', label: '|E| = 1', x: m.q, y: m.p, color: 'demand', anchor: 'ne' });
    const qe = m.q * 0.45;
    const qi = m.q * 1.5;
    texts.push({ x: qe, y: demandPrice(Dn, qe) + Y * 0.045, text: 'Elastic |E| > 1', color: 'demand', anchor: 'start', italic: true });
    texts.push({ x: qi, y: demandPrice(Dn, qi) + Y * 0.045, text: 'Inelastic |E| < 1', color: 'demand', anchor: 'start', italic: true });
  }
  const probeQ = Dn ? demandQuantity(Dn, s.probePrice) : NaN;
  const probeOn = !!Dn && s.show.probe && probeQ > 0 && s.probePrice > 0;
  if (probeOn && Dn) {
    points.push({ id: 'probe', label: `E = ${fmt(demandElasticity(Dn, probeQ))}`, x: probeQ, y: s.probePrice, color: 'demand', guides: true, anchor: 'e' });
    if (s.show.trBox) {
      areas.unshift({
        id: 'tr',
        label: 'TR',
        points: [
          [0, 0],
          [probeQ, 0],
          [probeQ, s.probePrice],
          [0, s.probePrice],
        ],
        color: 'trbox',
        value: probeQ * s.probePrice,
      });
    }
  }

  const title = hasIv
    ? iv.type === 'tax'
      ? 'Per-unit tax'
      : 'Per-unit subsidy'
    : multiStage
      ? `Shift${active.length > 1 ? 's' : ''} in ${[dShifts.length && 'demand', sShifts.length && 'supply'].filter(Boolean).join(' and ')}`
      : 'Supply and demand';

  // ---- Analysis ----
  const analysis: AnalysisSection[] = [];
  const curveRows: AnalysisRow[] = [];
  const demandRows = (name: string, D: Demand) => {
    curveRows.push({ label: name, value: demandEquation(D, form) }, { label: '  Intercepts (P / Q)', value: `${fmt(D.a)} / ${fmt(D.a / D.b)}` });
  };
  const supplyRows = (name: string, S: Supply) => {
    curveRows.push({ label: name, value: supplyEquation(S, form) }, { label: '  Intercepts (P / Q)', value: `${fmt(S.c)} / ${supplyQInterceptText(S)}` });
  };
  if (s.curvesOn.demand) demandRows(dShifts.length ? 'Demand D_0' : 'Demand', D0);
  if (s.curvesOn.supply) supplyRows(sShifts.length ? 'Supply S_0' : 'Supply', S0);
  for (const sh of active) {
    const name = shiftName(s.shifts, sh);
    const how = sh.kind === 'parallel' ? ` (ΔQ = ${fmt(sh.dq)})` : ' (formula)';
    if (sh.target === 'demand') demandRows(`Demand ${name}${how}`, shiftedDemand(D0, sh));
    else supplyRows(`Supply ${name}${how}`, shiftedSupply(S0, sh));
  }
  if (hasIv && Sn) {
    const c = iv.type === 'tax' ? Sn.c + iv.amount : Sn.c - iv.amount;
    curveRows.push({ label: iv.type === 'tax' ? 'Supply + tax' : 'Supply − subsidy', value: priceEquation(c, Sn.d) });
  }
  analysis.push({
    title: 'Curves & intercepts',
    rows: curveRows.length ? curveRows : [{ label: 'No curves yet', value: 'type a formula below' }],
  });

  const eqRows: AnalysisRow[] = stages.map((st, k) => ({
    label: k === 0 ? (multiStage ? 'E_0 (start)' : 'Equilibrium E') : `E_${k} (after ${st.via})`,
    value: st.eq ? pair(st.eq.q, st.eq.p) : st.D && st.S ? 'none (Q ≤ 0)' : 'needs demand and supply',
  }));
  for (let k = 1; k < stages.length; k++) {
    const a = stages[k - 1].eq;
    const b = stages[k].eq;
    if (a && b) eqRows.push({ label: `  ΔQ, ΔP (E_${k - 1}→E_${k})`, value: `${fmt(b.q - a.q)}, ${fmt(b.p - a.p)}` });
  }
  if (hasIv && out) {
    eqRows.push(
      { label: 'Quantity traded', value: fmt(out.q), emphasis: true },
      { label: 'Price buyers pay (P_b)', value: fmt(out.pBuyer) },
      { label: 'Price sellers receive (P_s)', value: fmt(out.pSeller) },
    );
  }
  analysis.push({ title: 'Equilibrium', rows: eqRows });

  const elRows: AnalysisRow[] = [];
  const refName = multiStage ? `E_${stages.length - 1}` : hasIv ? 'E_0' : 'E';
  if (out?.base && Dn && Sn) {
    const ed = demandElasticity(Dn, out.base.q);
    const es = supplyElasticity(Sn, out.base.q);
    elRows.push(
      { label: `Demand elasticity at ${refName}`, value: `${fmt(ed)} (${classifyElasticity(ed)})` },
      { label: `Supply elasticity at ${refName}`, value: `${fmt(es)} (${classifyElasticity(es)})` },
    );
  }
  for (let k = 1; k < stages.length; k++) {
    const a = stages[k - 1].eq;
    const b = stages[k].eq;
    if (!a || !b || (a.q === b.q && a.p === b.p)) continue;
    const arc = arcElasticity(a, b);
    elRows.push({
      label: `Arc elasticity of ${stages[k].changed === 'supply' ? 'demand' : 'supply'} E_${k - 1}→E_${k}`,
      value: `${fmt(arc)} (${classifyElasticity(arc)})`,
    });
  }
  if (Dn) {
    const m = unitElasticPoint(Dn);
    elRows.push({ label: 'Unit-elastic point on demand', value: pair(m.q, m.p) });
  }
  if (probeOn && Dn) {
    const ed = demandElasticity(Dn, probeQ);
    elRows.push(
      { label: 'Probe point', value: pair(probeQ, s.probePrice) },
      { label: '  Elasticity at probe', value: `${fmt(ed)} (${classifyElasticity(ed)})` },
      { label: '  Total revenue P × Q', value: fmt(probeQ * s.probePrice) },
    );
  }
  if (elRows.length) {
    analysis.push({
      title: 'Elasticity',
      rows: elRows,
      notes: ['Linear demand: elastic above the midpoint, inelastic below; TR is maximized at the midpoint.'],
    });
  }

  if (hasIv && out) {
    const isTax = iv.type === 'tax';
    analysis.push({
      title: isTax ? 'Tax incidence' : 'Subsidy incidence',
      rows: [
        { label: `${isTax ? 'Tax' : 'Subsidy'} per unit`, value: fmt(iv.amount) },
        { label: isTax ? 'Burden on buyers per unit' : 'Benefit to buyers per unit', value: `${fmt(out.buyerIncidence)} (${pct(out.buyerShare)})` },
        { label: isTax ? 'Burden on sellers per unit' : 'Benefit to sellers per unit', value: `${fmt(out.sellerIncidence)} (${pct(out.sellerShare)})` },
        isTax ? { label: 'Tax revenue', value: fmt(out.revenue), emphasis: true } : { label: 'Government cost', value: fmt(out.govCost), emphasis: true },
      ],
      notes: ['The less elastic (steeper) side of the market bears the larger share.'],
    });
  }

  if (out) {
    const wRows = hasIv
      ? [
          { label: 'Consumer surplus', value: change(out.cs0, out.cs) },
          { label: 'Producer surplus', value: change(out.ps0, out.ps) },
          iv.type === 'tax' ? { label: 'Tax revenue', value: fmt(out.revenue) } : { label: 'Subsidy cost (−)', value: fmt(out.govCost) },
          { label: 'Total surplus', value: change(out.cs0 + out.ps0, out.totalSurplus) },
          { label: 'Deadweight loss', value: fmt(out.dwl), emphasis: true },
        ]
      : [
          { label: 'Consumer surplus', value: fmt(out.cs) },
          { label: 'Producer surplus', value: fmt(out.ps) },
          { label: 'Total surplus', value: fmt(out.totalSurplus), emphasis: true },
          { label: 'Deadweight loss', value: '0 (efficient)' },
        ];
    analysis.push({
      title: `Welfare (benevolent dictator)${multiStage ? ` at E_${stages.length - 1}` : ''}`,
      rows: wRows,
      notes: ['A benevolent social planner maximizes total surplus. The competitive equilibrium does this without intervention.'],
    });
  }

  return {
    graphs: [{ id: 'market', title, xLabel: 'Quantity (Q)', yLabel: 'Price (P)', xMax: X, yMax: Y, areas, curves, points, texts }],
    analysis,
  };
}

function supplyQInterceptText(S: Supply): string {
  return S.c > 0 ? `none (Qs = 0 for P ≤ ${fmt(S.c)})` : fmt(-S.c / S.d);
}

export function autoFitMarket(s: MarketState) {
  const demands: Demand[] = [];
  const supplies: Supply[] = [];
  if (s.curvesOn.demand) demands.push(s.demand);
  if (s.curvesOn.supply) supplies.push(s.supply);
  for (const sh of s.shifts) {
    if (!sh.on) continue;
    if (sh.target === 'demand') demands.push(shiftedDemand(s.demand, sh));
    else supplies.push(shiftedSupply(s.supply, sh));
  }
  const tax = s.intervention.type === 'tax' ? s.intervention.amount : 0;
  const xMax = niceCeil(Math.max(10, ...demands.map((D) => D.a / D.b), ...supplies.filter((S) => S.c < 0).map((S) => (-S.c / S.d) * 2)) * 1.1);
  const yMax = niceCeil(Math.max(10, ...demands.map((D) => D.a), ...supplies.map((S) => S.c + tax + S.d * xMax * 0.4)) * 1.1);
  return { xMax, yMax };
}

/** "Clear graph": no curves, no shifts, no intervention. Formulas typed afterwards bring curves back. */
export function clearMarket(s: MarketState): MarketState {
  return {
    ...s,
    curvesOn: { demand: false, supply: false },
    shifts: [],
    intervention: { ...s.intervention, type: 'none' },
    show: { ...s.show, elasticity: false, probe: false, trBox: false },
  };
}

// ---- Controls ------------------------------------------------------------------

const errorText = (e: unknown) => (e instanceof FormulaError ? e.message : 'Could not read this formula');

export function MarketControls({ s, update }: { s: MarketState; update: Updater<MarketState> }) {
  const set = (patch: Partial<MarketState>) => update((st) => ({ ...st, ...patch }));
  const setD = (demand: Demand) => update((st) => ({ ...st, demand, curvesOn: { ...st.curvesOn, demand: true } }));
  const setS = (supply: Supply) => update((st) => ({ ...st, supply, curvesOn: { ...st.curvesOn, supply: true } }));
  const setOn = (k: 'demand' | 'supply') => (v: boolean) => update((st) => ({ ...st, curvesOn: { ...st.curvesOn, [k]: v } }));
  const show = (k: keyof MarketState['show']) => (v: boolean) => update((st) => ({ ...st, show: { ...st.show, [k]: v } }));
  const setShift = (id: string, patch: Partial<MarketShift>) =>
    update((st) => ({ ...st, shifts: st.shifts.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const addShift = (target: 'demand' | 'supply') =>
    update((st) => {
      if (st.shifts.length >= MAX_SHIFTS) return st;
      const n = st.shifts.filter((x) => x.target === target).length + 1;
      const dq = roundTo((st.axes.xMax / 8) * n, 0.5);
      const base = target === 'demand' ? shiftDemand(st.demand, dq) : shiftSupply(st.supply, dq);
      const custom = target === 'demand' ? { p0: (base as Demand).a, slope: -(base as Demand).b } : { p0: (base as Supply).c, slope: (base as Supply).d };
      return { ...st, shifts: [...st.shifts, { id: makeId(), target, on: true, kind: 'parallel', dq, custom }] };
    });

  const D = s.demand;
  const S = s.supply;
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const qd = demandToQForm(D);
  const qs = supplyToQForm(S);
  const Dn = marketStages(s).at(-1)?.D ?? D;
  const eqPlaceholderD = s.equationForm === 'price' ? 'e.g. P = 100 − 2Q' : 'e.g. Qd = 50 − 0.5P';
  const eqPlaceholderS = s.equationForm === 'price' ? 'e.g. P = 10 + Q' : 'e.g. Qs = −10 + P';

  return (
    <>
      <Group title="Demand">
        <div className="row">
          <Toggle label="Draw" checked={s.curvesOn.demand} onChange={setOn('demand')} />
          <Segmented
            small
            value={s.equationForm}
            onChange={(equationForm) => set({ equationForm })}
            options={[
              { value: 'price', label: 'P = a − bQ' },
              { value: 'quantity', label: 'Q = e − fP' },
            ]}
          />
        </div>
        <FormulaInput
          ariaLabel="Demand formula"
          value={s.curvesOn.demand ? demandEquation(D, s.equationForm) : ''}
          placeholder={eqPlaceholderD}
          onCommit={(text) => {
            try {
              setD(parseDemand(text));
              return null;
            } catch (e) {
              return errorText(e);
            }
          }}
        />
        {s.equationForm === 'price' ? (
          <>
            <Param label="P-intercept a" value={D.a} min={1} max={Math.max(Y * 1.5, D.a)} step={1} inputMax={1e6} onChange={(a) => setD({ ...D, a })} />
            <Param label="Slope b" value={D.b} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(b) => setD({ ...D, b })} />
          </>
        ) : (
          <>
            <Param label="Q-intercept e" value={qd.e} min={1} max={Math.max(X * 1.5, qd.e)} step={0.5} inputMax={1e6} onChange={(e) => setD(demandFromQForm(e, qd.f))} />
            <Param label="Slope f" value={qd.f} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(f) => setD(demandFromQForm(qd.e, f))} />
          </>
        )}
        <Param
          label={s.equationForm === 'price' ? 'Q-intercept' : 'Choke price'}
          value={s.equationForm === 'price' ? qd.e : D.a}
          min={1}
          max={s.equationForm === 'price' ? Math.max(X * 1.5, qd.e) : Math.max(Y * 1.5, D.a)}
          step={0.5}
          inputMax={1e6}
          hint="Changing this intercept keeps the other intercept fixed and recalculates the slope."
          onChange={(v) => (s.equationForm === 'price' ? setD({ a: D.a, b: D.a / v }) : setD({ a: v, b: v / qd.e }))}
        />
      </Group>

      <Group title="Supply">
        <Toggle label="Draw" checked={s.curvesOn.supply} onChange={setOn('supply')} />
        <FormulaInput
          ariaLabel="Supply formula"
          value={s.curvesOn.supply ? supplyEquation(S, s.equationForm) : ''}
          placeholder={eqPlaceholderS}
          onCommit={(text) => {
            try {
              setS(parseSupply(text));
              return null;
            } catch (e) {
              return errorText(e);
            }
          }}
        />
        {s.equationForm === 'price' ? (
          <>
            <Param label="P-intercept c" value={S.c} min={Math.min(0, S.c)} max={Math.max(Y, S.c)} step={1} inputMin={-1e6} inputMax={1e6} onChange={(c) => setS({ ...S, c })} />
            <Param label="Slope d" value={S.d} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(d) => setS({ ...S, d })} />
          </>
        ) : (
          <>
            <Param label="Q at P = 0 (g)" value={qs.g} min={-X} max={X} step={0.5} inputMin={-1e6} inputMax={1e6} onChange={(g) => setS(supplyFromQForm(g, qs.h))} />
            <Param label="Slope h" value={qs.h} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(h) => setS(supplyFromQForm(qs.g, h))} />
          </>
        )}
        <Readout label="Q-intercept" value={supplyQInterceptText(S)} />
      </Group>

      <Group title={`Shifts (${s.shifts.length}/${MAX_SHIFTS})`} wide>
        <div className="shift-list">
          {s.shifts.map((sh) => {
            const isDemand = sh.target === 'demand';
            const curve = isDemand ? shiftedDemand(D, sh) : shiftedSupply(S, sh);
            const eq = isDemand ? demandEquation(curve as Demand, s.equationForm) : supplyEquation(curve as Supply, s.equationForm);
            return (
              <div className="shift-row" key={sh.id}>
                <input type="checkbox" checked={sh.on} aria-label="Shift on/off" onChange={(e) => setShift(sh.id, { on: e.target.checked })} />
                <span className="name" style={{ color: isDemand ? 'var(--demand)' : 'var(--supply)' }}>
                  {shiftName(s.shifts, sh).replace('_', '')}
                </span>
                <span className="hint">ΔQ</span>
                <NumberInput
                  value={sh.kind === 'parallel' ? sh.dq : NaN}
                  step={0.5}
                  width={64}
                  ariaLabel="Shift ΔQ (positive = increase)"
                  onChange={(dq) => setShift(sh.id, { kind: 'parallel', dq })}
                />
                <FormulaInput
                  width={160}
                  ariaLabel="Shifted curve formula"
                  value={eq}
                  onCommit={(text) => {
                    try {
                      const c = isDemand ? parseDemand(text) : parseSupply(text);
                      const custom = isDemand ? { p0: (c as Demand).a, slope: -(c as Demand).b } : { p0: (c as Supply).c, slope: (c as Supply).d };
                      setShift(sh.id, { kind: 'formula', custom });
                      return null;
                    } catch (e) {
                      return errorText(e);
                    }
                  }}
                />
                <button className="btn icon" title="Remove shift" onClick={() => update((st) => ({ ...st, shifts: st.shifts.filter((x) => x.id !== sh.id) }))}>
                  ✕
                </button>
              </div>
            );
          })}
        </div>
        <div className="row">
          <button className="btn small" disabled={s.shifts.length >= MAX_SHIFTS} onClick={() => addShift('demand')}>
            ＋ Demand shift
          </button>
          <button className="btn small" disabled={s.shifts.length >= MAX_SHIFTS} onClick={() => addShift('supply')}>
            ＋ Supply shift
          </button>
          {s.shifts.length > 0 && (
            <button className="btn small" onClick={() => set({ shifts: [] })}>
              Remove all
            </button>
          )}
        </div>
        <span className="hint">ΔQ &gt; 0 shifts right (increase). Or type a formula for any line. Shifts apply in order: E₀ → E₁ → …</span>
      </Group>

      <Group title="Tax / subsidy">
        <Segmented<InterventionType>
          small
          value={s.intervention.type}
          onChange={(type) => set({ intervention: { ...s.intervention, type } })}
          options={[
            { value: 'none', label: 'None' },
            { value: 'tax', label: 'Tax' },
            { value: 'subsidy', label: 'Subsidy' },
          ]}
        />
        <Param label="Per unit" value={s.intervention.amount} min={0} max={Math.max(Y / 2, s.intervention.amount)} step={0.5} inputMax={1e6} onChange={(amount) => set({ intervention: { ...s.intervention, amount } })} />
        <Toggle label="Revenue / cost area" checked={s.show.wedge} onChange={show('wedge')} />
        <Toggle label="Split into buyer/seller incidence" checked={s.show.incidence} onChange={show('incidence')} />
      </Group>

      <Group title="Areas">
        <Toggle label="Consumer surplus" checked={s.show.cs} onChange={show('cs')} />
        <Toggle label="Producer surplus" checked={s.show.ps} onChange={show('ps')} />
        <Toggle label="Deadweight loss" checked={s.show.dwl} onChange={show('dwl')} />
      </Group>

      <Group title="Elasticity">
        <Toggle label="Elastic / inelastic regions" checked={s.show.elasticity} onChange={show('elasticity')} />
        <Toggle label="Probe point on demand" checked={s.show.probe} onChange={show('probe')} />
        <Param label="Probe price" value={s.probePrice} min={0} max={Math.max(1, Dn.a)} step={0.5} onChange={(probePrice) => set({ probePrice })} />
        <Toggle label="Total revenue box" checked={s.show.trBox} onChange={show('trBox')} disabled={!s.show.probe} />
      </Group>

      <AxesControls xMax={X} yMax={Y} onChange={(xMax, yMax) => set({ axes: { xMax, yMax } })} onAuto={() => set({ axes: autoFitMarket(s) })} />
    </>
  );
}
