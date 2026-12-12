/**
 * Mode registry: the only place that knows every mode. To add a mode, add its state to
 * state/types.ts + state/defaults.ts, write a build function and Controls component, and
 * register them in the three switches below plus MODES.
 */
import type { Dispatch } from 'react';
import type { ModeId, ModeStates, PaneState, Updater } from '../state/types';
import type { Action } from '../state/reducer';
import type { GraphSpec, ModeOutput } from '../render/types';
import { allLegendKeys } from '../render/GraphView';
import { buildMarket, MarketControls, clearMarket } from './market';
import { buildCosts, CostsControls, clearCosts } from './costs';
import { buildStructures, StructuresControls } from './structures';
import { buildExternalities, ExternalitiesControls } from './externalities';

export const MODES: { id: ModeId; label: string }[] = [
  { id: 'market', label: 'Market' },
  { id: 'costs', label: 'Costs & Firm' },
  { id: 'structures', label: 'Market Structures' },
  { id: 'externalities', label: 'Externalities' },
];

export const modeLabel = (id: ModeId) => MODES.find((m) => m.id === id)?.label ?? id;

export function makeUpdater<M extends ModeId>(dispatch: Dispatch<Action>, pane: number, mode: M): Updater<ModeStates[M]> {
  return (fn) => dispatch({ type: 'update', pane, mode, fn: fn as (s: never) => unknown });
}

export function buildPane(p: PaneState, idx: number, dispatch: Dispatch<Action>): ModeOutput {
  switch (p.mode) {
    case 'market':
      return buildMarket(p.market, makeUpdater(dispatch, idx, 'market'));
    case 'costs':
      return buildCosts(p.costs, makeUpdater(dispatch, idx, 'costs'));
    case 'structures':
      return buildStructures(p.structures, makeUpdater(dispatch, idx, 'structures'));
    case 'externalities':
      return buildExternalities(p.externalities, makeUpdater(dispatch, idx, 'externalities'));
  }
}

export function ModeControls({ pane, idx, dispatch }: { pane: PaneState; idx: number; dispatch: Dispatch<Action> }) {
  switch (pane.mode) {
    case 'market':
      return <MarketControls s={pane.market} update={makeUpdater(dispatch, idx, 'market')} />;
    case 'costs':
      return <CostsControls s={pane.costs} update={makeUpdater(dispatch, idx, 'costs')} />;
    case 'structures':
      return <StructuresControls s={pane.structures} update={makeUpdater(dispatch, idx, 'structures')} />;
    case 'externalities':
      return <ExternalitiesControls s={pane.externalities} update={makeUpdater(dispatch, idx, 'externalities')} />;
  }
}

export interface SubModeSelector {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}

/** The secondary selector shown in the top bar (e.g. short/long run, market structure). */
export function subModeSelector(pane: PaneState, idx: number, dispatch: Dispatch<Action>): SubModeSelector | null {
  switch (pane.mode) {
    case 'market':
      return null;
    case 'costs': {
      const u = makeUpdater(dispatch, idx, 'costs');
      return {
        value: pane.costs.run,
        options: [
          { value: 'short', label: 'Short run' },
          { value: 'long', label: 'Long run' },
        ],
        onChange: (v) => u((s) => ({ ...s, run: v as 'short' | 'long' })),
      };
    }
    case 'structures': {
      const u = makeUpdater(dispatch, idx, 'structures');
      return {
        value: pane.structures.kind,
        options: [
          { value: 'perfect', label: 'Perfect competition' },
          { value: 'monopoly', label: 'Monopoly' },
          { value: 'oligopoly', label: 'Oligopoly' },
        ],
        onChange: (v) => u((s) => ({ ...s, kind: v as StructuresKind })),
      };
    }
    case 'externalities': {
      const u = makeUpdater(dispatch, idx, 'externalities');
      return {
        value: pane.externalities.type,
        options: [
          { value: 'negative', label: 'Negative' },
          { value: 'positive', label: 'Positive' },
        ],
        onChange: (v) => u((s) => ({ ...s, type: v as 'negative' | 'positive' })),
      };
    }
  }
}

type StructuresKind = ModeStates['structures']['kind'];

/**
 * "Clear graph". Market and Costs clear their model (no curves, no shifts) so you can build up from
 * formulas and toggles; the other modes hide every curve, area and point via the legend, which can
 * switch them back on. Area markings of the cleared graphs are removed as well.
 */
export function clearGraph(pane: PaneState, idx: number, dispatch: Dispatch<Action>, graphs: GraphSpec[]) {
  dispatch({ type: 'clearGraphs', pane: idx, graphIds: graphs.map((g) => g.id) });
  switch (pane.mode) {
    case 'market':
      makeUpdater(dispatch, idx, 'market')(clearMarket);
      return;
    case 'costs':
      makeUpdater(dispatch, idx, 'costs')(clearCosts);
      return;
    default:
      dispatch({ type: 'setHidden', pane: idx, hidden: Object.fromEntries(graphs.map((g) => [g.id, allLegendKeys(g)])) });
  }
}
