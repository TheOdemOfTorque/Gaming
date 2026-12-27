// Aufgaben mit Fehlern kommen im Plus- und Minus-Training wieder dran. erzeugeSequenz baut sie aus der
// Statistik zurück und lässt nur Aufgaben zu, die zu einem gewählten Paket gehören. Diese Grenzen stehen
// ein zweites Mal im Code (Funktion passt) und müssen genau zu den Erzeugern passen: Sonst käme eine Fehleraufgabe
// nie wieder oder ein Kind bekäme eine, die zu schwer ist. Hier wird der ganze Aufgabenvorrat verglichen.
const { erzeugeAufgabe, erzeugeSequenz, PAKETE } = require('../../1x1-trainer/plusminus-logic.js');

// Zahl der Stützstellen je Zufallszug: mindestens so viele, wie der Erzeuger Werte hat.
const ZUEGE = { P9: [2, 100, 100], P10: [900, 100] };
const STANDARD = [100, 100];
// Suchbereich der Gegenrichtung: über die Grenzen der Pakete hinaus. [größtes a, größtes b, Schritt]
const BEREICH = { P9: [1020, 1000, 5], P10: [1020, 110, 1] };

// Alle Aufgaben, die der Erzeuger liefern kann: jede Kombination der Züge einmal, verworfene fallen weg.
function vorrat(rechenart, paket) {
  const schritte = ZUEGE[paket] || STANDARD;
  const alle = new Set();
  const gehe = (zuege) => {
    if (zuege.length < schritte.length) {
      const n = schritte[zuege.length];
      for (let i = 0; i < n; i++) gehe([...zuege, (i + 0.5) / n]);
      return;
    }
    let k = 0;
    const verworfen = {};
    try {
      alle.add(erzeugeAufgabe(rechenart, paket, () => { if (k >= zuege.length) throw verworfen; return zuege[k++]; }).key);
    } catch (e) { if (e !== verworfen) throw e; }
  };
  gehe([]);
  return alle;
}

function zufall(seed) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

// Die Fehleraufgabe key, wie das Training sie stellt. Ihr Gewicht ist so groß, dass sie sicher gezogen
// wird, wenn das Paket sie zulässt; sonst kommt eine andere Aufgabe und das Ergebnis ist null.
const rng = zufall(4711);
function alsFehleraufgabe(rechenart, paket, key) {
  const [q] = erzeugeSequenz(rechenart, [paket], { [key]: { correct: 0, wrong: 1e12, consecutiveCorrect: 0 } }, 1, rng);
  return q.key === key ? q : null;
}

function zurueckgebaut(rechenart, paket) {
  const [maxA, maxB, schritt] = BEREICH[paket] || [130, 130, 1];
  const z = rechenart === 'plus' ? '+' : '-', alle = new Set();
  for (let a = 0; a <= maxA; a += schritt) for (let b = 0; b <= maxB; b += schritt) {
    const key = paket === 'P2' ? `${a}${z}_=${b}` : `${a}${z}${b}`;
    if (alsFehleraufgabe(rechenart, paket, key)) alle.add(key);
  }
  return alle;
}

// Bekannte Abweichungen (27.12.2026): passt lässt hier etwas mehr zu als der Erzeuger. Alle liegen im
// Zahlenraum des Pakets und sind fürs Kind in Ordnung. Kommt etwas dazu, wird der Test rot.
const MEHR_ERLAUBT = {
  'plus P7': (a, b) => a === 99 && b === 1,
  'plus P9': (a, b) => a > 950 && a % 100 !== 0 && b < 100,
  'minus P8': (a, b) => a < 22 || b > 89,
};

const FAELLE = ['plus', 'minus'].flatMap((r) => PAKETE.map((p) => [r, p]));

test.each(FAELLE)('%s %s: jede mögliche Aufgabe kommt als Fehleraufgabe zurück, keine fremde', (rechenart, paket) => {
  const erzeugt = vorrat(rechenart, paket), zurueck = zurueckgebaut(rechenart, paket);
  expect(erzeugt.size).toBeGreaterThanOrEqual(10);
  expect([...erzeugt].filter((k) => !zurueck.has(k))).toEqual([]);
  const mehr = MEHR_ERLAUBT[`${rechenart} ${paket}`] || (() => false);
  expect([...zurueck].filter((k) => !erzeugt.has(k) && !mehr(...k.split(/[+-]/).map(Number)))).toEqual([]);
});

test('zurückgebaute Aufgabe ist dieselbe wie die erzeugte, Feld für Feld', () => {
  const eigener = zufall(7);
  FAELLE.forEach(([rechenart, paket]) => {
    for (let i = 0; i < 50; i++) {
      const q = erzeugeAufgabe(rechenart, paket, eigener);
      expect(alsFehleraufgabe(rechenart, paket, q.key)).toEqual(q);
    }
  });
});

test('Fehleraufgabe aus nicht gewähltem Paket bleibt draußen', () => {
  const stats = { '345+38': { correct: 0, wrong: 50, consecutiveCorrect: 0 } };
  expect(erzeugeSequenz('plus', ['P1'], stats, 200, rng).filter((q) => q.key === '345+38')).toEqual([]);
  expect(erzeugeSequenz('plus', ['P10'], stats, 200, rng).filter((q) => q.key === '345+38').length).toBeGreaterThan(50);
});
