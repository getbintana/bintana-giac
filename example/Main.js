function Main() {
    Console.WriteLine("giacflow " + GiacFlow.Version);
    const steps = GiacFlow.Steps("integrate(x*sin(x),x)");
    Console.WriteLine("answer: " + steps.answer);
    for (const step of steps.steps)
        Console.WriteLine("  " + (step.title || "") + "  " + step.math);
    const facts = GiacFlow.Analyze("x^3-3*x");
    for (const line of facts.lines)
        Console.WriteLine("  " + (line.text || "") + "  " + (line.math || ""));
}
