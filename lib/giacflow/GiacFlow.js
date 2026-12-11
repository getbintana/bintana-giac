/*
 * lib/giacflow -- giac-flow (Giac and FlowCE's step engine), for Bintana.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * The native half (`giacflow.so`) installs `GiacFlowNative`, whose `Call` takes a
 * giac-flow request as JSON text and answers JSON text; this file is the API
 * a project uses, and builds those requests.  The library's manifest
 * defers that half with `"plugin": "lazy"`, and `Load` asks
 * `Runtime.LoadPlugin` for it on first use.  It keeps working, with
 * `Available` false and a sentence from the methods, on a machine where the
 * engine was not built.
 */
"use strict";

export class GiacFlow {

    /* Whether the native half is loaded -- asking the runtime to map it if
     * the library deferred it with `"plugin": "lazy"`.  A program that never
     * checks for it never maps the engine. */
    static get Available() {
        return GiacFlow.Load();
    }

    static Load() {
        if (typeof GiacFlowNative !== "undefined")
            return true;
        if (typeof Runtime === "undefined" ||
            typeof Runtime.LoadPlugin !== "function")
            return false;
        try {
            Runtime.LoadPlugin("giacflow");
        } catch (error) {
            return false;
        }
        return typeof GiacFlowNative !== "undefined";
    }

    /* The engine's name. */
    static get Version() {
        return GiacFlow.Available ? GiacFlowNative.Version() : "";
    }

    /* The textbook steps of an expression, and the answer:
     *
     *   { ok: true, answer: "sin(x)-x*cos(x)",
     *     steps: [{ title: "Integration by parts",
     *               formula: "", math: "...", depth: 0 }],
     *     method: "", methods: 0, warnings: [] }
     *
     * `ok` false with no steps is the engine refusing to explain the answer;
     * the answer is still there.  `warnings` is what the answer rests on,
     * [{ code, text }]: `code` one of giac-flow's list (root-choice,
     * root-sign, constant-sign, discontinuity, unchecked-solutions,
     * assumption, approximate, other), `text` Giac's line for a person. */
    static Steps(expression, timeout) {
        GiacFlow.require();
        if (typeof expression !== "string")
            throw new TypeError("GiacFlow.Steps(expression): expected a string");
        return GiacFlow.call({ op: "steps", expr: expression,
                           timeout_ms: GiacFlow.timeoutOf(timeout) });
    }

    /* A function's analysis (DeltaCE's analyze.cc): its domain, intercepts,
     * symmetry, asymptotes and holes, monotonicity, extrema, concavity and
     * inflection points: { ok, error, timeout, warnings, lines }, each line
     * {kind, text, math, sep}. */
    static Analyze(expression, timeout) {
        GiacFlow.require();
        if (typeof expression !== "string")
            throw new TypeError("GiacFlow.Analyze(expression): expected a string");
        return GiacFlow.call({ op: "analyze", expr: expression,
                           timeout_ms: GiacFlow.timeoutOf(timeout) });
    }

    /* The answer alone, as Giac prints it. */
    static Eval(expression, timeout) {
        GiacFlow.require();
        if (typeof expression !== "string")
            throw new TypeError("GiacFlow.Eval(expression): expected a string");
        const answer = GiacFlow.call({ op: "eval", expr: expression,
                                   timeout_ms: GiacFlow.timeoutOf(timeout) });
        if (!answer.ok || answer.timeout)
            throw new Error("GiacFlow.Eval: " + (answer.error || "no answer"));
        return answer.answer;
    }

    /* A giac-flow request (an object) through the native half, and its
     * answer as an object: ok, error, timeout, ms, warnings, and the op's
     * fields.  A call is repeatable: one question has one answer, whatever
     * was asked before. */
    static call(request) {
        return JSON.parse(GiacFlowNative.Call(JSON.stringify(request)));
    }

    /* Milliseconds for the native half: 20 s when the caller says nothing,
     * 0 for none.  A stopped call answers `timeout` in Steps/Analyze and
     * throws in Eval. */
    static timeoutOf(timeout) {
        return typeof timeout === "number" && timeout >= 0 ? timeout : 20000;
    }

    /* Whether a chain can be shown, the way giac-flow's `corpus/chains.py` asks it of
     * the corpus: the chain starts from the operation it claims (a
     * derivative's, an integral's, a limit's, or a factorisation's argument),
     * its last line that is not a check reaches the answer, a "no real
     * solution" claim is not contradicted by a real root, and every line's
     * two sides do not differ by a number.  `probe` is the evaluator; it
     * defaults to GiacFlow.Eval and may be a function for a test.  Answers an
     * array of { kind, detail }; empty is a chain that can be shown.  A line
     * the evaluator cannot reduce is unproved, not wrong. */
    static Verify(input, result, probe) {
        const problems = [];
        const steps = result && result.steps ? result.steps : [];
        if (!result || !result.ok || !steps.length)
            return problems;
        const ask = typeof probe === "function" ? probe
                  : (expression) => GiacFlow.Eval(expression, 2000);
        const answer = result.answer || "";
        const anyStep = (needle) => {
            for (const step of steps)
                if (String(step.math || "").indexOf(needle) >= 0)
                    return true;
            return false;
        };
        /* start */
        const op = GiacFlow.verifyTopOperation(input);
        if (op === "diff" || op === "integrate" || op === "limit" ||
            op === "dsolve" || op === "desolve") {
            if (!anyStep(op))
                problems.push({ kind: "wrong-start", detail: op });
        } else if (op === "series" || op === "factor") {
            const argument = GiacFlow.verifyFirstPiece(input);
            if (argument) {
                const needle = GiacFlow.verifyNormalized(argument);
                let found = false;
                for (const step of steps)
                    if (GiacFlow.verifyNormalized(step.math).indexOf(needle) >= 0)
                        found = true;
                if (!found)
                    problems.push({ kind: "wrong-start", detail: argument });
            }
        }
        /* claim: "no real solution" beside a real root */
        const values = GiacFlow.verifyRealValues(answer);
        for (const step of steps) {
            if (!values.length ||
                !new Regex(/no real (?:solution|roots?)/i).IsMatch(step.title || ""))
                continue;
            const factor = GiacFlow.verifyClaimLhs(step.math);
            let contradicted = false;
            for (const value of values) {
                const value2 = GiacFlow.verifyEvaluate(
                    ask, "evalf(subst(" + factor + ",x,(" + value + ")))");
                const number = GiacFlow.verifyRealNumber(value2);
                if (number !== null && Math.abs(number) < 1e-3)
                    contradicted = true;
            }
            if (contradicted) {
                problems.push({ kind: "claim-vs-answer",
                                detail: step.title + " / " + answer });
                break;
            }
        }
        /* end */
        let text = answer.trim();
        if (text && text.indexOf("=") < 0 &&
            !new Regex(/^(converges|diverges)/).IsMatch(text)) {
            text = text.split("~")[0].trim();
            for (let i = steps.length - 1; i >= 0; i--) {
                const step = steps[i];
                if (new Regex(/^check/i).IsMatch((step.title || "").trim()))
                    continue;
                const parts = GiacFlow.verifyEqualities(step.math);
                if (!parts || parts.length < 2 ||
                    !parts[parts.length - 1])
                    continue;
                const rhs = parts[parts.length - 1];
                const value = GiacFlow.verifyEvaluate(
                    ask, "evalf((" + rhs + ")-(" + text + "))");
                if (GiacFlow.verifyZero(value))
                    break;
                const number = GiacFlow.verifyRealNumber(value);
                if (number !== null) {
                    problems.push({ kind: "wrong-end",
                                    detail: rhs + " / " + text });
                    break;
                }
                /* unproved: this last line is not the place to ask */
                break;
            }
        }
        /* every line: an identity that evaluates to a non-zero number is
         * false, and no later step can rescue it.  A line the probe cannot
         * reduce, or one that is a definition, a condition, a chain of a
         * series or an operation on an equation, is unproved, not wrong. */
        if (!problems.length) {
            const wrong = GiacFlow.verifyWrongLine(steps, ask);
            if (wrong)
                problems.push(wrong);
        }
        return problems;
    }

    static verifyWrongLine(steps, ask) {
        const skips = ["±", "...", "<", ">", "≤", "≥", "≠", "_",
                       "order_size", "%", '"'];
        for (const step of steps || []) {
            const math = String(step.math || "");
            if (!math)
                continue;
            let skip = false;
            for (const mark of skips)
                if (math.indexOf(mark) >= 0)
                    skip = true;
            if (skip)
                continue;
            const clauses = GiacFlow.verifySplitTop(math, ",");
            for (const clause of clauses) {
                const parts = GiacFlow.verifyEqualities(clause);
                if (!parts || parts.length < 2)
                    continue;
                for (let i = 0; i + 1 < parts.length; i++) {
                    const a = parts[i], b = parts[i + 1];
                    if (!a || !b ||
                        new Regex(/^[A-Za-z_][A-Za-z_0-9]*$/).IsMatch(a))
                        continue;
                    const value = GiacFlow.verifyEvaluate(
                        ask, "evalf((" + a + ")-(" + b + "))");
                    const number = GiacFlow.verifyRealNumber(value);
                    if (number !== null && Math.abs(number) > 1e-6)
                        return { kind: "wrong-line", detail: clause };
                }
            }
        }
        return null;
    }

    static verifyEvaluate(ask, expression) {
        if (typeof ask !== "function")
            return "";
        try {
            return String(ask(expression) || "").trim();
        } catch (error) {
            return "";
        }
    }

    static verifyTopOperation(text) {
        const m = new Regex(/^\s*([A-Za-z_]\w*)\s*\(/).Match(String(text || ""));
        return m ? m.Group(1) : null;
    }

    /* What is inside the first call, then its first top-level comma piece. */
    static verifyFirstPiece(text) {
        const source = String(text || "");
        const at = source.indexOf("(");
        if (at < 0)
            return null;
        let depth = 0;
        for (let i = at; i < source.length; i++) {
            if (source[i] === "(")
                depth++;
            else if (source[i] === ")") {
                depth--;
                if (depth === 0) {
                    const parts = GiacFlow.verifySplitTop(source.slice(at + 1, i), ",");
                    return parts.length ? parts[0] : null;
                }
            }
        }
        return null;
    }

    static verifyNormalized(text) {
        return new Regex(/[\s*]/).Replace(String(text || ""), "");
    }

    /* The plain real numbers among a solution: the plugin answers a list
     * (`list[-1.1673]`, `list[2, 3]`), other callers `x=…, y=…`. */
    static verifyRealValues(answer) {
        const values = [];
        const text = String(answer || "").trim();
        const list = new Regex(/^list\s*\[(.*)\]$/).Match(text);
        if (list) {
            for (const part of GiacFlow.verifySplitTop(list.Group(1), ","))
                if (GiacFlow.verifyRealNumber(part) !== null)
                    values.push(part);
            return values;
        }
        const parts = GiacFlow.verifySplitTop(text, ",");
        for (const part of parts) {
            const m = new Regex(/^\s*[A-Za-z_]\w*\s*=\s*(.+?)\s*$/).Match(part);
            if (!m)
                continue;
            const value = m.Group(1);
            if (GiacFlow.verifyRealNumber(value) !== null)
                values.push(value);
        }
        return values;
    }

    /* F in a claim's `F=0`, or the math itself. */
    static verifyClaimLhs(math) {
        const parts = GiacFlow.verifyEqualities(math);
        return parts && parts.length >= 2 && parts[0] ? parts[0] : (math || "");
    }

    /* The top-level `=` of a clause, as its pieces; null for an inequality. */
    static verifyEqualities(clause) {
        const at = GiacFlow.verifyTopLevel(String(clause || ""), "=");
        if (!at.length)
            return null;
        const parts = [];
        let last = 0;
        for (const i of at) {
            parts.push(String(clause).slice(last, i).trim());
            last = i + 1;
        }
        parts.push(String(clause).slice(last).trim());
        return parts;
    }

    static verifyRealNumber(text) {
        const s = String(text || "").trim();
        if (!new Regex(/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/).IsMatch(s))
            return null;
        const value = Number(s);
        return Number.isFinite(value) ? value : null;
    }

    static verifyZero(text) {
        const value = GiacFlow.verifyRealNumber(text);
        return value !== null && Math.abs(value) < 1e-9;
    }

    /* The positions of `character` outside parentheses, brackets and braces. */
    static verifyTopLevel(text, character) {
        const positions = [];
        let depth = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === "(" || c === "[" || c === "{")
                depth++;
            else if (c === ")" || c === "]" || c === "}")
                depth--;
            else if (depth === 0 && c === character) {
                if (character === "=" &&
                    (text[i - 1] === "<" || text[i - 1] === ">" ||
                     text[i - 1] === "!" || text[i - 1] === "=" ||
                     text[i + 1] === "="))
                    continue;
                positions.push(i);
            }
        }
        return positions;
    }

    /* The pieces of `text` at its top-level `separator`. */
    static verifySplitTop(text, separator) {
        const parts = [];
        let depth = 0;
        let quoted = false;
        let start = 0;
        for (let i = 0; i < text.length; i++) {
            const c = text[i];
            if (c === '"')
                quoted = !quoted;
            else if (!quoted && (c === "(" || c === "[" || c === "{"))
                depth++;
            else if (!quoted && (c === ")" || c === "]" || c === "}"))
                depth--;
            else if (!quoted && depth === 0 && c === separator) {
                parts.push(text.slice(start, i).trim());
                start = i + 1;
            }
        }
        parts.push(text.slice(start).trim());
        return parts.filter(part => part !== "");
    }

    static require() {
        if (!GiacFlow.Available)
            throw new Error(
                "GiacFlow is not available: build giacflow.so beside " +
                "GiacFlow.js, or install the giacflow library for this runtime");
    }
}
