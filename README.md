# giac-flow for Bintana

Textbook step-by-step solutions for the [Bintana](https://github.com/getbintana/bintana)
runtime: [giac-flow](https://github.com/bintana-math-paper/giac-flow) -- Giac and
[FlowCE](https://github.com/tommyb3ll/FlowCE)'s step engine behind a C API --
compiled as one native plugin, with a JavaScript API.

It is a **library with a native plugin** in the shape `uses` resolves:
`giacflow.so` installs `GiacFlowNative`, and `GiacFlow.js` is the API a
project uses.  A project names `giacflow` in `uses`.  The library's manifest defers the native half
with `"plugin": "lazy"`: `GiacFlow.Available` (or `GiacFlow.Load()`) asks
`Runtime.LoadPlugin("giacflow")` to map it, so a program that never shows steps
never maps the engine.  Without the `.so` the library still loads and every
step action says it is unavailable.

```
lib/giacflow/
  project.btp      the library manifest
  GiacFlow.js      the API: GiacFlow.Steps, .Eval, .Analyze, .Verify and .Available
  giacflow.cpp     the plugin: GiacFlowNative.Call(request) over giac-flow's gf_call
vendor/giac-flow/  the engine (a submodule, with Giac as its own submodule)
example/           a console project that prints a chain and an analysis
tests/             the library's own tests
```

## Build

```sh
git submodule update --init --recursive      # giac-flow and its Giac
BINTANA_INC=/path/to/bintana/runtime/include ./build.sh
```

It needs CMake 3.24, a C++17 compiler, GMP and MPFR, and `bta_plugin.h` from
the runtime: `BINTANA_INC`, `pkg-config --cflags bintana`, or a sibling
`../bintana` checkout, in that order.  What comes out is `build/lib/giacflow/`,
a library directory with `giacflow.so`, `GiacFlow.js` and `project.btp`.  Extra
arguments go to CMake: `./build.sh -DGIAC_FLOW_STATIC_MPFR=ON` links MPFR into
the plugin (`GIAC_FLOW_STATIC_GMP`, GMP).

The JavaScript half alone is enough for an application to start with the step
actions absent; nothing is compiled:

```sh
LIB_ONLY=1 ./build.sh          # only build/lib/giacflow/project.btp and GiacFlow.js
```

### Windows

`.github/workflows/windows.yml` builds `giacflow.dll` with MSYS2's UCRT64
toolchain (the one the runtime for Windows is built with), MPFR linked in and
the runtime's GMP DLL used (the runtime carries `libgmp-10.dll`, not MPFR's;
MSYS2's static MPFR is built against GMP's DLL), and runs the library's tests on
a published Windows runtime.  It needs nothing the Linux build does not.
giac-flow's own CI builds and tests the engine on Linux, macOS and Windows.

## Use it from a project

A project that names `giacflow` in `uses` finds it through the runtime's six
places.  In a source tree, point the library path at the build:

```sh
BINTANA_LIB_PATH=/path/to/bintana-giac-flow/build/lib \
    ../bintana/build/bintana-gui ../bintana-math-papper
```

Without the native half, `BINTANA_LIB_PATH=/path/to/bintana-giac-flow/lib` (the
source directory, no build) starts the application with the step actions
absent; `LIB_ONLY=1 ./build.sh` makes the same interface under `build/lib`.

`bintana-giac-flow` is the library `bintana-math-papper` uses for **Show steps**
and **What is this?**, named `giacflow?` there: the paper starts without this checkout.
The application rewrites the paper's calculus into GiAC's orders and names in
`lib/mathpaper/StepSource.js` (that adapter is not part of this library).

## Test

```sh
BINTANA=/path/to/bintana ./tests/run.sh
```

The project links `tests/lib/giacflow` to the built directory and runs ten
checks: an integral's steps, a factorisation, a refusal (a non-elementary
integral), an implicit derivative, an analysis, two calls in a row, decimal
sources (a decimal on its own and one in a substitution), the chain and line
verification, a timeout and the next call after it, and an evaluation.

The console example runs with the same library path:

```sh
BINTANA_LIB_PATH=build/lib ../bintana/build/bintana example
```

## Corpus

The step corpus (school and university exercises, its runner, the line and
chain checkers) lives with the engine, in giac-flow's
[`corpus/`](https://github.com/bintana-math-paper/giac-flow/tree/main/corpus);
`GiacFlow.Verify` ports its line and chain checks.

## API

```js
GiacFlow.Available          // the plugin was built and loaded
GiacFlow.Version            // "giac-flow 0.1.0, Giac 1176b28"
GiacFlow.Steps("integrate(x*sin(x),x)", 10000)
// { ok: true, answer: "-x*cos(x)+sin(x)",
//   steps: [{ title: "Integration by parts", formula: "",
//             math: "integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))",
//             depth: 0 }, ...],
//   method: "", methods: 0, error: "", timeout: false, ms: 3, warnings: [] }
GiacFlow.Eval("2+2")        // "4"
GiacFlow.Analyze("x^3-3*x") // { ok, lines: [{kind, text, math, sep}], error, timeout, warnings }
GiacFlow.Verify("integrate(x^2,x)", steps)  // [] or [{kind, detail}, ...]
```

`Steps`, `Analyze` and `Eval` build a giac-flow request and read its answer
(`GiacFlowNative.Call` takes and gives JSON text); giac-flow's README describes
the requests.  The second argument is a budget in milliseconds (20 s when
omitted, 0 for none).  A stopped `Steps` answers `timeout: true` with no
steps, `Analyze` answers `ok: false` and a timeout error, and `Eval` throws.
The timeout raises Giac's interruption flags from a watchdog thread; the
desktop Giac throws out of the computation, and the next call starts from a
fresh context.  The application runs the engine in a `Task`, so the window
stays alive meanwhile; giac-flow's `giac-flow-server` is the engine in a
process of its own, for a caller that needs a hard deadline.

A call is repeatable: one question has one answer, whatever was asked
before.  `warnings` is what an answer rests on, as `[{code, text}]`, with
`code` from giac-flow's fixed list (`root-choice`, `root-sign`,
`constant-sign`, `discontinuity`, `unchecked-solutions`, `assumption`,
`approximate`, `other`); giac-flow's README says what each means.

`ok: false` with no steps is the engine refusing to explain the answer; the
answer is still there.  `math` is Giac syntax; `depth` nests a part worked out
inside a step.  `GiacFlow.Verify(input, result)` checks the chain with
`GiacFlow.Eval`
before a caller shows it: the operation it starts from, the last line against
the answer, a "no real solution" claim against a real root, and each line's
numeric difference; it answers the problems found, empty when the chain may be
shown.

## What it is

- **Only mathematics.**  giac-flow parses an expression and refuses any
  function not on its list before evaluating: Giac's file and system commands
  (`read`, `write`, `system`), what parses a string at run time and
  assignment.
- **Worker-safe.**  One giac-flow session serves the process; `gf_call`
  serializes the calls, and the plugin declares `BTA_PLUGIN_WORKER_SAFE` so a
  `Task` can call it too.
- **Decimals as exact fractions.**  giac-flow reads `0.5` as `1/2` and `9.81`
  as `981/100`, so a chain from a decimal source is exact.
- **No units.**  The application carries a literal unit as a constant factor
  or refuses it.
- **Giac's argument orders.**  The plugin passes an expression to the engine
  as Giac writes it: the paper's `integrate(f, a, b, x)`, `limit(f, a, x)`
  and `sum(f, a, b, n)` are `integrate(f, x, a, b)`, `limit(f, x, a)` and
  `sum(f, x, a, b)` here, and `diff(f, x, n, a)` at a point is
  `subst(diff(f, x, n), x, a)`.  The application's adapter does the rewriting;
  a caller outside it must write Giac's order.
- **`implicitdiff` order**: the engine takes `(eq, independent, dependent)`,
  the reverse of Giac's own `(eq, dependent, independent)`; called Giac's way
  it answers the reciprocal.  The adapter swaps.

## License

**GPL-3.0-or-later**, because it links giac-flow (FlowCE's step engine and
Giac).  The
Bintana application that uses it is GPL-2.0-or-later, so the combined work is
GPL-3 when this library is distributed with it.  See [LICENSE](LICENSE).
