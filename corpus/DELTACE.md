# DeltaCE — what to borrow

[`bupfff/DeltaCE`](https://github.com/bupfff/DeltaCE) (GPL-3.0, commit
`0b719d8`, release 2.3.2) is a fork of FlowCE: algebra and Calc 1–3, units,
statistics, probability and a "Δ" card.  This is what a read of it changes for
the paper.

## The step engine: FlowCE stays the base

| | FlowCE (master) | DeltaCE |
|---|---|---|
| `src/steps.cc` | 7,122 lines | 4,146 lines |
| rule names | 423 | 231 |
| algebra steps (equations, systems, inequalities, absolute values, divisions, implicit diff) | yes | yes |
| vectors/series packs and 194 newer rules | yes | no |
| `analyze.cc` | 26,262 bytes | 25,710 bytes |

DeltaCE's README credits its algebra steps; FlowCE's master already carries
them (and credits DeltaCE in turn).  DeltaCE's engine is the older subset: the
newer FlowCE has the vectors/series packs and 194 rules DeltaCE does not.
**No reason to switch the plugin's base.**

## The one thing to take: the `implicitdiff` order

The step engine takes

```
implicitdiff(eq, independent, dependent)
```

while Giac's own `implicitdiff` takes `(eq, dependent, independent)`.  Called
the engine's way, `implicitdiff(x^2+y^2=25,x,y)` gives `dy/dx = -x/y` with the
labels right; called Giac's way it gives the reciprocal, consistently labelled
`dx/dy`.  DeltaCE's README uses the engine's order, which is what made the
difference visible.  `corpus/guide2.txt` and the plugin's
`GiacTest.testImplicitDiff` now use it; the earlier note that called this a
wrong chain is corrected in `RESULTS.md`.

## The idea to keep: the Δ card

`src/delta.cc` (1,218 lines) is "what is this?": pressing `prgm` after an
answer names the input by its shape (a number, a function, an equation, an
inequality, a curve, data, a matrix, a system) and lists the facts a textbook
would ask, then the next moves (derivative, integral, graph, analysis...).
Every value comes from giac; the words are fixed, and a function is called a
sinusoid only when it is `A sin(Bx + C) + D` exactly.  Its lines are
`analyze_of`'s sections and rows.

For the calculation paper this is a **result card** in the sidebar: what the
selection is, its facts (domain, intercepts, symmetry, asymptotes for a
function; vertex, axis, roots for a parabola; ...), and the next actions.  It
is not a step-engine feature and it is not in FlowCE; it is the one UI idea
worth porting.

`FactsForm` is the first version: the region's kind, source, result and
quantity, and -- with the plugin's `Giac.Analyze`, FlowCE's `analyze.cc` --
the domain, intercepts, symmetry, asymptotes and holes, monotonicity,
extrema, concavity and inflection points.

## Units

`STEPS=1 UNITS=1` fits on the calculator (DeltaCE 2.3), but `steps.cc` has no
unit handling: the units menu, the word problems with units and the answers
written with units are app-level.  Confirms the plan: units are normalized
around the engine, not inside it.

## Tests

DeltaCE's `tests/host` holds editor, input and UI tests, not step goldens; its
README claims 1,698 problems checked but the checker is not in the repository.
FlowCE's `tests/host/factor` (goldens plus `factorcheck.py`, every displayed
step re-evaluated) remains the model.

## Summary

- Keep FlowCE's engine; do not switch to DeltaCE's subset.
- Take the `implicitdiff` argument order (done) and the Δ card as the paper's
  result card.
- `analyze.cc` is already in FlowCE; use it for a function's facts.
- Units stay outside the engine.
