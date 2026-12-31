// Bruchrechnen, zweiter Schnitt: R3 verschiedene Nenner, R5 Bruch mal Bruch, R6 Bruch durch Bruch.
// Spec „Bruchrechnen zweiter Schnitt Design“ (BR1 bis BR18), Testfälle BZ1 bis BZ17. Aufgezählt und nachgerechnet
// wird hier unabhängig, ohne Listen aus unterstufe-logic.js. BZ5 läuft in antworten-klasse-5-6.test.js.
const fs = require('fs'), path = require('path');
const U = require('../../1x1-trainer/unterstufe-logic.js');
const P = require('../../1x1-trainer/profil-logic.js');
const L = require('../../1x1-trainer/logic.js');
const AL = require('../../1x1-trainer/album-logic.js');

const B = 'bruchrechnen', ALLE = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'], NEU = ['R3', 'R5', 'R6'];
const aus = (key, pakete = ALLE) => U.ausSchluessel(B, key, pakete);
const viele = (paket, seed = 7, n = 5000) => { const rng = L.mulberry32(seed); return Array.from({ length: n }, () => U.erzeugeAufgabe(B, paket, rng)); };
const ggT = (a, b) => (b ? ggT(b, a % b) : a);
const anteil = (liste, f) => liste.filter(f).length / liste.length;
const brueche = max => { const l = []; for (let n = 2; n <= max; n++) for (let z = 1; z < n; z++) if (ggT(z, n) === 1) l.push([z, n]); return l; };

// Schlüssel → [Anzeige, Lösung, typischer Fehler]
const VORRAT = { R3: new Map(), R5: new Map(), R6: new Map() };
for (const [a, b] of brueche(8)) for (const [c, d] of brueche(8)) {
  const g = b * d / ggT(b, d);
  if (b % d === 0 || d % b === 0 || g > 24) continue;
  const x = a * g / b, y = c * g / d;
  if (x + y <= g) VORRAT.R3.set(`br:k:${a}/${b}+${c}/${d}`, [`${a}/${b} + ${c}/${d} = _/${g}`, x + y, a + c]);
  if (x > y) VORRAT.R3.set(`br:k:${a}/${b}-${c}/${d}`, [`${a}/${b} − ${c}/${d} = _/${g}`, x - y, Math.abs(a - c)]);
}
for (const [a, b] of brueche(10)) for (const [c, d] of brueche(10)) {
  if (a * c > 1) VORRAT.R5.set(`br:mz:${a}/${b}*${c}/${d}`, [`${a}/${b} · ${c}/${d} = _/${b * d}`, a * c, a + c]);
  VORRAT.R5.set(`br:mn:${a}/${b}*${c}/${d}`, [`${a}/${b} · ${c}/${d} = ${a * c}/_`, b * d, b + d]);
  if (a !== c || b !== d) VORRAT.R6.set(`br:d:${a}/${b}:${c}/${d}`, [`${a}/${b} : ${c}/${d} = _/${b * c}`, a * d, a * c]);
}

test('Größe des Vorrats wie in den Testfällen durchgerechnet', () => {
  expect([VORRAT.R3.size, VORRAT.R5.size, VORRAT.R6.size]).toEqual([128, 880 + 961, 930]);
});

describe.each(NEU)('Paket %s', p => {
  test('BZ1, BZ7: jede Aufgabe gehört zum Vorrat, Anzeige, Lösung und Rückbau stimmen', () => {
    viele(p, 3).forEach(q => {
      const soll = VORRAT[p].get(q.key);
      if (!soll) throw new Error(q.key);
      expect([q.display, q.ans, q.paket, q.bereich, q.luecke]).toEqual([soll[0], soll[1], p, B, true]);
    });
    viele(p, 9, 500).forEach(q => expect(aus(q.key)).toEqual(q));
  });
  test('BZ7: jeder Schlüssel des Vorrats lässt sich zurückbauen, ohne das Paket nie', () => {
    for (const [key, [display, ans]] of VORRAT[p]) { const q = aus(key); expect([key, q.display, q.ans, q.key, q.paket]).toEqual([key, display, ans, key, p]); }
    expect(aus([...VORRAT[p].keys()][0], ALLE.filter(x => x !== p))).toBeNull();
  });
  test('BZ4: vier verschiedene Antworten ab 1, der typische Fehler fehlt nur bei 0 oder der Lösung', () => {
    const rng = L.mulberry32(5);
    for (const [key, [, ans, fehler]] of VORRAT[p]) {
      const w = U.ablenker(aus(key), rng);
      expect([key, w.length, new Set([ans, ...w]).size, w.every(x => Number.isInteger(x) && x > 0)]).toEqual([key, 3, 4, true]);
      expect([key, w.includes(fehler)]).toEqual([key, fehler > 0 && fehler !== ans]);
    }
  });
  test('BZ9: falsch beantwortete Aufgaben kommen häufiger wieder, ohne das Paket nie', () => {
    const key = [...VORRAT[p].keys()][40], stats = { [key]: { correct: 0, wrong: 3, consecutiveCorrect: 0 } };
    const zaehle = (pakete, s) => U.erzeugeSequenz(B, pakete, s, 2000, L.mulberry32(4)).filter(q => q.key === key).length;
    expect(zaehle([p], stats)).toBeGreaterThan(5 * Math.max(5, zaehle([p], {})));
    expect(zaehle(['R1', 'R2', 'R4'], stats)).toBe(0);
  });
});

test('BZ2: in R3 kommt der ganze Vorrat vor', () => {
  expect([...new Set(viele('R3', 3, 5000).map(q => q.key))].sort()).toEqual([...VORRAT.R3.keys()].sort());
});

test.each([1, 2, 3])('BZ3: Anteile, Startwert %i', seed => {
  const haelfte = x => { expect(x).toBeGreaterThanOrEqual(0.45); expect(x).toBeLessThanOrEqual(0.55); };
  const r5 = viele('R5', seed), mz = r5.filter(q => q.key.startsWith('br:mz:'));
  haelfte(anteil(viele('R3', seed), q => q.key.includes('+')));
  haelfte(mz.length / r5.length);
  const eins = anteil(mz, q => /[:*]1\//.test(q.key));
  expect(eins).toBeLessThanOrEqual(0.3);
  expect(eins).toBeGreaterThan(0.1);
});

test.each([['br:k:1/2+1/3', 2], ['br:mz:2/3*4/5', 6], ['br:mn:2/3*4/5', 8], ['br:d:3/4:2/5', 6], ['br:k:2/3-1/4', 1]])(
  'BZ4: bei %s ist %i dabei', (key, x) => { expect(U.ablenker(aus(key), L.mulberry32(1))).toContain(x); });

test.each(['br:k:1/2+1/4', 'br:k:1/3+1/3', 'br:k:2/4+1/3', 'br:k:1/7+1/8', 'br:k:2/3+3/4', 'br:k:1/3-1/2', 'br:k:1/2+1/9', 'br:mz:1/2*1/3', 'br:mz:2/3*4/11',
  'br:mn:4/6*1/2', 'br:d:3/4:3/4', 'br:d:0/4:1/2', 'br:d:3/4', 'br:m:2/3*4/5', 'br:k:01/2+1/3', 'br:mn:2/3*04/5', 'br:mz:2/3+4/5', 'br:d:3/4*2/5', '', '__proto__'])(
  'BZ8: „%s“ ergibt keine Aufgabe', key => { expect(aus(key)).toBeNull(); });

describe('BZ11: Rechenweg', () => {
  test.each([
    ['br:k:1/2+1/3', '1/2 = 3/6 und 1/3 = 2/6, also 3/6 + 2/6 = 5/6'],
    ['br:k:3/4-1/6', '3/4 = 9/12 und 1/6 = 2/12, also 9/12 − 2/12 = 7/12'],
    ['br:mz:2/3*4/5', '2 · 4 = 8 und 3 · 5 = 15, also 8/15'], ['br:mn:2/3*4/5', '2 · 4 = 8 und 3 · 5 = 15, also 8/15'],
    ['br:d:3/4:2/5', 'Umdrehen und malnehmen: 3/4 · 5/2 = 15/8'],
  ])('%s: %s', (key, weg) => { expect(U.rechenweg(aus(key))).toBe(weg); });

  test('jeder Rechenweg im Vorrat stimmt und endet beim Ergebnis der Aufgabe', () => {
    const wert = t => t.split(' ').reduce((w, x, i, l) => {
      if (i % 2) return w;
      const [z, n = 1] = x.split('/').map(Number), op = l[i - 1];
      return !op ? [z, n] : op === '·' ? [w[0] * z, w[1] * n] : [w[0] * n + (op === '+' ? 1 : -1) * z * w[1], w[1] * n];
    }, null);
    for (const p of NEU) for (const [key, [display, ans]] of VORRAT[p]) {
      const weg = U.rechenweg(aus(key)), teile = weg.replace(/^Umdrehen und malnehmen: /, '').split(/ und |, also /).filter(t => t.includes('='));
      teile.forEach(t => { const [[a, b], [c, d]] = t.split(' = ').map(wert); if (a * d !== b * c) throw new Error(`${key}: ${t}`); });
      expect([key, weg.split(/ = |, also /).pop()]).toEqual([key, display.split(' = ')[1].replace('_', ans)]);
    }
  });
});

describe('BZ12, BZ13: Zeiten je Paket', () => {
  const faelle = [...ALLE.map(p => [B, p]), ...U.BEREICHE.filter(b => b !== B).flatMap(b => U.PAKETE_JE_BEREICH[b].map(p => [b, p])), ['plus', 'P1'], ['einmaleins', undefined]];
  test.each(faelle)('Rückmeldung %s %s', (b, p) => {
    expect(['training', 'turnier', 'blitz'].map(m => L.rueckmeldeZeit(false, m, b, p))).toEqual([p === 'R3' ? 8000 : b === B ? 6000 : 4000, 2000, 1500]);
    expect(['training', 'turnier', 'blitz'].map(m => L.rueckmeldeZeit(true, m, b, p))).toEqual([600, 600, 600]);
  });
  test.each(faelle)('Überspringen %s %s', (b, p) => {
    for (const k of [1, 2, 3, 4, 5, null]) {
      const ohne = p === 'R3' || p === 'R6' ? 15000 : b === B ? 10000 : k === 1 || k === 2 ? 8000 : 5000;
      expect(L.ueberspringZeit({ ueberspringen: null }, k, b, p)).toBe(ohne);
      L.UEBERSPRING_STUFEN.forEach(ms => expect(L.ueberspringZeit({ ueberspringen: ms }, k, b, p)).toBe(ms));
    }
  });
});

test.each([
  ['br:k:1/2+1/3', 'ein Halb plus ein Drittel gleich wie viel Sechstel'], ['br:k:3/4-1/6', '3 Viertel minus ein Sechstel gleich wie viel Zwölftel'],
  ['br:mn:2/3*4/5', '2 Drittel mal 4 Fünftel gleich 8 durch wie viel'], ['br:d:3/4:2/5', '3 Viertel geteilt durch 2 Fünftel gleich wie viel Achtel'],
])('BZ14: %s wird vorgelesen als „%s“', (key, text) => { expect(U.vorlesText(aus(key).display)).toBe(text); });

test('BZ14: kein Rechenzeichen und kein Doppelpunkt im vorgelesenen Text, auch mit der Lösung', () => {
  for (const p of NEU) for (const [key, [display, ans]] of VORRAT[p]) for (const t of [display, display.replace('_', ans)]) {
    expect([key, U.vorlesText(t)]).toEqual([key, expect.not.stringMatching(/[:·+−=_/□]/)]);
  }
});

test('BZ15: sichtbar R1 bis R6, voreingestellt nur R1, R2 und R4', () => {
  const da = { voreingestellt: ['R1', 'R2', 'R4'], sichtbar: ALLE }, nichts = { voreingestellt: [], sichtbar: [] };
  const inh = (klasse, zusatz = []) => P.inhalteFuer({ ...L.defaultProfil(), klasse, zusatz }, new Date('2026-10-01T12:00:00'))[B];
  [1, 2].forEach(k => expect([inh(k), inh(k, ['unterstufe'])]).toEqual([nichts, nichts]));
  [3, 4].forEach(k => expect([inh(k), inh(k, ['unterstufe'])]).toEqual([nichts, da]));
  expect(inh(5)).toEqual(da);
  expect(U.PAKETE_JE_BEREICH[B]).toEqual(ALLE);
});

test('BZ16: kurze Beispiele im Album', () => {
  expect(NEU.map(p => AL.EI[`${B}:${p}`].beispiel)).toEqual(['1/2 + 1/3', '2/3 · 4/5', '3/4 : 2/5']);
});

test('BR12: eigene Erklärung je neuem Paket', () => {
  expect(U.ERKLAERUNG_PAKET).toEqual({
    R3: { satz: 'Haben zwei Brüche verschiedene Nenner, erweitere beide auf denselben Nenner. Dann rechnest du nur mit den Zählern.',
      beispiel: { display: '1/2 + 1/3 = □/6', ans: 5, choices: [5, 2, 4, 6], weg: '1/2 = 3/6 und 1/3 = 2/6, also 3/6 + 2/6 = 5/6' } },
    R5: { satz: 'Bruch mal Bruch: Zähler mal Zähler und Nenner mal Nenner.',
      beispiel: { display: '2/3 · 4/5 = □/15', ans: 8, choices: [8, 6, 7, 10], weg: '2 · 4 = 8 und 3 · 5 = 15, also 8/15' } },
    R6: { satz: 'Durch einen Bruch teilst du, indem du ihn umdrehst und malnimmst. Umgedreht wird nur der zweite Bruch.',
      beispiel: { display: '3/4 : 2/5 = □/8', ans: 15, choices: [15, 6, 14, 12], weg: 'Umdrehen und malnehmen: 3/4 · 5/2 = 15/8' } },
  });
});

describe('BZ17: alte Spielstände', () => {
  const ordner = path.join(__dirname, 'fixtures/spielstaende');
  test.each(fs.readdirSync(ordner))('%s lädt, Statistik, Rekorde und Album bleiben', datei => {
    const roh = JSON.parse(fs.readFileSync(path.join(ordner, datei), 'utf8')), alt = JSON.parse(JSON.stringify(roh.spielstand || roh));
    const { state, defekt } = L.ladeSpielstand(JSON.stringify(alt));
    expect(defekt).toBeFalsy();
    if (alt.pm && alt.pm[B]) expect(state.pm[B]).toMatchObject(alt.pm[B]);
    if (alt.album) expect(state.album).toEqual(alt.album);
  });
});
