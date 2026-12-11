/*
 * alloca.h for MinGW -- uSTL's umemory.h includes it, as glibc names it;
 * MinGW declares alloca in malloc.h.  The Windows build puts this directory
 * on the include path (EXTRA_CPPFLAGS="-isystem windows/include").
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
#ifndef BINTANA_GIAC_ALLOCA_H
#define BINTANA_GIAC_ALLOCA_H
#include <malloc.h>
#endif
