import type { Dispatch } from 'react';
import type { Action } from '../state/reducer';
import type { PaneState } from '../state/types';
import type { ModeOutput, Pt } from '../render/types';
import type { StyleSettings } from '../state/style';
import type { DrawingState } from './AreaTool';
import { GraphView } from '../render/GraphView';
import { AnalysisPanel } from './AnalysisPanel';
import { modeLabel } from '../modes';

const PANE_NAMES = ['A', 'B'];

export function PaneView({
  idx,
  pane,
  output,
  style,
  active,
  double,
  drawing,
  onDrawClick,
  onGesture,
  showAnalysis,
  dispatch,
}: {
  idx: number;
  pane: PaneState;
  output: ModeOutput;
  style: StyleSettings;
  active: boolean;
  double: boolean;
  drawing: DrawingState | null;
  onGesture: (on: boolean) => void;
  showAnalysis: boolean;
  onDrawClick: (graphId: string, pt: Pt) => void;
  dispatch: Dispatch<Action>;
}) {
  const other = idx === 0 ? 1 : 0;
  return (
    <section
      className={`pane${active && double ? ' active' : ''}${output.graphs.length > 1 ? ' multi' : ''}${showAnalysis ? '' : ' no-analysis'}`}
      onPointerDownCapture={() => {
        if (!active) dispatch({ type: 'setActive', pane: idx });
      }}
    >
      {double && (
        <div className="pane-head">
          <strong>Pane {PANE_NAMES[idx]}</strong>
          <span className="hint">{modeLabel(pane.mode)}</span>
          {active && <span className="badge">controls below edit this pane</span>}
          <div className="spacer" />
          <button className="btn small" title={`Copy this pane's settings into pane ${PANE_NAMES[other]}`} onClick={() => dispatch({ type: 'copyPane', from: idx, to: other })}>
            Copy → {PANE_NAMES[other]}
          </button>
        </div>
      )}
      <div className="graphs">
        {output.graphs.map((g) => {
          const canDraw = drawing && drawing.pane === idx && (drawing.graphId === null || drawing.graphId === g.id);
          return (
            <GraphView
              key={g.id}
              uid={`p${idx}-${g.id}`}
              spec={g}
              style={style}
              customAreas={pane.customAreas[g.id] ?? []}
              hidden={pane.hidden[g.id] ?? []}
              onToggle={(key) => dispatch({ type: 'toggleHidden', pane: idx, graphId: g.id, key })}
              labels={pane.labels[g.id]}
              onLabel={(key, text) => dispatch({ type: 'setLabel', pane: idx, graphId: g.id, key, text })}
              onResetLabels={() => dispatch({ type: 'resetLabels', pane: idx, graphId: g.id })}
              onGesture={onGesture}
              drawing={
                canDraw
                  ? {
                      points: drawing.graphId === g.id ? drawing.points : [],
                      color: drawing.color,
                      onClick: (pt) => onDrawClick(g.id, pt),
                    }
                  : null
              }
            />
          );
        })}
      </div>
      {showAnalysis && <AnalysisPanel sections={output.analysis} />}
    </section>
  );
}
