# Step-by-step solutions — stage 1

`corpus/` is the measured coverage behind the giac library: it runs a corpus
of expressions through FlowCE's step engine (the host build, not the plugin)
and records what the engine answers, so the library and its consumers can be
built against real output.

It is not part of `tests/run.sh`: it needs the external host binary.  `GiacFlow.Verify` in the library ports the same checks (start, end, claim and
numeric line); the Bintana application calls it from its dialog after
`lib/mathpaper/StepSource.js` has translated the paper's source.

## The engine it runs

The library's engine is now giac-flow (FlowCE's step engine ported to the
desktop Giac).  Its `build/giac-steps -S -e EXPR` prints the same format as
FlowCE's `hostgiac -S`, so the runner takes either: `STEPS_BIN=/path/to/giac-flow/build/giac-steps`.
On the 195 problems of the corpus the two agree except for spacing, `√`
against `sqrt` and a few textual differences; the checkers find no wrong
line in either.  What follows describes the first oracle, FlowCE's host build.

## The oracle

[FlowCE](https://github.com/tommyb3ll/FlowCE) (GPL-3.0) has a step engine on
Giac (`src/steps.cc`): a rule table, a chain of rules per problem and a check
before a chain is shown. Its host build compiles it for x86-64:

```sh
# in a FlowCE checkout with src/giac at the pinned commit
SAN= bash tools/hostgiac/build.sh worktree     # $HG_BUILD/bin/hostgiac-worktree
```

`hostgiac -S -e "integrate(x*sin(x),x)"` prints the steps, one per line, then
the answer. The prototype only *runs* that binary; nothing of FlowCE is linked
or shipped. The engine is unitless in the host build, so `corpus/units.txt`
records what happens to expressions with units (today: no steps).  The
application carries a literal unit as a safe constant factor when it can
(`3 m/s^2 * x^2` differentiates with the unit along) and refuses it in the
limits, in a function, in an exponent or in a solve.

## The step contract

The parser turns one `-S` output into:

```json
{
  "title": "Integration by parts",
  "math": "integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))",
  "depth": 0,
  "formula": null,
  "method": null
}
```

- `title` is the rule's name; `null` is a line that continues the step above
  (`= ...` in the output).
- `depth` nests a part worked out inside a step (0 is the main line).
- `math` is GiAC syntax; the renderer is what turns it into the paper's 2D form.
- `formula` is `null` in stage 1. The stage 2 plugin reads `steps_formula()`
  from `step_t`, so the contract already has the field.
- `method` is the number of ways the problem has and the name of the one taken
  (`F4` on the calculator), or `null`.

The point of the contract is that stage 1 (the `-S` text), stage 2 (the plugin's
`steps_of`) and stage 3 (our own engine) all produce the same objects; the
corpus and the checker are what make them comparable.

## Corpus format

One problem per line: `tag<TAB>expression`. `#` starts a comment. The tags
group the report: `derivative`, `integral`, `limit`, `series`, `sum`, `solve`,
`factor`, `ode`, `units`.

## Run

```sh
STEPS_BIN=/path/to/hostgiac-worktree \
    python3 corpus/steps.py run corpus/corpus/core.txt
python3 corpus/steps.py report corpus/results/core/steps.jsonl
python3 corpus/check.py corpus/results/core/steps.jsonl
python3 corpus/chains.py corpus/results/core/steps.jsonl
python3 corpus/test_parse.py
python3 corpus/test_check.py
python3 corpus/test_chains.py
```

`run` writes `results/<name>/raw/*.txt` (the engine's output, untouched) and
`results/<name>/steps.jsonl`; `report` prints coverage by tag: how many problems
have steps, the median number of steps and the median time, and the problems
with no steps. `results/` is ignored by git; a measured report is a `RESULTS.md`
next to this file.

## What this stage is for

1. Measure whether FlowCE's steps cover the paper's exercises, and how often it
   refuses (it refuses rather than showing a wrong chain).
2. Fix the contract and the golden format the next two stages must keep.
3. See the engine's output language (GiAC syntax, English titles) before
   writing the reader that turns it into `MathAst`.

The port of the rules starts only after the corpus says which rules matter.

## Status

`RESULTS.md` is the first measured run: 48 of 54 unit-free problems get steps,
and the six refusals are honest (non-elementary integrals, `e^x=x`, a
three-variable factorisation); the four problems with units get none in the
host build. The 113 exercises of the Análisis Matemático I guide and the 19 of
the Análisis Matemático II guide (partial derivatives, gradient, iterated
integrals) all get steps; the AM II guide also records the two input traps
(`implicitdiff`'s reversed order, `arctan` read as a product). `check.py`
proves 165 identity clauses with no failure; the two **known wrong chains** in
`corpus/known.txt` (`dsolve` and a quintic) slip through line checking, and
`chains.py` catches them (`wrong-start` and `claim-vs-answer`), with 0 problems
on the core and guide corpora. `chains.py` also checks that a chain starts at
its operation and that its last step ends at the answer. `test_parse.py`,
`test_check.py` and `test_chains.py` run without the engine.

`python3 corpus/test_parse.py` runs the parser tests over `golden/`; it
needs no engine.

Stage 2's prototype is [`../giac-plugin`](../giac-plugin): FlowCE's engine as a
Bintana plugin, with the steps already structured (`step_t`), so the parser is
only the stage 1 fallback.
