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
  test('Ablenker mit Kommafehler (mal 10 zu viel oder in die falsche Richtung)', () => {
    const q = U.ausSchluessel('komma', 'k:3.7*10', ['D2']);
    expect(q).toMatchObject({ ans: 37, display: '3,7 · 10 = ?' });
    for (let s = 1; s < 20; s++) expect(U.ablenker(q, rngVon(s)).some((x) => x === 370 || x === 0.37)).toBe(true);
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
  test.each([['0,75', 0.75], ['0.75', 0.75], [' 0,75 ', 0.75], ['12', 12], ['3,0', 3], [',5', 0.5], ['.25', 0.25], ['0,', 0], ['7.', 7]])('parseZahl(%j) = %p', (t, x) => {
    expect(U.parseZahl(t)).toBe(x);
  });
  test.each(['', ',', 'a', '1,2,3', '-1', '1e2', ',,5'])('parseZahl(%j) ist keine Zahl', (t) => {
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

// ── Brüche (Spec 4.3, 5.4, 5.6) ──
const ggT = (a, b) => (b ? ggT(b, a % b) : a);
// "2/3 = _/12" → [[2,3],[null,12]] (null = Lücke)
function brueche(display) {
  return [...display.matchAll(/(\d+|_)\/(\d+|_)/g)].map((m) => [m[1], m[2]].map((x) => (x === '_' ? null : +x)));
}
describe('Brüche', () => {
  test('Bereich brueche hat B1 bis B4', () => {
    expect(U.PAKETE_JE_BEREICH.brueche).toEqual(['B1', 'B2', 'B3', 'B4']);
  });
  test('B1 Erweitern: z/n = _/N, Grundbruch gekürzt, Nenner 2 bis 12, Faktor 2 bis 6', () => {
    const faktoren = new Set();
    viele('brueche', 'B1').forEach((q) => {
      expect(q.display).toMatch(/^\d+\/\d+ = _\/\d+$/);
      const [[z, n], [, N]] = brueche(q.display);
      expect(ggT(z, n)).toBe(1); expect(z).toBeLessThan(n);
      expect(n).toBeGreaterThanOrEqual(2); expect(n).toBeLessThanOrEqual(12);
      const f = N / n; faktoren.add(f);
      expect(Number.isInteger(f)).toBe(true); expect(N).toBeLessThanOrEqual(100);
      expect(q.ans).toBe(z * f);
      expect(q.luecke).toBe(true);
    });
    expect([...faktoren].sort()).toEqual([2, 3, 4, 5, 6]);
  });
  test('B2 Kürzen: Z/N = _/n, Lösung der gekürzte Zähler', () => {
    viele('brueche', 'B2').forEach((q) => {
      expect(q.display).toMatch(/^\d+\/\d+ = _\/\d+$/);
      const [[Z, N], [, n]] = brueche(q.display);
      const f = N / n;
      expect([2, 3, 4, 5, 6]).toContain(f);
      expect(Z % f).toBe(0); expect(q.ans).toBe(Z / f); expect(ggT(q.ans, n)).toBe(1);
    });
  });
  test('B3 Nenner gesucht: erweitern und kürzen, Lösung ist der Nenner', () => {
    const arten = new Set();
    viele('brueche', 'B3').forEach((q) => {
      expect(q.display).toMatch(/^\d+\/\d+ = \d+\/_$/);
      const [[a, b], [c]] = brueche(q.display);
      arten.add(c > a ? 'erweitern' : 'kuerzen');
      expect(a * q.ans).toBe(b * c); // gleich viel wert
      expect(Math.max(b, q.ans)).toBeLessThanOrEqual(100);
    });
    expect(arten.size).toBe(2);
  });
  test('B4 Ganz kürzen: Lösung ist der ggT, Faktor bis 9', () => {
    let max = 0;
    viele('brueche', 'B4').forEach((q) => {
      expect(q.display).toMatch(/^\d+\/\d+ ganz kürzen mit _$/);
      const [[Z, N]] = brueche(q.display);
      expect(q.ans).toBe(ggT(Z, N)); expect(q.ans).toBeGreaterThanOrEqual(2);
      expect(N).toBeLessThanOrEqual(100);
      max = Math.max(max, q.ans);
    });
    expect(max).toBe(9);
  });
  test.each(['B1', 'B2', 'B3', 'B4'])('%s: drei verschiedene positive Ablenker', (p) => {
    const rng = rngVon(3);
    viele('brueche', p).forEach((q) => {
      const w = U.ablenker(q, rng);
      expect(new Set([q.ans, ...w]).size).toBe(4);
      w.forEach((x) => { expect(Number.isInteger(x)).toBe(true); expect(x).toBeGreaterThan(0); });
    });
  });
  test('Ablenker enthält den Additionsfehler: 2/3 = _/12 → 11', () => {
    const q = U.ausSchluessel('brueche', 'b:e:2/3:4', ['B1']);
    expect(q.display).toBe('2/3 = _/12');
    expect(U.ablenker(q, rngVon(1))).toContain(11);
  });
  test('B4-Ablenker enthält einen kleineren Teiler des ggT: 12/18 → 2 oder 3', () => {
    const q = U.ausSchluessel('brueche', 'b:g:2/3:6', ['B4']);
    expect(q.display).toBe('12/18 ganz kürzen mit _'); expect(q.ans).toBe(6);
    const w = U.ablenker(q, rngVon(1));
    expect(w.some((x) => x === 2 || x === 3)).toBe(true);
  });
  test.each(['B1', 'B2', 'B3', 'B4'])('%s: Rückbau aus dem Schlüssel ergibt dieselbe Aufgabe', (p) => {
    viele('brueche', p).slice(0, 100).forEach((q) => {
      const r = U.ausSchluessel('brueche', q.key, [p]);
      expect(r).not.toBeNull();
      expect([r.display, r.ans, r.paket]).toEqual([q.display, q.ans, p]);
    });
  });
  test('Rückbau lehnt fremde Pakete und unsinnige Schlüssel ab', () => {
    expect(U.ausSchluessel('brueche', 'b:e:2/3:4', ['B2'])).toBeNull();
    expect(U.ausSchluessel('brueche', 'b:e:2/4:4', ['B1'])).toBeNull(); // nicht gekürzt
    expect(U.ausSchluessel('brueche', 'b:e:2/3:40', ['B1'])).toBeNull();
    expect(U.ausSchluessel('brueche', 'q:7', ['B1'])).toBeNull();
  });
});

test('Erklärung der Brüche sagt, was „ganz kürzen“ heißt', () => {
  expect(U.ERKLAERUNG.brueche.satz).toMatch(/[Gg]anz kürzen.*größten Zahl/);
});

// Gesamt-Review: bei B2 war die Lösung in 37 % der Aufgaben 1 (z = 1 ist immer teilerfremd).
test.each(['B1', 'B2', 'B3'])('%s: der Grundbruch hat höchstens in jeder fünften Aufgabe den Zähler 1', (p) => {
  const qs = viele('brueche', p);
  expect(qs.filter((q) => q.z === 1).length / qs.length).toBeLessThan(0.2);
});
test('0 ist kein Ablenker, wenn die Lösung größer als 0 ist', () => {
  const rng = rngVon(8);
  U.BEREICHE.forEach((b) => U.PAKETE_JE_BEREICH[b].forEach((p) => {
    viele(b, p).forEach((q) => expect(U.ablenker(q, rng)).not.toContain(0));
  }));
});

describe('bruchHtml', () => {
  test('stapelt Brüche, auch mit Kästchen', () => {
    expect(U.bruchHtml('2/3 = □/12')).toBe(
      '<span class="bruch"><span class="z">2</span><span class="n">3</span></span> = '
      + '<span class="bruch"><span class="z">□</span><span class="n">12</span></span>');
  });
  test('maskiert alles andere und lässt Text ohne Bruch unverändert', () => {
    expect(U.bruchHtml('<b>&</b>')).toBe('&lt;b&gt;&amp;&lt;/b&gt;');
    expect(U.bruchHtml('7 × 8 = ?')).toBe('7 × 8 = ?');
    expect(U.bruchHtml(42)).toBe('42');
  });
});

describe('vorlesText mit Brüchen', () => {
  test.each([
    ['2/3 = □/12', '2 Drittel gleich wie viel Zwölftel'],
    ['3/4 = 15/□', '3 Viertel gleich 15 durch wie viel'],
    ['12/18 ganz kürzen mit □', '12 Achtzehntel ganz kürzen mit wie viel'],
    ['1/2 = 5/10', 'ein Halb gleich 5 Zehntel'],
    ['15/36 = □/12', '15 Sechsunddreißigstel gleich wie viel Zwölftel'],
    ['21/70 = □/10', '21 Siebzigstel gleich wie viel Zehntel'],
    ['3/2', '3 Halbe'],
    ['1/4 = □/8', 'ein Viertel gleich wie viel Achtel'],
  ])('%s → %s', (d, t) => expect(U.vorlesText(d)).toBe(t));
});


// ── Dezimalbrüche (Spec 4.4) ──
const WICHTIG = ['1/2', '1/4', '3/4', '1/5', '2/5', '3/5', '4/5', '1/8', '3/8', '5/8', '7/8', '1/20', '1/25', '1/50'];
const wert = (b) => { const [z, n] = b.split('/').map(Number); return z / n; };
describe('Dezimalbrüche', () => {
  test('Bereich dezimalbrueche hat U1 bis U4', () => {
    expect(U.PAKETE_JE_BEREICH.dezimalbrueche).toEqual(['U1', 'U2', 'U3', 'U4']);
  });
  test('U1: Zehntel und Hundertstel als Kommazahl', () => {
    const nenner = new Set();
    viele('dezimalbrueche', 'U1').forEach((q) => {
      const m = /^(\d+)\/(10|100) = \?$/.exec(q.display);
      expect(m).not.toBeNull();
      nenner.add(m[2]);
      expect(+m[1] % 10).not.toBe(0);
      expect(+m[1]).toBeLessThan(+m[2]);
      expect(U.formatZahl(q.ans)).toBe(U.formatZahl(+m[1] / +m[2]));
    });
    expect([...nenner].sort()).toEqual(['10', '100']);
  });
  test('U2: alle wichtigen Brüche kommen vor, Lösung exakt', () => {
    const gesehen = new Set();
    viele('dezimalbrueche', 'U2').forEach((q) => {
      const m = /^(\d+\/\d+) = \?$/.exec(q.display);
      expect(WICHTIG).toContain(m[1]); gesehen.add(m[1]);
      expect(q.ans).toBe(Math.round(wert(m[1]) * 1000) / 1000);
    });
    expect(gesehen.size).toBe(WICHTIG.length);
  });
  test('U2-Ablenker enthält den typischen Fehler 1/4 = 0,4', () => {
    const q = U.ausSchluessel('dezimalbrueche', 'u:k:1/4', ['U2']);
    expect(q.display).toBe('1/4 = ?'); expect(q.ans).toBe(0.25);
    expect(U.ablenker(q, rngVon(1))).toContain(0.4);
  });
  test('U3: Kommazahl als Bruch, Zähler oder Nenner gesucht', () => {
    const arten = new Set();
    viele('dezimalbrueche', 'U3').forEach((q) => {
      let m = /^(\d+,\d+) = _\/(\d+)$/.exec(q.display);
      if (m) { arten.add('z'); expect(q.ans / +m[2]).toBeCloseTo(U.parseZahl(m[1]), 9); return; }
      m = /^(\d+,\d+) = 1\/_$/.exec(q.display);
      expect(m).not.toBeNull(); arten.add('n');
      expect(1 / q.ans).toBeCloseTo(U.parseZahl(m[1]), 9);
    });
    expect([...arten].sort()).toEqual(['n', 'z']);
  });
  test('U4: Prozent aus Bruch oder Kommazahl, ganze Prozentzahl', () => {
    const arten = new Set();
    viele('dezimalbrueche', 'U4').forEach((q) => {
      expect(q.display).toMatch(/ = _ %$/);
      expect(Number.isInteger(q.ans)).toBe(true);
      expect(q.ans).toBeGreaterThan(0); expect(q.ans).toBeLessThan(100);
      const links = q.display.split(' = ')[0];
      if (links.includes('/')) { arten.add('bruch'); expect(wert(links) * 100).toBeCloseTo(q.ans, 9); }
      else { arten.add('komma'); expect(U.parseZahl(links) * 100).toBeCloseTo(q.ans, 9); }
    });
    expect([...arten].sort()).toEqual(['bruch', 'komma']);
  });
  test.each(['U1', 'U2', 'U3', 'U4'])('%s: drei verschiedene Ablenker, Rückbau aus dem Schlüssel', (p) => {
    alleAblenkerOk('dezimalbrueche', p);
    viele('dezimalbrueche', p).slice(0, 100).forEach((q) => {
      const r = U.ausSchluessel('dezimalbrueche', q.key, [p]);
      expect(r).not.toBeNull();
      expect([r.display, r.ans, r.paket]).toEqual([q.display, q.ans, p]);
    });
  });
  // Review Feature 4: Ablenker sollen typische Fehler zeigen und nicht immer dieselben sein.
  const haeufigsterAblenker = (p) => {
    const rng = rngVon(5), zaehl = {};
    const qs = viele('dezimalbrueche', p);
    qs.forEach((q) => U.ablenker(q, rng).forEach((x) => { zaehl[x] = (zaehl[x] || 0) + 1; }));
    return Math.max(...Object.values(zaehl)) / qs.length;
  };
  test('U1: kein falscher Wert erscheint in mehr als 25 % der Aufgaben', () => {
    expect(haeufigsterAblenker('U1')).toBeLessThan(0.25);
  });
  test('U1: fehlende Null als typischer Fehler (7/100 → 0,7)', () => {
    expect(U.ablenker(U.ausSchluessel('dezimalbrueche', 'u:k:7/100', ['U1']), rngVon(1))).toContain(0.7);
  });
  test('U1 und U2: immer mindestens ein typischer Fehler (Kommafehler, fehlende Null oder Nenner hinter dem Komma)', () => {
    ['U1', 'U2'].forEach((p) => viele('dezimalbrueche', p).forEach((q) => {
      const w = U.ablenker(q, rngVon(2)).map(U.formatZahl);
      const typisch = [q.ans * 10, q.ans / 10, q.n === 10 ? q.z / 100 : q.n === 100 ? q.z / 10 : +('0.' + q.n)].map(U.formatZahl);
      expect(w.some((t) => typisch.includes(t))).toBe(true);
    }));
  });
  test('U2: dieselbe Aufgabe bekommt nicht immer dieselben drei Ablenker; 0,1 selten', () => {
    WICHTIG.forEach((b) => {
      const q = U.ausSchluessel('dezimalbrueche', 'u:k:' + b, ['U2']);
      const saetze = new Set(Array.from({ length: 20 }, (_, i) => U.ablenker(q, rngVon(i + 1)).sort().join('|')));
      expect(saetze.size).toBeGreaterThan(1);
    });
    const rng = rngVon(6), qs = viele('dezimalbrueche', 'U2');
    const mitNullEins = qs.filter((q) => U.ablenker(q, rng).includes(0.1)).length;
    expect(mitNullEins / qs.length).toBeLessThan(0.15);
  });
  test('U3: höchstens jede zehnte Lösung ist 1', () => {
    const qs = viele('dezimalbrueche', 'U3');
    expect(qs.filter((q) => q.ans === 1).length / qs.length).toBeLessThan(0.1);
  });
  test('U4: Ablenker sind Prozentzahlen unter 100', () => {
    const rng = rngVon(4);
    viele('dezimalbrueche', 'U4').forEach((q) => U.ablenker(q, rng).forEach((x) => expect(x).toBeLessThan(100)));
  });
  test('Erklärung: Achtel, Rückweg, Auswendiglernen und Komma-Taste', () => {
    const s = U.ERKLAERUNG.dezimalbrueche.satz;
    ['1/8', '0,125', '0,75 = 75/100 = 3/4', 'auswendig', 'Komma-Taste'].forEach((t) => expect(s).toContain(t));
  });
  test('Rückbau lehnt fremde Pakete und unsinnige Schlüssel ab', () => {
    expect(U.ausSchluessel('dezimalbrueche', 'u:k:1/4', ['U1'])).toBeNull();
    expect(U.ausSchluessel('dezimalbrueche', 'u:k:1/3', ['U2'])).toBeNull();
    expect(U.ausSchluessel('dezimalbrueche', 'u:n:3/4', ['U3'])).toBeNull();
    expect(U.ausSchluessel('dezimalbrueche', 'u:kp:150', ['U4'])).toBeNull();
  });
  test('Vorlesen und gestapelte Anzeige', () => {
    expect(U.vorlesText('3/4 = ?')).toBe('3 Viertel');
    expect(U.vorlesText('0,75 = □/4')).toBe('0 Komma 7 5 gleich wie viel Viertel');
    expect(U.vorlesText('1/4 = □ %')).toBe('ein Viertel gleich wie viel Prozent');
    expect(U.bruchHtml('0,125 = 1/□')).toBe('0,125 = <span class="bruch"><span class="z">1</span><span class="n">□</span></span>');
  });
});
