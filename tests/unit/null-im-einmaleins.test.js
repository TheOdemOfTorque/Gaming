// #48: die 0 als Faktor in allen Einmaleins-Reihen (Marco, 16.12.2026).
// Geübt in Training, Blitz und Marathon; zählt nicht für „gemeistert“; Form „7 × 0“, „0 × 7“, „0 ÷ 7“.
const L = require('../../1x1-trainer/logic.js');
const klein = L.defaultSettings();

// Fester Seed: die Zufallszüge (Faktoren, Richtung, Auswahl) sind in jedem Lauf gleich.
beforeEach(() => L.initSeededRNG(48));
afterEach(() => L.resetRNG());

test('Training einer Reihe enthält die Aufgabe mit 0, alle Faktoren 0 bis 10', () => {
  for (let i = 0; i < 20; i++) {
    const seq = L.generateTrainingSequence({}, klein, [7]);
    expect(seq.some(p => p.b === 0)).toBe(true);
    seq.forEach(p => { expect(p.b).toBeGreaterThanOrEqual(0); expect(p.b).toBeLessThanOrEqual(10); });
  }
});

test('Leitner-Auswahl kann die 0 ziehen, nie außerhalb 0 bis 10', () => {
  const gezogen = new Set();
  for (let i = 0; i < 2000; i++) gezogen.add(L.pickWeightedFactor({}, 7, 10));
  expect([...gezogen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('Blitz zieht Faktoren von 0 bis zur Obergrenze', () => {
  const gezogen = new Set();
  for (let i = 0; i < 2000; i++) gezogen.add(L.blitzZahl(10));
  expect([...gezogen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('Marathon zieht die 0 statt der 1, sonst 2 bis zur Obergrenze', () => {
  const gezogen = new Set();
  for (let i = 0; i < 2000; i++) gezogen.add(L.marathonZahl(6));
  expect([...gezogen].sort((a, b) => a - b)).toEqual([0, 2, 3, 4, 5, 6]);
});

test('7 × 0 erscheint in beiden Richtungen, Ergebnis 0', () => {
  const formen = new Set();
  for (let i = 0; i < 200; i++) {
    const q = L.baueEinmaleinsFrage(7, 0, 'mult');
    expect(q.ans).toBe(0);
    formen.add(q.display);
  }
  expect([...formen].sort()).toEqual(['0 × 7 = ?', '7 × 0 = ?']);
});

test('0 ÷ 7: Ergebnis 0, die typische Falschantwort 7 steht zur Auswahl', () => {
  const q = L.baueEinmaleinsFrage(7, 0, 'div');
  expect(q.display).toBe('0 ÷ 7 = ?');
  expect(q.ans).toBe(0);
  expect(q.choices).toContain(7);
});

test('Auswahl bei 0-Aufgaben: vier verschiedene Zahlen ab 0, mit 0 und der Reihe', () => {
  for (const art of ['mult', 'div']) {
    for (let i = 0; i < 100; i++) {
      const q = L.baueEinmaleinsFrage(7, 0, art);
      expect(new Set(q.choices).size).toBe(4);
      expect(q.choices).toContain(0);
      expect(q.choices).toContain(7);
      q.choices.forEach(c => expect(c).toBeGreaterThanOrEqual(0));
    }
  }
});

test('Aufgaben ohne 0 bleiben unverändert in der Form „Reihe × Zahl“', () => {
  expect(L.baueEinmaleinsFrage(7, 3, 'mult')).toMatchObject({ display: '7 × 3 = ?', ans: 21 });
  expect(L.baueEinmaleinsFrage(7, 3, 'div')).toMatchObject({ display: '21 ÷ 7 = ?', ans: 3 });
});

test('Die 0 zählt nicht für „gemeistert“', () => {
  const stats = { 7: {} };
  for (let f = 1; f <= 10; f++) stats[7][f] = { correct: 6, wrong: 0, consecutiveCorrect: 6 };
  stats[7][0] = { correct: 0, wrong: 3, consecutiveCorrect: 0 };
  expect(L.reiheFortschritt(stats, klein, 7)).toMatchObject({ sicher: 10, gesamt: 10, gemeistert: true });
});

test('Eintippen: „0“ wird bei Ergebnis 0 sofort abgeschickt', () => {
  expect(L.sollAutoAbsenden('0', 0)).toBe(true);
});

test('Eine beantwortete ×0-Aufgabe macht die Reihe „geübt“, zählt aber nicht als sicher', () => {
  const stats = { 7: { 0: { correct: 6, wrong: 0, consecutiveCorrect: 6 } } };
  expect(L.reiheFortschritt(stats, klein, 7)).toEqual({ sicher: 0, gesamt: 10, gemeistert: false, geuebt: true });
});
