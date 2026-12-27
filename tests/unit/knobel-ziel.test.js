// Zielzahl, Logik (Spec „Zielzahl Design“, Z1 bis Z9). Den kürzesten Weg rechnet der Test selbst nach.
const L = require('../../knobel/knobel-logic.js');
const P = require('../../1x1-trainer/profil-logic.js');

const p52 = { zahlen: [4, 6, 7, 10], ziel: 52, kuerzester: 2 };
const s = (i, op, j) => ({ i, op, j });

// Alle Werte, die mit höchstens n Rechnungen aus den Karten entstehen (absichtlich ohne Abkürzungen)
function erreichbar(karten, n, raus = new Set()) {
  karten.forEach((a, i) => karten.forEach((b, j) => {
    if (i === j) return;
    for (const v of [a + b, a - b, a * b, b ? a / b : -1]) {
      if (v < 0 || v > 9999 || !Number.isInteger(v)) continue;
      raus.add(v);
      if (n > 1 && karten.length > 2) erreichbar([...karten.filter((_, k) => k !== i && k !== j), v], n - 1, raus);
    }
  }));
  return raus;
}

test.each([[1, 3, [1, 2]], [2, 4, [2, 3]], [3, 4, [2, 3]], [4, 5, [3, 4]], [5, 5, [3, 4]]])('Stufe %i: %i Zahlen, der kürzeste Weg stimmt und liegt in %j', (stufe, n, wege) => {
  const gesehen = new Set();
  for (let seed = 0; seed < 25; seed++) {
    const p = L.generatePuzzle('ziel', stufe, seed);
    expect(p).toEqual(L.generatePuzzle('ziel', stufe, seed));
    expect(p).toMatchObject({ modus: 'ziel', stufe, seed });
    expect(new Set([...p.zahlen, p.ziel]).size).toBe(n + 1);
    expect(erreichbar(p.zahlen, p.kuerzester).has(p.ziel)).toBe(true);
    if (p.kuerzester > 1) expect(erreichbar(p.zahlen, p.kuerzester - 1).has(p.ziel)).toBe(false);
    gesehen.add(p.kuerzester);
  }
  expect([...gesehen].sort()).toEqual(wege);
});

test('Rechnen: was nicht geht, nennt den Grund', () => {
  expect(L.zielRechne(8, '÷', 2)).toEqual({ wert: 4 });
  expect(L.zielRechne(0, '÷', 5)).toEqual({ wert: 0 });
  expect(L.zielRechne(9999, '+', 0)).toEqual({ wert: 9999 });
  expect(L.zielRechne(7, '÷', 2)).toEqual({ satz: '7 ÷ 2 geht nicht auf.' });
  expect(L.zielRechne(4, '−', 9)).toEqual({ satz: '4 − 9 geht hier nicht, das Ergebnis wäre kleiner als 0.' });
  expect(L.zielRechne(0, '÷', 0)).toEqual({ satz: 'Durch 0 kann man nicht teilen.' });
  expect(L.zielRechne(200, '×', 50)).toEqual({ satz: 'Das wird zu groß. Probier etwas anderes.' });
});

test('Stand: Ergebnis auf dem Platz der zweiten Karte, jeder Weg zählt', () => {
  expect(L.zielStand(p52, [s(1, '+', 2)])).toEqual({ karten: [4, null, 13, 10], geloest: false, satz: null });
  expect(L.zielStand(p52, [s(1, '+', 2), s(0, '×', 2)])).toMatchObject({ karten: [null, null, 52, 10], geloest: true });
  expect(L.zielStand(p52, [s(1, '×', 2), s(3, '+', 2)])).toMatchObject({ geloest: true });
  expect(L.zielStand({ zahlen: [3, 5, 9], ziel: 52 }, [s(0, '×', 1), s(1, '−', 2)]).satz).toBe('Das ist 6, gesucht ist 52. Nimm einen Schritt zurück.');
  for (const falsch of [[s(0, '+', 0)], [s(0, '+', 4)], [s(0, '^', 1)], [s(0, '+', 1), s(0, '+', 2)], [s(0, '−', 1)], [null], 'x']) expect(L.zielStand(p52, falsch)).toBeNull();
});

test('Tipp: erste Rechnung eines kürzesten Weges, in der Sackgasse zurück', () => {
  for (const stufe of [1, 3, 5]) for (let seed = 0; seed < 20; seed++) {
    const p = L.generatePuzzle('ziel', stufe, seed), weg = [];
    while (!L.zielStand(p, weg).geloest) {
      const t = L.zielTipp(p, weg), karten = L.zielStand(p, weg).karten;
      expect(t.satz).toBe(`Probier ${t.a} ${t.op} ${t.b}.`);
      expect([karten[t.i], karten[t.j]]).toEqual([t.a, t.b]);
      weg.push(s(t.i, t.op, t.j));
      expect(weg.length).toBeLessThanOrEqual(p.kuerzester);
    }
    expect(weg.length).toBe(p.kuerzester);
  }
  expect(L.zielTipp({ zahlen: [3, 5, 9], ziel: 50 }, [s(0, '×', 1)])).toEqual({ zurueck: true, satz: 'So geht es nicht mehr auf. Nimm einen Schritt zurück.' });
});

test('Ein Tipp zählt je Stand einmal, egal auf welchem Platz die Zahlen liegen; die Sackgasse zählt nie', () => {
  let g = L.zielTippZaehlen([], p52, []);
  g = L.zielTippZaehlen(g, p52, []);
  g = L.zielTippZaehlen(g, p52, [s(1, '+', 2)]);
  g = L.zielTippZaehlen(g, p52, [s(2, '+', 1)]);
  expect(g).toHaveLength(2);
  // Hier liegen dieselben Zahlen nach 6 + 7 und 7 + 6 in anderer Reihenfolge
  const gemischt = { zahlen: [6, 4, 7, 10], ziel: 52 };
  g = L.zielTippZaehlen([], gemischt, [s(0, '+', 2)]);
  expect(L.zielTippZaehlen(g, gemischt, [s(2, '+', 0)])).toHaveLength(1);
  expect(L.zielTippZaehlen([], { zahlen: [3, 5, 9], ziel: 50 }, [s(0, '×', 1)])).toEqual([]);
});

test('Speicher: Eine unmögliche Rechnung verwirft nur das laufende Rätsel', () => {
  const stand = laufend => L.knobelMigration({ stufe: { mauer: 3 }, geloest: { mauer: 9 }, laufend });
  const lauf = { modus: 'ziel', stufe: 2, seed: 11, schritte: [s(0, '+', 1)], getippt: ['2,3'], tipps: 1 };
  expect(stand(lauf).laufend).toEqual(lauf);
  expect(stand({ ...lauf, getippt: 'x' }).laufend).toBeNull();
  expect(stand({ ...lauf, schritte: [s(0, '+', 1), s(0, '+', 1)] }).laufend).toBeNull();
  expect(stand({ ...lauf, seed: null }).laufend).toBeNull();
  expect(stand({ ...lauf, schritte: null })).toMatchObject({ stufe: { mauer: 3, ziel: 1 }, geloest: { mauer: 9, ziel: 0 }, laufend: null });
  expect(L.GEN_VERSION).toBe(2);
});

test('Ein schon gelöstes Rätsel wird nicht fortgesetzt', () => {
  const p = L.generatePuzzle('ziel', 1, 3), weg = [];
  while (!L.zielStand(p, weg).geloest) { const t = L.zielTipp(p, weg); weg.push(s(t.i, t.op, t.j)); }
  expect(L.knobelMigration({ laufend: { modus: 'ziel', stufe: 1, seed: 3, schritte: weg, getippt: [] } }).laufend).toBeNull();
});

test('Tagesrätsel: gleiche Wahl wie bisher', () => {
  const m = ['plus', 'mauer', 'kaefige'];
  for (const tag of ['2026-12-27', '2027-01-01', '2027-02-14']) expect(L.tagesModus(tag, m)).toBe(m[L.dailySeed(tag, 'wahl') % 3]);
});

test('Sichtbar ab Klasse 5 und ohne Klasse, in 3 und 4 mit dem Schalter, dort ohne Tagesrätsel', () => {
  const k = (klasse, ...zusatz) => { const { ziel, zielTagesraetsel } = P.inhalteFuer({ klasse, zusatz }).knobel; return [ziel.length, zielTagesraetsel]; };
  expect([k(5), k(null), k(4, 'unterstufe'), k(3, 'unterstufe'), k(4), k(2, 'unterstufe'), k(1)])
    .toEqual([[5, true], [5, true], [5, false], [5, false], [0, false], [0, false], [0, false]]);
});
