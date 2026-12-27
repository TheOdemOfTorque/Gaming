// Plus-Pyramiden (#38): eigener Knobel-Modus „plus“, nur Addition, Zahlenraum je Stufe.
const K = require('../../knobel/knobel-logic.js');

const TABELLE = {
  1: { n: 2, fmin: 1, fmax: 10, max: 20 },
  2: { n: 3, fmin: 1, fmax: 5, max: 20 },
  3: { n: 3, fmin: 5, fmax: 25, max: 100 },
  4: { n: 4, fmin: 2, fmax: 12, max: 100 },
  5: { n: 5, fmin: 10, fmax: 60, max: 1000 },
};

describe('Stufen der Plus-Pyramiden', () => {
  test.each(Object.keys(TABELLE).map(Number))('Stufe %i: Breite, Basiswerte, nur Plus', (s) => {
    const P = K.STUFEN.plus[s];
    expect(P.n).toBe(TABELLE[s].n);
    expect(P.fmin).toBe(TABELLE[s].fmin);
    expect(P.fmax).toBe(TABELLE[s].fmax);
    expect(P.max).toBe(TABELLE[s].max);
    expect(P.regeln.slice(1).every((r) => r === 'add')).toBe(true);
  });
});

describe('generatePuzzle("plus")', () => {
  test.each([1, 2, 3, 4, 5])('Stufe %i: 200 Seeds, lösbar ohne Raten, Spitze im Zahlenraum', (s) => {
    for (let seed = 1; seed <= 200; seed++) {
      const p = K.generatePuzzle('plus', s, seed);
      expect(p.modus).toBe('plus');
      expect(p.n).toBe(TABELLE[s].n);
      p.loesung.forEach((row) => row.forEach((v) => {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(1);
        expect(v).toBeLessThanOrEqual(TABELLE[s].max);
      }));
      expect(K.logicSolvePyramid(p).geloest).toBe(true);
      // mindestens ein Stein ist leer
      expect(p.gegeben.some((row) => row.some((v) => v === null))).toBe(true);
    }
  });
  test('deterministisch je Seed', () => {
    expect(K.generatePuzzle('plus', 3, 99).gegeben).toEqual(K.generatePuzzle('plus', 3, 99).gegeben);
  });
  test('checkSolution, istFest und festerWert funktionieren wie bei der Mauer', () => {
    const p = K.generatePuzzle('plus', 2, 5);
    const eingabe = p.gegeben.map((row, r) => row.map((v, c) => (v === null ? p.loesung[r][c] : null)));
    expect(K.checkSolution('plus', p, eingabe).richtig).toBe(true);
    const leer = p.gegeben.findIndex((row) => row.some((v) => v === null));
    const c = p.gegeben[leer].findIndex((v) => v === null);
    expect(K.istFest('plus', p, leer, c)).toBe(false);
    // Seed 5, Stufe 2: gegeben ist [[4, null, 2], [8, null], [null]]
    expect(p.gegeben).toEqual([[4, null, 2], [8, null], [null]]);
    expect(K.istFest('plus', p, 0, 0)).toBe(true);
    expect(K.festerWert('plus', p, 0, 0)).toBe(4);
    expect(K.festerWert('plus', p, 1, 0)).toBe(8);
    expect(K.festerWert('plus', p, 0, 1)).toBeNull();
  });
  test('findHint liefert einen leeren Stein mit seinem Lösungswert', () => {
    const p = K.generatePuzzle('plus', 4, 8);
    const eingabe = p.gegeben.map((row) => row.map(() => null));
    const h = K.findHint('plus', p, eingabe);
    expect(p.gegeben[h.r][h.c]).toBeNull();
    expect(h.wert).toBe(p.loesung[h.r][h.c]);
    expect(h).toEqual({ r: 0, c: 0, wert: 3 }); // Seed 8, Stufe 4: erster ableitbarer Stein
  });
  test('findHint überspringt richtig ausgefüllte und feste Steine', () => {
    const p = K.generatePuzzle('plus', 4, 8); // gegeben [[null, 8, null, null], [11, 13, 14], ...]
    const eingabe = p.gegeben.map((row) => row.map(() => null));
    eingabe[0][0] = p.loesung[0][0];
    const h = K.findHint('plus', p, eingabe);
    expect(p.gegeben[h.r][h.c]).toBeNull();
    expect(eingabe[h.r][h.c]).toBeNull();
    expect(h).toEqual({ r: 0, c: 2, wert: 5 });
  });
});

describe('istMauer', () => {
  test.each([['mauer', true], ['plus', true], ['kaefige', false], [undefined, false]])('%p → %p', (m, ok) => {
    expect(K.istMauer(m)).toBe(ok);
  });
});

describe('Knobel-Spielstand mit Plus', () => {
  test('Standard hat Stufe und Bestzeiten für plus', () => {
    const d = K.defaultKnobelState();
    expect(d.stufe.plus).toBe(1);
    expect(d.bestSek.plus).toEqual({});
  });
  test('Migration ergänzt plus und behält laufendes Plus-Rätsel', () => {
    const alt = K.defaultKnobelState();
    delete alt.stufe.plus; delete alt.bestSek.plus;
    const p = K.generatePuzzle('plus', 2, 3);
    alt.laufend = { modus: 'plus', stufe: 2, seed: 3, eingabe: p.gegeben.map((r) => r.map(() => null)) };
    const s = K.knobelMigration(alt);
    expect(s.stufe.plus).toBe(1);
    expect(s.laufend.modus).toBe('plus');
  });
});

describe('computeKnobelXP für plus', () => {
  test('gibt XP wie die Mauer', () => {
    const mauer = K.computeKnobelXP({ modus: 'mauer', stufe: 3 }, 0);
    expect(mauer).toEqual({ xp: 55, gedeckelt: false, basis: 55 });
    expect(K.computeKnobelXP({ modus: 'plus', stufe: 3 }, 0)).toEqual(mauer);
  });
});
