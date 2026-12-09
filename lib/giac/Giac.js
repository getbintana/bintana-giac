/*
 * lib/giac -- FlowCE's step engine on Giac, for Bintana.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The native half (`giac.so`) installs `GiacNative`; this file is the API a
 * project uses.  It keeps working, with `Available` false and a sentence from
 * the methods, on a machine where the engine was not built.
 */
"use strict";

export class Giac {

    /* Whether the native half was built and loaded. */
    static get Available() {
        return typeof GiacNative !== "undefined";
    }

    /* The engine's name. */
    static get Version() {
        return Giac.Available ? GiacNative.Version() : "";
    }

    /* The textbook steps of an expression, and the answer:
     *
     *   { ok: true, answer: "sin(x)-x*cos(x)",
     *     steps: [{ title: "Integration by parts",
     *               formula: "", math: "...", depth: 0 }],
     *     method: "", methods: 0 }
     *
     * `ok` false with no steps is the engine refusing to explain the answer;
     * the answer is still there. */
    static Steps(expression) {
        Giac.require();
        if (typeof expression !== "string")
            throw new TypeError("Giac.Steps(expression): expected a string");
        return GiacNative.Steps(expression);
    }

    /* A function's analysis (DeltaCE's analyze.cc): its domain, intercepts,
     * symmetry, asymptotes and holes, monotonicity, extrema, concavity and
     * inflection points, as an array of {kind, text, math, sep} lines. */
    static Analyze(expression) {
        Giac.require();
        if (typeof expression !== "string")
            throw new TypeError("Giac.Analyze(expression): expected a string");
        return GiacNative.Analyze(expression);
    }

    /* The answer alone, as Giac prints it. */
    static Eval(expression) {
        Giac.require();
        if (typeof expression !== "string")
            throw new TypeError("Giac.Eval(expression): expected a string");
        return GiacNative.Eval(expression);
    }

    static require() {
        if (!Giac.Available)
            throw new Error(
                "Giac is not available: build giac.so beside Giac.js, or " +
                "install the giac library for this runtime");
    }
}
