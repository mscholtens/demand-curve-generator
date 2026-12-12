/**
 * Renders a GraphSpec as a self-contained SVG: axes, grid, areas, curves, points, labels,
 * user-drawn area markings, curve dragging and the area-drawing tool.
 */
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { CustomArea, GraphSpec, Pt, CurveSpec, PointSpec } from './types';
import type { StyleSettings } from '../state/style';
import { fmt, niceStep, polygonCentroid, polygonArea } from '../model/math';
import { SvgRich, HtmlRich, plain } from './RichText';
import { exportSvgsToPng, exportSvgsToSvg, timestampedName } from './exportImage';
import { activeOverrideCount, applyLabels, curveLabelKey, pointLabelKey, xTagKey, yTagKey, type LabelOverrides } from './labels';

export const GRAPH_W = 640;
export const GRAPH_H = 480;
const M = { l: 64, r: 30, t: 54, b: 56 };
const PW = GRAPH_W - M.l - M.r;
const PH = GRAPH_H - M.t - M.b;

export interface DrawingProps {
  /** Vertices placed so far on this graph (empty when not started here). */
  points: Pt[];
  color: string;
  onClick: (pt: Pt) => void;
}

interface Props {
  spec: GraphSpec;
  style: StyleSettings;
  /** Unique id prefix for SVG defs (clip paths, patterns). */
  uid: string;
  customAreas: CustomArea[];
  drawing: DrawingProps | null;
  /** Legend keys of hidden elements ('c:<curve group>', 'a:<area id>', 'p:*'). */
  hidden: string[];
  onToggle: (key: string) => void;
  /** Called with true when a curve drag starts and false when it ends (groups it into one undo step). */
  onGesture?: (on: boolean) => void;
  /** Renamed labels of this graph, and callbacks to change them (text null: back to the default). */
  labels?: LabelOverrides;
  onLabel?: (key: string, text: string | null) => void;
  onResetLabels?: () => void;
}

/** A label being renamed in place (coordinates in SVG units). */
interface LabelEdit {
  key: string;
  base: string;
  value: string;
  x: number;
  y: number;
  anchor: Lbl['anchor'];
  size: number;
}

export const curveKey = (c: CurveSpec) => `c:${c.group ?? c.id}`;

/** Legend keys of every toggleable element of a graph (used by "Clear graph"). */
export function allLegendKeys(spec: GraphSpec): string[] {
  const keys = new Set<string>();
  spec.curves.forEach((c) => keys.add(curveKey(c)));
  spec.areas.forEach((a) => keys.add(`a:${a.id}`));
  if (spec.points.length || spec.texts?.length) keys.add('p:*');
  return [...keys];
}

/** Liang–Barsky clip of segment p→q to the plot box; null when fully outside. */
function clipSegment(p: Pt, q: Pt, X: number, Y: number): [Pt, Pt] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const checks: [number, number][] = [
    [-dx, p[0]],
    [dx, X - p[0]],
    [-dy, p[1]],
    [dy, Y - p[1]],
  ];
  for (const [pp, qq] of checks) {
    if (pp === 0) {
      if (qq < 0) return null;
    } else {
      const r = qq / pp;
      if (pp < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [
    [p[0] + t0 * dx, p[1] + t0 * dy],
    [p[0] + t1 * dx, p[1] + t1 * dy],
  ];
}

function visibleEnd(points: Pt[], X: number, Y: number, atStart: boolean): Pt | null {
  if (points.length === 1) return points[0];
  if (atStart) {
    for (let i = 0; i < points.length - 1; i++) {
      const c = clipSegment(points[i], points[i + 1], X, Y);
      if (c) return c[0];
    }
  } else {
    for (let i = points.length - 1; i > 0; i--) {
      const c = clipSegment(points[i - 1], points[i], X, Y);
      if (c) return c[1];
    }
  }
  return null;
}

const ANCHORS: Record<NonNullable<PointSpec['anchor']>, [number, number, 'start' | 'end']> = {
  ne: [8, -9, 'start'],
  nw: [-8, -9, 'end'],
  se: [8, 18, 'start'],
  sw: [-8, 18, 'end'],
  e: [11, 5, 'start'],
  w: [-11, 5, 'end'],
};

export function GraphView({
  spec: baseSpec,
  style,
  uid,
  customAreas,
  drawing,
  hidden,
  onToggle,
  onGesture,
  labels: labelOverrides,
  onLabel,
  onResetLabels,
}: Props) {
  // Apply renamed labels, then legend toggles: everything below renders `spec`, the legend uses `fullSpec`.
  const fullSpec = applyLabels(baseSpec, labelOverrides);
  const renamed = activeOverrideCount(baseSpec, labelOverrides);
  const baseCurveLabel = (id: string) => baseSpec.curves.find((c) => c.id === id)?.label ?? '';
  const basePoint = (id: string) => baseSpec.points.find((p) => p.id === id);
  const [editing, setEditing] = useState<LabelEdit | null>(null);
  const pointsHidden = hidden.includes('p:*');
  const spec: GraphSpec = {
    ...fullSpec,
    curves: fullSpec.curves.filter((c) => !hidden.includes(curveKey(c))),
    areas: fullSpec.areas.filter((a) => !hidden.includes(`a:${a.id}`)),
    points: pointsHidden ? [] : fullSpec.points,
    texts: pointsHidden ? [] : fullSpec.texts,
  };
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{
    update: (dx: number, dy: number) => void;
    start: Pt;
  } | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const { xMax: X, yMax: Y } = spec;
  const C = style.colors;
  const fs = style.fontSize;

  const sx = (x: number) => M.l + (x / X) * PW;
  const sy = (y: number) => M.t + PH - (Math.max(-2 * Y, Math.min(3 * Y, y)) / Y) * PH;
  const path = (pts: Pt[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(2)},${sy(p[1]).toFixed(2)}`).join('');
  const poly = (pts: Pt[]) => pts.map((p) => `${sx(p[0]).toFixed(2)},${sy(p[1]).toFixed(2)}`).join(' ');

  const xStep = niceStep(X, 8);
  const yStep = niceStep(Y, 8);
  const xTicks = useMemo(() => ticks(X, xStep), [X, xStep]);
  const yTicks = useMemo(() => ticks(Y, yStep), [Y, yStep]);

  const toData = (e: { clientX: number; clientY: number }): Pt | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return [((pt.x - M.l) / PW) * X, ((M.t + PH - pt.y) / PH) * Y];
  };

  // ---- Snapping for the area tool --------------------------------------------------
  const snap = (raw: Pt): Pt => {
    const px = (p: Pt) => Math.hypot(sx(p[0]) - sx(raw[0]), sy(p[1]) - sy(raw[1]));
    const keyPts: Pt[] = [[0, 0]];
    for (const p of spec.points) keyPts.push([p.x, p.y], [p.x, 0], [0, p.y]);
    for (const a of customAreas) keyPts.push(...a.points);
    if (drawing) keyPts.push(...drawing.points);
    let best: Pt | null = null;
    let bestD = 12;
    for (const p of keyPts) {
      const d = px(p);
      if (d < bestD) {
        best = p;
        bestD = d;
      }
    }
    if (best) return best;
    bestD = 8;
    for (const c of spec.curves) {
      for (let i = 0; i < c.points.length - 1; i++) {
        const proj = projectOnSegment(raw, c.points[i], c.points[i + 1], sx, sy);
        const d = px(proj);
        if (d < bestD) {
          best = proj;
          bestD = d;
        }
      }
    }
    if (best) return best;
    const gx = xStep / 4;
    const gy = yStep / 4;
    return [Math.round(raw[0] / gx) * gx, Math.round(raw[1] / gy) * gy];
  };

  // ---- Pointer handling -------------------------------------------------------------
  const onCurveDown = (c: CurveSpec) => (e: RPointerEvent) => {
    if (!c.drag || drawing) return;
    const start = toData(e);
    if (!start) return;
    e.preventDefault();
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    onGesture?.(true);
    dragRef.current = { update: c.drag.begin(), start };
  };
  const onMove = (e: RPointerEvent) => {
    const p = toData(e);
    if (!p) return;
    if (dragRef.current) {
      const { update, start } = dragRef.current;
      update(p[0] - start[0], p[1] - start[1]);
    } else if (drawing) {
      setHover(snap(p));
    }
  };
  const onUp = (e: RPointerEvent) => {
    if (dragRef.current) {
      dragRef.current = null;
      if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
      onGesture?.(false);
    }
  };
  const onClick = (e: React.MouseEvent) => {
    if (!drawing) return;
    const p = toData(e);
    if (p) drawing.onClick(snap(p));
  };

  const clipId = `${uid}-clip`;
  const areaLabel = (label: string, value?: number) =>
    style.areaLabels === 'none' ? null : style.areaLabels === 'value' && value !== undefined ? `${label} = ${fmt(value)}` : label;

  const halo = {
    paintOrder: 'stroke' as const,
    stroke: C.background,
    strokeWidth: 3.5,
    strokeLinejoin: 'round' as const,
  };

  // ---- Labels (curves, points, axis tags) with overlap resolution ----------------------
  const labels: Lbl[] = [];
  if (style.showCurveLabels) {
    for (const c of spec.curves) {
      if (!c.label) continue;
      const end = visibleEnd(c.points, X, Y, c.labelAt === 'start');
      if (!end) continue;
      const px = sx(end[0]);
      const py = sy(end[1]);
      const nearRight = px > M.l + PW - 40;
      const nearTop = py < M.t + 14;
      labels.push({
        key: `cl-${c.id}`,
        x: px + (nearRight ? -6 : 6),
        y: py + (nearTop ? 16 : -7),
        anchor: nearRight ? 'end' : 'start',
        text: c.label,
        edit: { key: curveLabelKey(c.id), base: baseCurveLabel(c.id) },
        color: C[c.color],
        opacity: c.faded ? 0.6 : undefined,
        size: fs,
        dir: 'y',
      });
    }
  }
  for (const p of spec.points) {
    if (p.x < 0 || p.x > X || p.y < 0 || p.y > Y) continue;
    const color = C[p.color ?? 'point'];
    if (style.showPointLabels && p.label) {
      const [dx, dy, anchor] = ANCHORS[p.anchor ?? 'ne'];
      labels.push({
        key: `pl-${p.id}`,
        x: sx(p.x) + dx,
        y: sy(p.y) + dy,
        anchor,
        text: p.label,
        edit: { key: pointLabelKey(p.id), base: basePoint(p.id)?.label ?? '' },
        color,
        size: fs * 0.9,
        dir: 'y',
      });
    }
    if (style.showGuides && p.guides && p.xTag) {
      labels.push({
        key: `xt-${p.id}`,
        x: sx(p.x) + 4,
        y: sy(0) - 6,
        anchor: 'start',
        text: p.xTag,
        edit: { key: xTagKey(p.id), base: basePoint(p.id)?.xTag ?? '' },
        color,
        size: fs * 0.8,
        dir: 'x',
      });
    }
    if (style.showGuides && p.guides && p.yTag) {
      labels.push({
        key: `yt-${p.id}`,
        x: sx(0) + 5,
        y: sy(p.y) - 5,
        anchor: 'start',
        text: p.yTag,
        edit: { key: yTagKey(p.id), base: basePoint(p.id)?.yTag ?? '' },
        color,
        size: fs * 0.8,
        dir: 'y',
      });
    }
  }
  layoutLabels(labels, M.t + fs, M.t + PH + fs);

  const exportThis = (format: 'png' | 'svg') => {
    if (!svgRef.current) return;
    const name = timestampedName(plain(spec.title), format);
    if (format === 'png')
      void exportSvgsToPng([svgRef.current], name, {
        background: C.background,
      });
    else exportSvgsToSvg([svgRef.current], name, { background: C.background });
  };

  return (
    <div className="graph">
      <div className="graph-export">
        <button onClick={() => exportThis('png')} title="Download this graph as PNG">
          ⤓ PNG
        </button>
        <button onClick={() => exportThis('svg')} title="Download this graph as SVG (vector)">
          ⤓ SVG
        </button>
      </div>
      <div className="graph-canvas">
        <svg
          ref={svgRef}
          data-export="graph"
          data-title={plain(spec.title)}
          viewBox={`0 0 ${GRAPH_W} ${GRAPH_H}`}
          fontFamily={style.fontFamily}
          fontSize={fs}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={() => setHover(null)}
          onClick={onClick}
          style={{
            cursor: drawing ? 'crosshair' : undefined,
            touchAction: 'none',
          }}
          role="img"
          aria-label={plain(spec.title)}
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={M.l} y={M.t} width={PW} height={PH} />
            </clipPath>
            {spec.areas
              .filter((a) => a.hatched)
              .map((a) => (
                <pattern key={a.id} id={`${uid}-hatch-${a.id}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="8" height="8" fill={C[a.color]} fillOpacity={style.areaOpacity * 0.5} />
                  <line x1="0" y1="0" x2="0" y2="8" stroke={C[a.color]} strokeWidth="3" />
                </pattern>
              ))}
          </defs>

          <rect x={0} y={0} width={GRAPH_W} height={GRAPH_H} fill={C.background} />

          {style.showTitle && (
            <text x={GRAPH_W / 2} y={24} textAnchor="middle" fontWeight="bold" fontSize={fs * 1.15} fill={C.axis}>
              <SvgRich text={spec.title} />
            </text>
          )}

          {/* Grid */}
          {style.showGrid && (
            <g stroke={C.grid} strokeWidth={1}>
              {xTicks.map((t) => (t > 0 ? <line key={`gx${t}`} x1={sx(t)} x2={sx(t)} y1={M.t} y2={M.t + PH} /> : null))}
              {yTicks.map((t) => (t > 0 ? <line key={`gy${t}`} x1={M.l} x2={M.l + PW} y1={sy(t)} y2={sy(t)} /> : null))}
            </g>
          )}

          {/* Built-in areas */}
          <g clipPath={`url(#${clipId})`}>
            {spec.areas.map((a) =>
              a.points.length >= 3 ? (
                <polygon
                  key={a.id}
                  points={poly(a.points)}
                  fill={a.hatched ? `url(#${uid}-hatch-${a.id})` : C[a.color]}
                  fillOpacity={a.hatched ? 1 : style.areaOpacity}
                  stroke={C[a.color]}
                  strokeOpacity={0.9}
                  strokeWidth={a.hatched ? 1.5 : 0.75}
                  strokeDasharray={a.hatched ? '5 3' : undefined}
                />
              ) : null,
            )}
            {customAreas.map((a) =>
              a.points.length >= 3 ? (
                <polygon key={a.id} points={poly(a.points)} fill={a.color} fillOpacity={style.areaOpacity} stroke={a.color} strokeWidth={1.25} />
              ) : null,
            )}
          </g>

          {/* Guides */}
          {style.showGuides &&
            spec.points
              .filter((p) => p.guides && p.x >= 0 && p.x <= X && p.y >= 0 && p.y <= Y)
              .map((p) => (
                <g key={`guide-${p.id}`} stroke={C[p.color ?? 'point']} strokeWidth={1} strokeDasharray="4 4" opacity={0.75}>
                  <line x1={sx(p.x)} y1={sy(p.y)} x2={sx(p.x)} y2={sy(0)} />
                  <line x1={sx(p.x)} y1={sy(p.y)} x2={sx(0)} y2={sy(p.y)} />
                </g>
              ))}

          {/* Axes */}
          <g stroke={C.axis} strokeWidth={1.5} fill="none">
            <line x1={M.l} y1={M.t - 8} x2={M.l} y2={M.t + PH} />
            <line x1={M.l} y1={M.t + PH} x2={M.l + PW + 8} y2={M.t + PH} />
          </g>
          <path d={`M${M.l - 5},${M.t - 2} L${M.l},${M.t - 12} L${M.l + 5},${M.t - 2} Z`} fill={C.axis} />
          <path d={`M${M.l + PW + 2},${M.t + PH - 5} L${M.l + PW + 12},${M.t + PH} L${M.l + PW + 2},${M.t + PH + 5} Z`} fill={C.axis} />
          {/* Axis numbers off: an illustrative sketch with no scale, so no tick marks either; just 0 at the origin. */}
          {!style.showTickLabels && (
            <text x={M.l - 7} y={M.t + PH + 16} textAnchor="end" fill={C.axis} fontSize={fs * 0.82}>
              0
            </text>
          )}
          {style.showTickLabels && (
            <g fill={C.axis} fontSize={fs * 0.82}>
              {xTicks.map((t) => (
                <g key={`tx${t}`}>
                  <line x1={sx(t)} x2={sx(t)} y1={M.t + PH} y2={M.t + PH + 5} stroke={C.axis} />
                  <text x={sx(t)} y={M.t + PH + 19} textAnchor="middle">
                    {fmt(t)}
                  </text>
                </g>
              ))}
              {yTicks.map((t) => (
                <g key={`ty${t}`}>
                  <line x1={M.l - 5} x2={M.l} y1={sy(t)} y2={sy(t)} stroke={C.axis} />
                  <text x={M.l - 9} y={sy(t) + 4} textAnchor="end">
                    {fmt(t)}
                  </text>
                </g>
              ))}
            </g>
          )}
          <text x={M.l + PW + 14} y={M.t + PH + 40} textAnchor="end" fill={C.axis} fontWeight="bold">
            <SvgRich text={spec.xLabel} />
          </text>
          <text x={M.l - 10} y={M.t - 18} textAnchor="start" fill={C.axis} fontWeight="bold">
            <SvgRich text={spec.yLabel} />
          </text>

          {/* Curves */}
          <g clipPath={`url(#${clipId})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
            {spec.curves.map((c) => (
              <path
                key={c.id}
                d={path(c.points)}
                stroke={C[c.color]}
                strokeWidth={style.lineWidth * (c.weight ?? 1)}
                strokeDasharray={c.dashed ? `${style.lineWidth * 3} ${style.lineWidth * 2.2}` : undefined}
                opacity={c.faded ? 0.38 : 1}
              />
            ))}
            {/* Invisible wide hit targets for dragging */}
            {!drawing &&
              spec.curves
                .filter((c) => c.drag)
                .map((c) => (
                  <path
                    key={`hit-${c.id}`}
                    data-export="exclude"
                    d={path(c.points)}
                    stroke="transparent"
                    strokeWidth={16}
                    style={{
                      cursor: c.drag?.cursor ?? 'grab',
                      pointerEvents: 'stroke',
                    }}
                    onPointerDown={onCurveDown(c)}
                  >
                    <title>Drag to move {c.label ? plain(c.label) : 'curve'}</title>
                  </path>
                ))}
          </g>

          {/* Area labels */}
          <g textAnchor="middle" fontSize={fs * 0.82} fontWeight="bold" fill={C.axis}>
            {spec.areas.map((a) => {
              const text = areaLabel(a.label, a.value);
              if (!text || a.points.length < 3 || Math.abs(polygonArea(a.points)) < 1e-9) return null;
              const [cx, cy] = polygonCentroid(a.points);
              if (cx < 0 || cx > X || cy < 0 || cy > Y) return null;
              return (
                <text key={`al-${a.id}`} x={sx(cx)} y={sy(cy) + 4} {...halo}>
                  <SvgRich text={text} />
                </text>
              );
            })}
            {customAreas.map((a) => {
              if (a.points.length < 3 || !a.label) return null;
              const [cx, cy] = polygonCentroid(a.points);
              return (
                <text key={`cl-${a.id}`} x={sx(cx)} y={sy(cy) + 4} {...halo}>
                  <SvgRich text={a.label} />
                </text>
              );
            })}
          </g>

          {/* Free texts */}
          {spec.texts?.map((t, i) =>
            t.x >= 0 && t.x <= X && t.y >= 0 && t.y <= Y ? (
              <text
                key={`t${i}`}
                x={sx(t.x)}
                y={sy(t.y)}
                textAnchor={t.anchor ?? 'middle'}
                fill={C[t.color ?? 'axis']}
                fontSize={fs * 0.82}
                fontStyle={t.italic ? 'italic' : undefined}
                {...halo}
              >
                <SvgRich text={t.text} />
              </text>
            ) : null,
          )}

          {/* Points */}
          {spec.points.map((p) =>
            p.x < 0 || p.x > X || p.y < 0 || p.y > Y ? null : (
              <circle key={`pt-${p.id}`} cx={sx(p.x)} cy={sy(p.y)} r={4.5} fill={C[p.color ?? 'point']} stroke={C.background} strokeWidth={1.5} />
            ),
          )}

          {/* Curve labels, point labels and axis tags, laid out to avoid overlaps */}
          <g fontWeight="bold">
            {labels.map((l) => {
              const editable = !!(l.edit && onLabel && !drawing);
              const isEditing = editing?.key === l.edit?.key;
              return (
                <text
                  key={l.key}
                  x={l.x}
                  y={l.y}
                  textAnchor={l.anchor}
                  fill={l.color}
                  opacity={isEditing ? 0 : l.opacity}
                  fontSize={l.size}
                  {...halo}
                  style={editable ? { cursor: 'text' } : undefined}
                  onClick={
                    editable
                      ? (e) => {
                          e.stopPropagation();
                          setEditing({ key: l.edit!.key, base: l.edit!.base, value: l.text, x: l.x, y: l.y, anchor: l.anchor, size: l.size });
                        }
                      : undefined
                  }
                >
                  <SvgRich text={l.text} />
                </text>
              );
            })}
          </g>

          {/* Area tool overlay (never exported) */}
          {drawing && (
            <g data-export="exclude" pointerEvents="none">
              <rect x={M.l} y={M.t} width={PW} height={PH} fill="none" stroke={drawing.color} strokeDasharray="6 4" strokeWidth={1} opacity={0.6} />
              {drawing.points.length > 0 && (
                <polyline
                  points={poly(hover ? [...drawing.points, hover] : drawing.points)}
                  fill={drawing.color}
                  fillOpacity={0.15}
                  stroke={drawing.color}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              )}
              {drawing.points.map((p, i) => (
                <circle
                  key={i}
                  cx={sx(p[0])}
                  cy={sy(p[1])}
                  r={i === 0 ? 6 : 4}
                  fill={i === 0 ? 'none' : drawing.color}
                  stroke={drawing.color}
                  strokeWidth={2}
                />
              ))}
              {hover && <circle cx={sx(hover[0])} cy={sy(hover[1])} r={4} fill="none" stroke={drawing.color} strokeWidth={2} />}
            </g>
          )}
        </svg>
        {editing && onLabel && (
          <LabelEditor
            edit={editing}
            onDone={(text) => {
              setEditing(null);
              if (text === null) return;
              const t = text.trim();
              const next = t === '' || t === editing.base ? null : t;
              if (next !== (labelOverrides?.[editing.key] ?? null)) onLabel(editing.key, next);
            }}
          />
        )}
      </div>
      {style.showLegend && (
        <Legend
          spec={fullSpec}
          hidden={hidden}
          onToggle={onToggle}
          colors={C}
          renamed={renamed}
          onResetLabels={onResetLabels}
          canRename={!!onLabel}
        />
      )}
    </div>
  );
}

/** Text field placed over a label in the graph. Enter or leaving the field saves, Esc cancels. */
function LabelEditor({ edit, onDone }: { edit: LabelEdit; onDone: (text: string | null) => void }) {
  const [value, setValue] = useState(edit.value);
  const done = useRef(false);
  const finish = (text: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(text);
  };
  const shift = edit.anchor === 'end' ? '-100%' : edit.anchor === 'middle' ? '-50%' : '0';
  return (
    <input
      className="label-editor"
      autoFocus
      value={value}
      placeholder={edit.base || 'label'}
      aria-label="Label text"
      title="Enter to save · Esc to cancel · empty restores the default · _ for subscript, e.g. D_1 or Q_{new}"
      size={Math.max(4, value.length + 2)}
      style={{
        left: `${(edit.x / GRAPH_W) * 100}%`,
        top: `${(edit.y / GRAPH_H) * 100}%`,
        transform: `translate(${shift}, -75%)`,
        fontSize: `${edit.size * 0.9}px`,
      }}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value);
        else if (e.key === 'Escape') {
          e.stopPropagation();
          finish(null);
        }
      }}
      onBlur={() => finish(value)}
    />
  );
}

function Legend({
  spec,
  hidden,
  onToggle,
  colors,
  renamed,
  onResetLabels,
  canRename,
}: {
  spec: GraphSpec;
  hidden: string[];
  onToggle: (k: string) => void;
  colors: StyleSettings['colors'];
  renamed: number;
  onResetLabels?: () => void;
  canRename: boolean;
}) {
  const items: { key: string; label: string; swatch: React.CSSProperties }[] = [];
  const seen = new Set<string>();
  for (const c of spec.curves) {
    const key = curveKey(c);
    if (seen.has(key)) continue;
    const label = c.label ?? spec.curves.find((o) => curveKey(o) === key && o.label)?.label;
    if (!label) continue;
    seen.add(key);
    items.push({
      key,
      label,
      swatch: {
        borderTop: `3px ${c.dashed ? 'dashed' : 'solid'} ${colors[c.color]}`,
        opacity: c.faded ? 0.5 : 1,
      },
    });
  }
  for (const a of spec.areas) {
    if (a.points.length < 3) continue;
    items.push({
      key: `a:${a.id}`,
      label: a.label,
      swatch: { background: colors[a.color], opacity: 0.6, height: 10 },
    });
  }
  if (spec.points.length || spec.texts?.length)
    items.push({
      key: 'p:*',
      label: 'Points & notes',
      swatch: {
        background: colors.point,
        borderRadius: '50%',
        width: 8,
        height: 8,
      },
    });
  if (!items.length) return null;
  return (
    <div className="legend" aria-label="Show or hide elements">
      {items.map((it) => {
        const off = hidden.includes(it.key);
        return (
          <button
            key={it.key}
            className={`chip${off ? ' off' : ''}`}
            onClick={() => onToggle(it.key)}
            title={off ? 'Show' : 'Hide'}
            aria-pressed={!off}
          >
            <span className="swatch" style={it.swatch} />
            <HtmlRich text={it.label} />
          </button>
        );
      })}
      {renamed > 0 && onResetLabels ? (
        <button className="chip reset" onClick={onResetLabels} title="Restore the default labels of this graph">
          ↺ Default labels ({renamed})
        </button>
      ) : (
        canRename && <span className="legend-hint">Tip: click a label in the graph to rename it</span>
      )}
    </div>
  );
}

function ticks(max: number, step: number): number[] {
  const out: number[] = [];
  for (let t = 0; t <= max + step * 1e-6; t += step) out.push(Number(t.toFixed(10)));
  return out;
}

function projectOnSegment(p: Pt, a: Pt, b: Pt, sx: (x: number) => number, sy: (y: number) => number): Pt {
  // Project in pixel space so snapping feels uniform regardless of axis scales.
  const ax = sx(a[0]);
  const ay = sy(a[1]);
  const bx = sx(b[0]);
  const by = sy(b[1]);
  const px = sx(p[0]);
  const py = sy(p[1]);
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

interface Lbl {
  key: string;
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
  text: string;
  /** Renaming: the label's override key and its default text. */
  edit?: { key: string; base: string };
  color: string;
  opacity?: number;
  size: number;
  /** Direction the label may move to resolve overlaps. */
  dir: 'x' | 'y';
}

/** Greedy pairwise push-apart of overlapping label boxes (approximate text metrics). */
function layoutLabels(ls: Lbl[], yMin: number, yMax: number) {
  const box = (l: Lbl) => {
    const w = plain(l.text).length * l.size * 0.6 + 2;
    const x0 = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2;
    return { x0, x1: x0 + w, y0: l.y - l.size * 0.8, y1: l.y + l.size * 0.3 };
  };
  for (let it = 0; it < 40; it++) {
    let moved = false;
    for (let i = 0; i < ls.length; i++) {
      for (let j = i + 1; j < ls.length; j++) {
        const a = ls[i];
        const b = ls[j];
        const A = box(a);
        const B = box(b);
        const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
        const oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        if (a.dir === 'x' && b.dir === 'x') {
          const push = ox / 2 + 0.5;
          const [l, r] = a.x <= b.x ? [a, b] : [b, a];
          l.x -= push;
          r.x += push;
        } else if (a.dir === 'x' || b.dir === 'x') {
          const m = a.dir === 'y' ? a : b;
          const other = m === a ? b : a;
          m.y += m.y <= other.y ? -(oy + 1) : oy + 1;
        } else {
          const push = oy / 2 + 0.5;
          const [u, d] = a.y <= b.y ? [a, b] : [b, a];
          u.y -= push;
          d.y += push;
        }
      }
    }
    for (const l of ls) if (l.dir === 'y') l.y = Math.min(yMax, Math.max(yMin, l.y));
    if (!moved) break;
  }
}
