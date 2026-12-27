// Seit #48 gehört die 0 zu jeder Einmaleins-Reihe. Einige Specs (Eintippen, Aufgeben) brauchen aber
// Ergebnisse mit mindestens zwei Stellen, damit eine einzelne Ziffer „zu kurz“ ist. Dieser Helfer
// nimmt die 0 in der laufenden Seite wieder heraus: Blitz und Marathon ziehen ab 1, das Training
// ersetzt „Reihe × 0“ durch „Reihe × 10“ und ordnet die Folge neu. Nach jedem page.goto/reload erneut aufrufen.
async function ohneNull(page) {
  await page.evaluate(() => {
    window.blitzZahl = (max) => rnd(1, max);
    window.marathonZahl = (ober) => rnd(2, ober);
    const seq = window.generateTrainingSequence;
    // Nach dem Ersetzen neu ordnen, sonst stünde „10 × 10“ womöglich zweimal direkt hintereinander.
    window.generateTrainingSequence = (...args) =>
      ordneOhneDirekteWiederholung(seq(...args).map(p => (p.b === 0 ? { a: p.a, b: 10 } : p)));
  });
}
module.exports = { ohneNull };
