// Antworten verraten nichts, Klasse 5 und 6 (AN1 bis AN5, AN9, AN10). Rest: antworten-verraten-nichts.test.js.
const { messe } = require('./helfer/antworten-messung');
messe(name => !/^(Einmaleins|plus|minus) /.test(name));

test('AN23: In D2 stehen auch Kommafehler um zwei Stellen, ein typischer Fehler bleibt dabei', () => {
  const L = require('../../1x1-trainer/logic.js'), U = require('../../1x1-trainer/unterstufe-logic.js');
  const rng = L.mulberry32(23), kommt = { 100: 0, 0.01: 0 };
  for (let i = 0; i < 5000; i++) {
    const q = U.erzeugeAufgabe('komma', 'D2', rng), falsche = U.ablenker(q, rng), typisch = U.typischeFehler(q).fest.map(U.formatZahl);
    for (const f of [100, 0.01]) if (falsche.some(x => Math.abs(x - q.ans * f) < 1e-6) && !typisch.includes(U.formatZahl(q.ans * f))) kommt[f]++;
  }
  expect(kommt[100]).toBeGreaterThan(250);
  expect(kommt[0.01]).toBeGreaterThan(250);
});
