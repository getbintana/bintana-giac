#!/bin/sh
# Runs the library's own tests against a runtime.
#
#   BINTANA=/path/to/bintana ./tests/run.sh
#
# The test project's `uses` resolves `lib/giacflow` first, so the built library
# directory is linked there and nothing is installed.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BINTANA=${BINTANA:-$(dirname "$ROOT")/bintana/build/bintana}

if [ ! -x "$BINTANA" ]; then
    echo "run.sh: no runtime at $BINTANA -- set BINTANA=<path>" >&2
    exit 2
fi
if [ ! -f "$ROOT/build/lib/giacflow/giacflow.so" ]; then
    echo "build the plugin first: ./build.sh" >&2
    exit 2
fi
mkdir -p "$ROOT/tests/lib"
ln -sfn ../../build/lib/giacflow "$ROOT/tests/lib/giacflow"

"$BINTANA" check "$ROOT/tests"
"$BINTANA" test "$ROOT/tests"
