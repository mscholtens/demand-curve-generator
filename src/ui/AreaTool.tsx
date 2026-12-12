/** "Area markings": draw custom labelled polygons on any graph, and manage existing ones. */
import type { Dispatch } from 'react';
import type { Action } from '../state/reducer';
import type { PaneState } from '../state/types';
import type { Pt } from '../render/types';
import { Group } from './controls';

export interface DrawingState {
  pane: number;
  /** The graph being drawn on; null until the first click picks one. */
  graphId: string | null;
  points: Pt[];
  label: string;
  color: string;
}

const PALETTE = ['#f06595', '#20c997', '#fab005', '#4c6ef5', '#fd7e14', '#82c91e', '#be4bdb'];

export function nextAreaLabel(pane: PaneState): string {
  const n = Object.values(pane.customAreas).reduce((s, a) => s + a.length, 0);
  return n < 26 ? String.fromCharCode(65 + n) : `A${n - 25}`;
}

export function newDrawing(pane: PaneState, paneIdx: number): DrawingState {
  const n = Object.values(pane.customAreas).reduce((s, a) => s + a.length, 0);
  return { pane: paneIdx, graphId: null, points: [], label: nextAreaLabel(pane), color: PALETTE[n % PALETTE.length] };
}

export function AreaTool({
  pane,
  paneIdx,
  visibleGraphs,
  drawing,
  setDrawing,
  finish,
  dispatch,
}: {
  pane: PaneState;
  paneIdx: number;
  visibleGraphs: { id: string; title: string }[];
  drawing: DrawingState | null;
  setDrawing: (d: DrawingState | null) => void;
  finish: () => void;
  dispatch: Dispatch<Action>;
}) {
  const areas = visibleGraphs.flatMap((g) => (pane.customAreas[g.id] ?? []).map((a) => ({ ...a, graphId: g.id, graphTitle: g.title })));
  const active = drawing && drawing.pane === paneIdx;

  return (
    <Group title="Area markings" wide>
      {!active ? (
        <div className="row">
          <button className="btn primary small" onClick={() => setDrawing(newDrawing(pane, paneIdx))}>
            ＋ Mark an area
          </button>
          <span className="hint">Click corners on a graph. Clicks snap to points, guide feet and curves.</span>
        </div>
      ) : (
        <>
          <div className="row">
            <input
              className="text"
              value={drawing.label}
              onChange={(e) => setDrawing({ ...drawing, label: e.target.value })}
              placeholder="Label"
              aria-label="Area label"
              style={{ width: 90 }}
            />
            <input type="color" value={drawing.color} onChange={(e) => setDrawing({ ...drawing, color: e.target.value })} aria-label="Area color" />
            <button className="btn primary small" disabled={drawing.points.length < 3} onClick={finish}>
              Finish (Enter)
            </button>
            <button className="btn small" disabled={!drawing.points.length} onClick={() => setDrawing({ ...drawing, points: drawing.points.slice(0, -1), graphId: drawing.points.length > 1 ? drawing.graphId : null })}>
              Undo point
            </button>
            <button className="btn small" onClick={() => setDrawing(null)}>
              Cancel (Esc)
            </button>
          </div>
          <span className="hint">
            {drawing.points.length === 0
              ? 'Click the first corner on any graph in the highlighted pane.'
              : `${drawing.points.length} corner(s). Click the first corner again or press Enter to close the shape.`}
          </span>
        </>
      )}
      {areas.length > 0 && (
        <ul className="area-list">
          {areas.map((a) => (
            <li key={a.id}>
              <input type="color" value={a.color} aria-label="Area color" onChange={(e) => dispatch({ type: 'updateArea', pane: paneIdx, graphId: a.graphId, id: a.id, patch: { color: e.target.value } })} />
              <input
                className="text"
                value={a.label}
                aria-label="Area label"
                onChange={(e) => dispatch({ type: 'updateArea', pane: paneIdx, graphId: a.graphId, id: a.id, patch: { label: e.target.value } })}
              />
              {visibleGraphs.length > 1 && <span className="hint">{a.graphTitle}</span>}
              <button className="btn icon" title="Delete area" onClick={() => dispatch({ type: 'removeArea', pane: paneIdx, graphId: a.graphId, id: a.id })}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {areas.length > 0 && (
        <button className="btn small" onClick={() => dispatch({ type: 'clearAreas', pane: paneIdx })}>
          Clear all markings
        </button>
      )}
    </Group>
  );
}
