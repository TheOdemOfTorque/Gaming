// Misst für „Antworten verraten nichts“ je Aufgabenart 20.000 Aufgaben (AN1 bis AN5, AN7, AN9, AN10).
// Auf zwei Testdateien verteilt, damit Jest sie gleichzeitig rechnet. Wer nur die vier Zahlen vergleicht und nicht rechnet, trifft höchstens in 35 % der Fälle.
const L = require('../../../1x1-trainer/logic.js');
const P = require('../../../1x1-trainer/plusminus-logic.js');
const U = require('../../../1x1-trainer/unterstufe-logic.js');

const N = +(process.env.ANZAHL || 20000), GRENZE = 35;
// Vom PO bestätigte Ausnahmen (Spec, Abschnitt 6): Paket → [gemessen höchstens, Wert in 2.19]
const AUSNAHMEN = {};

const gemerkt = new Map(); // formatZahl millionenfach aufgerufen
const text = x => { let t = gemerkt.get(x); if (t === undefined) gemerkt.set(x, t = U.formatZahl(x)); return t; };
const sortiert = c => [...c].sort((x, y) => x - y);
const beste = (c, wert) => { const w = c.map(wert), m = Math.max(...w); return c.filter((_, i) => m - w[i] < 1e-9); };
const abstand = (c, x) => Math.min(...c.filter(y => y !== x).map(y => Math.abs(y - x)));
const endziffer = x => text(x).slice(-1);
const nachkomma = x => (text(x).split(',')[1] || '').length;
const gleiche = (c, x, f) => c.filter(y => f(y) === f(x)).length;
const TRICKS = {
  kleinste: c => [sortiert(c)[0]],
  zweitkleinste: c => [sortiert(c)[1]],
  zweitgrößte: c => [sortiert(c)[2]],
  größte: c => [sortiert(c)[3]],
  'Mitte der vier': c => {
    const mittel = c.reduce((s, y) => s + y, 0) / 4;
    const mitte = beste(c, x => -c.reduce((s, y) => s + Math.abs(x - y), 0));
    return beste(mitte, x => -Math.abs(x - mittel));
  },
  'engster Nachbar': c => beste(c, x => -abstand(c, x)),
  Einzelgänger: c => beste(c, x => abstand(c, x)),
  'häufigste Endziffer': c => beste(c, x => gleiche(c, x, endziffer)),
  'seltenste Endziffer': c => beste(c, x => -gleiche(c, x, endziffer)),
  'häufigste Nachkommastellen': c => beste(c, x => gleiche(c, x, nachkomma)),
};

const einmaleins = (max, art) => () => { const a = L.rnd(1, max), b = L.blitzZahl(max); return { a, b, art, ...L.baueEinmaleinsFrage(a, b, art) }; };
const FAELLE = [
  ['Einmaleins klein mal', einmaleins(10, 'mult')], ['Einmaleins klein geteilt', einmaleins(10, 'div')],
  ['Einmaleins groß mal', einmaleins(20, 'mult')], ['Einmaleins groß geteilt', einmaleins(20, 'div')],
  ...['plus', 'minus'].flatMap(b => P.PAKETE.map(p => [`${b} ${p}`, rng => {
    const q = P.erzeugeAufgabe(b, p, rng); return { ...q, art: 'pm', choices: [q.ans, ...P.ablenker(q, rng)] };
  }])),
  ...U.BEREICHE.flatMap(b => U.PAKETE_JE_BEREICH[b].map(p => [`${b} ${p}`, rng => {
    const q = U.erzeugeAufgabe(b, p, rng); return { q, ans: q.ans, display: q.display, art: 'us', choices: [q.ans, ...U.ablenker(q, rng)] };
  }])),
];

// Kandidaten für die falschen Antworten im Einmaleins, Stand 2.19
function kandidaten219(a, b, art) {
  const ans = art === 'div' ? b : a * b, k = new Set();
  if (art === 'div') for (let d = -3; d <= 4; d++) k.add(b + d);
  else {
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [0, 2]]) if (a + x > 0 && b + y > 0) k.add((a + x) * (b + y));
    for (const d of [1, 2, 3, 5, a, b]) { k.add(ans + d); k.add(ans - d); }
  }
  if (b === 0) k.add(a);
  return new Set([...k].filter(x => x > 0 && x !== ans));
}
const gueltig = (x, ans) => x != null && Number.isFinite(x) && x > 0 && text(x) !== text(ans) && Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-6;
// Glatte Aufgaben in P6 und P9: Schrittweite der Antworten, sonst 0
const schrittweite = (paket, a, b) => !/^P[69]$/.test(paket) || a % 10 || b % 10 ? 0 : paket === 'P9' && a % 100 === 0 && b % 100 === 0 ? 100 : 10;
const kommaVerschoben = (x, ans) => [10, 100, 0.1, 0.01].some(f => Math.abs(x - ans * f) < 1e-6);
function maengel({ ans, choices, art, a, b, q, paket }) {
  const falsche = choices.filter(x => x !== ans), m = [];
  if (choices.length !== 4 || falsche.length !== 3 || new Set(choices.map(text)).size !== 4) m.push('AN4 nicht vier verschiedene');
  if (choices.some(x => !(x >= 0) || Math.abs(x * 1000 - Math.round(x * 1000)) > 1e-6)) m.push('AN4 negativ oder mehr als drei Nachkommastellen');
  if (art !== 'pm' && falsche.includes(0)) m.push('AN5 falsche 0');
  const s = art === 'pm' ? schrittweite(paket, a, b) : 0;
  if (s && choices.some(x => x % s)) m.push('AN18, AN19 nicht glatt');
  if (s && falsche.some(x => Math.abs(x - ans) > 3 * s)) m.push('AN18, AN19 mehr als drei Schritte daneben');
  if (art === 'pm' && !s && falsche.some(x => !Number.isInteger(x) || Math.abs(x - ans) > (ans < 10 ? 3 : 12))) m.push('AN7 zu weit daneben');
  if (art === 'mult' || art === 'div') {
    const k = kandidaten219(a, b, art);
    if (falsche.some(x => !k.has(x))) m.push('AN6 kein Kandidat aus 2.19');
    if (b === 0 && !falsche.includes(a)) m.push('AN6 die Reihe fehlt bei 0');
  }
  if (art === 'us') {
    const f = U.typischeFehler(q), nur = l => (l || []).filter(x => gueltig(x, ans)).map(text), fest = nur(f.fest), kand = nur(f.kandidaten);
    if (fest.length && !falsche.some(x => fest.includes(text(x)))) m.push('AN9 kein typischer Fehler');
    const nah = x => (x >= ans / 2 - 1e-9 && x <= ans * 2 + 1e-9) || (ans < 10 && Math.abs(x - ans) <= (ans < 1 ? 1 : 3) + 1e-9);
    if (falsche.some(x => !nah(x) && !(q.paket === 'D2' && kommaVerschoben(x, ans)) && !fest.includes(text(x)) && !kand.includes(text(x)))) m.push('AN10 unglaubwürdig');
  }
  return m;
}

// Wer zuerst streicht, was schon mit einem Blick auf die Aufgabe ausscheidet, und dann rät, trifft höchstens so oft (in %).
// Plus: kleiner als eine der beiden Zahlen. Minus: größer als die Ausgangszahl. P6 und P9: dazu alles, was nicht glatt ist (AN21). D2: andere Ziffern (AN22).
const BLICK = { 'plus P3': 42, 'plus P4': 32, 'plus P5': 30, 'plus P7': 35, 'minus P3': 42, 'minus P4': 30, 'minus P5': 34, 'minus P7': 37,
  'plus P6': 40, 'plus P9': 40, 'minus P6': 40, 'minus P9': 40, 'komma D2': 40 };
const ziffern = x => String(Math.round(x * 1000)).replace(/0+$/, '');
function moeglich(name, { a, b, ans, q }, x) {
  if (name === 'komma D2') return ziffern(x) === ziffern(q.ans);
  if (x % (schrittweite(name.slice(-2), a, b) || 1)) return false;
  return name.startsWith('plus') ? x > Math.max(a, b) : x < a;
}

// AN25: Bei D2 sieht ein Kind die Ziffern der Lösung schon an der Aufgabe. Nimmt es von den Antworten mit diesen Ziffern
// immer die kleinste, die mittlere oder die größte, trifft es höchstens so oft (in %).
const GLEICHE_ZIFFERN = { 'komma D2': 45 };
const STELLE = {
  kleinste: l => [l[0]],
  mittlere: l => [...new Set([l[(l.length - 1) >> 1], l[l.length >> 1]])],
  größte: l => [l[l.length - 1]],
};
// Ein Schlüssel mit Tippfehler ließe den Test still verschwinden
for (const name of [...Object.keys(BLICK), ...Object.keys(GLEICHE_ZIFFERN)]) if (!FAELLE.some(f => f[0] === name)) throw new Error(`Paket ${name} gibt es nicht`);

function messe(passt) { describe.each(FAELLE.filter(f => passt(f[0])))('%s', (name, ziehe) => {
  const treffer = Object.fromEntries(Object.keys(TRICKS).map(t => [t, 0])), fehler = {};
  const stelle = { kleinste: 0, mittlere: 0, größte: 0 };
  let blick = 0;
  beforeAll(() => {
    // Dieselben Startwerte für alle, damit ein neues Paket nichts verschiebt. Bei 20.000 Aufgaben schwankt ein Wert um einige
    // Zehntel. Wird ein Paket knapp rot, zuerst genauer messen: ANZAHL=400000 MESSEN=1 npx jest antworten --testTimeout=250000
    const rng = L.mulberry32(31);
    L.initSeededRNG(1000);
    for (let i = 0; i < N; i++) {
      const q = ziehe(rng);
      maengel(q).forEach(m => { fehler[m] = fehler[m] || `${q.display} ${q.choices}`; });
      if (GLEICHE_ZIFFERN[name]) {
        const gleiche = q.choices.filter(x => ziffern(x) === ziffern(q.ans)).sort((x, y) => x - y);
        for (const s in STELLE) { const wahl = STELLE[s](gleiche); if (wahl.includes(q.ans)) stelle[s] += 100 / wahl.length / N; }
      }
      if (BLICK[name]) blick += 100 / q.choices.filter(x => moeglich(name, q, x)).length / N;
      for (const t in TRICKS) { const c = TRICKS[t](q.choices); if (c.includes(q.ans)) treffer[t] += 100 / c.length / N; }
    }
    L.resetRNG();
    if (process.env.MESSEN) process.stdout.write(`${name.padEnd(26)}${Object.values(treffer).map(v => v.toFixed(1).padStart(6)).join('')}${BLICK[name] ? blick.toFixed(1).padStart(8) : ''}${GLEICHE_ZIFFERN[name] ? '  gleiche Ziffern: ' + Object.entries(stelle).map(([s, v]) => `${s} ${v.toFixed(1)}`).join(', ') : ''}\n`);
  });
  test('AN1, AN2: kein Trick trifft öfter als erlaubt', () => {
    const [grenze] = AUSNAHMEN[name] || [GRENZE];
    expect(Object.entries(treffer).filter(([, v]) => v > grenze).map(([t, v]) => `${t} ${v.toFixed(1)}`)).toEqual([]);
  });
  test('AN4 bis AN7, AN9, AN10: Antworten gültig und glaubwürdig', () => expect(fehler).toEqual({}));
  if (BLICK[name]) test(`Ein Blick auf die Aufgabe streicht nicht zu viel (höchstens ${BLICK[name]} %)`, () => {
    expect(blick).toBeLessThanOrEqual(BLICK[name]);
    expect(blick).toBeGreaterThanOrEqual(25); // weniger als blindes Raten geht nicht
  });
  if (GLEICHE_ZIFFERN[name]) test.each(Object.keys(STELLE))(`AN25: „gleiche Ziffern, davon die %s“ trifft höchstens in ${GLEICHE_ZIFFERN[name]} %%`, s => {
    expect(stelle[s]).toBeLessThanOrEqual(GLEICHE_ZIFFERN[name]);
    expect(stelle[s]).toBeGreaterThan(0); // sonst zählt die Messung nichts
  });
  if (AUSNAHMEN[name]) test('AN3: die Ausnahme ist nötig und besser als 2.19', () => {
    expect(Math.max(...Object.values(treffer))).toBeGreaterThan(GRENZE);
    expect(AUSNAHMEN[name][0]).toBeLessThan(AUSNAHMEN[name][1]);
    expect(name).not.toMatch(/Einmaleins/);
  });
}); }

module.exports = { kommaVerschoben, messe, FAELLE, N, einmaleins, kandidaten219, maengel, sortiert };
