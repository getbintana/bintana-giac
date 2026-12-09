class GiacTest extends Test {

    Setup() {
        this.Check(typeof Giac !== "undefined" && Giac.Available, "Giac is loaded");
    }

    testIntegral() {
        const r = Giac.Steps("integrate(x*sin(x),x)");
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
        const r = Giac.Steps("factor(x^2-5x+6)");
        this.Check(r.ok, "the factorisation has steps");
        this.Eq(r.steps[0].title, "Two numbers: product c, sum b");
        this.Check(r.steps[r.steps.length - 1].title.indexOf("Check") === 0,
                   "the check line");
    }

    testRefusal() {
        const r = Giac.Steps("integrate(sqrt(1+x^3),x)");
        this.Check(!r.ok, "a non-elementary integral is refused");
        this.Eq(r.steps.length, 0);
        this.Check(r.answer.indexOf("integrate") >= 0, r.answer);
    }

    testImplicitDiff() {
        const r = Giac.Steps("implicitdiff(x^2+y^2=25,x,y)");
        this.Check(r.ok, "implicit differentiation has steps");
        this.Check(r.answer.indexOf("-x/y") >= 0, r.answer);
        this.Check(r.steps[0].title.indexOf("Differentiate") === 0,
                   r.steps[0].title);
    }

    testAnalyze() {
        const r = Giac.Analyze("x^3-3*x");
        this.Check(r.ok, "the analysis works");
        this.Check(r.lines.length > 0, "the analysis has lines");
    }

    testConcurrent() {
        const first = Giac.Steps("integrate(x*sin(x),x)");
        const second = Giac.Analyze("x^3-3*x");
        this.Check(first.ok && second.ok, "two calls in a row");
    }

    /* The host build dies on a decimal literal in its input; the plugin
     * writes the decimal as its exact fraction first. */
    testDecimals() {
        this.Eq(Giac.Eval("2.5+2.5"), "5");
        this.Eq(Giac.Eval("subst(x^2,x,0.5)"), "1/4");
        const r = Giac.Steps("diff(1.5*x^2,x)");
        this.Check(r.ok, "a decimal source has steps");
        this.Check(r.steps.length > 0, "and its steps");
    }

    testEval() {
        this.Eq(Giac.Eval("2+2"), "4");
    }
}
