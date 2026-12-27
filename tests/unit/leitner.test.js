const { getMaxReihe, getMaxFactor, getQuestionWeight, pickWeightedFactor,
        initSeededRNG, resetRNG } = require('../../1x1-trainer/logic.js');

describe('getMaxReihe', () => {
  test('grosses1x1=false → 10', () => {
    expect(getMaxReihe({ grosses1x1: false })).toBe(10);
  });

  test('grosses1x1=true → 20', () => {
    expect(getMaxReihe({ grosses1x1: true })).toBe(20);
  });
});

describe('getMaxFactor', () => {
  test('grosses1x1=false → 10 unabhängig von reihe', () => {
    expect(getMaxFactor({ grosses1x1: false, reiheMax: {} }, 5)).toBe(10);
  });

  test('grosses1x1=true → reiheMax[reihe]', () => {
    expect(getMaxFactor({ grosses1x1: true, reiheMax: { 3: 15 } }, 3)).toBe(15);
  });

  test('grosses1x1=true, reiheMax[reihe] fehlt → 20 (Fallback)', () => {
    expect(getMaxFactor({ grosses1x1: true, reiheMax: {} }, 7)).toBe(20);
  });

  test('grosses1x1=true, reiheMax[reihe]=0 → 20 (|| 20-Fallback)', () => {
    expect(getMaxFactor({ grosses1x1: true, reiheMax: { 3: 0 } }, 3)).toBe(20);
  });
});

describe('getQuestionWeight', () => {
  test('fehlende Stats → 5 (Neuling-Default)', () => {
    expect(getQuestionWeight({}, 3, 4)).toBe(5);
  });

  test('correct=0, wrong=0 → 5', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:0, wrong:0, consecutiveCorrect:0 } } }, 3, 4)).toBe(5);
  });

  test('consecutiveCorrect=6 → 1', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:6, wrong:0, consecutiveCorrect:6 } } }, 3, 4)).toBe(1);
  });

  test('consecutiveCorrect=5 → 2', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:5, wrong:0, consecutiveCorrect:5 } } }, 3, 4)).toBe(2);
  });

  test('consecutiveCorrect=3 → 3', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:3, wrong:0, consecutiveCorrect:3 } } }, 3, 4)).toBe(3);
  });

  test('consecutiveCorrect=1 → 5', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:1, wrong:0, consecutiveCorrect:1 } } }, 3, 4)).toBe(5);
  });

  test('nie korrekt, wrong=3 → min(4 + 3*2, 12) = 10', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:0, wrong:3, consecutiveCorrect:0 } } }, 3, 4)).toBe(10);
  });

  test('nie korrekt, wrong=20 → 12 (Cap)', () => {
    expect(getQuestionWeight({ 3: { 4: { correct:0, wrong:20, consecutiveCorrect:0 } } }, 3, 4)).toBe(12);
  });
});

describe('pickWeightedFactor', () => {
  afterEach(() => jest.restoreAllMocks());

  test('Math.random=0 → erster Faktor (0, seit #48)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    expect(pickWeightedFactor({}, 3, 5)).toBe(0);
  });

  test('Math.random=0.999 → letzter Faktor (maxF)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(pickWeightedFactor({}, 3, 5)).toBe(5);
  });

  // Zählt n Ziehungen mit festem Seed und prüft jede Häufigkeit gegen ihre Erwartung
  // n * Gewicht / Summe. Grenze: 4 Standardabweichungen der Binomialverteilung; mit dem
  // festen Seed ist das Ergebnis ohnehin in jedem Lauf gleich.
  function pruefeVerteilung(stats, gewichte, n, seed) {
    initSeededRNG(seed);
    const counts = gewichte.map(() => 0);
    for (let i = 0; i < n; i++) counts[pickWeightedFactor(stats, 3, gewichte.length - 1)]++;
    resetRNG();
    const summe = gewichte.reduce((a, b) => a + b, 0);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(n);
    counts.forEach((c, f) => {
      const p = gewichte[f] / summe;
      const erwartet = n * p, sd = Math.sqrt(n * p * (1 - p));
      expect(Math.abs(c - erwartet)).toBeLessThan(4 * sd);
    });
    return counts;
  }

  test('Statistik: gleiche Gewichte → Gleichverteilung über 1200 Ziehungen (Seed)', () => {
    pruefeVerteilung({}, [5, 5, 5, 5, 5, 5], 1200, 4711); // Faktoren 0 bis 5 (#48)
  });

  test('Statistik: ungleiche Gewichte → Häufigkeit folgt den Gewichten (Seed)', () => {
    // Faktor 2 oft falsch (Gewicht 12), Faktor 4 sechsmal richtig in Folge (Gewicht 1),
    // die übrigen ungeübt (Gewicht 5); Summe 33
    const stats = { 3: { 2: { correct: 0, wrong: 20, consecutiveCorrect: 0 },
                         4: { correct: 6, wrong: 0, consecutiveCorrect: 6 } } };
    const counts = pruefeVerteilung(stats, [5, 5, 12, 5, 1, 5], 3300, 4711);
    expect(counts[2]).toBeGreaterThan(2 * counts[0]);
    expect(counts[4]).toBeLessThan(counts[0] / 2);
  });
});
