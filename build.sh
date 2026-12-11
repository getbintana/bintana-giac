#!/bin/sh
# Builds the giacflow library directory: giac-flow (vendor/giac-flow, Giac and
# FlowCE's step engine) as a Bintana plugin, beside its JavaScript half.
#
#   git submodule update --init --recursive     # once: giac-flow and its Giac
#   BINTANA_INC=/path/to/bintana/runtime/include ./build.sh [cmake options]
#
# BINTANA_INC is the directory of bta_plugin.h, from `pkg-config --cflags
# bintana` when the runtime is installed (its build tree has
# pkgconfig/bintana.pc); a sibling ../bintana checkout is used otherwise.
# Giac needs GMP and MPFR; -DGIAC_FLOW_STATIC_MPFR=ON (or _GMP) links one in.
#
#   LIB_ONLY=1 ./build.sh
#
# writes just the JavaScript half (build/lib/giacflow/project.btp and GiacFlow.js), so
# an application can start with the step actions absent; nothing is compiled.
set -eu
ROOT=$(cd "$(dirname "$0")" && pwd)
OUT="$ROOT/build/lib/giacflow"

if [ "${LIB_ONLY:-0}" = 1 ]; then
    mkdir -p "$OUT"
    cp "$ROOT/lib/giacflow/GiacFlow.js" "$ROOT/lib/giacflow/project.btp" "$OUT/"
    exit 0
fi

if [ -z "${BINTANA_INC:-}" ]; then
    BINTANA_INC=$(pkg-config --cflags-only-I bintana 2>/dev/null | sed 's/^-I//; s/ .*//')
fi
if [ -z "${BINTANA_INC:-}" ] && [ -f "$ROOT/../bintana/runtime/include/bta_plugin.h" ]; then
    BINTANA_INC="$ROOT/../bintana/runtime/include"
fi
if [ -z "${BINTANA_INC:-}" ] || [ ! -f "$BINTANA_INC/bta_plugin.h" ]; then
    echo "set BINTANA_INC to the directory holding bta_plugin.h" >&2
    exit 2
fi
if [ ! -f "$ROOT/vendor/giac-flow/vendor/giac/src/giac/cpp/gen.cc" ]; then
    echo "giac-flow or its Giac is missing: git submodule update --init --recursive" >&2
    exit 2
fi

cmake -S "$ROOT" -B "$ROOT/build" -DCMAKE_BUILD_TYPE=RelWithDebInfo \
      -DBINTANA_INC="$BINTANA_INC" "$@"
cmake --build "$ROOT/build" -j "$(nproc 2>/dev/null || echo 4)"
