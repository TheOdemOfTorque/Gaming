// Plus- und Minus-Trainer: Aufgabenpakete P1 bis P10 (Spec Abschnitt 3.1 und 6.5).
const PM = require('../../1x1-trainer/plusminus-logic.js');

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
function viele(rechenart, paket, seed = 7) {
  const rng = rngVon(seed);
  return Array.from({ length: N }, () => PM.erzeugeAufgabe(rechenart, paket, rng));
}
const zehner = (x) => x % 10 === 0;
const ergebnis = (q) => (q.op === '+' ? q.a + q.b : q.a - q.b);

describe('Pakete', () => {
  test('zehn Pakete mit Titel und Zahlenraum', () => {
    expect(Object.keys(PM.PAKET_INFO)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']);
    Object.values(PM.PAKET_INFO).forEach((i) => {
      expect(typeof i.titel).toBe('string');
      expect([10, 20, 100, 1000]).toContain(i.zahlenraum);
      expect(i.beispiel.plus).toMatch(/\+/);
      expect(i.beispiel.minus).toMatch(/−/);
    });
  });
  test('unbekanntes Paket oder Rechenart wirft', () => {
    expect(() => PM.erzeugeAufgabe('plus', 'P11', Math.random)).toThrow();
    expect(() => PM.erzeugeAufgabe('mal', 'P1', Math.random)).toThrow();
  });
});

describe.each(['plus', 'minus'])('%s: allgemeine Eigenschaften', (ra) => {
  test.each(PM.PAKETE)('%s: Zahlenraum, keine negativen Zahlen, Lösung stimmt', (paket) => {
    const zr = PM.PAKET_INFO[paket].zahlenraum;
    viele(ra, paket).forEach((q) => {
      expect(q.op).toBe(ra === 'plus' ? '+' : '-');
      expect(q.rechenart).toBe(ra);
      expect(q.paket).toBe(paket);
      [q.a, q.b, q.ans].forEach((x) => {
        expect(Number.isInteger(x)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(1);
        expect(x).toBeLessThanOrEqual(zr);
      });
      expect(ergebnis(q)).toBeLessThanOrEqual(zr);
      expect(ergebnis(q)).toBeGreaterThanOrEqual(1);
      if (q.luecke) {
        // a ± ans = ziel
        expect(q.op === '+' ? q.a + q.ans : q.a - q.ans).toBe(q.ziel);
      } else {
        expect(q.ans).toBe(ergebnis(q));
      }
      expect(typeof q.display).toBe('string');
      expect(typeof q.key).toBe('string');
    });
  });
});

describe('Plus: Pakete im Einzelnen', () => {
  test('P1 bis 10', () => viele('plus', 'P1').forEach((q) => expect(q.a + q.b).toBeLessThanOrEqual(10)));
  test('P2 Ergänzen bis 10: Lücke, Anzeige mit Kästchen', () => {
    viele('plus', 'P2').forEach((q) => {
      expect(q.luecke).toBe(true);
      expect(q.ziel).toBeLessThanOrEqual(10);
      expect(q.display).toBe(`${q.a} + _ = ${q.ziel}`);
    });
  });
  test('P3 bis 20 ohne Zehnerübergang', () => {
    viele('plus', 'P3').forEach((q) => {
      expect(q.a).toBeGreaterThanOrEqual(10);
      expect((q.a % 10) + q.b).toBeLessThanOrEqual(9);
    });
  });
  test('P4 bis 20 immer mit Zehnerübergang', () => {
    viele('plus', 'P4').forEach((q) => {
      expect(q.a).toBeLessThan(10);
      expect(q.b).toBeLessThan(10);
      expect(q.a + q.b).toBeGreaterThan(10);
    });
  });
  test('P5 Verdoppeln', () => viele('plus', 'P5').forEach((q) => expect(q.a).toBe(q.b)));
  test('P6 glatte Zehner', () => viele('plus', 'P6').forEach((q) => { expect(zehner(q.a)).toBe(true); expect(zehner(q.b)).toBe(true); }));
  test('P7 zweistellig + einstellig', () => viele('plus', 'P7').forEach((q) => { expect(q.a).toBeGreaterThanOrEqual(11); expect(q.b).toBeLessThanOrEqual(9); }));
  test('P8 zweistellig + zweistellig, keine glatten Zehner', () => viele('plus', 'P8').forEach((q) => {
    expect(q.a).toBeGreaterThanOrEqual(11); expect(q.b).toBeGreaterThanOrEqual(11);
    expect(zehner(q.a)).toBe(false); expect(zehner(q.b)).toBe(false);
  }));
  test('P9 nur Vielfache von 10, mindestens eine Zahl dreistellig', () => viele('plus', 'P9').forEach((q) => {
    expect(zehner(q.a)).toBe(true); expect(zehner(q.b)).toBe(true);
    expect(Math.max(q.a, q.b)).toBeGreaterThanOrEqual(100);
  }));
  test('P10 dreistellig + zweistellig', () => viele('plus', 'P10').forEach((q) => {
    expect(q.a).toBeGreaterThanOrEqual(100); expect(q.b).toBeGreaterThanOrEqual(11); expect(q.b).toBeLessThanOrEqual(99);
  }));
});

describe('Minus: Pakete im Einzelnen', () => {
  test('P2 Ergänzen: ziel − _ = rest', () => viele('minus', 'P2').forEach((q) => {
    expect(q.display).toBe(`${q.a} − _ = ${q.ziel}`);
  }));
  test('P3 ohne Zehnerübergang', () => viele('minus', 'P3').forEach((q) => {
    expect(q.a).toBeGreaterThanOrEqual(11);
    expect(q.b).toBeLessThanOrEqual(q.a % 10);
  }));
  test('P4 immer mit Zehnerübergang', () => viele('minus', 'P4').forEach((q) => {
    expect(q.a).toBeGreaterThan(10);
    expect(q.b).toBeGreaterThan(q.a % 10);
    expect(q.b).toBeLessThan(10);
  }));
  test('P5 Halbieren', () => viele('minus', 'P5').forEach((q) => expect(q.a).toBe(2 * q.b)));
  test('Anzeige mit echtem Minuszeichen', () => {
    const q = viele('minus', 'P1')[0];
    expect(q.display).toBe(`${q.a} − ${q.b} = ?`);
  });
});

describe('Vielfalt', () => {
  test.each(PM.PAKETE)('%s erzeugt mindestens 8 verschiedene Aufgaben', (p) => {
    const keys = new Set(viele('plus', p).map((q) => q.key));
    expect(keys.size).toBeGreaterThanOrEqual(8);
  });
});

describe('ablenker', () => {
  test.each(['plus', 'minus'])('%s: drei verschiedene, nicht die Lösung, nicht negativ', (ra) => {
    PM.PAKETE.forEach((p) => {
      const rng = rngVon(3);
      viele(ra, p, 11).slice(0, 100).forEach((q) => {
        const w = PM.ablenker(q, rng);
        expect(w).toHaveLength(3);
        expect(new Set(w).size).toBe(3);
        w.forEach((x) => { expect(x).not.toBe(q.ans); expect(x).toBeGreaterThanOrEqual(0); expect(Number.isInteger(x)).toBe(true); });
      });
    });
  });
});

describe('erzeugeSequenz', () => {
  test('liefert die gewünschte Anzahl aus den gewählten Paketen, ohne direkte Wiederholung', () => {
    const seq = PM.erzeugeSequenz('plus', ['P1', 'P4'], {}, 10, rngVon(5));
    expect(seq).toHaveLength(10);
    seq.forEach((q) => expect(['P1', 'P4']).toContain(q.paket));
    for (let i = 1; i < seq.length; i++) expect(seq[i].key).not.toBe(seq[i - 1].key);
  });
  test('Aufgaben mit Fehlern kommen häufiger dran', () => {
    // Einzige fehlerhafte Aufgabe in P5 Verdoppeln: 7+7
    const stats = { '7+7': { correct: 0, wrong: 3, consecutiveCorrect: 0 } };
    let mit = 0, ohne = 0;
    for (let s = 1; s <= 40; s++) {
      mit += PM.erzeugeSequenz('plus', ['P5'], stats, 10, rngVon(s)).filter((q) => q.key === '7+7').length;
      ohne += PM.erzeugeSequenz('plus', ['P5'], {}, 10, rngVon(s)).filter((q) => q.key === '7+7').length;
    }
    expect(mit).toBeGreaterThan(ohne * 1.5);
  });
  // Review Klein 3: auch in P2 (Lücke) und P6 bis P10 kommt eine Fehleraufgabe gezielt wieder.
  test.each(['plus', 'minus'])('%s: Fehleraufgabe kommt in jedem Paket wieder, mit gleicher Lösung', (ra) => {
    for (const p of PM.PAKETE) {
      const q = PM.erzeugeAufgabe(ra, p, rngVon(11));
      const stats = { [q.key]: { correct: 0, wrong: 5, consecutiveCorrect: 0 } };
      let treffer = 0;
      for (let s = 1; s <= 20; s++) {
        PM.erzeugeSequenz(ra, [p], stats, 10, rngVon(s)).forEach((x) => {
          if (x.key === q.key) { treffer++; expect(x.ans).toBe(q.ans); expect(x.paket).toBe(p); expect(x.display).toBe(q.display); }
        });
      }
      expect({ [`${ra} ${p} ${q.key}`]: treffer > 20 }).toEqual({ [`${ra} ${p} ${q.key}`]: true });
    }
  });
  test('leere Paketliste fällt auf P1 zurück', () => {
    const seq = PM.erzeugeSequenz('minus', [], {}, 5, rngVon(1));
    expect(seq).toHaveLength(5);
    seq.forEach((q) => expect(q.paket).toBe('P1'));
  });
});

describe('zwanzigerfeld', () => {
  test('Plus mit Zehnerübergang: erste Zahl, Rest bis 10, Rest danach', () => {
    expect(PM.zwanzigerfeld({ op: '+', a: 8, b: 5, luecke: false })).toEqual({ erste: 8, zweite: 5, weg: '8 + 2 + 3', minus: false });
  });
  test('Minus mit Zehnerübergang', () => {
    expect(PM.zwanzigerfeld({ op: '-', a: 13, b: 6, luecke: false })).toEqual({ erste: 13, zweite: 6, weg: '13 − 3 − 3', minus: true });
  });
  test('ohne Übergang kein Rechenweg', () => {
    expect(PM.zwanzigerfeld({ op: '+', a: 3, b: 4, luecke: false })).toEqual({ erste: 3, zweite: 4, weg: null, minus: false });
  });
  test('Lückenaufgabe zeigt erste Zahl und die gesuchte', () => {
    expect(PM.zwanzigerfeld({ op: '+', a: 6, ans: 4, ziel: 10, luecke: true })).toEqual({ erste: 6, zweite: 4, weg: null, minus: false });
  });
  test('über 20 kein Feld', () => {
    expect(PM.zwanzigerfeld({ op: '+', a: 34, b: 5, luecke: false })).toBeNull();
  });
});
