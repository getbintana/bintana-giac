# Giac for Bintana

Textbook step-by-step solutions for the [Bintana](https://github.com/getbintana/bintana)
runtime: [FlowCE](https://github.com/tommyb3ll/FlowCE)'s step engine
(`src/steps.cc`) and the pinned Giac (`tommyb3ll/ti-ce-giac`) compiled as one
native plugin, with a JavaScript API.

It is a **library with a native plugin** in the shape `uses` resolves:
`giac.so` installs `GiacNative`, and `Giac.js` is the API a project uses.  A
project names `giac` in `uses`.  The library's manifest defers the native half
with `"plugin": "lazy"`: `Giac.Available` (or `Giac.Load()`) asks
`Runtime.LoadPlugin("giac")` to map it, so a program that never shows steps
never maps the 44 MB engine.  Without the `.so` the library still loads and
every step action says it is unavailable.

```
lib/giac/
  project.btp      the library manifest
  Giac.js          the API: Giac.Steps, .Eval, .Analyze and .Available
  giac.cpp         the plugin: Steps, Eval and Analyze
example/           a console project that prints a chain and an analysis
tests/             the library's own tests
corpus/            the step corpus, the host oracle and the line/chain checkers
```

## Build

The native half needs:

- a **FlowCE** checkout with `src/giac` at the pinned commit, and
- the tree its host build prepares (pinned Giac, uSTL, `host.patch`):

```sh
cd /path/to/FlowCE
SAN= bash tools/hostgiac/build.sh worktree     # ~/hostgiac/tree-worktree
```

- `bta_plugin.h` from the runtime (`pkg-config --cflags bintana`, or the
  runtime's `runtime/include`).

```sh
FLOWCE=/path/to/FlowCE \
T=/path/to/hostgiac/tree-worktree \
BINTANA_INC=/path/to/bintana/runtime/include \
./build.sh
```

What comes out is `build/lib/giac/` -- a library directory with `giac.so`,
`Giac.js` and `project.btp`, about 40 MB with `-g`.  The build compiles the
pinned Giac, uSTL, tommath, `steps.cc`, `answer.cc`, `kdisplay.cc` (the step
engine uses its `has_radical`/`ispnt`) and the UI C files as `-fPIC`.

### Windows

`.github/workflows/windows.yml` builds `giac.dll` with MSYS2's UCRT64
toolchain (the one the runtime for Windows is built with) and runs the
library's tests on a published Windows runtime.  The build is the Linux one
with three additions:

- `windows/tree.patch`, applied to the prepared tree: Windows x64 is LLP64
  (`long` is 4 bytes) and FlowCE's `host.patch` gives uSTL the x86-64 Linux
  sizes, so the patch gives it LLP64 sizes under `_WIN64`; it also settles two
  overloads and one pointer cast that LLP64 makes ambiguous or narrowing; and
  it gives Giac's random numbers the 23 bits TICE's `RAND_MAX` promises, which
  MinGW's 15-bit `rand()` does not (without it Cantor-Zassenhaus never ends:
  `factor(x^12-1)` hung);
- `windows/include/alloca.h`, since MinGW declares `alloca` in `malloc.h`
  (`EXTRA_CPPFLAGS="-isystem windows/include"`);
- `LDFLAGS="-static-libgcc -static-libstdc++"` and `PLUGIN=.../giac.dll`.

`windows/probe` is a console project that makes one engine call per run and
times it (`eval`, `factor`, `steps-timeout <ms>`, `eval-timeout <ms>`,
`steps-after`, `eval-budget`); the workflow runs each in a process of its own,
so a hang names its call.  On Windows, `BINTANA_GIAC_TRACE=1` makes the
watchdog write to stderr when it is armed, when it raises the flag and how the
call ended.

The interruption has one known weak spot, on both systems: a flag raised
before factoring reaches `cyclotomic` turns each arithmetic step of its
polynomial division into an error value, and that loop does not test the
flag, so `Giac.Eval("factor(x^1000-1)", 1)` may take seconds rather than
milliseconds.  A hard deadline needs the engine in a process of its own.

The JavaScript half alone is enough for an application to start with the step
actions absent; it needs no FlowCE:

```sh
LIB_ONLY=1 ./build.sh          # only build/lib/giac/project.btp and Giac.js
```

## Use it from a project

A project that names `giac` in `uses` finds it through the runtime's six
places.  In a source tree, point the library path at the build:

```sh
BINTANA_LIB_PATH=/path/to/bintana-giac/build/lib \
    ../bintana/build/bintana-gui ../bintana-math-papper
```

Without the native half, `BINTANA_LIB_PATH=/path/to/bintana-giac/lib` (the
source directory, no build) starts the application with the step actions
absent; `LIB_ONLY=1 ./build.sh` makes the same interface under `build/lib`.

`bintana-giac` is the library `bintana-math-papper` uses for **Show steps** and
**What is this?**, named `giac?` there: the paper starts without this checkout.
The application rewrites the paper's calculus into GiAC's orders and names in
`lib/mathpaper/StepSource.js` (that adapter is not part of this library).

## Test

```sh
BINTANA=/path/to/bintana ./tests/run.sh
```

The project links `tests/lib/giac` to the built directory and runs ten
checks: an integral's steps, a factorisation, a refusal (a non-elementary
integral), an implicit derivative, an analysis, two calls in a row, decimal
sources (a decimal on its own and one in a substitution), the chain and line
verification, a timeout and the next call after it, and an evaluation.

The console example runs with the same library path:

```sh
BINTANA_LIB_PATH=build/lib ../bintana/build/bintana example
```

## Corpus

`corpus/` is the measured coverage behind the engine: a corpus of school and
university exercises, its runner against FlowCE's host build
(`hostgiac -S`, not this plugin), and the line and chain checkers with their
goldens.  It needs the external binary; it is not part of `tests/run.sh`.
See [corpus/README.md](corpus/README.md) and [corpus/RESULTS.md](corpus/RESULTS.md).

## API

```js
Giac.Available              // the plugin was built and loaded
Giac.Version                // "flowce-steps"
Giac.Steps("integrate(x*sin(x),x)", 10000)
// { ok: true, answer: "sin(x)-x*cos(x)",
//   steps: [{ title: "Integration by parts", formula: "",
//             math: "integrate(x*sin(x),x)=(-x*cos(x)+integrate(cos(x),x))",
//             depth: 0 }, ...],
//   method: "", methods: 0, timeout: false }
Giac.Eval("2+2")            // "4"
Giac.Analyze("x^3-3*x")     // { ok, lines: [{kind, text, math, sep}], timeout }
Giac.Verify("integrate(x^2,x)", steps)   // [] or [{kind, detail}, ...]
```

The second argument is a budget in milliseconds (20 s when omitted, 0 for
none).  A stopped `Steps` answers `timeout: true` with no steps, `Analyze`
answers `ok: false` and a timeout error, and `Eval` throws.  The timeout is
**cooperative**: GiAC's loops check the interruption flag and many stop at
once, but some (an integral's partial fractions, for one) only reach a safe
point much later.  On Linux an interval timer (`SIGALRM`) raises the flag; on
Windows, which has neither, a watchdog thread waiting on a condition does.  The
application runs the engine in a `Task`, so the window stays alive while that
happens; a hard deadline needs the engine in a process of its own.

`ok: false` with no steps is the engine refusing to explain the answer; the
answer is still there.  `math` is GiAC syntax; `depth` nests a part worked out
inside a step.  `Giac.Verify(input, result)` checks the chain with `Giac.Eval`
before a caller shows it: the operation it starts from, the last line against
the answer, a "no real solution" claim against a real root, and each line's
numeric difference; it answers the problems found, empty when the chain may be
shown.

## What it is

- **Worker-safe, with a lock.** Giac's context is one object and `steps.cc`
  writes globals; every call takes a `pthread_mutex_t` (winpthreads on
  Windows), and the plugin declares `BTA_PLUGIN_WORKER_SAFE` so a `Task` can
  call it too.
- **Decimals as exact fractions.** The host build segfaults on a decimal
  literal in its input (`Giac.Eval("2.5+2.5")` killed the process); every
  entry point rewrites each decimal as the fraction it names before GiAC
  parses it (`0.5` is `(1/2)`, `1e-3` is `(1/1000)`), so the arithmetic is
  exact where it used to be decimal.
- **No units.** The host build trades them away; the application carries a
  literal unit as a constant factor or refuses it.
- **GiAC's argument orders.**  The plugin passes an expression to the engine
  as GiAC writes it: the paper's `integrate(f, a, b, x)`, `limit(f, a, x)`
  and `sum(f, a, b, n)` are `integrate(f, x, a, b)`, `limit(f, x, a)` and
  `sum(f, x, a, b)` here, and `diff(f, x, n, a)` at a point is
  `subst(diff(f, x, n), x, a)`.  The application's adapter does the rewriting;
  a caller outside it must write GiAC's order.
- **`arctan`/`arctg`** must become `atan` (and `arcsin`/`arccos` their `a`
  forms); the engine reads `arctan` as `a*r*c*tan` and answers a confident
  wrong derivative.  The adapter renames them; π and ∞ are `pi` and
  `infinity`.
- **`implicitdiff` order**: the engine takes `(eq, independent, dependent)`,
  the reverse of Giac's own `(eq, dependent, independent)`; called Giac's way
  it answers the reciprocal, labelled `dx/dy`.  The adapter swaps.

## License

**GPL-3.0-or-later**, because it links FlowCE's `steps.cc` and Giac.  The
Bintana application that uses it is GPL-2.0-or-later, so the combined work is
GPL-3 when this library is distributed with it.  See [LICENSE](LICENSE).
