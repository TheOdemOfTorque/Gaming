// Zahlenjagd, reine Spiellogik (Spec „Zahlenjagd Design“, T1 bis T7). Die Abnahmetests des Test Engineers
// (jagd-abnahme.test.js) prüfen dieselben Regeln unabhängig über 1.000 Startwerte.
const J = require('../../zahlenjagd/jagd-logic.js');
const reihe = zahl => ({ art: 'reihe', zahl });
const ALLE = [2, 5, 10, 3, 4, 6, 7, 8, 9].map(reihe);

function zufall(seed) { // mulberry32
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function ziehe(regel, seed, anzahl) { // niemand tippt, höchstens sechs sichtbar
  const z = zufall(seed), w = J.neueWelle(regel), sichtbar = [], folge = [];
  for (let i = 0; i < anzahl; i++) {
    if (sichtbar.length === 6) sichtbar.shift();
    const n = J.naechsteZahl(w, sichtbar, z);
    sichtbar.push(n); folge.push(n);
  }
  return folge;
}

describe('Regeln einer Runde', () => {
  test.each([1, 2, 3])('Stufe %i: jede Reihe dabei, nie zweimal hintereinander', stufe => {
    for (let s = 0; s < 200; s++) {
      const zahlen = J.regelnFuerRunde(stufe, zufall(s)).map(r => r.zahl);
      expect(zahlen).toHaveLength(5);
      expect(new Set(zahlen).size).toBe(3);
      zahlen.forEach((n, i) => { if (i) expect(n).not.toBe(zahlen[i - 1]); });
    }
  });
  test('Es gibt genau die Stufen 1 bis 3', () => { expect(Object.keys(J.STUFEN)).toEqual(['1', '2', '3']); });
});

describe('Zahlen einer Welle', () => {
  test.each(ALLE)('$zahl: je Vierergruppe zwei passende, nichts doppelt sichtbar', regel => {
    for (let s = 0; s < 50; s++) {
      const folge = ziehe(regel, s, 40);
      for (let i = 0; i < 40; i += 4) expect(folge.slice(i, i + 4).filter(n => n % regel.zahl === 0)).toHaveLength(2);
      for (let i = 0; i < 40; i++) expect(new Set(folge.slice(i, i + 6)).size).toBe(Math.min(6, 40 - i));
    }
  });
  test('Bereich: Reihe bis zum Zehnfachen, falsche höchstens 2 daneben', () => {
    const zahlen = new Set(ziehe(reihe(7), 3, 2000));
    expect(Math.min(...zahlen)).toBe(5);
    expect(Math.max(...zahlen)).toBe(70);
    expect(zahlen.has(10)).toBe(false); // 3 von 7 und 4 von 14 entfernt
  });
  test('10er-Reihe: auch die Zahlen mit 5, aber nicht 1 und 2', () => {
    const zahlen = new Set(ziehe(reihe(10), 3, 2000));
    expect([5, 15, 95].every(n => zahlen.has(n))).toBe(true);
    expect([1, 2, 7, 13].some(n => zahlen.has(n))).toBe(false);
  });
  test('Eine gefangene Zahl kommt in der Welle nicht wieder, in der nächsten schon', () => {
    const w = J.neueWelle(reihe(2)), z = zufall(5);
    J.fange(w, 4);
    for (let i = 0; i < 300; i++) expect(J.naechsteZahl(w, [], z)).not.toBe(4);
    expect(ziehe(reihe(2), 5, 300)).toContain(4);
  });
  test('Keine passende frei: null, danach geht die Vierergruppe unverändert weiter', () => {
    const w = J.neueWelle(reihe(3)), z = zufall(2);
    [3, 6, 9, 12, 15].forEach(n => J.fange(w, n));
    const passende = [18, 21, 24, 27, 30], gruppe = [];
    let wartete = 0;
    while (gruppe.length < 4) {
      const n = J.naechsteZahl(w, passende, z);
      if (n !== null) { gruppe.push(n); continue; }
      wartete++;
      expect(J.naechsteZahl(w, passende, z)).toBeNull();
      const frei = J.naechsteZahl(w, passende.slice(1), z);
      expect(frei).toBe(18);
      gruppe.push(frei);
    }
    expect(wartete).toBe(2);
    expect(gruppe.filter(n => n % 3 === 0)).toHaveLength(2);
  });
});

describe('Texte', () => {
  test('Regel in zwei Teilen und als Satz', () => {
    expect(J.regelTeile(reihe(3))).toEqual({ oben: 'Fang die Zahlen aus der', kern: '3er-Reihe' });
    expect(J.regelText(reihe(3))).toBe('Fang die Zahlen aus der 3er-Reihe');
  });
  test.each([
    [reihe(3), 14, { unten: 12, oben: 15, faktorUnten: 4, faktorOben: 5, begruendung: null }, '14 passt nicht: 4 × 3 = 12, 5 × 3 = 15'],
    [reihe(3), 2, { unten: null, oben: 3, faktorUnten: null, faktorOben: 1, begruendung: 'Die 3er-Reihe beginnt bei 3.' }, '2 passt nicht: Die 3er-Reihe beginnt bei 3.'],
  ])('Erklärung %j, %i: Teile fürs Bild und voller Satz', (regel, zahl, teile, satz) => {
    expect(J.erklaerungTeile(regel, zahl)).toEqual(teile);
    expect(J.erklaerung(regel, zahl)).toBe(satz);
  });
  test('Teile und Satz nennen für jede falsche Zahl dieselben Werte', () => {
    ALLE.forEach(regel => new Set(ziehe(regel, 1, 1500)).forEach(n => {
      if (n % regel.zahl === 0) return;
      const t = J.erklaerungTeile(regel, n), satz = J.erklaerung(regel, n);
      if (t.begruendung) expect(satz.endsWith(t.begruendung)).toBe(true);
      expect(t.oben - n).toBeLessThan(regel.zahl); expect(t.oben).toBe(t.faktorOben * regel.zahl); if (t.unten) expect(satz).toContain(`${t.faktorUnten} × ${regel.zahl} = ${t.unten}`);
    }));
  });
  test('Ergebnis', () => {
    expect([3, 2, 1].map(J.endeTitel)).toEqual(['Super gejagt!', 'Gut gejagt!', 'Geschafft!']);
    expect([0, 1, 4].map(J.endeText)).toEqual(['30 Zahlen gefangen, alle richtig!', '30 Zahlen gefangen, 1 passte nicht', '30 Zahlen gefangen, 4 passten nicht']);
  });
  test('Knifflig: die ersten drei verschiedenen, andere Regel zählt eigens', () => {
    const f = (zahl, r) => ({ regel: reihe(r), zahl });
    expect(J.knifflige([f(14, 4), f(14, 4), f(14, 3), f(5, 4), f(7, 6)])).toEqual([f(14, 4), f(14, 3), f(5, 4)]);
    expect(J.kniffligText(reihe(4), 14)).toBe('14 ist nicht in der 4er-Reihe');
  });
});

test('Medaillen', () => { expect([0, 2, 3, 6, 7, 100].map(J.medaillen)).toEqual([3, 3, 2, 2, 1, 1]); });

describe('Speicher', () => {
  const LEER = { v: 1, tutorialGesehen: false, rekorde: {} };
  test.each([[null], [''], ['kaputt'], ['null'], ['[]'], ['{"rekorde":[]}']])('%p: leerer Stand', t => { expect(J.ladeStand(t)).toEqual(LEER); });
  test('Unsinnige Rekorde fallen weg, gültige bleiben', () => {
    const gut = { medaillen: 2, fehler: 4 };
    expect(J.ladeStand(JSON.stringify({ tutorialGesehen: true, rekorde: { 1: { medaillen: 9, fehler: 1 }, 2: gut, 3: { medaillen: 3, fehler: -1 }, 4: gut, 7: gut } })))
      .toEqual({ v: 1, tutorialGesehen: true, rekorde: { 2: gut } });
  });
  test('Nur weniger Fehler sind ein neuer Rekord, das erste Ergebnis immer', () => {
    const erst = J.mitErgebnis(LEER, 2, 4);
    expect(erst).toEqual({ neuerRekord: true, stand: { ...LEER, rekorde: { 2: { medaillen: 2, fehler: 4 } } } });
    expect(LEER.rekorde).toEqual({});
    expect(J.mitErgebnis(erst.stand, 2, 4)).toEqual({ neuerRekord: false, stand: erst.stand });
    expect(J.mitErgebnis(erst.stand, 2, 1).stand.rekorde[2]).toEqual({ medaillen: 3, fehler: 1 });
  });
});

describe('Nachricht jagd:init', () => {
  test('gültig: Stufen und Thema', () => {
    expect(J.leseInit({ type: 'jagd:init', stufen: [1, 2, 3], thema: 'dino' })).toEqual({ stufen: [1, 2, 3], thema: 'dino' });
    expect(J.leseInit({ type: 'jagd:init', stufen: [1, 2, 3, 4], thema: 'dino' }).stufen).toEqual([1, 2, 3]); // unbekannte Stufen fallen weg
  });
  test.each([[undefined], ['mond'], [7]])('Thema %p: Nacht', thema => {
    expect(J.leseInit({ type: 'jagd:init', stufen: [1], thema })).toEqual({ stufen: [1], thema: 'nacht' });
  });
  test.each([[null], ['x'], [{}], [{ type: 'knobel:init', stufen: [1] }], [{ type: 'jagd:init' }], [{ type: 'jagd:init', stufen: '123' }], [{ type: 'jagd:init', stufen: [] }], [{ type: 'jagd:init', stufen: [4] }]])(
    '%j ändert nichts', d => { expect(J.leseInit(d)).toBeNull(); });
});
