// Antworten verraten nichts (AV1 bis AV8, Testfälle AN1 bis AN11 und AN15), Einmaleins, Plus und Minus.
// Klasse 5 und 6: antworten-klasse-5-6.test.js. Messung und Regeln: helfer/antworten-messung.js.
const L = require('../../1x1-trainer/logic.js');
const A = require('../../1x1-trainer/antworten-logic.js');
const P = require('../../1x1-trainer/plusminus-logic.js');
const U = require('../../1x1-trainer/unterstufe-logic.js');
const Folge = require('./fixtures/antwort-folge-219.js');
const FOLGE_219 = require('./fixtures/antwort-folge-219.json');
const { messe, FAELLE, N, einmaleins, kandidaten219, maengel, sortiert } = require('./helfer/antworten-messung');

const klein = name => /^(Einmaleins|plus|minus) /.test(name);
messe(klein);
test('gemessen werden alle 47 Aufgabenarten: 4 im Einmaleins, 20 in Plus und Minus, 23 in Klasse 5 und 6', () => {
  expect([FAELLE.filter(f => klein(f[0])).length, FAELLE.length]).toEqual([24, 47]);
});

test('AN6: jede Aufgabe des kleinen und großen Einmaleins hat nur Kandidaten aus 2.19', () => {
  const fehler = {};
  for (let s = 1; s <= 50; s++) {
    L.initSeededRNG(s * 104729);
    for (let a = 1; a <= 20; a++) for (let b = 0; b <= 20; b++) for (const art of ['mult', 'div'])
      maengel({ a, b, art, ...L.baueEinmaleinsFrage(a, b, art) }).forEach(m => { fehler[`${m} ${a} ${b} ${art}`] = 1; });
  }
  L.resetRNG();
  expect(Object.keys(fehler)).toEqual([]);
});

test.each(['plus', 'minus'].flatMap(b => ['P7', 'P8', 'P10'].map(p => [b, p])))(
  'AN8 %s %s: der vergessene Zehner steht bei mindestens jeder zweiten Aufgabe mit Zehnerübergang', (b, p) => {
    const rng = L.mulberry32(808); let alle = 0, mit = 0;
    for (let i = 0; i < N; i++) {
      const q = P.erzeugeAufgabe(b, p, rng), falsche = P.ablenker(q, rng);
      const uebergang = b === 'plus' ? q.a % 10 + q.b % 10 >= 10 : q.a % 10 < q.b % 10;
      if (!uebergang || q.ans < 10 || Math.max(q.a, q.ans) < 20) continue;
      alle++; if (falsche.some(x => Math.abs(x - q.ans) === 10)) mit++;
    }
    expect(alle).toBeGreaterThan(N * 0.15);
    expect(mit / alle).toBeGreaterThanOrEqual(0.5);
  });

test.each([['minus', '60-50', 'P6'], ['minus', '20-10', 'P6'], ['plus', '10+10', 'P6'], ['plus', '60+40', 'P6'], ['minus', '200-100', 'P9'],
  ['plus', '500+500', 'P9'], ['plus', '100+100', 'P9'], ['minus', '1000-900', 'P9'], ['minus', '500-40', 'P9'], ['minus', '110-90', 'P9']])(
  'AN20 %s %s: vier verschiedene glatte Antworten, keine negativ', (rechenart, key, paket) => {
    const q = P.ausSchluessel(rechenart, key, [paket]), fehler = {};
    for (let s = 1; s <= 200; s++) maengel({ ...q, art: 'pm', choices: [q.ans, ...P.ablenker(q, L.mulberry32(s))] }).forEach(m => { fehler[m] = s; });
    for (const z of [0, 0.5, 0.999]) maengel({ ...q, art: 'pm', choices: [q.ans, ...P.ablenker(q, () => z)] }).forEach(m => { fehler[m] = z; });
    expect(fehler).toEqual({});
  });

test('AN11: 9.000 Aufgaben im Blitz sind bei gleichem Startwert dieselben wie in 2.19', () => {
  expect(Folge.alle(L)).toEqual(FOLGE_219);
});

// Im Duell ziehen beide Kinder aus derselben Folge. Alte und neue App müssen je Aufgabe gleich viele Züge verbrauchen.
test('AN11: jede Einmaleins-Aufgabe verbraucht so viele Züge wie in 2.19', () => {
  const zuege219 = (a, b, art) => kandidaten219(a, b, art).size - (b === 0 ? 2 : 1) + 3 + (b === 0 && art === 'mult' ? 1 : 0);
  const naechste = L.mulberry32(5);
  const folge = Array.from({ length: 60 }, naechste), falsch = [];
  for (let a = 1; a <= 20; a++) for (let b = 0; b <= 20; b++) for (const art of ['mult', 'div']) {
    L.initSeededRNG(5);
    L.baueEinmaleinsFrage(a, b, art);
    const n = L.shuffle([0, 1]).join(''), soll = folge[zuege219(a, b, art)] < 0.5 ? '10' : '01';
    if (n !== soll) falsch.push(`${a} ${b} ${art}`);
  }
  L.resetRNG();
  expect(falsch).toEqual([]);
});

test('AN13: gleicher Startwert, gleiche vier Antworten auf denselben Plätzen, unabhängig von Math.random', () => {
  const runde = zufall => {
    const echt = Math.random; Math.random = () => zufall;
    try { return Object.values(Folge.UMFANG).map(cfg => Folge.folge(L, cfg, 4242).map(q => q.choices)); } finally { Math.random = echt; }
  };
  expect(runde(0.1)).toEqual(runde(0.9));
});

// Alle Aufgabenarten außer dem Einmaleins: Züge wie beim Mischen in 2.19, und nur aus der übergebenen Folge.
const ZIEHER = [
  ...['plus', 'minus'].flatMap(b => P.PAKETE.map(p => [`${b} ${p}`, rng => P.erzeugeAufgabe(b, p, rng), P.ablenker,
    q => [1, -1, 2, -2, 10, -10].filter(d => q.ans + d >= 0).length])),
  ...U.BEREICHE.flatMap(b => U.PAKETE_JE_BEREICH[b].map(p => [`${b} ${p}`, rng => U.erzeugeAufgabe(b, p, rng), U.ablenker,
    q => (U.typischeFehler(q).kandidaten || []).length])),
];
test.each(ZIEHER)('AN11, AN13 %s: so viele Züge wie in 2.19, unabhängig von Math.random', (name, aufgabe, ablenker, kandidaten) => {
  const rng = L.mulberry32(11), echt = Math.random, falsch = [];
  for (let i = 0; i < 500; i++) {
    const q = aufgabe(rng);
    const ziehe = zufall => {
      const folge = L.mulberry32(i + 1); let zuege = 0;
      Math.random = () => zufall;
      try { return [ablenker(q, () => { zuege++; return folge(); }), zuege]; } finally { Math.random = echt; }
    };
    const [a, zuege] = ziehe(0.1), [b] = ziehe(0.9);
    if (zuege !== Math.max(0, kandidaten(q) - 1) || a.join() !== b.join()) falsch.push(`${q.display} ${zuege}`);
  }
  expect(falsch).toEqual([]);
});

test('Dieselbe Aufgabe bekommt nicht immer dieselben falschen Antworten', () => {
  const saetze = ziehe => new Set(Array.from({ length: 60 }, (_, i) => sortiert(ziehe(L.mulberry32(i + 1))).join())).size;
  const mal = art => { L.initSeededRNG(9); const n = saetze(() => L.baueEinmaleinsFrage(7, 8, art).choices); L.resetRNG(); return n; };
  expect(mal('mult')).toBeGreaterThan(5);
  expect(mal('div')).toBeGreaterThan(5);
  expect(saetze(r => P.ablenker(P.ausSchluessel('plus', '38+47', ['P8']), r))).toBeGreaterThan(5);
  expect(saetze(r => U.ablenker(U.ausSchluessel('quadrat', 'q:14', ['Q2']), r))).toBeGreaterThan(5);
});

test('Bei zu wenigen Kandidaten oder einem festhängenden Zufall kommen trotzdem drei verschiedene Antworten', () => {
  for (const [kandidaten, muss] of [[[], []], [[5], [5]], [[5, 7, 6], []], [[8, 9, 11, 12, 20], [20]]]) for (const zufall of [0, 0.5, 0.999]) {
    const w = A.ziehe(7, kandidaten, () => zufall, { muss });
    expect(new Set([7, ...w]).size).toBe(4);
    expect(w).toHaveLength(3);
    if (muss.length) expect(w).toContain(muss[0]);
  }
});

test('Reihe 1 allein gespielt: „nimm die kleinste“ trifft höchstens in 40 %', () => {
  L.initSeededRNG(11);
  let mit = 0;
  for (let i = 0; i < N; i++) { const q = L.baueEinmaleinsFrage(1, L.blitzZahl(10), 'mult'); if (Math.min(...q.choices) === q.ans) mit += 100 / N; }
  L.resetRNG();
  expect(mit).toBeLessThanOrEqual(40);
});

test.each([['mult', 10], ['div', 10], ['mult', 20], ['div', 20]])('AN15 %s bis %i: die Lösung liegt auf jedem Knopf in 23 bis 27 %%', (art, max) => {
  const plaetze = [0, 0, 0, 0];
  L.initSeededRNG(1515);
  for (let i = 0; i < N; i++) { const q = einmaleins(max, art)(); plaetze[q.choices.indexOf(q.ans)] += 100 / N; }
  L.resetRNG();
  plaetze.forEach(v => { expect(v).toBeGreaterThan(23); expect(v).toBeLessThan(27); });
});
