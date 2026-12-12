/**
 * Market Structures mode: perfect competition (market and representative firm side by side, short/long run),
 * monopoly (MR = MC, DWL vs competition) and oligopoly (kinked demand curve).
 */
import {
  MAX_SHIFTS,
  type StructuresState,
  type PerfectState,
  type MonopolyState,
  type OligopolyState,
  type CartelState,
  type PerfectShift,
  type PerfectShockKind,
  type MCKind,
  type Updater,
} from '../state/types';
import type { AnalysisRow, AnalysisSection, AreaSpec, CurveSpec, DragSpec, ModeOutput, PointSpec, TextSpec } from '../render/types';
import { demandEquation, supplyEquation, priceEquation, shiftDemand, shiftSupply, type Demand, type Supply } from '../model/linear';
import { longRunPath, shortRunPath, shiftedCost, type LRShift } from '../model/longrun';
import {
  type CostParams,
  type PriceTakerOutcome,
  mc,
  atc,
  minATC,
  priceTakerOutcome,
  mcCoeffs,
  tcCoeffs,
  costFromMC,
  firmSupply,
} from '../model/cost';
import { monopolyOutcome, polyPrice, polyMR, mrCoeffs, demandFromMR, isHorizontal, isValidDemandPoly } from '../model/monopoly';
import { FormulaError, formulaError, parseNamed } from '../model/parse';
import { cartelOutcome, industryMC } from '../model/cartel';
import { kinkedDemand, kinkedOutcome, mrUpper, mrLower, gapTop, gapBottom, lowerChoke } from '../model/kinked';
import { fmt, roundTo, sample, niceCeil } from '../model/math';
import { demandLine, supplyLine, line, hline, dragDemand, dragSupply, dragVertical, pair, pct, change, makeId } from './common';
import { costCurves, profitArea, polyString, CostParamsControls, CostFormulaInput } from './costs';
import { DemandFormula, SupplyFormula } from '../ui/curveInputs';
import { Group, Param, Toggle, Segmented, Readout, NumberInput, AxesControls, FormulaInput } from '../ui/controls';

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

const shockKind = (sh: PerfectShift): PerfectShockKind => sh.target ?? 'demand';
const SHOCK_PREFIX: Record<PerfectShockKind, string> = { demand: 'D', supply: 'ΔS', cost: 'ΔVC' };

/** "D_1", "ΔS_1", "ΔVC_1": numbered per kind in list order, so names stay put while shocks are toggled. */
function perfectShiftName(shifts: PerfectShift[], sh: PerfectShift): string {
  const kind = shockKind(sh);
  return `${SHOCK_PREFIX[kind]}_${shifts.filter((x) => shockKind(x) === kind).indexOf(sh) + 1}`;
}

/** The active shocks in the model's form (same order as `s.shifts.filter(on)`). */
function lrShifts(s: PerfectState): LRShift[] {
  return s.shifts
    .filter((x) => x.on)
    .map((sh) => ({ name: perfectShiftName(s.shifts, sh), kind: shockKind(sh), dq: sh.dq, dVC: sh.dVC ?? 0, adjust: sh.adjust ?? true }));
}

const signed = (x: number) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x))}`;
/** "demand ΔQ +10", "supply ΔQ −5", "costs ΔVC +5". */
const shockDescription = (sh: LRShift) => (sh.kind === 'cost' ? `costs ΔVC ${signed(sh.dVC)}` : `${sh.kind} ΔQ ${signed(sh.dq)}`);

/**
 * Firm cost curves for every cost level in `ks` (base and after cost shocks). With one level: MC, ATC (AVC).
 * With several: MC_j, ATC_j, the current level solid (and keeping the plain ids), the others faded.
 */
function firmCostCurves(ks: CostParams[], kNow: CostParams, X: number, Y: number, avc: boolean): CurveSpec[] {
  const levels = ks.filter((k, i) => ks.findIndex((x) => x.a === k.a) === i);
  if (levels.length < 2) return costCurves(kNow, X, Y, { mc: true, atc: true, avc });
  return levels.flatMap((k, j) => {
    const cur = k.a === kNow.a;
    return costCurves(k, X, Y, { mc: true, atc: true, avc: avc && cur }).map((c) => ({
      ...c,
      id: cur ? c.id : `${c.id}${j}`,
      label: `${c.label}_${j}`,
      faded: !cur,
    }));
  });
}

// ---- Axis fitting ------------------------------------------------------------------

/** All equilibrium points of a perfect-competition state (market Q and P, firm q). */
function perfectPoints(s: PerfectState): { Q: number[]; P: number[]; q: number[] } {
  const shifts = lrShifts(s);
  const Q: number[] = [];
  const P: number[] = [];
  const q: number[] = [];
  const add = (pt: { q: number; p: number } | null | undefined) => {
    if (pt) (Q.push(pt.q), P.push(pt.p));
  };
  if (s.longRun) {
    const path = longRunPath(s.demand, s.supply, s.cost, shifts);
    add(path.initial);
    add(path.a);
    q.push(path.qLR);
    for (const st of path.stages) {
      add(st.sr);
      add(st.lr);
      P.push(st.pLR);
      if (st.firmSR) q.push(st.firmSR.q);
    }
  } else {
    const pts = shortRunPath(s.demand, s.supply, s.cost, shifts);
    for (const pt of pts) add(pt.eq);
    const last = pts[pts.length - 1];
    if (last.eq) q.push(firmSupply(last.k, last.eq.p));
  }
  return { Q: Q.filter(Number.isFinite), P: P.filter(Number.isFinite), q: q.filter(Number.isFinite) };
}

/** Axes that show every point; `onlyGrow` keeps the current axes where they already fit. */
export function fitPerfectAxes(s: PerfectState, onlyGrow = true): PerfectState {
  const { Q, P, q } = perfectPoints(s);
  const fit = (cur: number, vals: number[], margin: number, min: number) => {
    const need = Math.max(min, ...vals);
    if (onlyGrow && need <= cur * 0.97) return cur;
    return niceCeil(need * margin);
  };
  return {
    ...s,
    marketXMax: fit(s.marketXMax, Q, 1.15, 5),
    yMax: fit(s.yMax, [...P, minATC(s.cost)], 1.3, 5),
    firmXMax: fit(s.firmXMax, q, 1.4, 2),
  };
}

/**
 * The starting point of the long-run path. `lr`: market supply that puts D₀ ∩ S at P = min ATC (start at the
 * long-run equilibrium A). `sr`: supply shifted left of that, so the start is a short-run equilibrium with
 * profits (SRE → entry → A).
 */
export function perfectStart(s: PerfectState): { isLR: boolean; lr: Supply | null; sr: Supply } {
  const path = longRunPath(s.demand, s.supply, s.cost, []);
  const base = path.a ? path.s0 : s.supply;
  return { isLR: path.initialIsLR, lr: path.a ? path.s0 : null, sr: shiftSupply(base, -Math.max(1, roundTo(0.2 * (path.a?.q ?? 10), 0.5))) };
}

/** Monopoly axes that show the monopoly and competitive points and the demand curve. */
export function fitMonopolyAxes(m: MonopolyState, onlyGrow = true): MonopolyState {
  const o = monopolyOutcome(m.demand, monopolyCost(m));
  const xs = [o.qm, o.qc, ...(isHorizontal(m.demand) ? [] : [o.qEnd])].filter(Number.isFinite);
  const ys = [m.demand[0], o.pm, o.pc].filter(Number.isFinite);
  const needX = Math.max(5, ...xs);
  const needY = Math.max(5, ...ys);
  const { xMax, yMax } = m.axes;
  if (onlyGrow && needX <= xMax && needY <= yMax) return m;
  return {
    ...m,
    axes: {
      xMax: onlyGrow && needX <= xMax ? xMax : niceCeil(needX * (isHorizontal(m.demand) ? 1.3 : 1.05)),
      yMax: onlyGrow && needY <= yMax ? yMax : niceCeil(needY * (isHorizontal(m.demand) ? 1.25 : 1.05)),
    },
  };
}

function buildPerfect(s: PerfectState, update: Updater<PerfectState>): ModeOutput {
  const k0 = s.cost;
  const Y = s.yMax;
  const XM = s.marketXMax;
  const XF = s.firmXMax;
  const D0 = s.demand;
  const S0 = s.supply;
  const active = s.shifts.filter((x) => x.on);
  const shifts = lrShifts(s);
  const hasShifts = shifts.length > 0;
  const demandShocks = active.filter((x) => shockKind(x) === 'demand');
  const hasD = demandShocks.length > 0;
  const lastCost = active.filter((x) => shockKind(x) === 'cost').pop();
  /** Firm costs after all active shocks. */
  const kNow = lastCost ? shiftedCost(k0, lastCost.dVC ?? 0) : k0;

  const setSupply = (supply: Supply) => update((st) => ({ ...st, supply }));
  const patchShift = (id: string, patch: Partial<PerfectShift>) =>
    update((st) => ({ ...st, shifts: st.shifts.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const demandDrag = (sh: PerfectShift): DragSpec => ({
    begin: () => {
      const dq0 = sh.dq;
      return (dx, dy) => patchShift(sh.id, { dq: roundTo(dq0 + dx + dy / D0.b, 0.5) });
    },
  });
  /** Dragging the supply curve right after a supply or cost shock changes that shock. */
  const supplyShockDrag = (sh: PerfectShift, S: Supply): DragSpec =>
    shockKind(sh) === 'cost'
      ? dragVertical(sh.dVC ?? 0, (dVC) => patchShift(sh.id, { dVC }))
      : {
          begin: () => {
            const dq0 = sh.dq;
            return (dx, dy) => patchShift(sh.id, { dq: roundTo(dq0 + dx - dy / S.d, 0.5) });
          },
        };

  // Market graph: demand curves (base + demand shifts)
  const mCurves: CurveSpec[] = [
    {
      id: 'D',
      label: hasD ? 'D_0' : 'D',
      points: demandLine(D0, XM),
      color: 'demand',
      faded: hasD,
      drag: dragDemand(D0, (demand) => update((st) => ({ ...st, demand }))),
    },
    ...demandShocks.map((sh, i) => ({
      id: `D-${sh.id}`,
      label: perfectShiftName(s.shifts, sh),
      points: demandLine(shiftDemand(D0, sh.dq), XM),
      color: 'demand' as const,
      faded: i < demandShocks.length - 1,
      drag: demandDrag(sh),
    })),
  ];
  const mPoints: PointSpec[] = [];
  const fCurves: CurveSpec[] = [];
  const fAreas: AreaSpec[] = [];
  const fPoints: PointSpec[] = [];
  const analysis: AnalysisSection[] = [];
  const firmProfit = (firm: PriceTakerOutcome) => {
    if (!s.show.profit) return;
    const a = profitArea(firm.q, firm.p, firm.atcAtQ, firm.profit);
    if (a) fAreas.push(a);
  };
  const firmRows = (firm: PriceTakerOutcome) => [
    { label: 'Price = MR = AR', value: fmt(firm.p) },
    { label: 'Output q (P = MC)', value: fmt(firm.q) },
    { label: 'ATC at q', value: fmt(firm.atcAtQ) },
    { label: firm.profit >= 0 ? 'Economic profit' : 'Loss', value: fmt(firm.profit), emphasis: true },
    { label: 'Status', value: firm.status },
  ];
  const shockRows: AnalysisRow[] = [
    { label: hasD ? 'Demand D_0' : 'Demand', value: demandEquation(D0, 'price') },
    ...shifts.map((sh) => ({
      label: `${sh.name}: ${shockDescription(sh)}`,
      value:
        sh.kind === 'demand'
          ? demandEquation(shiftDemand(D0, sh.dq), 'price')
          : sh.kind === 'cost'
            ? `MC, AVC, ATC ${signed(sh.dVC)} vs the base`
            : `supply ${sh.dq >= 0 ? 'right' : 'left'} by ${fmt(Math.abs(sh.dq))}`,
    })),
  ];

  if (!s.longRun) {
    // ---- Short run: the number of firms is fixed; every shock gives a new equilibrium E_k.
    const pts = shortRunPath(D0, S0, k0, shifts);
    fCurves.push(
      ...firmCostCurves(
        pts.map((p) => p.k),
        kNow,
        XF,
        Y,
        s.show.avc,
      ),
    );
    // Market supply: the base curve, plus a new one after every supply or cost shock.
    const sIdx = shifts.map((sh, i) => (sh.kind === 'demand' ? -1 : i + 1)).filter((i) => i > 0);
    const hasS = sIdx.length > 0;
    mCurves.push({ id: 'S', label: hasS ? 'S_0' : 'S', points: supplyLine(S0, XM), color: 'supply', faded: hasS, drag: dragSupply(S0, setSupply) });
    sIdx.forEach((pi, j) =>
      mCurves.push({
        id: `S-${active[pi - 1].id}`,
        label: `S_${j + 1}`,
        points: supplyLine(pts[pi].S, XM),
        color: 'supply',
        faded: j < sIdx.length - 1,
        drag: supplyShockDrag(active[pi - 1], pts[pi].S),
      }),
    );
    const eqs = pts.map((p) => p.eq);
    eqs.forEach((e, i) => {
      if (!e) return;
      const sub = hasShifts ? String(i) : '*';
      mPoints.push({
        id: `E${i}`,
        label: hasShifts ? `E_${i}` : 'E',
        x: e.q,
        y: e.p,
        guides: true,
        xTag: `Q${hasShifts ? '_' : ''}${sub}`,
        yTag: `P${hasShifts ? '_' : ''}${sub}`,
      });
      fCurves.push({
        id: `p${i}`,
        label: hasShifts ? `P_${i} = MR` : 'P = MR = AR',
        points: hline(e.p, 0, XF * 1.5),
        color: 'price',
        faded: i < eqs.length - 1,
      });
    });
    const last = eqs[eqs.length - 1];
    const firm = priceTakerOutcome(kNow, last?.p ?? 0);
    firmProfit(firm);
    if (firm.q > 0) fPoints.push({ id: 'opt', label: 'MR = MC', x: firm.q, y: firm.p, guides: true, xTag: 'q*', anchor: 'nw' });
    const pLR = minATC(kNow);
    analysis.push(
      {
        title: 'Market (short run)',
        rows: [
          ...shockRows,
          { label: hasS ? 'Supply S_0' : 'Supply', value: supplyEquation(S0, 'price') },
          ...sIdx.map((pi, j) => ({ label: `Supply S_${j + 1}`, value: supplyEquation(pts[pi].S, 'price') })),
          ...eqs.map((e, i) => ({
            label: hasShifts ? `Equilibrium E_${i}` : 'Equilibrium',
            value: e ? pair(e.q, e.p) : 'none',
            emphasis: i === eqs.length - 1,
          })),
        ],
      },
      { title: `Firm at P = ${fmt(firm.p)}`, rows: firmRows(firm) },
      {
        title: 'Long run',
        rows: [
          { label: 'Long-run price (min ATC)', value: fmt(pLR), emphasis: true },
          {
            label: 'Adjustment',
            value:
              firm.p > pLR + 1e-9
                ? 'Profits → entry → supply shifts right'
                : firm.p < pLR - 1e-9
                  ? 'Losses → exit → supply shifts left'
                  : 'Already in long-run equilibrium',
          },
        ],
        notes: ['Switch to Long run to see entry or exit move the market back to P = min ATC.'],
      },
    );
  } else {
    // ---- Long run: A (initial long-run equilibrium) → B_k (short run after shock k) → C_k (after entry/exit).
    const path = longRunPath(D0, S0, k0, shifts);
    const { stages } = path;
    const multi = stages.length > 1;
    const tag = (L: string, i: number) => (multi ? `{${L}${i + 1}}` : L);
    const lbl = (L: string, i: number) => (multi ? `${L}_${i + 1}` : L);
    const firms = (Q: number, q: number) => (q > 0 ? (Q * 1000) / q : NaN);
    const lastStage = stages.length ? stages[stages.length - 1] : null;
    const pNow = lastStage ? lastStage.pLR : path.pLR;
    const qNow = lastStage ? lastStage.qLR : path.qLR;

    // Long-run price levels: min ATC with the base costs (A) and after each cost shock.
    const levels: { p: number; q: number; names: string[] }[] = [];
    const levelOf = (p: number) => levels.findIndex((l) => Math.abs(l.p - p) < 1e-9);
    const addLevel = (p: number, q: number, name: string | null) => {
      const j = levelOf(p);
      if (j < 0) levels.push({ p, q, names: name ? [name] : [] });
      else if (name) levels[j].names.push(name);
    };
    addLevel(path.pLR, path.qLR, 'A');
    // A shock without entry/exit still moves LRS (after a cost shock) but has no point C.
    stages.forEach((st, i) => addLevel(st.pLR, st.qLR, st.adjust ? lbl('C', i) : null));
    const manyLevels = levels.length > 1;
    const pTag = (j: number) => (manyLevels ? `P_{LR${j}}` : 'P_LR');
    const tagged = new Set<number>();
    /** The price tag of a long-run point: only on the first point at each level. */
    const levelTag = (p: number) => {
      const j = levelOf(p);
      if (tagged.has(j)) return undefined;
      tagged.add(j);
      return pTag(j);
    };

    fCurves.push(...firmCostCurves([k0, ...stages.map((st) => st.k)], kNow, XF, Y, s.show.avc));

    if (!path.initialIsLR)
      mCurves.push({ id: 'S', label: 'S_SR', points: supplyLine(S0, XM), color: 'supply', faded: true, drag: dragSupply(S0, setSupply) });
    // The supply curve the path ends on is drawn solid (with entry/exit off, that can be an earlier one).
    let curSupply = 'S0';
    stages.forEach((st, i) => {
      if (st.kind !== 'demand') curSupply = `SB${i}`;
      if (st.adjust) curSupply = `S${i + 1}`;
    });
    mCurves.push({
      id: 'S0',
      label: hasShifts ? 'S_0' : path.initialIsLR ? 'S' : 'S_LR',
      points: supplyLine(path.s0, XM),
      color: 'supply',
      faded: hasShifts && curSupply !== 'S0',
      drag: path.initialIsLR ? dragSupply(S0, setSupply) : undefined,
    });
    stages.forEach((st, i) => {
      // After a supply or cost shock the short-run supply curve moves before entry/exit: S_B.
      if (st.kind !== 'demand')
        mCurves.push({
          id: `SB${i}`,
          label: `S_${tag('B', i)}`,
          points: supplyLine(st.sSR, XM),
          color: 'supply',
          faded: i < stages.length - 1 && curSupply !== `SB${i}`,
          drag: supplyShockDrag(active[i], st.sSR),
        });
      if (st.adjust)
        mCurves.push({ id: `S${i + 1}`, label: `S_${i + 1}`, points: supplyLine(st.sLR, XM), color: 'supply', faded: curSupply !== `S${i + 1}` });
    });
    levels.forEach((l, j) =>
      mCurves.push({
        id: j ? `LRS${j}` : 'LRS',
        label: manyLevels ? `LRS_${j}` : 'LRS',
        points: hline(l.p, 0, XM * 1.5),
        color: 'supply',
        dashed: true,
        weight: 0.8,
        labelAt: 'end',
        faded: Math.abs(l.p - pNow) > 1e-9,
      }),
    );

    if (!path.initialIsLR && path.initial) mPoints.push({ id: 'init', label: 'E_SR', x: path.initial.q, y: path.initial.p, anchor: 'ne' });
    if (path.a) mPoints.push({ id: 'A', label: 'A', x: path.a.q, y: path.a.p, guides: true, xTag: 'Q_A', yTag: levelTag(path.pLR), anchor: 'nw' });
    stages.forEach((st, i) => {
      if (st.sr)
        mPoints.push({
          id: `B${i}`,
          label: lbl('B', i),
          x: st.sr.q,
          y: st.sr.p,
          guides: true,
          xTag: `Q_${tag('B', i)}`,
          yTag: `P_${tag('B', i)}`,
          anchor: 'ne',
        });
      if (st.lr)
        mPoints.push({
          id: `C${i}`,
          label: lbl('C', i),
          x: st.lr.q,
          y: st.lr.p,
          guides: true,
          xTag: `Q_${tag('C', i)}`,
          yTag: levelTag(st.pLR),
          anchor: st.lr.q >= (st.sr?.q ?? 0) ? 'se' : 'sw',
        });
    });

    // Firm graph: a P_LR line per long-run price level and the short-run price after each shock.
    levels.forEach((l, j) =>
      fCurves.push({
        id: j ? `pLR${j}` : 'pLR',
        label: `${pTag(j)} = MR`,
        points: hline(l.p, 0, XF * 1.5),
        color: 'price',
        faded: Math.abs(l.p - pNow) > 1e-9,
      }),
    );
    stages.forEach((st, i) => {
      if (st.sr)
        fCurves.push({
          id: `pB${i}`,
          label: `P_${tag('B', i)} = MR`,
          points: hline(st.sr.p, 0, XF * 1.5),
          color: 'price',
          faded: i < stages.length - 1,
        });
      if (st.firmSR && st.firmSR.q > 0)
        fPoints.push({ id: `fB${i}`, label: lbl('B', i), x: st.firmSR.q, y: st.firmSR.p, guides: true, xTag: `q_${tag('B', i)}`, anchor: 'nw' });
    });
    const lastFirm = lastStage?.firmSR ?? null;
    if (lastFirm) firmProfit(lastFirm);
    levels.forEach((l, j) =>
      fPoints.push({
        id: j ? `lr${j}` : 'lr',
        label: !hasShifts ? 'A: P = MC = min ATC' : l.names.length ? `${l.names.join(', ')}: min ATC` : 'min ATC',
        x: l.q,
        y: l.p,
        guides: true,
        xTag: j === 0 || Math.abs(l.q - levels[0].q) > 1e-6 ? 'q_LR' : undefined,
        anchor: 'se',
      }),
    );

    const pathRows: AnalysisRow[] = [];
    if (!path.initialIsLR && path.initial)
      pathRows.push({
        label: 'Start: D_0 and S',
        value: `${pair(path.initial.q, path.initial.p)} → ${path.initial.p > path.pLR ? 'entry' : 'exit'} → A`,
        hint: 'The starting point is not a long-run equilibrium: profits attract entry (losses cause exit) until P = min ATC.',
      });
    if (path.a)
      pathRows.push({
        label: 'A: long-run equilibrium',
        value: `${pair(path.a.q, path.a.p)}, ${fmt(firms(path.a.q, path.qLR), 0)} firms`,
        emphasis: true,
      });
    stages.forEach((st, i) => {
      const dir = !st.sr ? '' : st.sr.p > st.pLR + 1e-9 ? 'entry' : st.sr.p < st.pLR - 1e-9 ? 'exit' : 'no entry or exit';
      pathRows.push({
        label: `${lbl('B', i)}: short run after ${st.name}`,
        value: st.sr ? `${pair(st.sr.q, st.sr.p)}, profit per firm ${fmt(st.firmSR?.profit)}` : 'none',
        hint: `${shockDescription(st)}. Same number of firms; each firm produces where P = MC.`,
      });
      if (st.adjust)
        pathRows.push({
          label: `${lbl('C', i)}: long run (${dir})`,
          value: st.lr ? `${pair(st.lr.q, st.lr.p)}, ${fmt(firms(st.lr.q, st.qLR), 0)} firms` : 'none',
          emphasis: true,
        });
      else
        pathRows.push({
          label: `${lbl('B', i)}: stays in the short run`,
          value: dir === 'no entry or exit' || !dir ? 'already at min ATC' : `no ${dir} yet (it would follow)`,
          hint: 'Entry/exit is off for this shock: the next shock (if any) starts from this short-run equilibrium.',
          emphasis: i === stages.length - 1,
        });
    });

    const kinds = new Set(shifts.map((sh) => sh.kind));
    const notes: string[] = [];
    if (!hasShifts) notes.push('Add a demand, supply or cost shock below to see the short run (B) and the new long-run equilibrium (C).');
    if (stages.some((st) => !st.adjust))
      notes.push('A shock with entry/exit off ends in the short run (B), so a path can run SRE → LRE → SRE as well as LRE → SRE → LRE.');
    if (kinds.has('demand'))
      notes.push(
        'Demand: an increase raises the price in the short run (B); profits attract entry and supply shifts right until the price is back at min ATC (C). A decrease works the other way, through losses and exit.',
      );
    if (kinds.has('supply'))
      notes.push(
        'Supply: an increase (for example new firms entering at once) lowers the price in the short run (B); the losses make firms exit until supply is back and the market returns to the previous long-run equilibrium (C).',
      );
    if (kinds.has('cost'))
      notes.push(
        "Costs: a higher variable cost per unit shifts every firm's MC and ATC up, and market supply with them. At B the price has risen by less than the cost, so firms make losses; exit continues until P equals the new min ATC (C). LRS moves up by ΔVC and less is sold.",
      );
    notes.push(
      'With identical firms and constant input prices, LRS is horizontal at min ATC: in the long run only quantity and the number of firms change.',
    );

    analysis.push(
      {
        title: 'Market',
        rows: [
          ...shockRows,
          { label: 'Short-run supply S', value: supplyEquation(S0, 'price') },
          ...levels.map((l, j) => ({
            label: manyLevels ? `Long-run supply LRS_${j}` : 'Long-run supply LRS',
            value: `P = ${fmt(l.p)} (horizontal)`,
          })),
        ],
      },
      { title: 'Long-run adjustment (constant-cost industry)', rows: pathRows, notes },
    );
    if (lastFirm && lastStage) analysis.push({ title: `Firm at ${lbl('B', stages.length - 1)} (short run)`, rows: firmRows(lastFirm) });
    analysis.push({
      title: lastStage && !lastStage.adjust ? 'Firm in the long run (once entry/exit has happened)' : 'Firm in the long run',
      rows: [
        { label: 'Price P_LR = min ATC', value: fmt(pNow), emphasis: true },
        { label: 'Output (efficient scale)', value: fmt(qNow) },
        { label: 'Economic profit', value: '0' },
      ],
      notes: ['Long-run equilibrium: P = MR = MC = min ATC, zero economic profit, productive and allocative efficiency.'],
    });
  }

  return {
    // Market on the left, the representative firm on the right (textbook order).
    graphs: [
      {
        id: 'pc-market',
        title: 'Market',
        xLabel: 'Quantity (Q, thousands)',
        yLabel: 'Price (P)',
        xMax: XM,
        yMax: Y,
        areas: [],
        curves: mCurves,
        points: mPoints,
      },
      {
        id: 'pc-firm',
        title: 'Representative firm',
        xLabel: 'Quantity (q)',
        yLabel: 'Price, cost',
        xMax: XF,
        yMax: Y,
        areas: fAreas,
        curves: fCurves,
        points: fPoints,
      },
    ],
    analysis,
  };
}

// ---- Monopoly -------------------------------------------------------------------------

const MC_TERMS: Record<MCKind, number> = { constant: 1, linear: 2, quadratic: 3 };
/** MC coefficients of the selected shape. */
const monopolyMC = (s: MonopolyState) => s.mc[s.mcKind].slice(0, MC_TERMS[s.mcKind]);
const monopolyCost = (s: MonopolyState): CostParams => costFromMC(monopolyMC(s), s.fc);
const mcKindOf = (m: number[]): MCKind => (m[2] ? 'quadratic' : m[1] ? 'linear' : 'constant');

function buildMonopoly(s: MonopolyState, update: Updater<MonopolyState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const d = s.demand;
  const k = monopolyCost(s);
  const o = monopolyOutcome(d, k);
  const m = monopolyMC(s);
  /** Constant MC and no fixed cost: MC = ATC, and profit equals producer surplus. */
  const flatCost = s.mcKind === 'constant' && s.fc === 0;
  const flat = isHorizontal(d);
  const xEnd = Math.min(o.qEnd, X * 1.05);
  const deg = d.length - 1;

  // Dragging demand moves it vertically (and, for a sloped curve, a horizontal drag shifts it sideways).
  const dragD = {
    begin: () => {
      const d0 = [...d];
      return (dx: number, dy: number) =>
        update((st) => {
          const next = [...d0];
          next[0] = roundTo(Math.max(0.5, d0[0] + dy - (d0[1] ?? 0) * dx), 0.5);
          return isValidDemandPoly(next) ? { ...st, demand: next } : st;
        });
    },
  };
  const curves: CurveSpec[] = [
    {
      id: 'D',
      label: flat ? 'D = AR = MR' : 'D = AR',
      points: flat ? hline(d[0], 0, X * 1.5) : sample((q) => polyPrice(d, q), 0, xEnd, 160),
      color: 'demand',
      drag: dragD,
    },
  ];
  if (!flat) curves.push({ id: 'MR', label: 'MR', points: sample((q) => polyMR(d, q), 0, xEnd, 160), color: 'mr' });
  // MC (any shape) can be dragged up and down, which changes its intercept m₀.
  curves.push({
    id: 'MC',
    label: flatCost ? 'MC = ATC' : 'MC',
    points: s.mcKind === 'constant' ? hline(m[0], 0, X * 1.5) : sample((q) => mc(k, q), 0, X * 1.05, 160),
    color: 'mc',
    drag: dragVertical(m[0], (v) =>
      update((st) => ({ ...st, mc: { ...st.mc, [st.mcKind]: st.mc[st.mcKind].map((c, i) => (i === 0 ? roundTo(v, 0.5) : c)) } })),
    ),
  });
  if (!flatCost && s.show.atc) curves.push(...costCurves(k, X, Y, { mc: false, atc: true, avc: false }));

  const areas: AreaSpec[] = [];
  if (s.show.cs) areas.push({ id: 'cs', label: 'CS', points: o.polygons.cs, color: 'cs', value: o.cs });
  if (s.show.ps) areas.push({ id: 'ps', label: 'PS', points: o.polygons.ps, color: 'ps', value: o.ps });
  if (s.show.profit && (flatCost ? !s.show.ps : s.show.atc)) {
    areas.push({
      id: 'profit',
      label: o.profit >= 0 ? 'Profit' : 'Loss',
      points: o.polygons.profit,
      color: o.profit >= 0 ? 'profit' : 'loss',
      value: Math.abs(o.profit),
    });
  }
  if (s.show.dwl) areas.push({ id: 'dwl', label: 'DWL', points: o.polygons.dwl, color: 'dwl', value: o.dwl });

  const points: PointSpec[] = [];
  if (o.qm > 0) {
    points.push({ id: 'm', label: flat ? 'P = MR = MC' : 'Monopoly', x: o.qm, y: o.pm, guides: true, xTag: 'Q_m', yTag: 'P_m', anchor: 'ne' });
    if (!flat) points.push({ id: 'mrmc', label: 'MR = MC', x: o.qm, y: o.mcAtQm, anchor: 'sw', color: 'mr' });
  }
  if (s.show.competitive && o.qc > 0 && !flat) {
    points.push({ id: 'c', label: 'Competitive', x: o.qc, y: o.pc, guides: true, xTag: 'Q_c', yTag: 'P_c', anchor: 'ne', color: 'mc' });
  }

  const shape = flat ? 'constant' : deg === 1 ? 'linear' : 'quadratic';
  const curveNotes: Record<string, string> = {
    constant: 'Perfectly elastic demand: MR = P, so the firm behaves like a price taker. There is no market power and no deadweight loss.',
    linear: 'With linear demand, MR has the same intercept and twice the slope.',
    quadratic: 'MR = d(TR)/dQ with TR = P·Q. With quadratic demand, MR is quadratic too.',
  };
  const analysis: AnalysisSection[] = [
    {
      title: 'Curves',
      rows: [
        { label: `Demand (AR), ${shape}`, value: `P = ${polyString(d, 'Q')}` },
        { label: 'Total revenue', value: `TR = ${polyString([0, ...d], 'Q')}` },
        { label: `Marginal revenue, ${shape}`, value: `MR = ${polyString(mrCoeffs(d), 'Q')}` },
        { label: `Marginal cost, ${s.mcKind}`, value: `MC = ${polyString(m, 'Q')}` },
        ...(s.fc > 0 ? [{ label: 'Total cost', value: `TC = ${polyString(tcCoeffs(k), 'Q')}` }] : []),
      ],
      notes: [curveNotes[shape]],
    },
    {
      title: flat ? 'Outcome (P = MR = MC)' : 'Monopoly outcome (MR = MC)',
      rows:
        o.qm > 0
          ? [
              { label: 'Quantity Q_m', value: fmt(o.qm), emphasis: true },
              { label: 'Price P_m (from demand)', value: fmt(o.pm), emphasis: true },
              { label: 'MC at Q_m', value: fmt(o.mcAtQm) },
              { label: 'ATC at Q_m', value: fmt(o.atcAtQm) },
              { label: o.profit >= 0 ? 'Profit' : 'Loss', value: fmt(o.profit) },
              { label: 'Lerner index (P − MC)/P', value: fmt(o.lerner, 3) },
              {
                label: 'Demand elasticity at P_m',
                value: flat ? '−∞ (perfectly elastic)' : fmt(o.elasticity),
                hint: 'A monopolist always produces on the elastic part of demand',
              },
            ]
          : [
              {
                label: 'MR = MC',
                value: 'no profitable crossing',
                hint: 'MR never falls to MC on the demand curve, e.g. horizontal demand with constant MC',
              },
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
      notes: [
        flat
          ? 'With perfectly elastic demand the firm has no market power: it produces where P = MC, exactly as under perfect competition.'
          : 'Monopoly restricts output and raises price; part of the lost consumer surplus becomes profit and the rest is deadweight loss.',
      ],
    },
  ];

  return {
    graphs: [{ id: 'monopoly', title: 'Monopoly', xLabel: 'Quantity (Q)', yLabel: 'Price, cost', xMax: X, yMax: Y, areas, curves, points }],
    analysis,
  };
}

// ---- Oligopoly: cartel ----------------------------------------------------------------------

function buildOligopoly(s: OligopolyState, update: Updater<OligopolyState>): ModeOutput {
  return s.model === 'cartel' ? buildCartel(s.cartel, (fn) => update((st) => ({ ...st, cartel: fn(st.cartel) }))) : buildKinked(s, update);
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
    { id: 'MCi', label: 'ΣMC', points: sample((Q) => industryMC(k, n, Q), q0 * n, XI * 1.05), color: 'mc' },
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
      {
        id: 'cartel-industry',
        title: 'Cartel (industry)',
        xLabel: 'Quantity (Q)',
        yLabel: 'Price, cost',
        xMax: XI,
        yMax: Y,
        areas: iAreas,
        curves: iCurves,
        points: iPoints,
      },
      {
        id: 'cartel-firm',
        title: 'Individual firm',
        xLabel: 'Quantity (q)',
        yLabel: 'Price, cost',
        xMax: XF,
        yMax: Y,
        areas: fAreas,
        curves: fCurves,
        points: fPoints,
      },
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
    points.push({
      id: 'new',
      label: ko.regime === 'raise' ? 'New price (higher)' : 'New price (lower)',
      x: ko.q,
      y: ko.p,
      guides: true,
      xTag: 'Q_1',
      yTag: 'P_1',
      color: 'mc',
      anchor: 'ne',
    });
  }

  const texts: TextSpec[] = [];
  if (s.show.segmentLabels) {
    const xu = K.q * 0.15;
    const xl = K.q + (lowerChoke(K) - K.q) * 0.3;
    texts.push({
      x: xu,
      y: kinkedDemand(K, xu) + Y * 0.05,
      text: 'Elastic: rivals ignore a price rise',
      color: 'demand',
      anchor: 'start',
      italic: true,
    });
    texts.push({
      x: xl,
      y: kinkedDemand(K, xl) + Y * 0.05,
      text: 'Inelastic: rivals match a price cut',
      color: 'demand',
      anchor: 'start',
      italic: true,
    });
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
    graphs: [
      {
        id: 'kinked',
        title: 'Oligopoly: kinked demand curve',
        xLabel: 'Quantity (Q)',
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

// ---- Controls --------------------------------------------------------------------------

function DemandParams({
  D,
  onChange,
  onFormula,
  title = 'Demand: P = a − bQ',
  maxA = 200,
}: {
  D: Demand;
  onChange: (D: Demand) => void;
  /** Called instead of onChange for a typed formula (e.g. to also fit the axes). */
  onFormula?: (D: Demand) => void;
  title?: string;
  maxA?: number;
}) {
  return (
    <Group title={title}>
      <DemandFormula D={D} onChange={onFormula ?? onChange} />
      <Param label="a" value={D.a} min={1} max={Math.max(maxA, D.a)} step={1} inputMax={1e6} onChange={(a) => onChange({ ...D, a })} />
      <Param label="b" value={D.b} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(b) => onChange({ ...D, b })} />
    </Group>
  );
}

export function StructuresControls({ s, update }: { s: StructuresState; update: Updater<StructuresState> }) {
  if (s.kind === 'perfect') {
    const p = s.perfect;
    const set = (patch: Partial<PerfectState>) => update((st) => ({ ...st, perfect: { ...st.perfect, ...patch } }));
    /** Like set, but extends the axes when a point would fall outside them. */
    const setFit = (patch: Partial<PerfectState>) => update((st) => ({ ...st, perfect: fitPerfectAxes({ ...st.perfect, ...patch }) }));
    const start = perfectStart(p);
    return (
      <>
        <DemandParams
          D={p.demand}
          onChange={(demand) => set({ demand })}
          onFormula={(demand) => setFit({ demand })}
          title="Market demand: P = a − bQ"
        />
        <Group title="Market supply: P = c + dQ">
          <SupplyFormula S={p.supply} onChange={(supply) => setFit({ supply })} />
          <Param label="c" value={p.supply.c} min={0} max={p.yMax} step={1} inputMax={1e6} onChange={(c) => set({ supply: { ...p.supply, c } })} />
          <Param
            label="d"
            value={p.supply.d}
            min={0.05}
            max={10}
            step={0.05}
            inputMin={0.001}
            onChange={(d) => set({ supply: { ...p.supply, d } })}
          />
        </Group>
        <CostParamsControls k={p.cost} onChange={(cost) => set({ cost })} title="Firm costs" />
        <Group title={`Shocks (${p.shifts.length}/${MAX_SHIFTS})`} wide>
          <div className="row">
            <span className="hint">Start at</span>
            <Segmented
              small
              value={start.isLR ? 'lre' : 'sre'}
              onChange={(v) => {
                if (v === 'lre' && start.lr) setFit({ supply: start.lr });
                if (v === 'sre' && start.isLR) setFit({ supply: start.sr });
              }}
              options={[
                { value: 'lre', label: 'LRE (A)', title: 'Move market supply so that D₀ and S meet at P = min ATC' },
                {
                  value: 'sre',
                  label: 'SRE',
                  title: 'Shift market supply left: the start is a short-run equilibrium with profits, entry follows to A',
                },
              ]}
            />
          </div>
          <div className="shift-list">
            {p.shifts.map((sh, i) => {
              const kind = shockKind(sh);
              const name = perfectShiftName(p.shifts, sh);
              const [base, sub] = name.split('_');
              const patch = (x: Partial<PerfectShift>) => setFit({ shifts: p.shifts.map((y, j) => (j === i ? { ...y, ...x } : y)) });
              return (
                <div className="shift-row" key={sh.id}>
                  <input type="checkbox" checked={sh.on} aria-label="Shock on/off" onChange={(e) => patch({ on: e.target.checked })} />
                  <span className="name" style={{ color: kind === 'demand' ? 'var(--demand)' : kind === 'supply' ? 'var(--supply)' : '#d6336c' }}>
                    {base}
                    <sub>{sub}</sub>
                  </span>
                  <span className="hint">{kind === 'cost' ? 'ΔVC per unit' : kind === 'demand' ? 'demand ΔQ' : 'supply ΔQ'}</span>
                  {kind === 'cost' ? (
                    <NumberInput
                      value={sh.dVC ?? 0}
                      step={1}
                      width={64}
                      ariaLabel={`${name}, change in variable cost per unit`}
                      onChange={(dVC) => patch({ dVC })}
                    />
                  ) : (
                    <NumberInput value={sh.dq} step={1} width={64} ariaLabel={`${name}, change in quantity`} onChange={(dq) => patch({ dq })} />
                  )}
                  <label
                    className="hint"
                    title="Long run: entry or exit follows this shock (B → C). Off: the path stays at the short-run equilibrium B."
                  >
                    <input type="checkbox" checked={sh.adjust ?? true} disabled={!p.longRun} onChange={(e) => patch({ adjust: e.target.checked })} />{' '}
                    entry/exit
                  </label>
                  <button className="btn icon" title="Remove shock" onClick={() => set({ shifts: p.shifts.filter((x) => x.id !== sh.id) })}>
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          <div className="row">
            {(['demand', 'supply', 'cost'] as const).map((target) => (
              <button
                key={target}
                className="btn small"
                disabled={p.shifts.length >= MAX_SHIFTS}
                onClick={() => {
                  const n = p.shifts.filter((x) => shockKind(x) === target).length + 1;
                  const shock: PerfectShift =
                    target === 'cost'
                      ? { id: makeId(), on: true, target, dq: 0, dVC: 5 * n }
                      : { id: makeId(), on: true, target, dq: 10 * n, dVC: 0 };
                  setFit({ shifts: [...p.shifts, shock] });
                }}
              >
                ＋ {target === 'demand' ? 'Demand' : target === 'supply' ? 'Supply' : 'Cost'} shock
              </button>
            ))}
            {p.shifts.length > 0 && (
              <button className="btn small" onClick={() => set({ shifts: [] })}>
                Remove all
              </button>
            )}
          </div>
          <span className="hint">
            Demand ΔQ is relative to D₀, supply ΔQ to the supply just before the shock (thousands; &gt; 0 = increase), ΔVC to the base costs. Shocks
            apply in order. Long run: A → B (short run) → C (after entry or exit); with entry/exit off the path stops at B, e.g. SRE → LRE → SRE.
          </span>
        </Group>
        <Group title="Analysis">
          <Segmented
            small
            value={p.longRun ? 'long' : 'short'}
            onChange={(v) => setFit({ longRun: v === 'long' })}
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
          <button className="btn small" onClick={() => update((st) => ({ ...st, perfect: fitPerfectAxes(st.perfect, false) }))}>
            Auto-fit
          </button>
        </Group>
      </>
    );
  }

  if (s.kind === 'monopoly') {
    const m = s.monopoly;
    const set = (patch: Partial<MonopolyState>) => update((st) => ({ ...st, monopoly: { ...st.monopoly, ...patch } }));
    const show = (key: keyof MonopolyState['show']) => (v: boolean) => set({ show: { ...m.show, [key]: v } });
    const d = m.demand;
    const setCoef = (i: number) => (v: number) => {
      const next = [d[0] ?? 0, d[1] ?? 0, d[2] ?? 0];
      next[i] = v;
      while (next.length > 1 && next[next.length - 1] === 0) next.pop();
      set({ demand: next });
    };
    const k = monopolyCost(m);
    const mcNow = [...m.mc[m.mcKind], 0, 0, 0];
    const setMC = (i: number) => (v: number) =>
      update((st) => ({
        ...st,
        monopoly: {
          ...st.monopoly,
          mc: { ...st.monopoly.mc, [st.monopoly.mcKind]: st.monopoly.mc[st.monopoly.mcKind].map((c, j) => (j === i ? v : c)) },
        },
      }));
    // MC should stay positive over the graph; a falling MC is allowed (natural monopoly), a negative one is not.
    const mcMin = Math.min(...sample((q) => mc(k, q), 0, m.axes.xMax, 80).map((pt) => pt[1]));
    const mcWarning = mcMin < 0 ? 'MC becomes negative within the graph. Raise m₀ or flatten the curve.' : null;
    return (
      <>
        <Group title="Demand and MR">
          <Segmented
            small
            value={m.entry}
            onChange={(entry) => set({ entry })}
            options={[
              { value: 'demand', label: 'Enter demand (AR)' },
              { value: 'mr', label: 'Enter MR' },
            ]}
          />
          <FormulaInput
            ariaLabel={m.entry === 'mr' ? 'MR formula' : 'Demand formula'}
            width={240}
            value={m.entry === 'mr' ? `MR = ${polyString(mrCoeffs(d), 'Q')}` : `P = ${polyString(d, 'Q')}`}
            placeholder={m.entry === 'mr' ? 'MR = 100 − 4Q (constant, linear or with Q²)' : 'P = 100 − 2Q (or 100 − 2Q + 0.01Q²)'}
            onCommit={(text) => {
              try {
                const r = parseNamed(text, ['MR', 'AR', 'D'], 2);
                const demand = r.name === 'MR' ? demandFromMR(r.coeffs) : r.coeffs;
                if (!isValidDemandPoly(demand)) throw new FormulaError('Demand must start above 0 and slope downward (or be horizontal)');
                update((st) => ({ ...st, monopoly: fitMonopolyAxes({ ...st.monopoly, demand }, false) })); // new demand: fit fully
                return null;
              } catch (e) {
                return formulaError(e);
              }
            }}
          />
          <span className="hint">Type either curve, e.g. MR = 80 or MR = 100 − 4Q + 0.03Q². The other one is derived.</span>
          <Param label="P-intercept" value={d[0]} min={1} max={Math.max(200, d[0])} step={1} inputMax={1e6} onChange={setCoef(0)} />
          <Param
            label="Q term"
            value={d[1] ?? 0}
            min={Math.min(-10, d[1] ?? 0)}
            max={0}
            step={0.05}
            inputMin={-1e6}
            inputMax={0}
            onChange={setCoef(1)}
          />
          <Param
            label="Q² term"
            value={d[2] ?? 0}
            min={Math.min(-0.5, d[2] ?? 0)}
            max={Math.max(0.5, d[2] ?? 0)}
            step={0.005}
            inputMin={-1e6}
            inputMax={1e6}
            onChange={setCoef(2)}
          />
          {!isValidDemandPoly(d) && <p className="warn">Demand must start above 0 and slope downward (or be horizontal).</p>}
        </Group>
        <Group title="Marginal cost">
          <CostFormulaInput
            k={k}
            allowFlatMC
            onChange={(c) => {
              const coeffs = mcCoeffs(c);
              const kind = mcKindOf(coeffs);
              update((st) => ({
                ...st,
                monopoly: fitMonopolyAxes({
                  ...st.monopoly,
                  mcKind: kind,
                  mc: { ...st.monopoly.mc, [kind]: coeffs.slice(0, MC_TERMS[kind]) },
                  fc: c.fc,
                }),
              }));
            }}
          />
          <span className="hint">e.g. MC = 20, MC = 10 + 2Q, MC = 40 − 6Q + 0.6Q² or TC = 50 + 10Q + Q²</span>
          <Segmented<MCKind>
            small
            value={m.mcKind}
            onChange={(mcKind) => update((st) => ({ ...st, monopoly: fitMonopolyAxes({ ...st.monopoly, mcKind }) }))}
            options={[
              { value: 'constant', label: 'Constant' },
              { value: 'linear', label: 'Linear' },
              { value: 'quadratic', label: 'Quadratic' },
            ]}
          />
          <span className="hint">{m.mcKind === 'constant' ? 'MC = m₀' : m.mcKind === 'linear' ? 'MC = m₀ + m₁Q' : 'MC = m₀ + m₁Q + m₂Q²'}</span>
          <Param
            label="m_0 (intercept)"
            value={mcNow[0]}
            min={0}
            max={Math.max(m.axes.yMax, mcNow[0])}
            step={0.5}
            inputMax={1e6}
            onChange={setMC(0)}
          />
          {m.mcKind !== 'constant' && (
            <Param
              label="m_1 (Q term)"
              value={mcNow[1]}
              min={Math.min(-20, mcNow[1])}
              max={Math.max(10, mcNow[1])}
              step={0.1}
              inputMin={-1e6}
              inputMax={1e6}
              onChange={setMC(1)}
            />
          )}
          {m.mcKind === 'quadratic' && (
            <Param
              label="m_2 (Q² term)"
              value={mcNow[2]}
              min={0}
              max={Math.max(2, mcNow[2])}
              step={0.01}
              inputMin={-1e6}
              inputMax={1e6}
              onChange={setMC(2)}
            />
          )}
          <Param label="Fixed cost" value={m.fc} min={0} max={Math.max(500, m.fc)} step={5} inputMax={1e6} onChange={(fc) => set({ fc })} />
          {mcWarning && <p className="warn">{mcWarning}</p>}
        </Group>
        <Group title="Show">
          <Toggle label="Consumer surplus" checked={m.show.cs} onChange={show('cs')} />
          <Toggle label="Producer surplus" checked={m.show.ps} onChange={show('ps')} />
          <Toggle label="Profit" checked={m.show.profit} onChange={show('profit')} />
          <Toggle label="Deadweight loss" checked={m.show.dwl} onChange={show('dwl')} />
          <Toggle label="Competitive outcome" checked={m.show.competitive} onChange={show('competitive')} />
          {!(m.mcKind === 'constant' && m.fc === 0) && <Toggle label="ATC" checked={m.show.atc} onChange={show('atc')} />}
        </Group>
        <AxesControls
          xMax={m.axes.xMax}
          yMax={m.axes.yMax}
          onChange={(xMax, yMax) => set({ axes: { xMax, yMax } })}
          onAuto={() => update((st) => ({ ...st, monopoly: fitMonopolyAxes(st.monopoly, false) }))}
        />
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
          <Param
            label="Number of firms"
            value={c.firms}
            min={1}
            max={10}
            step={1}
            inputMax={100}
            onChange={(firms) => setC({ firms: Math.max(1, Math.round(firms)) })}
          />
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
        <Param
          label="Upper slope (elastic)"
          value={o.kink.bUpper}
          min={0.05}
          max={10}
          step={0.05}
          inputMin={0.001}
          onChange={(bUpper) => setK({ bUpper })}
        />
        <Param
          label="Lower slope (inelastic)"
          value={o.kink.bLower}
          min={0.05}
          max={20}
          step={0.05}
          inputMin={0.001}
          onChange={(bLower) => setK({ bLower })}
        />
        {o.kink.bLower <= o.kink.bUpper && <p className="warn">The lower segment should be steeper than the upper one.</p>}
        <Readout label="MR gap" value={`${fmt(gapBottom(o.kink))} – ${fmt(gapTop(o.kink))}`} />
      </Group>
      <Group title="Marginal cost">
        <Param
          label="MC shift"
          value={o.mcShift}
          min={-40}
          max={40}
          step={0.5}
          inputMin={-1e6}
          inputMax={1e6}
          onChange={(mcShift) => set({ mcShift: roundTo(mcShift, 0.5) })}
        />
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
