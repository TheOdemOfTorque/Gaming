// Klasse 5 und 6: Quadratzahlen, Dezimalzahlen, Brüche, Dezimalbrüche.
// Spec: Vault dev/gaming/specs/Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design.md
const U = require('../../1x1-trainer/unterstufe-logic.js');

function rngVon(seed) { // mulberry32, wie in logic.js
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const N = 500;
function viele(bereich, paket, seed = 7) {
  const rng = rngVon(seed);
  return Array.from({ length: N }, () => U.erzeugeAufgabe(bereich, paket, rng));
}
function alleAblenkerOk(bereich, paket) {
  const rng = rngVon(11);
  viele(bereich, paket).forEach((q) => {
    const w = U.ablenker(q, rng);
    expect(w).toHaveLength(3);
    const texte = [q.ans, ...w].map(U.formatZahl);
    expect(new Set(texte).size).toBe(4);
    w.forEach((x) => { expect(Number.isFinite(x)).toBe(true); expect(x).toBeGreaterThanOrEqual(0); });
  });
}

describe('Bereiche und Pakete', () => {
  test('Quadratzahlen hat Q1 bis Q4 mit Titel und Beispiel', () => {
    expect(U.PAKETE_JE_BEREICH.quadrat).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    U.PAKETE_JE_BEREICH.quadrat.forEach((p) => {
      expect(typeof U.PAKET_INFO[p].titel).toBe('string');
      expect(U.PAKET_INFO[p].beispiel.quadrat).toMatch(/²/);
    });
  });
  test('unbekannter Bereich oder unbekanntes Paket wirft', () => {
    expect(() => U.erzeugeAufgabe('quadrat', 'P1', Math.random)).toThrow();
    expect(() => U.erzeugeAufgabe('kreis', 'Q1', Math.random)).toThrow();
  });
});

describe('Quadratzahlen', () => {
  test.each([['Q1', 1, 10], ['Q2', 11, 20]])('%s: n von %i bis %i, Lösung n²', (p, min, max) => {
    const ns = new Set();
    viele('quadrat', p).forEach((q) => {
      expect(q.a).toBeGreaterThanOrEqual(min); expect(q.a).toBeLessThanOrEqual(max);
      expect(q.ans).toBe(q.a * q.a);
      expect(q.display).toBe(`${q.a}² = ?`);
      expect(q.luecke).toBe(false);
      ns.add(q.a);
    });
    expect(ns.size).toBe(max - min + 1);
  });
  test('Q3 rückwärts: □² = n², Lösung n von 2 bis 20', () => {
    viele('quadrat', 'Q3').forEach((q) => {
      expect(q.ans).toBeGreaterThanOrEqual(2); expect(q.ans).toBeLessThanOrEqual(20);
      expect(q.display).toBe(`_² = ${q.ans * q.ans}`);
      expect(q.luecke).toBe(true);
    });
  });
  test('Q4: Zehner 10 bis 90 und Fünfer 15 bis 95', () => {
    const ns = new Set();
    viele('quadrat', 'Q4').forEach((q) => {
      expect(q.a % 5).toBe(0); expect(q.a).toBeGreaterThanOrEqual(10); expect(q.a).toBeLessThanOrEqual(95);
      expect(q.ans).toBe(q.a * q.a);
      ns.add(q.a);
    });
    expect(ns.size).toBe(18);
  });
  test.each(['Q1', 'Q2', 'Q3', 'Q4'])('%s: vier verschiedene Antworten', (p) => alleAblenkerOk('quadrat', p));
  test('Ablenker enthalten den Fehler 2 · n (7² = 14)', () => {
    const q = { bereich: 'quadrat', paket: 'Q1', a: 7, b: 2, ans: 49, key: 'q:7', display: '7² = ?', luecke: false };
    for (let s = 1; s < 20; s++) expect(U.ablenker(q, rngVon(s))).toContain(14);
  });
});

describe('Sequenz für das Training', () => {
  test('zehn Aufgaben aus den gewählten Paketen, nie zweimal dieselbe direkt hintereinander', () => {
    for (let s = 1; s < 30; s++) {
      const seq = U.erzeugeSequenz('quadrat', ['Q1'], {}, 10, rngVon(s));
      expect(seq).toHaveLength(10);
      seq.forEach((q, i) => {
        expect(q.paket).toBe('Q1');
        if (i) expect(q.key).not.toBe(seq[i - 1].key);
      });
    }
  });
  test('Fehleraufgaben kommen gezielt wieder, wenn ihr Paket gewählt ist', () => {
    const stats = { 'q:17': { correct: 0, wrong: 5, consecutiveCorrect: 0 } };
    let treffer = 0;
    for (let s = 1; s < 40; s++) treffer += U.erzeugeSequenz('quadrat', ['Q1', 'Q2'], stats, 10, rngVon(s)).filter((q) => q.key === 'q:17').length;
    expect(treffer).toBeGreaterThan(40);
    const ohne = U.erzeugeSequenz('quadrat', ['Q1'], stats, 10, rngVon(3));
    ohne.forEach((q) => expect(q.key).not.toBe('q:17'));
  });
  test('Rückbau aus dem Schlüssel ergibt dieselbe Aufgabe', () => {
    const rng = rngVon(5);
    ['Q1', 'Q2', 'Q3', 'Q4'].forEach((p) => {
      for (let i = 0; i < 50; i++) {
        const q = U.erzeugeAufgabe('quadrat', p, rng);
        const r = U.ausSchluessel('quadrat', q.key, [p]);
        expect(r).toMatchObject({ key: q.key, ans: q.ans, display: q.display, luecke: q.luecke });
      }
    });
    expect(U.ausSchluessel('quadrat', 'q:17', ['Q1'])).toBeNull();
    expect(U.ausSchluessel('quadrat', 'kaputt', ['Q1'])).toBeNull();
  });
});

describe('Zahlen formatieren', () => {
  test.each([[49, '49'], [0.75, '0,75'], [0.1 + 0.2, '0,3'], [2.5, '2,5'], [0.125, '0,125'], [1000, '1000']])('%p → %s', (x, t) => {
    expect(U.formatZahl(x)).toBe(t);
  });
});

describe('Erklärung zum Mitmachen', () => {
  test('Quadratzahlen hat einen Satz und eine Beispielaufgabe mit vier Antworten', () => {
    const e = U.ERKLAERUNG.quadrat;
    expect(e.satz).toMatch(/7 · 7/);
    expect(e.beispiel.choices).toHaveLength(4);
    expect(e.beispiel.choices).toContain(e.beispiel.ans);
    expect(new Set(e.beispiel.choices).size).toBe(4);
  });
});
