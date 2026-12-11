# The giacflow library's native half: giac-flow (vendor/giac-flow, Giac and
# FlowCE's step engine behind a JSON C API) as a Bintana plugin.
#
# SPDX-License-Identifier: GPL-3.0-or-later
#
#   cmake -S . -B build -DBINTANA_INC=/path/to/bintana/runtime/include
#   cmake --build build
#
# The output is a library directory in the shape `uses` resolves:
#
#   build/lib/giacflow/
#     project.btp  GiacFlow.js  giacflow.so (giacflow.dll; .so on macOS too)
cmake_minimum_required(VERSION 3.24)
project(bintana-giac-flow CXX C)

set(BINTANA_INC "" CACHE PATH "the directory of bta_plugin.h")
if(NOT EXISTS "${BINTANA_INC}/bta_plugin.h")
    message(FATAL_ERROR "set BINTANA_INC to the directory holding bta_plugin.h "
                        "(pkg-config --cflags bintana, or the runtime's runtime/include)")
endif()

add_subdirectory(vendor/giac-flow EXCLUDE_FROM_ALL)

set(GIAC_LIB_DIR ${CMAKE_BINARY_DIR}/lib/giacflow)

add_library(giacflow-plugin MODULE lib/giacflow/giacflow.cpp)
target_include_directories(giacflow-plugin PRIVATE ${BINTANA_INC})
target_link_libraries(giacflow-plugin PRIVATE giac-flow)
# GModule looks for <name>.so (<name>.dll on Windows), macOS included
set_target_properties(giacflow-plugin PROPERTIES
    PREFIX "" OUTPUT_NAME giacflow
    LIBRARY_OUTPUT_DIRECTORY ${GIAC_LIB_DIR}
    RUNTIME_OUTPUT_DIRECTORY ${GIAC_LIB_DIR}
    CXX_VISIBILITY_PRESET hidden)
if(APPLE OR NOT WIN32)
    set_target_properties(giacflow-plugin PROPERTIES SUFFIX ".so")
endif()
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
    # Giac's symbols stay inside the plugin
    target_link_options(giacflow-plugin PRIVATE "LINKER:--exclude-libs,ALL")
endif()
if(MINGW)
    # the runtime for Windows carries its own libstdc++, maybe older
    target_link_options(giacflow-plugin PRIVATE -static-libgcc -static-libstdc++)
endif()

# the JavaScript half beside it
configure_file(lib/giacflow/GiacFlow.js ${GIAC_LIB_DIR}/GiacFlow.js COPYONLY)
configure_file(lib/giacflow/project.btp ${GIAC_LIB_DIR}/project.btp COPYONLY)
