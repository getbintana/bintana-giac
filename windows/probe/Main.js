/*
 * One engine call per run, named by the first argument, with its time:
 * the Windows workflow runs each in a process of its own under `timeout`, so
 * a hang names its call.  BINTANA_GIAC_TRACE=1 adds the timer's own events.
 *
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
"use strict";

/* Console.WriteLine, or print on a runtime older than Console (0.4.2). */
const say = typeof Console !== "undefined" ? (text) => Console.WriteLine(text)
                                            : (text) => print(text);

function timed(label, call) {
    const watch = new Stopwatch().Start();
    let result;
    try {
        result = JSON.stringify(call());
    } catch (error) {
        result = "threw: " + error.message;
    }
    watch.Stop();
    say(label + " -> " + String(result).slice(0, 300) +
                      " (" + watch.Elapsed.toFixed(0) + " ms)");
}

function Main() {
    const phase = Application.Arguments[0] || "eval";
    const budget = Number(Application.Arguments[1] || "1");
    say("giac available: " + Giac.Available);
    if (phase === "eval")
        timed("Eval 2+2", () => Giac.Eval("2+2"));
    else if (phase === "factor")
        timed("Eval factor(x^12-1)", () => Giac.Eval("factor(x^12-1)"));
    else if (phase === "steps-timeout")
        timed("Steps factor(x^1000-1), " + budget + " ms",
              () => Giac.Steps("factor(x^1000-1)", budget));
    else if (phase === "eval-timeout")
        timed("Eval factor(x^1000-1), " + budget + " ms",
              () => Giac.Eval("factor(x^1000-1)", budget));
    else if (phase === "steps-after") {
        timed("Steps factor(x^1000-1), 1 ms",
              () => Giac.Steps("factor(x^1000-1)", 1));
        timed("Steps integrate(x^2,x)", () => Giac.Steps("integrate(x^2,x)"));
    } else if (phase === "eval-budget")
        timed("Eval factor(x^1000-1), 3000 ms",
              () => Giac.Eval("factor(x^1000-1)", 3000));
    else
        say("unknown phase " + phase);
}
