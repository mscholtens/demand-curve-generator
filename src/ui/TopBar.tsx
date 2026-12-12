import type { Dispatch } from 'react';
import type { Action } from '../state/reducer';
import type { AppState } from '../state/types';
import { MODES, type SubModeSelector } from '../modes';
import { Segmented } from './controls';

export function TopBar({
  state,
  dispatch,
  sub,
  onExport,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onClear,
  onSample,
  onToggleStyle,
  styleOpen,
}: {
  state: AppState;
  dispatch: Dispatch<Action>;
  sub: SubModeSelector | null;
  onExport: (format: 'png' | 'svg') => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onClear: () => void;
  onSample: () => void;
  onToggleStyle: () => void;
  styleOpen: boolean;
}) {
  const pane = state.panes[state.active];
  return (
    <header className="topbar">
      <div className="brand">
        <img src="./favicon.svg" alt="" width={22} height={22} />
        <span>Demand Curve Generator</span>
      </div>
      <nav className="modes" aria-label="Mode">
        {MODES.map((m) => (
          <button key={m.id} className={pane.mode === m.id ? 'on' : ''} onClick={() => dispatch({ type: 'setMode', pane: state.active, mode: m.id })}>
            {m.label}
          </button>
        ))}
      </nav>
      {sub && <Segmented small value={sub.value} options={sub.options} onChange={sub.onChange} />}
      <div className="spacer" />
      <Segmented
        small
        value={state.layout}
        onChange={(layout) => dispatch({ type: 'setLayout', layout })}
        options={[
          { value: 'single', label: '▢ Single', title: 'One pane' },
          { value: 'double', label: '▢▢ Side by side', title: 'Two independent panes for comparison' },
        ]}
      />
      <div className="btn-pair text">
        <button className="btn" onClick={() => onExport('png')} title="Download all visible graphs as one PNG image">
          ⤓ PNG
        </button>
        <button className="btn" onClick={() => onExport('svg')} title="Download all visible graphs as one SVG (vector, for slides and print)">
          SVG
        </button>
      </div>
      <button className={`btn${styleOpen ? ' on' : ''}`} onClick={onToggleStyle} title="Line widths, colors, labels">
        🎨 Style
      </button>
      <div className="btn-pair">
        <button className="btn icon" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
          ↶
        </button>
        <button className="btn icon" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z or Ctrl+Y)" aria-label="Redo">
          ↷
        </button>
      </div>
      <button className="btn" title="Empty the graph of the active pane (then add curves with formulas or the legend)" onClick={onClear}>
        ⌫ Clear<span className="wide-only"> graph</span>
      </button>
      <button className="btn" title="Reset the current mode of the active pane to the sample graph" onClick={onSample}>
        ↺ Sample<span className="wide-only"> graph</span>
      </button>
      <button
        className="btn subtle"
        title="Reset everything (both panes, styles, markings)"
        onClick={() => {
          if (confirm('Reset everything, including styles and area markings?')) dispatch({ type: 'resetAll' });
        }}
      >
        Reset all
      </button>
    </header>
  );
}
