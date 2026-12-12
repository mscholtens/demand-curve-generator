/**
 * Layout: top bar (modes, layout, export, style) · panes with graphs + analysis · control bar.
 * State lives in one reducer (state/reducer.ts) and is saved to localStorage on every change.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { loadState, saveState, type Action } from './state/reducer';
import { historyReducer, initHistory } from './state/history';
import { buildPane, ModeControls, subModeSelector, modeLabel, clearGraph } from './modes';
import { TopBar } from './ui/TopBar';
import { PaneView } from './ui/PaneView';
import { StylePanel } from './ui/StylePanel';
import { ControlsGrip, ViewBar } from './ui/ViewBar';
import { FIT_MIN_WIDTH, useViewPrefs, wheelZoom } from './state/view';
import { AreaTool, type DrawingState } from './ui/AreaTool';
import { exportSvgsToPng, exportSvgsToSvg, timestampedName } from './render/exportImage';
import type { Pt } from './render/types';
import { GRAPH_H, GRAPH_W } from './render/GraphView';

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

  // ---- View: collapsible panels and zoom ----------------------------------------------
  const [view, setView] = useViewPrefs();
  const mainRef = useRef<HTMLElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  /** Graph width at 100% zoom (px). */
  const baseWidth = state.layout === 'single' ? 820 : 760;
  const [fitWidth, setFitWidth] = useState(baseWidth);
  // Fit: the largest graph width at which the first graph plus its legend fits in the visible area.
  const measureFit = useCallback(() => {
    const main = mainRef.current;
    const canvas = main?.querySelector<HTMLElement>('.graph-canvas');
    if (!main || !canvas) return;
    const legend = canvas.parentElement?.querySelector<HTMLElement>('.legend');
    const top = canvas.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
    const below = (legend ? legend.offsetHeight + 8 : 0) + 26; // legend + pane padding/border + main padding
    const avail = main.clientHeight - top - below;
    const w = Math.max(FIT_MIN_WIDTH, Math.floor((avail * GRAPH_W) / GRAPH_H));
    setFitWidth((cur) => (Math.abs(cur - w) > 4 ? w : cur));
  }, []);
  useLayoutEffect(() => {
    if (view.zoom !== 'fit') return;
    measureFit();
    const main = mainRef.current;
    if (!main) return;
    const ro = new ResizeObserver(() => measureFit());
    ro.observe(main);
    return () => ro.disconnect();
  }, [view.zoom, view.controlsOpen, view.analysisOpen, view.controlsHeight, state.layout, state.style, outputs, measureFit]);
  const graphWidth = view.zoom === 'fit' ? Math.min(baseWidth, fitWidth) : Math.round(baseWidth * view.zoom);
  const effectiveZoom = graphWidth / baseWidth;

  // Ctrl/⌘ + wheel (or a trackpad pinch, which browsers report as Ctrl + wheel) over a graph zooms the graphs
  // instead of the whole page. Plain scrolling is left alone. Needs a non-passive native listener to preventDefault.
  const zoomRef = useRef(effectiveZoom);
  zoomRef.current = effectiveZoom;
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !(e.target as Element | null)?.closest?.('.graph')) return;
      e.preventDefault();
      const z = wheelZoom(zoomRef.current, e.deltaY, e.deltaMode);
      if (z !== zoomRef.current) {
        zoomRef.current = z;
        setView({ zoom: z });
      }
    };
    main.addEventListener('wheel', onWheel, { passive: false });
    return () => main.removeEventListener('wheel', onWheel);
  }, [setView]);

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
      const typing =
        !!el &&
        (el.tagName === 'TEXTAREA' ||
          el.isContentEditable ||
          (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'color', 'button'].includes((el as HTMLInputElement).type)));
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
      <main ref={mainRef} className={`panes ${state.layout}`} style={{ '--graph-w': `${graphWidth}px` } as CSSProperties}>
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
            showAnalysis={view.analysisOpen}
            dispatch={dispatch}
          />
        ))}
      </main>
      <footer className="controlbar" aria-label="Controls">
        {view.controlsOpen && <ControlsGrip bodyRef={controlsRef} onHeight={(controlsHeight) => setView({ controlsHeight })} />}
        <ViewBar
          view={view}
          setView={setView}
          effectiveZoom={effectiveZoom}
          title={state.layout === 'double' ? `Editing pane ${state.active === 0 ? 'A' : 'B'}` : undefined}
        />
        {view.controlsOpen && (
          <div ref={controlsRef} className="groups controlbar-body" style={view.controlsHeight ? { maxHeight: view.controlsHeight } : undefined}>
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
        )}
      </footer>
      {styleOpen && <StylePanel style={state.style} dispatch={dispatch} onClose={() => setStyleOpen(false)} />}
    </div>
  );
}
