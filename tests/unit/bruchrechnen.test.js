// Bruchrechnen ab Klasse 5+ (Spec „Bruchrechnen Design“, R-1 bis R-9, R-12, R-15).
// Die Tests rechnen mit ganzen Zahlen nach und lesen keine Listen aus unterstufe-logic.js.
const fs = require('fs');
const path = require('path');
const U = require('../../1x1-trainer/unterstufe-logic.js');
const P = require('../../1x1-trainer/profil-logic.js');
const L = require('../../1x1-trainer/logic.js');
const { neueUmgebung } = require('./helfer/worker-d1');

const B = 'bruchrechnen';
function rngVon(seed) { // mulberry32, wie in logic.js
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const viele = (paket, seed = 7, n = 5000) => { const rng = rngVon(seed); return Array.from({ length: n }, () => U.erzeugeAufgabe(B, paket, rng)); };
const aus = (key, pakete = ['R1', 'R2', 'R4']) => U.ausSchluessel(B, key, pakete);
const ggT = (a, b) => (b ? ggT(b, a % b) : a);
// Liest die Aufgabe aus dem Text, den das Kind sieht
function lies(display) {
  let m = /^(\d+)\/(\d+) von (\d+) = \?$/.exec(display);
  if (m) return { art: 'von', z: +m[1], n: +m[2], x: +m[3] };
  m = /^(\d+)\/(\d+) ([+−]) (\d+)\/(\d+) = (_|\d+)\/(_|\d+)$/.exec(display);
  return { art: 'rechnen', z1: +m[1], n1: +m[2], op: m[3], z2: +m[4], n2: +m[5], ez: m[6], en: m[7] };
}
// Stimmt die Gleichung mit x in der Lücke? Kreuzmultipliziert
function stimmt(display, x) {
  const a = lies(display);
  if (a.art === 'von') return a.z * a.x === x * a.n;
  const zaehler = a.z1 * a.n2 + (a.op === '+' ? 1 : -1) * a.z2 * a.n1, nenner = a.n1 * a.n2;
  return zaehler * (a.en === '_' ? x : +a.en) === nenner * (a.ez === '_' ? x : +a.ez);
}
const anteil = (liste, f) => liste.filter(f).length / liste.length;

// Der ganze Vorrat, hier unabhängig aufgezählt
const VORRAT = { R1: [], R2: [], R4: [] };
for (let n = 3; n <= 12; n++) for (let a = 1; a < n; a++) for (let b = 1; b < n; b++) for (const art of ['z', 'n']) {
  if (a + b <= n) VORRAT.R1.push(`br:${art}:${a}/${n}+${b}/${n}`);
  if (a > b) VORRAT.R1.push(`br:${art}:${a}/${n}-${b}/${n}`);
}
for (let k = 2; k <= 6; k++) for (let g = 2 * k; g <= 12; g += k) for (let a = 1; a < k; a++) for (let b = 1; b < g; b++) {
  if (ggT(a, k) !== 1 || ggT(b, g) !== 1) continue;
  const A = a * g / k;
  if (A + b <= g) VORRAT.R2.push(`br:e:${a}/${k}+${b}/${g}`, `br:e:${b}/${g}+${a}/${k}`);
  if (A > b) VORRAT.R2.push(`br:e:${a}/${k}-${b}/${g}`);
  if (b > A) VORRAT.R2.push(`br:e:${b}/${g}-${a}/${k}`);
}
for (let n = 2; n <= 12; n++) for (let z = 1; z < n; z++) for (let f = 2; f <= 10; f++) {
  if (ggT(z, n) === 1 && n * f <= 100) VORRAT.R4.push(`br:v:${z}/${n}:${n * f}`);
}

test('Größe des Vorrats wie in den Testfällen durchgerechnet', () => {
  expect([VORRAT.R1.length, VORRAT.R2.length, VORRAT.R4.length]).toEqual([2 * (285 + 220), 2 * 40 + 80, 387]);
});

describe.each(['R1', 'R2', 'R4'])('Paket %s', p => {
  test('R-1: jede Aufgabe gehört zum Vorrat, der ganze Vorrat kommt vor, die Lösung stimmt', () => {
    const rng = rngVon(3), gesehen = new Set();
    let n = 0;
    for (; n < 5000 || (gesehen.size < VORRAT[p].length && n < 50000); n++) {
      const q = U.erzeugeAufgabe(B, p, rng);
      gesehen.add(q.key);
      if (!stimmt(q.display, q.ans)) throw new Error(q.display + ' ' + q.ans);
      if (q.paket !== p || q.bereich !== B || !Number.isInteger(q.ans) || q.ans < 1) throw new Error(JSON.stringify(q));
    }
    expect([...gesehen].sort()).toEqual([...VORRAT[p]].sort());
  });
  test('R-4: vier verschiedene Antworten ab 1, nur die Lösung macht die Gleichung wahr', () => {
    const rng = rngVon(5);
    VORRAT[p].forEach(key => {
      const q = aus(key), w = U.ablenker(q, rng);
      expect([key, w.length, new Set([q.ans, ...w]).size]).toEqual([key, 3, 4]);
      w.forEach(x => { if (!Number.isInteger(x) || x < 1 || stimmt(q.display, x)) throw new Error(`${q.display}: ${x}`); });
    });
  });
  test('R-6: Rückbau aus dem Schlüssel ergibt dieselbe Aufgabe', () => {
    viele(p, 9, 500).forEach(q => expect(aus(q.key)).toEqual(q));
    expect(aus(VORRAT[p][0], ['R1', 'R2', 'R4'].filter(x => x !== p))).toBeNull();
  });
});

test.each([1, 2, 3])('R-2, R-3: Anteile, Startwert %i', seed => {
  const zwischen = (x, a, b) => { expect(x).toBeGreaterThanOrEqual(a); expect(x).toBeLessThanOrEqual(b); };
  const r1 = viele('R1', seed), r2 = viele('R2', seed), r4 = viele('R4', seed);
  zwischen(anteil(r1, q => lies(q.display).op === '+'), 0.45, 0.55);
  zwischen(anteil(r1, q => lies(q.display).ez === '_'), 0.45, 0.55);
  zwischen(anteil(r2, q => lies(q.display).op === '+'), 0.45, 0.55);
  zwischen(anteil(r2.filter(q => lies(q.display).op === '+'), q => lies(q.display).n1 < lies(q.display).n2), 0.4, 0.6);
  zwischen(anteil(r4, q => lies(q.display).z === 1), 0.05, 0.25);
});

describe('R-5: typische Fehler', () => {
  const falsche = key => U.ablenker(aus(key), rngVon(1));
  test.each([
    ['br:z:2/7+3/7', 1], ['br:n:5/7-2/7', 14], ['br:e:1/2-5/12', 4], ['br:n:2/7+3/7', 14], ['br:z:5/7-2/7', 7],
    ['br:e:1/2+1/4', 2], ['br:v:3/4:20', 5], ['br:v:1/4:20', 15],
  ])('%s enthält %i', (key, x) => { expect(falsche(key)).toContain(x); });

  test('im ganzen Vorrat fehlen sie nur, wo sie 0 oder die Lösung wären', () => {
    const typisch = key => {
      const a = lies(aus(key).display);
      if (a.art === 'von') return a.z > 1 ? a.x / a.n : a.x - a.x / a.n;
      if (a.en === '_') return a.n1 + a.n2;
      const plus = key.startsWith('br:z') ? a.op !== '+' : a.op === '+'; // gleicher Nenner: falsche Rechenart; sonst nicht erweitert
      return plus ? a.z1 + a.z2 : Math.abs(a.z1 - a.z2);
    };
    const fehlt = p => VORRAT[p].filter(key => !falsche(key).includes(typisch(key)));
    const r1 = fehlt('R1'), r2 = fehlt('R2');
    expect(r1.length).toBe(35);
    r1.forEach(k => expect(k).toMatch(/^br:z:(\d+)\/(\d+)\+\1\/\2$/));
    expect(r2.length).toBe(21);
    r2.forEach(k => expect(k).toContain('-'));
    expect(fehlt('R4')).toEqual(VORRAT.R4.filter(k => k.startsWith('br:v:1/2:')));
  });
});

test.each(['br:v:3/4:21', 'br:z:5/7+4/7', 'br:e:1/2+1/3', 'br:e:2/4+1/8', 'br:n:0/7+3/7', 'br:v:3/4:200', 'br:z:2/7+3/8', 'br:x:1/2+1/4',
  'br:e:1/4+1/4', 'br:z:3/7-3/7', 'br:z:02/7+3/7', 'br:v:2/4:20', 'br:v:3/4:4', 'br:z:2/13+3/13', '', '__proto__'])(
  'R-6: „%s“ ergibt keine Aufgabe', key => { expect(aus(key)).toBeNull(); });

test('R-6: falsch beantwortete Aufgaben kommen häufiger wieder', () => {
  const key = 'br:e:1/2+1/4';
  const zaehle = stats => U.erzeugeSequenz(B, ['R1', 'R2', 'R4'], stats, 2000, rngVon(4)).filter(q => q.key === key).length;
  expect(zaehle({ [key]: { correct: 0, wrong: 3, consecutiveCorrect: 0 } })).toBeGreaterThan(5 * Math.max(5, zaehle({})));
});

describe('R-7: Rechenweg', () => {
  test.each([
    ['br:z:2/7+3/7', '2 + 3 = 5, der Nenner 7 bleibt gleich'], ['br:n:2/7+3/7', '2 + 3 = 5, der Nenner 7 bleibt gleich'],
    ['br:z:5/7-2/7', '5 − 2 = 3, der Nenner 7 bleibt gleich'],
    ['br:e:1/2+1/4', '1/2 = 2/4, also 2/4 + 1/4 = 3/4'], ['br:e:1/4+1/2', '1/2 = 2/4, also 1/4 + 2/4 = 3/4'],
    ['br:e:5/6-1/3', '1/3 = 2/6, also 5/6 − 2/6 = 3/6'], ['br:e:5/6-5/12', '5/6 = 10/12, also 10/12 − 5/12 = 5/12'],
    ['br:v:3/4:20', '20 : 4 = 5, dann 5 · 3 = 15'], ['br:v:1/4:20', '20 : 4 = 5'],
  ])('%s: %s', (key, weg) => { expect(U.rechenweg(aus(key))).toBe(weg); });

  test('jeder Rechenweg im Vorrat stimmt und endet bei der Lösung', () => {
    const wert = t => { const [z, n] = t.split('/').map(Number); return [z, n || 1]; };
    const gleich = ([a, b], [c, d]) => a * d === b * c;
    Object.values(VORRAT).flat().forEach(key => {
      const q = aus(key), weg = U.rechenweg(q);
      weg.split(/, (?:also|dann|der) /).filter(t => t.includes('=')).forEach(teil => {
        const [links, rechts] = teil.split(' = ');
        const m = /^(\S+)(?: ([+−:·]) (\S+))?$/.exec(links);
        const [a, b] = wert(m[1]), [c, d] = m[3] ? wert(m[3]) : [0, 1];
        const w = !m[2] ? [a, b] : m[2] === '+' ? [a * d + c * b, b * d] : m[2] === '−' ? [a * d - c * b, b * d] : m[2] === ':' ? [a * d, b * c] : [a * c, b * d];
        if (!gleich(w, wert(rechts))) throw new Error(`${key}: ${teil}`);
      });
      const ende = key.startsWith('br:n') ? `der Nenner ${q.ans} bleibt gleich` : key.startsWith('br:z') ? `= ${q.ans}, der Nenner` : key.startsWith('br:e') ? ` = ${q.ans}/` : `= ${q.ans}`;
      expect(weg).toContain(ende);
    });
  });

  test('R-16: andere Bereiche haben keinen', () => {
    U.BEREICHE.filter(b => b !== B).forEach(b => U.PAKETE_JE_BEREICH[b].forEach(p => expect(U.rechenweg(U.erzeugeAufgabe(b, p, rngVon(1)))).toBeNull()));
  });
});

describe('R-7a bis R-7c: Zeiten', () => {
  const ANDERE = ['einmaleins', undefined, ...L.PM_BEREICHE.filter(b => b !== B)];
  test('Rückmeldung: 6 s nur im Training des Bruchrechnens', () => {
    expect(['training', 'turnier', 'blitz'].map(m => L.rueckmeldeZeit(false, m, B))).toEqual([6000, 2000, 1500]);
    expect(L.rueckmeldeZeit(true, 'training', B)).toBe(600);
    ANDERE.forEach(b => expect(['training', 'turnier', 'blitz'].map(m => L.rueckmeldeZeit(false, m, b))).toEqual([4000, 2000, 1500]));
  });
  test.each([1, 2, 3, 4, 5, null])('Blitz ohne Wahl, Klasse %s', k => {
    for (const cfg of [null, {}, { verdecken: null, ueberspringen: null }]) {
      expect([L.verdeckZeit(cfg, k, B), L.ueberspringZeit(cfg, k, B)]).toEqual([0, 10000]);
      ANDERE.forEach(b => expect([L.verdeckZeit(cfg, k, b), L.ueberspringZeit(cfg, k, b)]).toEqual([k === 1 ? 2000 : 1000, k === 1 || k === 2 ? 8000 : 5000]));
    }
  });
  test('eigene Wahl gilt überall, Verdecken und Überspringen getrennt', () => {
    for (const b of [B, ...ANDERE]) for (const v of L.VERDECK_STUFEN) for (const u of L.UEBERSPRING_STUFEN) {
      expect([L.verdeckZeit({ verdecken: v, ueberspringen: u }, 5, b), L.ueberspringZeit({ verdecken: v, ueberspringen: u }, 5, b)]).toEqual([v, u]);
    }
    expect(L.ueberspringZeit({ verdecken: 2000, ueberspringen: null }, 5, B)).toBe(10000);
    expect(L.verdeckZeit({ verdecken: null, ueberspringen: 3000 }, 5, B)).toBe(0);
  });
});

test.each([
  ['br:z:2/7+3/7', '2 Siebtel plus 3 Siebtel gleich wie viel Siebtel'], ['br:n:2/7+3/7', '2 Siebtel plus 3 Siebtel gleich 5 durch wie viel'],
  ['br:v:3/4:20', '3 Viertel von 20'], ['br:e:5/6-5/12', '5 Sechstel minus 5 Zwölftel gleich wie viel Zwölftel'],
  ['br:e:1/2+3/8', 'ein Halb plus 3 Achtel gleich wie viel Achtel'], ['br:z:2/3-1/3', '2 Drittel minus ein Drittel gleich wie viel Drittel'],
])('R-9: %s wird vorgelesen als „%s“', (key, text) => { expect(U.vorlesText(aus(key).display)).toBe(text); });

test('R-10: Erklärung und Beispielaufgabe', () => {
  expect(U.ERKLAERUNG[B]).toEqual({
    satz: 'Bei gleichem Nenner rechnest du nur mit den Zählern, der Nenner bleibt: 2/7 + 3/7 = 5/7. Passt ein Nenner noch nicht, erweitere erst: 1/2 + 1/4 = 2/4 + 1/4 = 3/4. Ein Bruch von einer Zahl: erst durch den Nenner teilen, dann mal den Zähler nehmen. 3/4 von 20 sind 15, denn 20 : 4 = 5 und 5 · 3 = 15.',
    beispiel: { display: '1/2 + 1/4 = □/4', ans: 3, choices: [3, 2, 1, 4], weg: '1/2 = 2/4, also 2/4 + 1/4 = 3/4' },
  });
});

test('R-12: sichtbar je Klasse, R1, R2 und R4 voreingestellt', () => {
  const H1 = new Date('2026-10-01T12:00:00'), alle = { voreingestellt: ['R1', 'R2', 'R4'], sichtbar: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'] }, nichts = { voreingestellt: [], sichtbar: [] };
  const inh = (klasse, zusatz = []) => P.inhalteFuer({ ...L.defaultProfil(), klasse, zusatz }, H1)[B];
  [1, 2].forEach(k => expect([inh(k), inh(k, ['unterstufe'])]).toEqual([nichts, nichts]));
  [3, 4].forEach(k => expect([inh(k), inh(k, ['unterstufe'])]).toEqual([nichts, alle]));
  expect(inh(5)).toEqual(alle);
  expect(P.inhalteFuer(null, H1)[B]).toEqual(alle);
});

test('R-13, R-14: Speicherplatz des Marathons; ein Stand ohne den Bereich bekommt ihn leer dazu', () => {
  expect(L.marathonSchluessel(B)).toBe('henry_marathon_bruchrechnen');
  const alt = L.defaultState();
  delete alt.pm[B];
  alt.pm.brueche = { stats: { 'b:e:2/3:4': { correct: 3, wrong: 1, consecutiveCorrect: 2 } }, pakete: ['B1'], klasse: 5, blitzRekord: 9, marathonRekord: 7,
    blitzListe: [{ score: 9, datum: '05.12.2026' }], marathonListe: [{ score: 7, datum: '06.12.2026' }] };
  const neu = L.migrateState(JSON.parse(JSON.stringify(alt)));
  expect(neu.pm[B]).toEqual({ stats: {}, pakete: null, klasse: null, blitzRekord: 0, marathonRekord: 0, blitzListe: [], marathonListe: [] });
  const { [B]: _, ...rest } = neu.pm;
  expect(rest).toEqual(alt.pm);
});

test('R-15: Der Server nimmt den Bereich an, führt ihn in der Rangliste und lehnt unbekannte ab', async () => {
  const { db, env, worker } = neueUmgebung();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
  const anfrage = async (method, pfad, body, tok) => {
    const res = await worker.fetch(new Request('https://api.test' + pfad, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { 'X-Player-Token': tok } : {}) }, body: body && JSON.stringify(body) }), env);
    return { status: res.status, body: await res.json() };
  };
  const { body: { token } } = await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Mia', pinHash: 'x' });
  const runde = bereich => anfrage('POST', '/api/blitz-runden', { bereich, datum: '2026-12-28', correctCount: 6, score: 60, offlinePlayed: false }, token);
  expect((await runde(B)).status).toBe(200);
  expect((await runde('quatsch')).status).toBe(400);
  const r = await anfrage('GET', `/api/leaderboard/TEST-0001?zeitraum=woche&bereich=${B}&date=2026-12-28`);
  expect(r.body.entries.map(e => [e.nickname, e.correct_count])).toEqual([['Mia', 6]]);
});
