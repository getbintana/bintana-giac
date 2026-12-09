function Main() {
    Console.WriteLine("giac " + Giac.Version);
    const steps = Giac.Steps("integrate(x*sin(x),x)");
    Console.WriteLine("answer: " + steps.answer);
    for (const step of steps.steps)
        Console.WriteLine("  " + (step.title || "") + "  " + step.math);
    const facts = Giac.Analyze("x^3-3*x");
    for (const line of facts.lines)
        Console.WriteLine("  " + (line.text || "") + "  " + (line.math || ""));
}
