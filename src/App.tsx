/**
 * Layout: top bar (modes, layout, export, style) · panes with graphs + analysis · control bar.
 * State lives in one reducer (state/reducer.ts) and is saved to localStorage on every change.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { loadState, saveState, type Action } from './state/reducer';
import { historyReducer, initHistory } from './state/history';
import { buildPane, ModeControls, subModeSelector, modeLabel, clearGraph } from './modes';
import { TopBar } from './ui/TopBar';
import { PaneView } from './ui/PaneView';
import { StylePanel } from './ui/StylePanel';
import { AreaTool, type DrawingState } from './ui/AreaTool';
import { exportSvgsToPng, exportSvgsToSvg, timestampedName } from './render/exportImage';
import type { Pt } from './render/types';

export default function App() {
  const [history, rawDispatch] = useReducer(historyReducer, undefined, () => initHistory(loadState()));
  const state = history.present;
  // Components dispatch plain actions; the history layer records them with a timestamp for coalescing.
  const dispatch = useCallback((action: Action) => rawDispatch({ type: 'do', action, at: performance.now() }), []);
  const onGesture = useCallback((on: boolean) => rawDispatch({ type: 'gesture', on }), []);
  const [drawing, setDrawing] = useState<DrawingState | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);

  useEffect(() => saveState(state), [state]);

  const visible = state.layout === 'single' ? [state.active] : [0, 1];
  const outputs = useMemo(() => visible.map((i) => buildPane(state.panes[i], i, dispatch)), [state.panes, state.layout, state.active]);
  const activePane = state.panes[state.active];
  const activeOutput = outputs[visible.indexOf(state.active)];

  // Ref mirror so finishDrawing never dispatches from inside a state updater (StrictMode runs those twice).
  const drawingRef = useRef(drawing);
  drawingRef.current = drawing;
  const finishDrawing = useCallback(() => {
    const d = drawingRef.current;
    if (d && d.graphId && d.points.length >= 3) {
      dispatch({
        type: 'addArea',
        pane: d.pane,
        graphId: d.graphId,
        area: { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, label: d.label, color: d.color, points: d.points },
      });
    }
    setDrawing(null);
  }, []);

  const onDrawClick = (graphId: string, pt: Pt) => {
    if (!drawing) return;
    const first = drawing.points[0];
    if (first && drawing.points.length >= 3 && first[0] === pt[0] && first[1] === pt[1]) {
      finishDrawing();
      return;
    }
    setDrawing({ ...drawing, graphId, points: [...drawing.points, pt] });
  };

  const undo = useCallback(() => {
    setDrawing(null);
    rawDispatch({ type: 'undo' });
  }, []);
  const redo = useCallback(() => {
    setDrawing(null);
    rawDispatch({ type: 'redo' });
  }, []);

  // Keyboard: Ctrl/⌘+Z undo, Ctrl/⌘+Shift+Z or Ctrl+Y redo (except while typing in a text field,
  // where the browser's own text undo applies); Enter finishes an area, Escape cancels it or closes the style panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'color', 'button'].includes((el as HTMLInputElement).type)));
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'z' || k === 'y')) {
        if (typing) return;
        e.preventDefault();
        if (k === 'y' || e.shiftKey) redo();
        else undo();
        return;
      }
      if (el?.tagName === 'INPUT' && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        if (drawing) setDrawing(null);
        else setStyleOpen(false);
      } else if (e.key === 'Enter' && drawing) finishDrawing();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawing, finishDrawing, undo, redo]);

  // Drop an in-progress drawing when its pane disappears or changes mode.
  useEffect(() => {
    if (drawing && !visible.includes(drawing.pane)) setDrawing(null);
  }, [state.layout, state.active]);
  useEffect(() => {
    if (drawing) setDrawing(null);
  }, [activePane.mode]);

  const exportAll = (format: 'png' | 'svg') => {
    const svgs = Array.from(document.querySelectorAll<SVGSVGElement>('main svg[data-export="graph"]'));
    const name = timestampedName(visible.map((i) => modeLabel(state.panes[i].mode)).join('-vs-'), format);
    const options = { background: state.style.colors.background };
    if (format === 'png') void exportSvgsToPng(svgs, name, options);
    else exportSvgsToSvg(svgs, name, options);
  };

  return (
    <div className="app">
      <TopBar
        state={state}
        dispatch={dispatch}
        sub={subModeSelector(activePane, state.active, dispatch)}
        onExport={exportAll}
        onUndo={undo}
        onRedo={redo}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onClear={() => clearGraph(activePane, state.active, dispatch, activeOutput.graphs)}
        onSample={() => dispatch({ type: 'resetMode', pane: state.active, mode: activePane.mode, graphIds: activeOutput.graphs.map((g) => g.id) })}
        onToggleStyle={() => setStyleOpen((o) => !o)}
        styleOpen={styleOpen}
      />
      <main className={`panes ${state.layout}`}>
        {visible.map((i, k) => (
          <PaneView
            key={i}
            idx={i}
            pane={state.panes[i]}
            output={outputs[k]}
            style={state.style}
            active={i === state.active}
            double={state.layout === 'double'}
            drawing={drawing}
            onDrawClick={onDrawClick}
            onGesture={onGesture}
            dispatch={dispatch}
          />
        ))}
      </main>
      <footer className="controlbar" aria-label="Controls">
        {state.layout === 'double' && <div className="controlbar-title">Editing pane {state.active === 0 ? 'A' : 'B'}</div>}
        <div className="groups">
          <ModeControls pane={activePane} idx={state.active} dispatch={dispatch} />
          <AreaTool
            pane={activePane}
            paneIdx={state.active}
            visibleGraphs={activeOutput.graphs.map((g) => ({ id: g.id, title: g.title }))}
            drawing={drawing}
            setDrawing={setDrawing}
            finish={finishDrawing}
            dispatch={dispatch}
          />
        </div>
      </footer>
      {styleOpen && <StylePanel style={state.style} dispatch={dispatch} onClose={() => setStyleOpen(false)} />}
    </div>
  );
}
