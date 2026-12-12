# Architecture & handoff notes

This document is for developers and coding agents who continue work on this project. It covers the folder layout, the data flow, the conventions used, how to extend the app, and the design decisions made so far with their reasons. Read it before changing code.

## Summary

- **Stack**: TypeScript, React 19, Vite. Graphs are rendered as SVG. Tests use Vitest. There is no backend and no runtime dependencies besides React.
- **Commands**:

  | Command | Use |
  | --- | --- |
  | `npm run dev` | Dev server on http://localhost:5173 |
  | `npm test` | Unit tests |
  | `npm run typecheck` | Type-check only |
  | `npm run build` | Type-check plus static build into `dist/` |

- **Rule of thumb**: economics lives in `src/model/` as pure functions with tests. Modes in `src/modes/` turn state into a declarative `GraphSpec`. `src/render/GraphView.tsx` draws any `GraphSpec`. React UI chrome lives in `src/ui/`.

## Folder layout

```
src/
  model/                  Pure TS economics. No React, no DOM. Unit-tested.
    math.ts               Root finding, golden-section min, Simpson integration, nice ticks, fmt(), polygons
    linear.ts             Linear demand/supply, intersections, shifts, Q-form conversions, equation strings
    market.ts             Tax/subsidy outcome, incidence, CS/PS/DWL polygons, elasticity
    cost.ts               Cubic short-run costs, shutdown/break-even, price-taker supply; long-run LRATC/SRATC
    monopoly.ts           MR, MR = MC, competitive benchmark, DWL (numeric integral), polygons
    kinked.ts             Kinked demand oligopoly: MR gap, regime (kink/raise/cut)
    cartel.ts             Cartel oligopoly: MR = ΣMC, quota, p*_fix, cheating output and gain, CS/PS/DWL
    parse.ts              Formula parser ("Qd = 50 − 0.5P" → P = a − bQ), FormulaError messages
    externality.ts        MSB/MSC, social optimum, DWL, Pigouvian tax/subsidy
    model.test.ts         Textbook-value tests for the core model
    extras.test.ts        Parser, cartel, producer surplus with negative supply intercept
  render/
    types.ts              GraphSpec, CurveSpec, AreaSpec, PointSpec, TextSpec, DragSpec, ModeOutput, CustomArea
    GraphView.tsx         Generic SVG renderer and interactions (drag, area tool, snapping, label layout, legend)
    RichText.tsx          "P_b" / "Q_{tax}" subscript markup for SVG (tspan) and HTML (<sub>)
    labels.ts             Renamed-label overrides: label keys, applyLabels(), activeOverrideCount()
    labels.test.ts
    exportImage.ts        PNG (SVG → Image → canvas) and SVG (one combined document) download, one or many graphs side by side
  modes/
    common.ts             Line helpers, drag helpers, small formatters
    market.tsx            buildMarket() + MarketControls; marketStages() (shift chain), clearMarket()
    costs.tsx             buildCosts() (short/long run) + CostsControls; costScenarios() (shifts), clearCosts();
                          shared costCurves/profitArea/polyString
    structures.tsx        buildStructures() → perfect / monopoly / oligopoly (cartel | kinked) + StructuresControls
    externalities.tsx     buildExternalities() + ExternalitiesControls
    index.tsx             Mode registry: MODES, buildPane, ModeControls, subModeSelector, clearGraph
  state/
    types.ts              All persisted state types (AppState, PaneState, per-mode states)
    defaults.ts           Default scenarios (numbers chosen so key results are round)
    style.ts              ColorKey palette groups, StyleSettings, defaults
    reducer.ts            Single reducer, Action union, localStorage load/save with defensive merge
    reducer.test.ts
    history.ts            Undo/redo layer around the reducer (coalescing, gestures)
    view.ts               View preferences (controls/analysis open, zoom, controls height): own localStorage key, not in history
    history.test.ts
  ui/
    controls.tsx          Group, Param (slider + number), NumberInput, FormulaInput, Toggle, Segmented, Readout, AxesControls
    TopBar.tsx            Mode tabs, sub-mode selector, layout toggle, export, style, reset
    PaneView.tsx          One pane: graphs + AnalysisPanel; activation on pointer down
    AnalysisPanel.tsx     Renders AnalysisSection[] as cards
    AreaTool.tsx          "Area markings" control group + DrawingState
    StylePanel.tsx        Drawing options & color pickers
  App.tsx                 Layout and wiring (reducer, drawing state, keyboard, export-all)
  main.tsx, styles.css
```

## Data flow

```
History { past, present: AppState, future }   (state/history.ts; only `present` is persisted)
  └─ panes[i]: PaneState { mode, market, costs, structures, externalities, customAreas, hidden, labels }
        │
        ▼  buildPane(pane, i, dispatch)               (modes/index.tsx)
     build<Mode>(modeState, update) → ModeOutput { graphs: GraphSpec[], analysis: AnalysisSection[] }
        │                    │
        │                    └─ calls src/model/* for all numbers and polygons
        ▼
  PaneView → GraphView(spec, style, customAreas, drawing, hidden)   +   AnalysisPanel(analysis)
```

- **Unidirectional.** Builders are pure functions of mode state. They return data, not JSX. Only the `*Controls` components are React.
- **Updater.** Builders and controls get `update: Updater<S> = (fn: (s: S) => S) => void`, which is bound to a pane and mode (`makeUpdater`). It dispatches `{ type: 'update', pane, mode, fn }`. Nested sub-states such as `structures.monopoly` are reached by wrapping the updater (see `buildStructures`).
- **Dragging.** A `CurveSpec` may have a `drag: DragSpec`. On pointer-down, GraphView calls `drag.begin()`, which captures a snapshot of the current state and returns `(dx, dy) => void`. GraphView then calls that function with the pointer offset since the drag started, in **data units**. Updates are therefore always computed from the snapshot, so they don't accumulate errors. Helpers: `dragDemand`, `dragSupply`, `dragVertical` in `modes/common.ts`.
- **Legend and visibility.** GraphView filters the spec with `pane.hidden[graphId]`, a list of legend keys: `c:<curve.group ?? curve.id>`, `a:<area.id>`, and `p:*` for all points and texts. The legend (HTML under the SVG, never exported) toggles keys with `toggleHidden`. This is purely visual: the model still computes everything. Give a curve a `group` when several segments should toggle together, as the kinked MR does.
- **Renamed labels.**
  - Stored in `pane.labels[graphId]` as `{ key: text }`, where the key is `curve:<curve id>`, `point:<point id>`, `xtag:<point id>` or `ytag:<point id>` (`render/labels.ts`).
  - GraphView runs `applyLabels()` on the spec first, so rendering, the legend and exports all use the new names.
  - Clicking a label opens `LabelEditor`, an HTML input placed over the SVG in `.graph-canvas`, which is never exported. It dispatches `setLabel`, where text `null` restores the default. The legend's "Default labels" chip dispatches `resetLabels`.
  - Overrides are keyed by id, so **curve and point ids must stay stable** for the same element. An override whose id disappears (e.g. a removed shift) is ignored and not counted.
  - Builders and the analysis panel never see the overrides.
- **Clear and sample graph.** `clearGraph()` in `modes/index.tsx` removes the legend toggles, renamed labels and area markings of the visible graphs (`clearGraphs` action), then:
  - **Market:** `clearMarket` switches off `curvesOn.demand` and `curvesOn.supply` and removes shifts and the tax. Typing a formula or touching a slider switches a curve back on.
  - **Costs:** `clearCosts` sets every `show` flag to false and removes the shifts.
  - **Other modes:** every legend key is hidden.

  "Sample graph" is `resetMode` with `graphIds`, which restores the defaults and clears toggles and markings for those graphs.
- **Undo/redo.** `App` runs `useReducer(historyReducer)`. Components still receive a plain `Dispatch<Action>`: App wraps every action as `{type:'do', action, at}`, so no other code knows about history.
  - Each change pushes the previous `present` onto `past` (at most 100) and clears `future`.
  - `setActive` changes state without an undo step. Discrete actions that change nothing (deep-equal result) make no step either.
  - **Coalescing:** consecutive actions with the same key within 800 ms merge into one step. Keys: `update:<pane>:<mode>` (sliders, number typing), `style`, and `area:<…>`. All other actions are never merged.
  - **Gestures:** GraphView calls `onGesture(true/false)` around a curve drag, and everything in between is one step regardless of pauses. Use the same mechanism for any new continuous interaction.
  - Keyboard shortcuts are ignored while a text-like input has focus, so the browser's own text undo works there.
  - History is in memory only. Reload starts with an empty history.
- **View (zoom and panels).**
  - `useViewPrefs()` (`state/view.ts`) is separate from AppState on purpose: it describes the screen, not the diagram, so it isn't undoable, isn't reset by *Reset all*, and never affects exports.
  - App sets the CSS variable `--graph-w` on `main`. `.graph` uses it as `max-width` and caps its flex basis at 420px.
  - A numeric zoom gives `--graph-w = base × zoom`, where the base is 820px in single layout and 760px in double layout.
  - Fit measures the first `.graph-canvas` (its top offset in `main` plus the legend height) on `ResizeObserver` and on changes. It uses the largest width at which canvas and legend fit, limited to the range `FIT_MIN_WIDTH`…base. Updates smaller than 4px are ignored to avoid layout feedback loops.
  - **Wheel zoom:** App adds a non-passive native `wheel` listener on `main`, because React's `onWheel` is passive and can't `preventDefault`.
    - Only Ctrl/⌘ + wheel over a `.graph` zooms. Trackpad pinches arrive as Ctrl + wheel. Plain wheel events are left alone, so scrolling keeps working.
    - `wheelZoom()` (in `state/view.ts`) is smooth rather than stepped: about ±14% per 100px of `deltaY`, with line- and page-mode deltas converted. It is clamped to the `ZOOM_STEPS` range.
    - Zooming with the wheel switches from Fit to a fixed zoom.
  - `ViewBar` and `ControlsGrip` are in `ui/ViewBar.tsx`. The grip sets `controlsHeight`, the max-height of `.controlbar-body`.
- **Persistence.** `saveState` runs on every state change. `loadState` runs `mergeDefaults(defaults, saved)`, which keeps only known keys of the right type. Adding new state fields is therefore backwards compatible without migrations. If you rename or retype a field, bump the storage key in `state/reducer.ts` (`demand-curve-generator/v1`) or write a migration.

## Conventions

### Economic conventions

- **Price as a function of quantity everywhere.**
  - Demand: `P = a − bQ` (`Demand { a, b }`).
  - Supply: `P = c + dQ` (`Supply { c, d }`), with `c ≥ 0` enforced in the UI.
  - The quantity form (`Qd = e − fP`, `Qs = g + hP`) is only an input and display option (`EquationForm`).
- **Shifts** are horizontal, in quantity units: `shiftDemand(D, dq)`, where `dq > 0` means an increase (rightward). The original curve stays in state and the shift amount is stored separately. That is what allows D₀ and D₁ to be drawn together. "Apply shifts" folds the shift into the base curve.
- **Formulas** are parsed by `model/parse.ts`. The parser is a small recursive-descent parser for linear expressions in P and Q (implicit multiplication, parentheses, Unicode minus). It solves for `P = intercept + slope·Q`. `parseDemand` requires a negative slope and a positive intercept. `parseSupply` requires a positive slope and allows a negative price intercept: `producerSurplus()` then counts only the area above P = 0.
- **Market shifts** (`MarketState.shifts`, at most `MAX_SHIFTS` = 5):
  - Each shift is either `parallel` (ΔQ applied to the base curve, so it follows when the base changes) or `formula` (an independent line `P = p0 + slope·Q`).
  - Names are numbered per curve type in list order (D₁, S₁, D₂…), so they stay stable when shifts are toggled.
  - `marketStages()` applies the active shifts in order, giving equilibria E₀ → E₁ → … The tax, surplus and elasticity use the final stage.
- **Cost shifts** (`CostsState.shifts`, at most 5):
  - Each shift is a scenario relative to the base: `dFC` (moves AFC and ATC), `dVC` (added to `a`, which moves MC, AVC and ATC, and in the long run LRATC and LRMC) and `dP`.
  - The last active shift is the current scenario, and profit maximization and key points are computed for it.
  - `scenarioCurves()` draws a curve version only for scenarios that change that curve (deduplicated). The current version is solid and the others are faded, labelled MC₀, MC₁ and so on.
- **Cartel**:
  - With `n` identical firms, `ΣMC(Q) = MC_firm(Q/n)`.
  - MR = ΣMC gives Q\*_fix. The price p\*_fix comes from demand, and the quota is q\*_fix = Q\*_fix/n.
  - A single cheater takes p\*_fix as its MR and produces `firmSupply(p*_fix)`. The incentive to cheat is ∫(p\*_fix − MC) from q\*_fix to q_cheat, which equals profit when cheating minus profit at the quota.
- **Taxes** are modelled on sellers: supply moves up by `t`. **Subsidies** move supply down by `s`. Incidence is independent of who is legally taxed. For linear curves, the buyers' share is `b/(b+d)`.
- **Short-run costs**: `TC = FC + a·q − b·q² + c·q³` (`CostParams { fc, a, b, c }`).
  - Valid U-shapes need `c > 0` and `a > b²/(3c)`. `isValidCubic()` checks this and the UI warns when it fails.
  - Constant MC is the same shape with `b = c = 0`. Monopoly uses this for its "Constant MC" option.
- **Long-run costs**: `LRATC = A − Bq + Cq²`. The SRATC curves are `LRATC(q) + λ(q − q_k)²/q`. They are tangent at `q_k`, never below LRATC, and go to ∞ as q → 0. This is an exact envelope by construction, so there is no numeric envelope fitting.
- **Kinked demand**:
  - The kink is at `(Q*, P*)`. The upper segment has slope `bUpper` (elastic) and the lower segment has slope `bLower` (inelastic).
  - MR has a gap between `P* − bLower·Q*` and `P* − bUpper·Q*`.
  - MC = cubic MC + `mcShift`.
- **Externalities**: the per-unit external effect is `e0 + e1·Q`.
  - Negative: `MSC = MPC + e(Q)`.
  - Positive: `MSB = MPB + e(Q)`.
  - The Pigouvian tax or subsidy equals `e(Q*)`.
- **Perfect competition units**: market quantity is in thousands and firm quantity is in units. "Implied number of firms" is `Q × 1000 / q`.

### Rendering conventions

- **Data coordinates only** in specs. GraphView maps them to a fixed `640×480` viewBox with margins `M`. Lines can extend beyond the axes because everything is clipped to the plot area. Straight lines use two points (`line()` extends to 1.5 × xMax). Curves use `sample()`.
- **Inline SVG attributes, no CSS classes** inside graphs. This is required so that PNG export (SVG serialized to an `<img>`) looks the same as the screen. Interactive-only elements carry `data-export="exclude"` and are removed on export.
- **Labels** use the `X_sub` / `X_{sub}` markup (see `RichText.tsx`). Curve labels, point labels and axis tags go through `layoutLabels()`, a greedy pairwise push-apart. Vertical labels move vertically and x-axis tags move horizontally. Text width is estimated from character count, not measured.
- **Colors** are referenced by `ColorKey` (`state/style.ts`), never by hex, so users can recolor everything. To add a key, add it to `COLOR_GROUPS` (this gives a label in the Style panel) and to `DEFAULT_COLORS`.
- **Analysis rows**: a label that starts with two spaces is shown indented. `emphasis: true` makes the value bold.

### Code conventions

- TypeScript is strict, with `noUnusedLocals` and `noUnusedParameters`. Run `npm run typecheck`.
- Model functions return `null` or `NaN` for "no solution" (for example, curves that don't cross at Q > 0). They never throw. The UI shows `—` for non-finite numbers (`fmt`).
- Round values produced by dragging (`roundTo(…, 0.5)`), so state stays readable.

## How to extend

**Add a feature to an existing mode** (e.g. price ceilings in Market):

1. Add the model math to `src/model/market.ts`, with tests in `model.test.ts`.
2. Add state fields to `MarketState` (`state/types.ts`) and defaults (`state/defaults.ts`). Persistence picks them up automatically.
3. In `buildMarket`, push the extra `CurveSpec`, `AreaSpec`, `PointSpec` and analysis rows.
4. Add controls to `MarketControls`.

**Add a new mode:**

1. Add a `ModeId` and a state type in `state/types.ts`, and add it to `ModeStates`. Add defaults to `DEFAULT_MODES`.
2. Create `src/modes/<mode>.tsx` exporting `build<Mode>(state, update): ModeOutput` and `<Mode>Controls`.
3. Register it in `src/modes/index.tsx`: `MODES`, the `buildPane` switch, the `ModeControls` switch and `subModeSelector`. TypeScript's exhaustive switches will point out any place you missed.

**Add a new curve or area type:** add a `ColorKey`, then use it in a spec. No renderer change is needed. The curve or area automatically gets a legend entry.

**Make a new mode clearable:** by default, "Clear graph" hides everything through the legend. If the mode should instead start empty and be rebuilt from inputs (like Market), add a `clear<Mode>(state)` function and a case in `clearGraph()`.

**Add an export format (e.g. PDF):** reuse `prepareClone()` in `render/exportImage.ts`, which clones a graph SVG, strips `data-export="exclude"` and sets explicit size and namespace. `buildCombinedSvg()` already lays several graphs out side by side in one document. Use `downloadBlob()` for the download.

## Design decisions (log)

| # | Decision | Why |
| --- | --- | --- |
| 1 | **Front-end only, TypeScript + React + Vite.** No Django or Rails. | Every interaction (dragging, sliders) has to redraw instantly in the browser. A server would add nothing for a single-user local tool. If saving or sharing scenarios is needed later, a small API can be added next to the front end. |
| 2 | **SVG rendering**, not canvas or a charting library. | Crisp lines, easy polygons for surplus areas, per-element interaction, and simple PNG export. Charting libraries are built for data plots, not economics diagrams with labelled intersections and shaded regions. |
| 3 | **Linear demand and supply; cubic TC for costs.** Confirmed by the user. | Linear curves give exact closed-form equilibria, incidence and surplus, which is the intro-course standard. Cost curves must be U-shaped, and a cubic TC gives exact AVC, ATC and MC whose minima match textbook relations (MC crosses AVC and ATC at their minima). |
| 4 | **Oligopoly = kinked demand curve only.** Confirmed by the user. | It is the standard intro diagram. The code structure leaves room for Cournot and others as extra `structures.kind` values. |
| 5 | **Input by number fields and sliders, plus dragging on the graph.** Confirmed by the user. | Precision for exam questions, and intuition from direct manipulation. Both edit the same state, so they always agree. |
| 6 | **English UI, numeric axes, analysis panel.** Confirmed by the user. | Diagrams double as worked solutions. Axis numbers can be hidden in Style for stylized exam sketches. |
| 7 | **Declarative `GraphSpec` between modes and the renderer.** | One renderer handles drag, labels, export and area marking for every mode. Modes stay small and testable. |
| 8 | **Two independent panes** for side by side, instead of a fixed comparison view. | One mechanism covers every comparison: before/after a tax, short vs. long run, competition vs. monopoly. Perfect competition's firm and market pair is two graphs inside one pane. |
| 9 | **Shifts stored as ΔQ next to the original curve.** | Both the original (faded) and the shifted curve can be drawn, and arc elasticity between E₀ and E₁ is available. |
| 10 | **Taxes modelled on sellers.** | Incidence doesn't depend on who is legally taxed. Modelling one side keeps the code and the diagram simple. |
| 11 | **Long-run SRATC family built analytically**, as `LRATC + λ(q − q_k)²/q`. | Guarantees a correct envelope and tangency without numeric fitting. |
| 12 | **Monopoly DWL by numeric integration** of D − MC. | It works for both constant and U-shaped MC with the same code. It is tested against the exact constant-MC triangle. |
| 13 | **One reducer for the whole app, persisted to localStorage, defensive merge on load.** | Simple, inspectable state. Old or corrupted saves can't crash the app, and new fields need no migration. |
| 14 | **Inline SVG attributes, no CSS classes**, inside graphs. | PNG export serializes the SVG into an image, where external CSS doesn't apply. |
| 15 | **MIT license.** | Permissive, and suitable for educational reuse. |
| 16 | **Formula entry as a parser over the same linear model.** Requested by the user. | Typed formulas and sliders edit the same `Demand`/`Supply` parameters, so the two can't drift apart. The formula field shows the current equation whenever it isn't being edited. |
| 17 | **Up to 5 shifts, applied in order as stages.** Requested by the user. | This matches how exercises chain events ("demand rises, then supply falls"). Each stage has its own equilibrium, ΔQ and ΔP, and arc elasticity. A shift can be parallel (it follows the base) or a free formula (it can change slope). |
| 18 | **Cost shifts are scenarios relative to the base**, not cumulative. | Each shift reads as one comparative-statics question (a higher FC, a higher input price, a lower price). Order doesn't matter, and the comparison table lines them up. |
| 19 | **Generic legend toggles (visual only)**, plus semantic on/off for Market's base curves. | One mechanism makes every curve and area in every mode toggleable. Market additionally needs "no curve at all" so that Clear graph can start from a blank diagram that is then filled with formulas. |
| 20 | **Oligopoly defaults to the cartel model; the kinked demand curve stays as an option.** Cartel suggested by the user. | The cartel diagram (industry next to firm, quota, incentive to cheat, CS/PS/DWL) is the standard way to show collusion. The kinked demand curve shows a different, non-collusive case. It is kept as a second option and can be removed in `structures.tsx` if it isn't wanted. |
| 21 | **Undo/redo as a history layer around the reducer**, in memory only, with steps merged by key and time window and by drag gesture. | The reducer and all components stay unchanged. Merging keeps one slider movement or drag from filling the history with hundreds of steps. Persisting history would mostly grow localStorage for little benefit. |
| 22 | **SVG export as one combined document with nested `<svg>` elements.** | Graph SVGs already use inline attributes only, so the export is the on-screen drawing itself: no rasterization and nothing to restyle. Nested `<svg>` elements keep each graph's viewBox and clip-path ids (unique per pane and graph). |
| 23 | **Label renaming as a per-graph override layer, edited by clicking the label in the graph.** | Builders keep generating sensible default names, including shift numbering. The user's names sit on top and survive parameter changes. Clicking the label itself is the most direct way to say which label you mean, compared with a separate list of ids. |
| 24 | **Zoom with fit-to-window as the default, and collapsible and resizable panels; view preferences kept outside AppState.** | Small laptop screens couldn't show a whole graph. Fit adapts automatically, and manual zoom covers the rest. Fit has a minimum width because a graph below about 450px is unreadable, and scrolling is better than that. Keeping view preferences out of AppState keeps undo, Reset all and exports about the diagram only. |

## Testing

- `src/model/model.test.ts` holds hand-checked textbook values:
  - Equilibrium (30, 40).
  - A tax of 15 gives Q = 25, Pb = 50, Ps = 35 and buyers' share 2/3.
  - Min AVC = 14 at q = 8, and min ATC = 25 at q = 10.
  - Constant-MC monopoly gives Qm = 8, Pm = 60 and DWL = 160.
  - Kinked-demand gap is 20–50.
  - Externality DWL is 37.5.

  If you change a default or a formula, keep these tests meaningful.
- `src/model/extras.test.ts` covers the formula parser (accepted forms and error cases), the cartel (MR = ΣMC, the cheating incentive, and less output than under competition) and producer surplus with a negative supply intercept.
- `src/state/history.test.ts` covers undo and redo, merging by time window and by gesture, the history cap, and undoing Reset all.
- `src/state/reducer.test.ts` covers the merge-on-load behaviour, the core reducer actions, and legend toggles together with clearing.
- The UI has no automated browser tests. For manual verification, run `npm run dev` and go through every mode and sub-mode:
  - Clear the market graph and type formulas.
  - Add five shifts.
  - Toggle legend entries.
  - Add cost shifts.
  - Check the cartel.
  - Drag a curve, add an area marking, export a PNG, and reload to confirm persistence.

## Known limitations and ideas

- No perfectly elastic or inelastic (horizontal or vertical) curves, because slopes must be > 0. Supporting them needs a `Demand`/`Supply` variant and special cases in `intersect` and the surplus polygons.
- Supply curves may start below P = 0 (from formulas), but dragging keeps a non-negative intercept non-negative.
- Legend toggles are visual only. Hiding a curve doesn't remove its equilibrium point or areas; use *Points & notes* or the area entries for those.
- `layoutLabels` estimates text width from character count. Area labels (at polygon centroids) are not part of the overlap layout.
- Possible next features: price ceilings and floors, tariffs and quotas, price discrimination, Cournot and game theory, and save/load of scenario files.
