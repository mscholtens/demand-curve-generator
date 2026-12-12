/** Thin bar above the controls: collapse the controls, show/hide the analysis, zoom the graphs. */
import { useRef } from 'react';
import { MOD_KEY, stepZoom, ZOOM_STEPS, type ViewPrefs } from '../state/view';

export function ViewBar({
  view,
  setView,
  effectiveZoom,
  title,
}: {
  view: ViewPrefs;
  setView: (patch: Partial<ViewPrefs>) => void;
  /** Zoom factor actually applied (differs from view.zoom when fitting). */
  effectiveZoom: number;
  title?: string;
}) {
  const pct = `${Math.round(effectiveZoom * 100)}%`;
  return (
    <div className="viewbar">
      <button
        className="viewbar-toggle"
        aria-expanded={view.controlsOpen}
        title={view.controlsOpen ? 'Hide the controls to make room for the graphs' : 'Show the controls'}
        onClick={() => setView({ controlsOpen: !view.controlsOpen })}
      >
        {view.controlsOpen ? '▾' : '▸'} Controls
      </button>
      {title && <span className="controlbar-title">{title}</span>}
      <div className="spacer" />
      <button
        className={`viewbar-btn${view.analysisOpen ? ' on' : ''}`}
        aria-pressed={view.analysisOpen}
        title={view.analysisOpen ? 'Hide the analysis panel' : 'Show the analysis panel'}
        onClick={() => setView({ analysisOpen: !view.analysisOpen })}
      >
        ▤ Analysis
      </button>
      <span className="viewbar-sep" />
      <span className="viewbar-label" title={`Or hold ${MOD_KEY} and scroll (or pinch) over a graph`}>
        Zoom <span className="viewbar-hint">({MOD_KEY} + wheel)</span>
      </span>
      <button
        className="viewbar-btn"
        title="Zoom out"
        aria-label="Zoom out"
        disabled={effectiveZoom <= ZOOM_STEPS[0] + 0.005}
        onClick={() => setView({ zoom: stepZoom(effectiveZoom, -1) })}
      >
        −
      </button>
      <button className="viewbar-zoom" title="Back to 100%" onClick={() => setView({ zoom: 1 })} aria-label={`Zoom ${pct}, click for 100%`}>
        {pct}
      </button>
      <button
        className="viewbar-btn"
        title="Zoom in"
        aria-label="Zoom in"
        disabled={effectiveZoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1] - 0.005}
        onClick={() => setView({ zoom: stepZoom(effectiveZoom, 1) })}
      >
        +
      </button>
      <button
        className={`viewbar-btn${view.zoom === 'fit' ? ' on' : ''}`}
        aria-pressed={view.zoom === 'fit'}
        title="Fit: shrink graphs so each one fits in the visible area"
        onClick={() => setView({ zoom: 'fit' })}
      >
        ⤢ Fit
      </button>
    </div>
  );
}

/**
 * Drag handle on the top edge of the controls panel: drag to give the controls more or less height.
 * Double-click restores the default height.
 */
export function ControlsGrip({ bodyRef, onHeight }: { bodyRef: React.RefObject<HTMLElement | null>; onHeight: (px: number) => void }) {
  const drag = useRef<{ y: number; h: number } | null>(null);
  return (
    <div
      className="controlbar-grip"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize controls"
      title="Drag to resize the controls · double-click for the default height"
      onPointerDown={(e) => {
        if (!bodyRef.current) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, h: bodyRef.current.offsetHeight };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const h = drag.current.h + (drag.current.y - e.clientY);
        onHeight(Math.round(Math.min(window.innerHeight * 0.75, Math.max(60, h))));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => onHeight(0)}
    />
  );
}
