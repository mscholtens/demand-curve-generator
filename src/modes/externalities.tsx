/**
 * Externalities mode: MPB/MSB, MPC/MSC, market vs socially optimal output, DWL,
 * and the Pigouvian tax or subsidy that corrects it.
 */
import type { ExternalitiesState, Updater } from '../state/types';
import type { AnalysisSection, AreaSpec, CurveSpec, ModeOutput, PointSpec } from '../render/types';
import { priceEquation, type Demand, type Supply } from '../model/linear';
import { externalityOutcome, type ExternalityType } from '../model/externality';
import { fmt, niceCeil } from '../model/math';
import { demandLine, supplyLine, dragDemand, dragSupply, pair } from './common';
import { Group, Param, Toggle, Segmented, AxesControls, FormulaInput } from '../ui/controls';
import { DemandFormula, SupplyFormula } from '../ui/curveInputs';
import { FormulaError, formulaError, parseNamed } from '../model/parse';
import { polyString } from './costs';

export function buildExternalities(s: ExternalitiesState, update: Updater<ExternalitiesState>): ModeOutput {
  const X = s.axes.xMax;
  const Y = s.axes.yMax;
  const D = s.demand;
  const S = s.supply;
  const neg = s.type === 'negative';
  const o = externalityOutcome({ type: s.type, demand: D, supply: S, e0: s.e0, e1: s.e1 });

  const curves: CurveSpec[] = [
    {
      id: 'D',
      label: neg ? 'D = MPB = MSB' : 'D = MPB',
      points: demandLine(D, X),
      color: 'demand',
      drag: dragDemand(D, (demand) => update((st) => ({ ...st, demand }))),
    },
    {
      id: 'S',
      label: neg ? 'S = MPC' : 'S = MPC = MSC',
      points: supplyLine(S, X),
      color: 'supply',
      drag: dragSupply(S, (supply) => update((st) => ({ ...st, supply }))),
    },
  ];
  if (neg) curves.push({ id: 'MSC', label: 'MSC', points: supplyLine(o.msc, X), color: 'msc' });
  else curves.push({ id: 'MSB', label: 'MSB', points: demandLine(o.msb, X), color: 'msb' });

  if (s.show.correction) {
    if (neg) curves.push({ id: 'corr', label: 'MPC + tax', points: supplyLine({ c: S.c + o.pigouvian, d: S.d }, X), color: 'taxed', dashed: true });
    else curves.push({ id: 'corr', label: 'MPB + subsidy', points: demandLine({ a: D.a + o.pigouvian, b: D.b }, X), color: 'taxed', dashed: true });
  }

  const areas: AreaSpec[] = [];
  if (s.show.external) {
    areas.push({
      id: 'ext',
      label: neg ? 'External cost' : 'External benefit',
      points: o.polygons.external,
      color: 'external',
      value: o.totalExternal,
    });
  }
  if (s.show.dwl) areas.push({ id: 'dwl', label: 'DWL', points: o.polygons.dwl, color: 'dwl', value: o.dwl });

  const points: PointSpec[] = [];
  if (o.market)
    points.push({
      id: 'm',
      label: 'Market',
      x: o.market.q,
      y: o.market.p,
      guides: true,
      xTag: 'Q_market',
      yTag: 'P_market',
      anchor: neg ? 'se' : 'nw',
    });
  if (o.social)
    points.push({
      id: 's',
      label: 'Social optimum',
      x: o.social.q,
      y: o.social.p,
      guides: true,
      xTag: 'Q*',
      yTag: 'P*',
      color: neg ? 'msc' : 'msb',
      anchor: neg ? 'nw' : 'ne',
    });

  const mscEq = priceEquation(o.msc.c, o.msc.d, 'MSC');
  const msbEq = priceEquation(o.msb.a, -o.msb.b, 'MSB');

  const analysis: AnalysisSection[] = [
    {
      title: 'Curves',
      rows: [
        { label: neg ? 'Demand = MPB = MSB' : 'Demand = MPB', value: priceEquation(D.a, -D.b) },
        { label: neg ? 'Supply = MPC' : 'Supply = MPC = MSC', value: priceEquation(S.c, S.d) },
        neg ? { label: 'Marginal social cost', value: mscEq } : { label: 'Marginal social benefit', value: msbEq },
        { label: neg ? 'External cost per unit' : 'External benefit per unit', value: s.e1 === 0 ? fmt(s.e0) : `${fmt(s.e0)} + ${fmt(s.e1)}·Q` },
      ],
    },
    {
      title: 'Outcomes',
      rows: [
        { label: 'Market (MPB = MPC)', value: o.market ? pair(o.market.q, o.market.p) : 'none' },
        { label: `Social optimum (MSB = MSC)`, value: o.social ? pair(o.social.q, o.social.p) : 'none', emphasis: true },
        {
          label: 'Market result',
          value: o.production === 'over' ? 'Overproduction' : o.production === 'under' ? 'Underproduction' : 'Efficient',
        },
        { label: 'Deadweight loss', value: fmt(o.dwl), emphasis: true },
      ],
    },
    {
      title: 'Correction',
      rows: [
        { label: neg ? 'Pigouvian tax per unit' : 'Pigouvian subsidy per unit', value: fmt(o.pigouvian), emphasis: true },
        { label: `Marginal external ${neg ? 'cost' : 'benefit'} at market Q`, value: fmt(o.externalAtMarket) },
        { label: `Total external ${neg ? 'cost' : 'benefit'} at market Q`, value: fmt(o.totalExternal) },
      ],
      notes: [
        neg
          ? 'A tax equal to the marginal external cost at Q* makes producers internalize the externality.'
          : 'A subsidy equal to the marginal external benefit at Q* makes consumers internalize the externality.',
      ],
    },
  ];

  return {
    graphs: [
      {
        id: 'externality',
        title: neg ? 'Negative externality' : 'Positive externality',
        xLabel: 'Quantity (Q)',
        yLabel: 'Price, cost, benefit',
        xMax: X,
        yMax: Y,
        areas,
        curves,
        points,
      },
    ],
    analysis,
  };
}

// ---- Controls --------------------------------------------------------------------------

export function ExternalitiesControls({ s, update }: { s: ExternalitiesState; update: Updater<ExternalitiesState> }) {
  const set = (patch: Partial<ExternalitiesState>) => update((st) => ({ ...st, ...patch }));
  const show = (k: keyof ExternalitiesState['show']) => (v: boolean) => set({ show: { ...s.show, [k]: v } });
  const D: Demand = s.demand;
  const S: Supply = s.supply;
  const neg = s.type === 'negative';
  return (
    <>
      <Group title="Type">
        <Segmented<ExternalityType>
          small
          value={s.type}
          onChange={(type) => set({ type })}
          options={[
            { value: 'negative', label: 'Negative (external cost)' },
            { value: 'positive', label: 'Positive (external benefit)' },
          ]}
        />
      </Group>
      <Group title="Demand = MPB: P = a − bQ">
        <DemandFormula D={D} onChange={(demand) => set({ demand })} name="MPB" />
        <Param label="a" value={D.a} min={1} max={Math.max(200, D.a)} step={1} inputMax={1e6} onChange={(a) => set({ demand: { ...D, a } })} />
        <Param label="b" value={D.b} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(b) => set({ demand: { ...D, b } })} />
      </Group>
      <Group title="Supply = MPC: P = c + dQ">
        <SupplyFormula S={S} onChange={(supply) => set({ supply })} name="MPC" />
        <Param
          label="c"
          value={S.c}
          min={0}
          max={Math.max(s.axes.yMax, S.c)}
          step={1}
          inputMax={1e6}
          onChange={(c) => set({ supply: { ...S, c } })}
        />
        <Param label="d" value={S.d} min={0.05} max={10} step={0.05} inputMin={0.001} onChange={(d) => set({ supply: { ...S, d } })} />
      </Group>
      <Group title={neg ? 'External cost per unit = e₀ + e₁Q' : 'External benefit per unit = e₀ + e₁Q'}>
        <FormulaInput
          ariaLabel={neg ? 'MEC formula' : 'MEB formula'}
          width={220}
          value={`${neg ? 'MEC' : 'MEB'} = ${polyString([s.e0, s.e1], 'Q')}`}
          placeholder={neg ? 'MEC = 10 + 0.5Q or MSC = 20 + 1.5Q' : 'MEB = 10 or MSB = 110 − 2Q'}
          onCommit={(text) => {
            try {
              const ext = neg ? 'MEC' : 'MEB';
              const social = neg ? 'MSC' : 'MSB';
              const r = parseNamed(text, [ext, social, 'E'], 1, false);
              // MSC = MPC + MEC and MSB = MPB + MEB: a social curve is converted to the external part.
              const base = neg ? [S.c, S.d] : [D.a, -D.b];
              const c = r.name === social ? [(r.coeffs[0] ?? 0) - base[0], (r.coeffs[1] ?? 0) - base[1]] : [r.coeffs[0] ?? 0, r.coeffs[1] ?? 0];
              if (c[0] < 0) throw new FormulaError(`${ext} must be positive at Q = 0`);
              if (!neg && c[1] >= D.b) throw new FormulaError('MSB must still slope downward (MEB slope below the demand slope b)');
              set({ e0: c[0], e1: c[1] });
              return null;
            } catch (e) {
              return formulaError(e);
            }
          }}
        />
        <Param label="e_0" value={s.e0} min={0} max={s.axes.yMax / 2} step={0.5} inputMax={1e6} onChange={(e0) => set({ e0 })} />
        <Param
          label="e_1"
          value={s.e1}
          min={neg ? 0 : -2}
          max={neg ? 3 : Math.max(0, D.b - 0.05)}
          step={0.05}
          inputMin={-1e6}
          inputMax={neg ? 1e6 : D.b - 0.001}
          hint={neg ? 'Positive = MSC steeper than MPC' : 'Must be less than the demand slope b'}
          onChange={(e1) => set({ e1 })}
        />
      </Group>
      <Group title="Show">
        <Toggle label="Deadweight loss" checked={s.show.dwl} onChange={show('dwl')} />
        <Toggle label={neg ? 'External cost area' : 'External benefit area'} checked={s.show.external} onChange={show('external')} />
        <Toggle label={neg ? 'Pigouvian tax' : 'Pigouvian subsidy'} checked={s.show.correction} onChange={show('correction')} />
      </Group>
      <AxesControls
        xMax={s.axes.xMax}
        yMax={s.axes.yMax}
        onChange={(xMax, yMax) => set({ axes: { xMax, yMax } })}
        onAuto={() =>
          set({
            axes: {
              xMax: niceCeil(Math.max(D.a / D.b, neg ? 0 : (D.a + s.e0) / Math.max(0.001, D.b - s.e1)) * 1.1),
              yMax: niceCeil(Math.max(D.a + (neg ? 0 : s.e0), S.c + (neg ? s.e0 : 0)) * 1.12),
            },
          })
        }
      />
    </>
  );
}
