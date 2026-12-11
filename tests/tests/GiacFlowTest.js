class GiacFlowTest extends Test {

    Setup() {
        this.Check(typeof GiacFlow !== "undefined" && GiacFlow.Available, "GiacFlow is loaded");
    }

    testIntegral() {
        const r = GiacFlow.Steps("integrate(x*sin(x),x)");
        this.Check(r.ok, "the integral has steps");
        this.Eq(r.steps[0].title, "Integration by parts");
        this.Check(r.steps.length >= 4, "all the steps");
        this.Check(r.answer.indexOf("sin(x)") >= 0, r.answer);
        let nested = false;
        for (let i = 0; i < r.steps.length; i++)
            if (r.steps[i].depth > 0)
                nested = true;
        this.Check(nested, "a nested step");
    }

    testFactor() {
        const r = GiacFlow.Steps("factor(x^2-5x+6)");
        this.Check(r.ok, "the factorisation has steps");
        this.Eq(r.steps[0].title, "Two numbers: product c, sum b");
        this.Check(r.steps[r.steps.length - 1].title.indexOf("Check") === 0,
                   "the check line");
    }

    testRefusal() {
        const r = GiacFlow.Steps("integrate(sqrt(1+x^3),x)");
        this.Check(!r.ok, "a non-elementary integral is refused");
        this.Eq(r.steps.length, 0);
        this.Check(r.answer.indexOf("integrate") >= 0, r.answer);
    }

    testImplicitDiff() {
        const r = GiacFlow.Steps("implicitdiff(x^2+y^2=25,x,y)");
        this.Check(r.ok, "implicit differentiation has steps");
        this.Check(r.answer.indexOf("-x/y") >= 0, r.answer);
        this.Check(r.steps[0].title.indexOf("Differentiate") === 0,
                   r.steps[0].title);
    }

    testAnalyze() {
        const r = GiacFlow.Analyze("x^3-3*x");
        this.Check(r.ok, "the analysis works");
        this.Check(r.lines.length > 0, "the analysis has lines");
    }

    testConcurrent() {
        const first = GiacFlow.Steps("integrate(x*sin(x),x)");
        const second = GiacFlow.Analyze("x^3-3*x");
        this.Check(first.ok && second.ok, "two calls in a row");
    }

    /* giac-flow reads a decimal literal as the exact fraction it names, so
     * a chain from a decimal source is exact. */
    testDecimals() {
        this.Eq(GiacFlow.Eval("2.5+2.5"), "5");
        this.Eq(GiacFlow.Eval("subst(x^2,x,0.5)"), "1/4");
        const r = GiacFlow.Steps("diff(1.5*x^2,x)");
        this.Check(r.ok, "a decimal source has steps");
        this.Check(r.steps.length > 0, "and its steps");
    }

    /* The chain-level check the dialog uses, with a probe that answers the
     * few texts the cases ask; the last one uses GiacFlow.Eval itself. */
    testVerify() {
        const integral = {
            ok: true, answer: "1/3*x^3",
            steps: [
                { title: "Power rule", math: "integrate(x^2,x)=(1/3*x^3)" },
                { title: null, math: "integrate(x^2,x)=(1/3*x^3)" }
            ]
        };
        const zero = GiacFlow.Verify("integrate(x^2,x)", integral, () => "0");
        this.Eq(zero.length, 0, "a chain that reaches its answer is shown");
        const wrong = GiacFlow.Verify("integrate(x^2,x)", integral, () => "2");
        this.Eq(wrong.length, 1, "a last line that misses the answer");
        this.Eq(wrong[0].kind, "wrong-end");
        const unproved = GiacFlow.Verify("integrate(x^2,x)", integral,
                                     () => "sqrt(2)");
        this.Eq(unproved.length, 0, "a value the probe cannot reduce is unproved");

        const quintic = {
            ok: true, answer: "list[-1.1673]",
            steps: [{ title: "No real solution from this factor",
                      math: "x^5-x+1=0" }]
        };
        const claim = GiacFlow.Verify("solve(x^5-x+1=0,x)", quintic,
            (e) => e.indexOf("subst(") >= 0 ? "0.0001" : "");
        this.Eq(claim.length >= 1, true, "a claim beside a real root");
        this.Eq(claim[0].kind, "claim-vs-answer");

        const factor = GiacFlow.Verify("factor(x^2-1)", {
            ok: true, answer: "", steps: [{ title: "Two numbers",
                                            math: "factor(x^2+1)=..." }]
        }, () => "");
        this.Eq(factor.length, 1, "a chain that starts from another argument");
        this.Eq(factor[0].kind, "wrong-start");

        const refused = GiacFlow.Verify("integrate(x^2,x)",
            { ok: false, steps: integral.steps, answer: "" }, () => "2");
        this.Eq(refused.length, 0, "a refused chain is not checked");

        /* A line that is numerically false is refused; a symbolic one the
         * probe cannot reduce is unproved. */
        const line = GiacFlow.Verify("2+2", {
            ok: true, answer: "",
            steps: [{ title: "", math: "2+2=(5)" }]
        }, () => "1");
        this.Eq(line.length, 1, "a false line is a problem");
        this.Eq(line[0].kind, "wrong-line");
        const goodLine = GiacFlow.Verify("2+2", {
            ok: true, answer: "",
            steps: [{ title: "", math: "2+2=(4)" }]
        }, () => "0");
        this.Eq(goodLine.length, 0, "a true line passes");
        const symbolic = GiacFlow.Verify("2+2", {
            ok: true, answer: "",
            steps: [{ title: "", math: "x=x+1" }]
        }, () => "1");
        this.Eq(symbolic.length, 0, "a symbolic disagreement is unproved");

        const real = GiacFlow.Steps("integrate(x^2,x)");
        this.Eq(GiacFlow.Verify("integrate(x^2,x)", real).length, 0,
                "a real chain verifies with GiacFlow.Eval");
    }

    /* The second argument is a budget in milliseconds: a long computation
     * (factoring 2^199-1 takes seconds) is stopped by Giac's interruption
     * flags and the next call starts from a fresh context. */
    testTimeout() {
        const slow = GiacFlow.Steps("ifactor(2^199-1)", 50);
        this.Check(!slow.ok && slow.timeout, "a long chain times out");
        this.Eq(slow.steps.length, 0);
        const after = GiacFlow.Steps("integrate(x^2,x)");
        this.Check(after.ok && !after.timeout, "the next chain works");
        let threw = false;
        try {
            GiacFlow.Eval("ifactor(2^199-1)", 50);
        } catch (error) {
            threw = String(error.message).indexOf("did not finish") >= 0;
        }
        this.Check(threw, "Eval reports its timeout as an error");
        this.Eq(GiacFlow.Eval("2+2"), "4");
    }

    testEval() {
        this.Eq(GiacFlow.Eval("2+2"), "4");
    }

    testWarnings() {
        const r = GiacFlow.Steps("integrate(abs(x),x)");
        this.Eq(r.warnings.length, 1);
        this.Eq(r.warnings[0].code, "constant-sign");
        this.Check(r.warnings[0].text.indexOf("abs") >= 0, r.warnings[0].text);
        this.Eq(GiacFlow.Steps("integrate(x,x)").warnings.length, 0);
    }
}
