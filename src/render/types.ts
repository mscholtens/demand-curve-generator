/**
 * Declarative graph description. Modes produce GraphSpec objects; GraphView renders them as SVG.
 * Coordinates are in economic units (x = quantity, y = price/cost), never pixels.
 */
import type { Pt } from '../model/math';
import type { ColorKey } from '../state/style';

export type { Pt };

export interface DragSpec {
  /**
   * Called on pointer-down. Captures the current state and returns an updater that
   * receives the pointer movement (dx, dy) in data units since the drag started.
   */
  begin: () => (dx: number, dy: number) => void;
  /** CSS cursor while hovering (default: grab). */
  cursor?: string;
}

export interface CurveSpec {
  id: string;
  label?: string;
  points: Pt[];
  color: ColorKey;
  dashed?: boolean;
  /** Drawn lighter (e.g. the original curve after a shift). */
  faded?: boolean;
  /** Width multiplier relative to the global line width. */
  weight?: number;
  /** Where to put the label: at the last (default) or first visible point. */
  labelAt?: 'end' | 'start';
  drag?: DragSpec;
  /** Curves with the same group are toggled together in the legend (e.g. the segments of MR). */
  group?: string;
}

export interface AreaSpec {
  id: string;
  label: string;
  points: Pt[];
  color: ColorKey;
  /** Numeric value shown when the style's area labels are set to "value". */
  value?: number;
  hatched?: boolean;
}

export interface PointSpec {
  id: string;
  label: string;
  x: number;
  y: number;
  /** Dashed guide lines to both axes. */
  guides?: boolean;
  /** Optional text on the axes at the guide feet (e.g. "Q*", "P_b"). */
  xTag?: string;
  yTag?: string;
  color?: ColorKey;
  /** Label placement relative to the point. */
  anchor?: 'ne' | 'nw' | 'se' | 'sw' | 'e' | 'w';
}

export interface TextSpec {
  x: number;
  y: number;
  text: string;
  color?: ColorKey;
  anchor?: 'start' | 'middle' | 'end';
  italic?: boolean;
}

export interface GraphSpec {
  /** Stable id within a pane (used for custom area storage and export). */
  id: string;
  title: string;
  xLabel: string;
  yLabel: string;
  xMax: number;
  yMax: number;
  areas: AreaSpec[];
  curves: CurveSpec[];
  points: PointSpec[];
  texts?: TextSpec[];
}

export interface AnalysisRow {
  label: string;
  value: string;
  hint?: string;
  emphasis?: boolean;
}

export interface AnalysisSection {
  title: string;
  rows: AnalysisRow[];
  notes?: string[];
}

export interface ModeOutput {
  graphs: GraphSpec[];
  analysis: AnalysisSection[];
}

/** A user-drawn polygon ("area marking") stored per pane and graph. */
export interface CustomArea {
  id: string;
  label: string;
  color: string;
  points: Pt[];
}
