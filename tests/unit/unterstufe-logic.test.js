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

// ── Dezimalzahlen (Spec 4.2) ──
// Nachrechnen über ganze Tausendstel, damit Rundungsfehler der Kommazahlen auffallen.
const T = (x) => Math.round(x * 1000);
const nachkomma = (x) => { const t = String(T(x)); return T(x) % 1000 === 0 ? 0 : T(x) % 100 === 0 ? 1 : T(x) % 10 === 0 ? 2 : 3; };
const stellen = (x) => nachkomma(x);
const zahlenAus = (q) => q.display.replace(/[=?□_]/g, ' ').split(/\s*[+−·:]\s*|\s+/).filter(Boolean).map((t) => Number(t.replace(',', '.')));

describe('Dezimalzahlen', () => {
  test('Pakete D1 bis D5', () => {
    expect(U.PAKETE_JE_BEREICH.komma).toEqual(['D1', 'D2', 'D3', 'D4', 'D5']);
    U.PAKETE_JE_BEREICH.komma.forEach((p) => expect(U.PAKET_INFO[p].beispiel.komma).toMatch(/,/));
  });
  test.each(['D1', 'D2', 'D3', 'D4', 'D5'])('%s: Lösung stimmt, nie negativ, höchstens drei Nachkommastellen', (p) => {
    viele('komma', p).forEach((q) => {
      expect(q.ans).toBeGreaterThanOrEqual(0);
      expect(Math.abs(q.ans * 1000 - T(q.ans))).toBeLessThan(1e-6);
      const [x, y] = zahlenAus(q);
      let erwartet;
      if (q.luecke) erwartet = T(y) - T(x);
      else if (q.display.includes('+')) erwartet = T(x) + T(y);
      else if (q.display.includes('−')) erwartet = T(x) - T(y);
      else if (q.display.includes('·')) erwartet = Math.round(T(x) * y);
      else erwartet = Math.round(T(x) / y);
      expect(T(q.ans)).toBe(erwartet);
      expect(q.display).not.toMatch(/\./);
    });
  });
  test('D1: Zehntel; Plus bis 5,0 je Zahl, Minus ab 0,2 bis 10,0', () => {
    viele('komma', 'D1').forEach((q) => {
      const [x, y] = zahlenAus(q);
      expect(stellen(x)).toBeLessThanOrEqual(1); expect(stellen(y)).toBeLessThanOrEqual(1);
      if (q.display.includes('+')) { expect(x).toBeLessThanOrEqual(5); expect(y).toBeLessThanOrEqual(5); expect(x).toBeGreaterThan(0); expect(y).toBeGreaterThan(0); }
      else { expect(x).toBeLessThanOrEqual(10); expect(y).toBeLessThan(x); expect(y).toBeGreaterThan(0); }
    });
  });
  test('D2: mal oder geteilt durch 10, 100, 1000', () => {
    const arten = new Set();
    viele('komma', 'D2').forEach((q) => {
      const [x, y] = zahlenAus(q);
      expect([10, 100, 1000]).toContain(y);
      arten.add(q.display.includes('·') ? 'mal' : 'geteilt');
      if (q.display.includes('·')) { expect(stellen(x)).toBeGreaterThanOrEqual(1); expect(x).toBeLessThanOrEqual(99.9); }
      else expect(stellen(x)).toBeLessThanOrEqual(1);
    });
    expect([...arten].sort()).toEqual(['geteilt', 'mal']);
  });
  test('D3: eine Zahl in Zehnteln, eine in Hundertsteln', () => {
    viele('komma', 'D3').forEach((q) => {
      const s = zahlenAus(q).slice(0, 2).map(stellen).sort();
      expect(s).toEqual([1, 2]);
    });
  });
  test('D4: Ergänzen bis 1', () => {
    viele('komma', 'D4').forEach((q) => {
      expect(q.luecke).toBe(true);
      expect(q.display).toMatch(/^0,\d\d? \+ _ = 1$/);
      expect(q.ans).toBeGreaterThan(0); expect(q.ans).toBeLessThan(1);
    });
  });
  test('D5: Kommazahl 0,1 bis 3,0 mal 2 bis 9', () => {
    viele('komma', 'D5').forEach((q) => {
      const [x, y] = zahlenAus(q);
      expect(stellen(x)).toBe(1); expect(x).toBeLessThanOrEqual(3);
      expect(y).toBeGreaterThanOrEqual(2); expect(y).toBeLessThanOrEqual(9);
    });
  });
  test.each(['D1', 'D2', 'D3', 'D4', 'D5'])('%s: vier verschieden aussehende Antworten', (p) => alleAblenkerOk('komma', p));
  test('D3: Ablenker „Komma trennt zwei Zahlen“ (0,3 + 0,25 → 0,28)', () => {
    const q = U.ausSchluessel('komma', 'k:0.3+0.25', ['D3']);
    expect(q).toMatchObject({ ans: 0.55, display: '0,3 + 0,25 = ?' });
    for (let s = 1; s < 10; s++) expect(U.ablenker(q, rngVon(s))).toContain(0.28);
  });
  test('Ablenker mit Kommafehler (Ergebnis mal 10 oder durch 10)', () => {
    const q = U.ausSchluessel('komma', 'k:3.7*10', ['D2']);
    expect(q).toMatchObject({ ans: 37, display: '3,7 · 10 = ?' });
    const w = U.ablenker(q, rngVon(3));
    expect(w.some((x) => x === 370 || x === 3.7)).toBe(true);
  });
  test('Rückbau aus dem Schlüssel für jedes Paket', () => {
    const rng = rngVon(9);
    U.PAKETE_JE_BEREICH.komma.forEach((p) => {
      for (let i = 0; i < 80; i++) {
        const q = U.erzeugeAufgabe('komma', p, rng);
        expect(U.ausSchluessel('komma', q.key, [p])).toMatchObject({ key: q.key, ans: q.ans, display: q.display, luecke: q.luecke });
      }
    });
    expect(U.ausSchluessel('komma', 'k:0.3+0.25', ['D1'])).toBeNull();
    expect(U.ausSchluessel('komma', 'k:0.3+0.5', ['D1'])).not.toBeNull();
  });
});

describe('Kommazahlen eintippen', () => {
  test.each([['0,75', 0.75], ['0.75', 0.75], [' 0,75 ', 0.75], ['12', 12], ['3,0', 3]])('parseZahl(%j) = %p', (t, x) => {
    expect(U.parseZahl(t)).toBe(x);
  });
  test.each(['', ',', ',5', '0,', 'a', '1,2,3', '-1', '1e2'])('parseZahl(%j) ist keine Zahl', (t) => {
    expect(U.parseZahl(t)).toBeNaN();
  });
  test('zahlGleich vergleicht mit Toleranz', () => {
    expect(U.zahlGleich(0.1 + 0.2, 0.3)).toBe(true);
    expect(U.zahlGleich(0.3, 0.31)).toBe(false);
  });
  test.each([
    ['0,7', 0.75, false], ['0,75', 0.75, true], ['0.75', 0.75, true], ['0,8', 0.8, true],
    ['0,', 0.5, false], ['0', 0.5, false], ['1,25', 0.5, true], ['5', 5, true], ['4,9', 5, true],
    ['', 1, false], ['12', 37, true], ['1', 37, false], ['0,35', 0.65, true], ['0,3', 0.65, false],
  ])('sollAutoAbsendenKomma(%j, %p) = %p', (e, a, erwartet) => {
    expect(U.sollAutoAbsendenKomma(e, a)).toBe(erwartet);
  });
});

describe('vorlesText', () => {
  test.each([
    ['7² = ?', '7 hoch 2'],
    ['_² = 144', 'wie viel hoch 2 gleich 144'],
    ['0,75 + 0,25 = ?', '0 Komma 7 5 plus 0 Komma 2 5'],
    ['4,2 · 100 = ?', '4 Komma 2 mal 100'],
    ['36 : 10 = ?', '36 geteilt durch 10'],
    ['5,5 − 0,4 = ?', '5 Komma 5 minus 0 Komma 4'],
    ['0,35 + _ = 1', '0 Komma 3 5 plus wie viel gleich 1'],
  ])('%s → %s', (d, t) => expect(U.vorlesText(d)).toBe(t));
});

describe('erzeugeSequenz mit nur einer möglichen Aufgabe', () => {
  test('liefert nie undefined', () => {
    const seq = U.erzeugeSequenz('quadrat', ['Q1'], {}, 40, () => 0);
    expect(seq).toHaveLength(40);
    seq.forEach(q => expect(q && q.key).toBeTruthy());
  });
});
