// Was die Vorlesehilfe in einer Runde sagt (UB14, UB14a und UB15, VH2 bis VH4).
// Spec: Vault dev/gaming/specs/Befunde der UI-Prüfung beheben Design.md
const A = require('../../1x1-trainer/ansage-logic.js');
const U = require('../../1x1-trainer/unterstufe-logic.js');
const P = require('../../1x1-trainer/plusminus-logic.js');
const L = require('../../1x1-trainer/logic.js');

const q = (display, ans) => ({ display, ans });
const EINMALEINS = [['7 × 8 = ?', 56, '7 mal 8'], ['56 ÷ 8 = ?', 7, '56 geteilt durch 8']];

test.each(EINMALEINS)('Einmaleins: %s', (display, ans, text) => {
  expect(A.aufgabe(display)).toBe(text);
  expect(A.loesung(q(display, ans))).toBe(`${text} gleich ${ans}`);
});

test.each([
  ['3 + □ = 8', 5, '3 plus wie viel gleich 8', '3 plus 5 gleich 8', '5'],
  ['9 − □ = 7', 2, '9 minus wie viel gleich 7', '9 minus 2 gleich 7', '2'],
  ['0,35 + □ = 1', 0.65, '0 Komma 3 5 plus wie viel gleich 1', '0 Komma 3 5 plus 0 Komma 6 5 gleich 1', '0 Komma 6 5'],
  ['2/3 = □/12', 8, '2 Drittel gleich wie viel Zwölftel', '2 Drittel gleich 8 Zwölftel', '8'],
  ['3/4 = 9/□', 12, '3 Viertel gleich 9 durch wie viel', '3 Viertel gleich 9 Zwölftel', '12'],
  ['□² = 361', 19, 'wie viel hoch 2 gleich 361', '19 hoch 2 gleich 361', '19'],
  ['1/25 = □ %', 4, 'ein Fünfundzwanzigstel gleich wie viel Prozent', 'ein Fünfundzwanzigstel gleich 4 Prozent', '4'],
  ['6/21 ganz kürzen mit □', 3, '6 Einundzwanzigstel ganz kürzen mit wie viel', '6 Einundzwanzigstel ganz kürzen mit 3', '3'],
  ['694,4 : 10 = ?', 69.44, '694 Komma 4 geteilt durch 10', '694 Komma 4 geteilt durch 10 gleich 69 Komma 4 4', '69 Komma 4 4'],
])('%s', (display, ans, aufgabe, loesung, zahl) => {
  expect(A.aufgabe(display)).toBe(aufgabe);
  expect(A.loesung(q(display, ans))).toBe(loesung);
  expect(A.rueckmeldung(q(display, ans), { ok: false, kurz: false })).toBe(`Leider nicht. ${loesung}.`);
  expect(A.rueckmeldung(q(display, ans), { ok: false, kurz: true })).toBe(`Nein, ${zahl}.`);
});

test('Rückmeldung: richtig, falsch und übersprungen', () => {
  const a = q('7 × 8 = ?', 56);
  expect(A.rueckmeldung(a, { ok: true, kurz: false })).toBe('Richtig.');
  expect(A.rueckmeldung(a, { ok: true, kurz: true })).toBe('Richtig.');
  expect(A.rueckmeldung(a, { ok: false, kurz: false })).toBe('Leider nicht. 7 mal 8 gleich 56.');
  expect(A.rueckmeldung(a, { ok: false, kurz: true })).toBe('Nein, 56.');
  expect(A.rueckmeldung(a, { ok: false, kurz: true, langsam: true })).toBe('Zu langsam, 56.');
});

// Jedes Paket: die Lösung ist gefüllt, und kein Rechenzeichen bleibt als Zeichen stehen.
const PAKETE = [
  ...['plus', 'minus'].flatMap(b => Object.keys(P.PAKET_INFO).map(p => [b, p, P])),
  ...Object.entries(U.PAKETE_JE_BEREICH).flatMap(([b, ps]) => ps.map(p => [b, p, U])),
];
const ZEICHEN = /[□_×÷·²/%−+=?:]/;
test.each(PAKETE)('%s %s: 200 Aufgaben ohne Zeichen, Lösung ohne „wie viel“', (bereich, paket, logik) => {
  for (let i = 0; i < 200; i++) {
    const roh = logik.erzeugeAufgabe(bereich, paket, Math.random);
    const a = { ...roh, display: roh.luecke ? roh.display.replace('_', '□') : roh.display }; // wie pmFrage
    expect(A.aufgabe(a.display)).not.toMatch(ZEICHEN);
    const text = A.loesung(a);
    expect(text).not.toMatch(ZEICHEN);
    expect(text).not.toContain('wie viel');
    expect(text).not.toMatch(/\d,\d|  /);
    // gefüllt: Ohne die Lösung wäre es derselbe Text wie die Aufgabe.
    expect(text).not.toBe(A.aufgabe(a.display));
  }
});

test.each(['mult', 'div', 'gemischt'])('Einmaleins %s: 200 Aufgaben in Worten', art => {
  for (let i = 0; i < 200; i++) {
    const a = 1 + i % 20, b = i % 11;
    const f = L.baueEinmaleinsFrage(a, b, art === 'gemischt' ? (i % 2 ? 'mult' : 'div') : art);
    expect(A.aufgabe(f.display)).toMatch(/^\d+ (mal|geteilt durch) \d+$/);
    expect(A.loesung(f)).toMatch(new RegExp(`^\\d+ (mal|geteilt durch) \\d+ gleich ${f.ans}$`));
  }
});
