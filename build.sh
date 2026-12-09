#!/bin/sh
# Builds the giac library directory: FlowCE's step engine and the pinned Giac
# as one module.
#
#   FLOWCE=/path/to/FlowCE \
#   T=/path/to/hostgiac/tree-worktree \
#   BINTANA_INC=/path/to/bintana/runtime/include \
#   ./build.sh
#
# FLOWCE is a FlowCE checkout (https://github.com/tommyb3ll/FlowCE) with
# src/giac at the pinned commit.  T is the tree its tools/hostgiac/build.sh
# prepares:
#
#   cd $FLOWCE && SAN= bash tools/hostgiac/build.sh worktree
#   # leaves $HG_BUILD/tree-worktree (default ~/hostgiac/tree-worktree)
#
# BINTANA_INC is the directory of bta_plugin.h, from `pkg-config --cflags
# bintana` (the runtime's build tree has pkgconfig/bintana.pc).
#
#   LIB_ONLY=1 ./build.sh
#
# writes just the JavaScript half (build/lib/giac/project.btp and Giac.js), so
# an application can start with the step actions absent; the native build is
# then not needed.
set -eu

if [ "${LIB_ONLY:-0}" = 1 ]; then
    exec make lib
fi

: "${FLOWCE:?set FLOWCE to a FlowCE checkout}"
: "${T:?set T to the tree FlowCE's tools/hostgiac/build.sh prepared}"

if [ -z "${BINTANA_INC:-}" ]; then
    BINTANA_INC=$(pkg-config --cflags-only-I bintana 2>/dev/null | sed 's/^-I//')
fi
if [ -z "${BINTANA_INC:-}" ]; then
    echo "set BINTANA_INC to the directory holding bta_plugin.h" >&2
    exit 2
fi
if [ ! -f "$BINTANA_INC/bta_plugin.h" ]; then
    echo "no bta_plugin.h in $BINTANA_INC" >&2
    exit 2
fi

exec make FLOWCE="$FLOWCE" T="$T" BINTANA_INC="$BINTANA_INC" "$@"
