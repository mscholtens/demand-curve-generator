# Demand Curve Generator

An interactive web app for drawing microeconomics diagrams: supply and demand, shifts, taxes and subsidies, cost curves, market structures and externalities. Every diagram comes with the calculations behind it.

It runs entirely in your browser. There is no server, no account and no data upload. Your work is saved automatically in the browser's local storage.

![Market mode with a per-unit tax, incidence split and elasticity regions](docs/screenshot-market-tax.png)

> **On Windows and not a programmer?** Follow [WINDOWS.md](WINDOWS.md): install Node.js, download the ZIP and double-click `start-windows.bat`. No Git or command line needed.

## Requirements

- [Node.js](https://nodejs.org/) 20.19+ or 22.12+ (includes `npm`)

## Getting started

```bash
npm install      # once, installs dependencies
npm run dev      # starts the app at http://localhost:5173
```

Open <http://localhost:5173> in your browser.

### Other commands

| Command             | What it does                                                         |
| ------------------- | -------------------------------------------------------------------- |
| `npm run build`     | Type-checks and builds a static version into `dist/`                 |
| `npm run preview`   | Serves the built `dist/` folder locally (http://localhost:4173)      |
| `npm test`          | Runs the unit tests for the economics model and app state            |
| `npm run typecheck` | Type-checks without building                                         |

The `dist/` folder is a static site. You can host it on any web server. Browsers block module scripts on `file://` URLs, so use `npm run preview` or a web server rather than double-clicking `index.html`.

## Using the app

### Layout

- **Top bar**:
  - Mode tabs (Market, Costs & Firm, Market Structures, Externalities) and a sub-mode selector, where the mode has one.
  - **Single / Side by side** layout.
  - **⤓ PNG / SVG** export and **Style**.
  - **↶ / ↷**: undo and redo.
  - **Clear graph** (shown as *Clear* on narrower screens): empties the graph of the active pane so you can build it up yourself.
  - **Sample graph**: restores the example graph for the current mode.
  - **Reset all**: resets everything.
- **Graphs**: one pane, or two independent panes A and B side by side. Each pane has its own mode and settings, so you can compare scenarios, e.g. before and after a tax, or elastic and inelastic demand. Click a pane to make it active. The controls at the bottom edit the active pane. **Copy → B** duplicates a pane as a starting point.
- **Analysis**: every pane lists equations, intercepts, equilibria, elasticities, surplus values and the decision rules that apply.
- **Legend** (under each graph): click a curve or area to hide or show it. **Points & notes** toggles all labelled points. The legend is not exported.
- **Controls** (bottom): formula fields, sliders and number fields for every parameter, plus toggles for what to show.
- **View bar** (top edge of the controls):
  - **▾ Controls** collapses or expands the controls. Drag the handle on their top edge to give them more or less height, and double-click it to restore the default.
  - **▤ Analysis** shows or hides the analysis panel.
  - **Zoom − / % / +** changes the graph size. Click the percentage to return to 100%.
  - **Ctrl + mouse wheel** (⌘ + wheel on a Mac) over a graph zooms too, as does pinching on a trackpad. Plain scrolling still scrolls the page.
  - **⤢ Fit** (the default) shrinks the graphs so each graph and its legend fit in the visible area. It never goes below about 55%; below that the graph area scrolls.

  On a small laptop, collapse the controls while you look at a graph, and expand them when you need to change something. These view settings are saved, but aren't part of undo or *Reset all*, and they don't affect exports.

### Direct manipulation

- **Drag curves** on the graph. Demand and supply move in parallel, and so do shifted curves. Tax curves, price lines and constant MC move up or down. The number fields update as you drag.
- **Type exact values** in any number field. You can type values beyond a slider's range.
- **Type formulas** for any curve that has a formula field, then press Enter. Every mode has them. Linear demand and supply, for example:
  - `P = 100 − 2Q`
  - `Qd = 50 − 0.5P`
  - `2P = 200 − 4Q`
  - `P = 2(50 − Q)`
  - `Qs = −10 + P`
  - `P = 10 + Q`

  You can use P (or Pd, Ps), Q (or Qd, Qs, q), numbers, `+ − * /`, powers (`Q^2`, `Q²`, `q³`) and parentheses. A formula without `=` is read as `P = …`. If a formula can't be used, a message explains why, for example when demand doesn't slope downward.

  Other curves are typed with their name on the left:

  | Where | Examples |
  |---|---|
  | Monopoly demand or MR (constant, linear or quadratic) | `P = 100 − 2Q`, `P = 100 − 0.1Q²`, `MR = 80`, `MR = 100 − 4Q + 0.03Q²` |
  | Costs, in every mode with a firm | `TC = 100 + 30q − 4q² + 0.25q³`, `MC = 10 + 2q` (keeps FC), `MC = 20`, `VC = 5q + q²` |
  | Long-run average cost | `LRATC = 60 − 4q + 0.2q²` |
  | Externalities | `MEC = 10 + 0.5Q`, or the social curve `MSC = 30 + 1.5Q`, and `MEB` and `MSB` for a positive externality |

  The formula fields always show the current curve, so you can also read the equation off them.

### Modes

| Mode | What you can show |
| --- | --- |
| **Market** | Demand and supply, typed as formulas or set with sliders, in *P = a − bQ* or *Q = e − fP* form, with intercepts entered or calculated. **Up to 5 shifts** of demand or supply. Each shift is a parallel ΔQ move or its own formula, can be switched on and off, and the shifts apply in order with equilibria E₀ → E₁ → … → E₅. The analysis lists ΔQ, ΔP and the arc elasticity between stages. Point and arc elasticity, elastic and inelastic regions, and a probe point with a total-revenue box. Per-unit **tax or subsidy**: buyer and seller prices, consumer and producer incidence (amounts and shares), tax revenue or subsidy cost. **Welfare**: consumer surplus, producer surplus and deadweight loss. |
| **Costs & Firm**, short run | AFC, AVC, ATC and MC from *TC = FC + aq − bq² + cq³*. A price-taker's profit maximization (P = MR = MC) with a profit or loss rectangle. The shutdown point (min AVC) and break-even point (min ATC). An optional total cost and revenue graph alongside. Quick buttons set a price for the profit, loss, break-even and shutdown cases. **Up to 5 shifts**, each a change in fixed cost (moves ATC and AFC), in variable cost per unit (moves MC, AVC and ATC) and/or in price. Original curves stay faded (MC₀, MC₁, …), and a comparison table shows q\*, profit and the shutdown and break-even prices for each scenario. |
| **Costs & Firm**, long run | The LRATC envelope of several SRATC curves, LRMC, minimum efficient scale, and economies and diseconomies of scale. Entry or exit depending on the price. Shifts in variable cost and price apply here too. |
| **Market Structures**: perfect competition | Market (left) and representative firm (right) side by side, with **up to 5 shocks**: demand (ΔQ), supply (ΔQ) or cost (ΔVC per unit), in any order. **Short run**: the number of firms is fixed; each shock gives a new equilibrium (E₀, E₁, …), and the firm graph shows the price lines, the cost curves after a cost shock and the profit or loss. **Long run** (constant-cost industry): **A** is the long-run equilibrium at P = min ATC. After each shock, **B** is the short-run equilibrium (profit or loss) and **C** the new long-run equilibrium after entry or exit. A demand increase gives profits and entry; a supply increase gives losses and exit back to A; a cost increase moves MC, ATC and market supply up, gives losses, and exit until the price equals the new min ATC (LRS moves up). **Start at LRE / SRE** chooses whether the path starts at A or at a short-run equilibrium that first adjusts to A, and the **entry/exit** checkbox per shock lets the path stop at B, so both SRE → LRE → SRE and LRE → SRE → LRE can be shown. The long-run supply curve LRS is drawn, and the number of firms is given at every step. Supply and cost-shock curves can be dragged too. |
| **Market Structures**: monopoly | Demand and MR, either one typed as a formula (constant, linear or quadratic), with the other derived. **Marginal cost is constant, linear or quadratic** (*MC = m₀*, *m₀ + m₁Q* or *m₀ + m₁Q + m₂Q²*). Pick the shape and set it with sliders, or type it (`MC = 10 + 2Q`, `TC = 50 + 10Q + Q²`). There's an optional fixed cost for ATC and profit, and MC can be dragged up and down. MR = MC output, monopoly price, profit, Lerner index, and a comparison with the competitive outcome (consumer surplus, producer surplus, DWL). Constant MR (horizontal demand) shows the price-taker case. |
| **Market Structures**: oligopoly | **Cartel** (default), with two graphs side by side:<br>• **Industry:** market demand, cartel MR and ΣMC (the firms' summed MC). MR = ΣMC sets Q\*_fix and p\*_fix. CS, PS and DWL are compared with the competitive outcome.<br>• **Individual firm:** MC and ATC, the quota q\*_fix at p\*_fix, and the profit at the quota. A cheater treats p\*_fix as MR and produces at p\*_fix = MC (q_cheat). The extra profit is shaded as the **incentive to cheat**.<br>The **kinked demand curve** (non-collusive oligopoly) is still available as a second model. |
| **Externalities** | Negative (MSC = MPC + external cost) or positive (MSB = MPB + external benefit). Market and social optimum, over- or underproduction, DWL, the external cost or benefit area, and the Pigouvian tax or subsidy. |

### Drawing options (🎨 Style)

- Line width, font size and font, and area opacity.
- Show or hide the title, grid, axis numbers, guide lines with axis tags, point labels, curve labels and the legend.
- **Illustrative graphs without numbers:** switch off *Axis numbers and tick marks*, and usually also *Grid*. The axes then show only 0 at the origin, while labels such as E, P\* and Q\* stay. The setting applies to all graphs and to exports. The analysis panel keeps its numbers.
- Area labels: name, name = value, or none.
- A custom color for every curve type, area type, the axes, the grid and the background. There is a black-and-white preset for printing and a reset to defaults.

### Renaming labels

Click a label in the graph to rename it. This works for curve labels (D, S, MC, D₁…), equilibrium and other point labels (E, E₁, Cartel…), and the axis tags at the guide lines (P\*, Q\*, p\*_fix…).

- **Enter** or clicking elsewhere saves the new label, and **Esc** cancels.
- An empty field restores the default label.
- Type `_` for a subscript: `D_1` gives D₁, and `Q_{new}` gives Q with the subscript "new".
- **↺ Default labels** in the legend restores all labels of that graph.
- **Sample graph** and **Clear graph** also restore the default labels.

Renamed labels are saved, can be undone, and appear in exports and in the legend. The analysis panel keeps the default names.

### Area markings

Use **＋ Mark an area** in the control bar to shade any region of a graph:

1. Click the corners on a graph. Clicks snap to labelled points, the feet of their guide lines on the axes, and the curves.
2. Finish by clicking the first corner again, pressing **Enter** or clicking **Finish**. Press **Esc** to cancel.
3. Rename or recolor the area later in the list, or delete it. Areas are labelled A, B, C… by default, as in textbook exercises.

### Export

- **⤓ PNG** in the top bar saves all visible graphs side by side in one PNG file at 2× resolution.
- **SVG** next to it saves the same as a vector image. SVG stays sharp at any size, which suits slides, print and further editing in Inkscape or Illustrator.
- Hover over a graph and click **⤓ PNG** or **⤓ SVG** to save just that graph.

The export matches what you see, including your colors and area markings. Interactive helpers, such as drag targets and the area tool overlay, are left out.

## Saving and resetting

The app saves everything automatically to your browser's `localStorage`: both panes, styles, legend toggles and area markings.

- **Clear graph** empties the current graph:
  - In **Market**, it removes the curves, shifts and tax, so you can type new formulas.
  - In **Costs & Firm**, it switches off all curves and removes the shifts. Switch curves back on under *Curves*.
  - In the other modes, it hides everything. Click legend entries to bring items back.
- **Sample graph** restores the example for the current mode.
- **Reset all** resets the whole app. Clearing your browser's site data does the same.

### Undo and redo

- **↶** (Ctrl+Z, or ⌘Z on a Mac) undoes the last change: slider and formula changes, curve drags, shifts, legend toggles, area markings, style changes, and also **Clear graph**, **Sample graph** and **Reset all**.
- **↷** (Ctrl+Shift+Z or Ctrl+Y) redoes it.
- One slider movement or one curve drag counts as a single step.
- While the cursor is in a text or number field, Ctrl+Z undoes your typing in that field instead.
- The last 100 steps are kept. Undo history is cleared when you reload the page; the graphs themselves are saved.

## Project documents

- [EXECUTIVE_SUMMARY.md](EXECUTIVE_SUMMARY.md): what the app is for and what it covers, in plain language.
- [ARCHITECTURE.md](ARCHITECTURE.md): code structure, conventions and design decisions, for developers and coding agents.

## License

[MIT](LICENSE) © 2026 Marijn Scholtens
