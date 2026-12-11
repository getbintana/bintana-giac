# The plugin build: FlowCE's step engine (src/steps.cc) and the pinned Giac
# (tommyb3ll/ti-ce-giac) as one module, giac.so.
#
#   FLOWCE=/path/to/FlowCE \
#   T=/path/to/hostgiac/tree-worktree \
#   BINTANA_INC=/path/to/bintana/runtime/include \
#   make
#
# T is the tree FlowCE's tools/hostgiac/build.sh prepares (pinned Giac, uSTL,
# host.patch).  The build adds -fPIC and links a shared object instead of the
# host driver.  lib/giac/giac.cpp is the Bintana plugin (bta_plugin.h).
#
# The output is a library directory in the shape `uses` resolves:
#
#   build/lib/giac/
#     project.btp  Giac.js  giac.so
#
# `make lib` lays down the JavaScript half alone, which is enough for an
# application to start with the step actions absent (Giac.Available false).
FLOWCE ?= /path/to/FlowCE
HG := $(FLOWCE)/tools/hostgiac
T ?= /path/to/tree-worktree
BINTANA_INC ?= /path/to/bintana/runtime/include
OBJ ?= build/obj
PLUGIN ?= build/lib/giac/giac.so
# extra link flags: the Windows build links libstdc++ and libgcc statically
# (`LDFLAGS="-static-libgcc -static-libstdc++"`, PLUGIN=.../giac.dll)
LDFLAGS ?=
# extra preprocessor flags: the Windows build adds -isystem windows/include,
# which supplies the glibc header MinGW lacks (alloca.h)
EXTRA_CPPFLAGS ?=

DEFS := -DHOSTGIAC -DHOSTGIAC_TT -DTICE -DFLOWCE -DHAVE_CONFIG_H -DXLIGHT \
        -DCOMPILE_FOR_STABILITY -DMP_16BIT -DWITH_LAPLACE -DWITH_DESOLVE \
        -DWITH_EQW -DWITH_PLOT -DWITH_STATS -DFLOWCE_SERIES -DFLOWCE_VECTORS
CXXFLAGS := -std=c++14 -nostdinc++ -fno-exceptions -fno-rtti \
            -fno-threadsafe-statics -fno-sized-deallocation -D_GNU_SOURCE \
            -O1 -g -fPIC $(DEFS) \
            -I$(T) -I$(T)/src -I$(T)/ustl -I$(FLOWCE)/src -I$(FLOWCE)/src/tommath -I$(BINTANA_INC) \
            -isystem $(HG)/include $(EXTRA_CPPFLAGS) -w
CFLAGS := -O1 -g -fPIC -DMP_16BIT -I$(FLOWCE)/src/tommath $(EXTRA_CPPFLAGS) -w

GIAC_SRC := $(wildcard $(T)/giac/*.cc)
USTL_SRC := $(wildcard $(T)/ustlsrc/*.cc)
TOM_SRC := $(wildcard $(FLOWCE)/src/tommath/*.c)
UI_SRC := $(FLOWCE)/src/ui_gfx.c $(FLOWCE)/src/ui_font.c $(FLOWCE)/src/ui_fontdata.c

OBJS := $(patsubst $(T)/giac/%.cc,$(OBJ)/giac/%.o,$(GIAC_SRC)) \
        $(patsubst $(T)/ustlsrc/%.cc,$(OBJ)/ustl/%.o,$(USTL_SRC)) \
        $(patsubst $(FLOWCE)/src/tommath/%.c,$(OBJ)/tommath/%.o,$(TOM_SRC)) \
        $(OBJ)/steps.o $(OBJ)/answer.o $(OBJ)/analyze.o \
        $(patsubst $(FLOWCE)/src/%.c,$(OBJ)/ui/%.o,$(UI_SRC)) $(OBJ)/plugin.o \
        $(OBJ)/stubs.o $(OBJ)/stubs_ui.o

.PHONY: all lib clean

all: lib $(PLUGIN)

$(PLUGIN): $(OBJS)
	@mkdir -p $(dir $@)
	g++ -shared -o $@ $(OBJS) $(LDFLAGS) -lm -lpthread
	cp lib/giac/Giac.js lib/giac/project.btp $(dir $@)

lib:
	@mkdir -p build/lib/giac
	cp lib/giac/Giac.js lib/giac/project.btp build/lib/giac/

$(OBJ)/giac/%.o: $(T)/giac/%.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -c $< -o $@

$(OBJ)/ustl/%.o: $(T)/ustlsrc/%.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -c $< -o $@

$(OBJ)/ui/%.o: $(FLOWCE)/src/%.c
	@mkdir -p $(dir $@)
	gcc -O1 -g -fPIC -isystem $(HG)/include $(EXTRA_CPPFLAGS) -I$(T)/src -w -c $< -o $@

$(OBJ)/tommath/%.o: $(FLOWCE)/src/tommath/%.c
	@mkdir -p $(dir $@)
	gcc $(CFLAGS) -c $< -o $@

$(OBJ)/steps.o: $(FLOWCE)/src/steps.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -I$(T) -c $< -o $@

$(OBJ)/plugin.o: lib/giac/giac.cpp
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -I$(T) -c $< -o $@

$(OBJ)/answer.o: $(FLOWCE)/src/answer.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -I$(T) -c $< -o $@

$(OBJ)/analyze.o: $(FLOWCE)/src/analyze.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -I$(T) -c $< -o $@

$(OBJ)/stubs.o: $(HG)/stubs.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -iquote $(T)/giac -I$(FLOWCE)/src -c $< -o $@

$(OBJ)/stubs_ui.o: $(HG)/stubs_ui.cc
	@mkdir -p $(dir $@)
	g++ $(CXXFLAGS) -iquote $(T)/giac -I$(FLOWCE)/src -c $< -o $@

clean:
	rm -rf build
