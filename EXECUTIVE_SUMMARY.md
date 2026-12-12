# Executive summary: Demand Curve Generator

## What it is

Demand Curve Generator is a browser app for **drawing, adjusting and explaining microeconomics diagrams**. You can type a curve as a formula (e.g. `Qd = 50 − 0.5P`), drag it, or set exact numbers. The graph, the shaded welfare areas and the calculations update straight away.

It is meant for preparing lecture slides, exam questions and answer keys, homework explanations and self-study. Each diagram comes with the numbers behind it.

## Why it is useful

Drawing these diagrams by hand or in general-purpose software is slow and error-prone. Curves have to intersect at the right point, areas have to match the equations, and every change means redrawing. Here the diagrams are **calculated, not sketched**. When you change a slope, intercept, tax or cost parameter, the intersections, prices, surplus areas, elasticities and decision rules are recomputed and stay consistent.

## What it covers

| Topic | Examples of what it shows |
| --- | --- |
| **Supply & demand** | Curves typed as formulas, equations and intercepts, equilibrium, and up to five successive shifts with each new equilibrium. |
| **Elasticity** | Point and arc elasticity, elastic and inelastic parts of the demand curve, and the total-revenue test. |
| **Taxes & subsidies** | The price buyers pay and the price sellers receive, who bears the tax (incidence), tax revenue or subsidy cost, and deadweight loss. |
| **Welfare ("benevolent dictator")** | Consumer surplus, producer surplus, total surplus and deadweight loss. |
| **Firm costs** | Fixed, variable, average and marginal cost, profit maximization, and shutdown and break-even prices. Up to five cost or price shifts are compared side by side. |
| **Short run vs. long run** | Long-run average cost as the envelope of short-run plants, economies of scale, and entry and exit. |
| **Market structures** | Perfect competition (market on the left, representative firm on the right), including the adjustment from short-run to long-run equilibrium after demand, supply or cost shocks: short-run profit or loss, then entry or exit until the price equals minimum average cost. Paths can start or end in the short run (SRE → LRE → SRE or LRE → SRE → LRE). Monopoly against the competitive benchmark, with constant, linear or quadratic MR and MC typed as formulas. Oligopoly as a **cartel**: industry and firm side by side, with the fixed price and quota, CS, PS and DWL, and the incentive to cheat. The kinked demand curve is available as an alternative. |
| **Externalities** | Private and social benefit and cost, the socially optimal quantity, deadweight loss, and corrective (Pigouvian) taxes and subsidies. |

Supporting features:
- A **clear graph** button to start from an empty diagram, and a **sample graph** button to restore the example.
- A legend under every graph for showing or hiding each curve and area.
- Curve labels, equilibrium labels and axis tags can be renamed by clicking them, e.g. D_old and D_new, or E_A and E_B.
- Two independent graphs side by side for before/after comparisons.
- Zoom, fit-to-window, and collapsible control and analysis panels, so it also works on small laptop screens.
- Custom colors and line styles, with a black-and-white preset for printing.
- Shaded area markings (A, B, C…) for exam-style questions.
- One-click export to high-resolution PNG or to SVG (vector graphics for slides and print).
- Undo and redo for every change, including clearing or resetting a graph.

## How it runs

- **Fully local.** It runs in the browser after a one-time `npm install`. No server, accounts or internet connection are needed while it is in use, and no data leaves the computer.
- **Saves automatically.** The work in progress persists between sessions in the browser's storage.
- **Low maintenance.** It is a small TypeScript/React code base. The economics is in a separate module with unit tests that check results against textbook values: tax incidence, MR = MC, shutdown point, social optimum, and more.

## Known limits

- **Straight-line curves.** Demand and supply are linear, which is standard for introductory courses. Cost curves use a cubic total-cost function so they have the usual U-shape. Perfectly elastic or inelastic (horizontal or vertical) demand and supply aren't supported yet. Very flat or very steep slopes come close.
- **Two oligopoly models.** The cartel and the kinked demand curve are included. Cournot, Bertrand and game-theory payoff matrices are not.
- **Polynomial formulas.** Supply and demand in the market modes are straight lines. Monopoly demand and MR can be quadratic, and cost functions can go up to q³. Formulas such as `P = 100/Q` are rejected with an explanation.

## Possible next steps

- Price ceilings and floors, and import tariffs and quotas.
- Perfectly elastic and inelastic curves.
- Price discrimination for monopoly, and Cournot or game-theory payoff matrices for oligopoly. A payoff matrix would pair naturally with the cartel's cheating incentive.
- Saving and loading named scenarios as files, so they can be shared with colleagues or students.
