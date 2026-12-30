const R = require('../../jumpnrun/core/rewards.js');

const base = { reached: true, richtig: 10, totalGood: 10, fehltreffer: 0 };

describe('parseLevelId', () => {
  test('liest Welt und Nummer', () => { expect(R.parseLevelId('1-2')).toEqual({ welt: 1, nr: 2 }); });
  test('ungültig wirft', () => {
    expect(() => R.parseLevelId('x')).toThrow();
    expect(() => R.parseLevelId('1-0')).toThrow();
  });
});

describe('calcMedals', () => {
  test('alle drei bei perfektem Lauf', () => {
    expect(R.calcMedals(base)).toEqual({ geschafft: true, funken: true, fehlerfrei: true, anzahl: 3 });
  });
  test('ohne Ziel keine Medaille', () => {
    expect(R.calcMedals({ ...base, reached: false }).anzahl).toBe(0);
  });
  test('Funken-Medaille ab 80 Prozent', () => {
    expect(R.calcMedals({ ...base, richtig: 8 }).funken).toBe(true);
    expect(R.calcMedals({ ...base, richtig: 7 }).funken).toBe(false);
  });
  test('Fehltreffer kostet die dritte Medaille', () => {
    const m = R.calcMedals({ ...base, fehltreffer: 1 });
    expect(m).toMatchObject({ geschafft: true, funken: true, fehlerfrei: false, anzahl: 2 });
  });
  test('ohne gute Kristalle zählt die Funken-Medaille automatisch', () => {
    expect(R.calcMedals({ reached: true, richtig: 0, totalGood: 0, fehltreffer: 0 }).funken).toBe(true);
  });
});

// Marco 30.10.2026 (Spec „Spielzeit und XP für Lumo und Knobel“): Lumo ist ein reines Spiel wie
// Space Invader und gibt keine XP mehr. Medaillen, Funken und Fortschritt bleiben.
describe('xpFor', () => {
  test('liefert immer 0, egal welches Level und wie viele Medaillen', () => {
    ['1-2', '1-3', '2-1', '2-2', '3-1'].forEach(id => {
      [0, 1, 2, 3].forEach(n => {
        expect(R.xpFor(id, n, false)).toBe(0);
        expect(R.xpFor(id, n, true)).toBe(0);
      });
    });
  });
  test('die alte Welt-Versatz-Konstante gibt es nicht mehr', () => {
    expect(R.WELT_VERSATZ).toBeUndefined();
  });
});

describe('buildResult', () => {
  const jnr = R.defaultJnr();
  test('liefert Level, Medaillen, Funken und xp 0 (Feld bleibt fuer alte Trainer)', () => {
    const r = R.buildResult('1-2', { ...base, funken: 9, timeMs: 61000 }, jnr);
    expect(r).toMatchObject({ level: '1-2', medaillen: 3, funken: 9, xp: 0, timeMs: 61000 });
  });
  test('zweiter Abschluss desselben Levels gibt ebenfalls 0 XP', () => {
    const j2 = R.mergeResult(jnr, R.buildResult('1-2', { ...base, funken: 9, timeMs: 61000 }, jnr));
    expect(R.buildResult('1-2', { ...base, funken: 9, timeMs: 50000 }, j2).xp).toBe(0);
  });
});

describe('mergeResult', () => {
  const r1 = { level: '1-2', medaillen: 2, funken: 7, xp: 40, timeMs: 70000 };
  test('legt Bestwerte an und markiert XP als ausgezahlt', () => {
    const j = R.mergeResult(R.defaultJnr(), r1);
    expect(j.levels['1-2']).toEqual({ medals: 2, bestTimeMs: 70000, bestFunken: 7 });
    expect(j.xpAwarded['1-2']).toBe(true);
    expect(j.funkenTotal).toBe(7);
    expect(j.lastLevel).toBe('1-2');
  });
  test('behält bessere Altwerte, übernimmt bessere neue', () => {
    let j = R.mergeResult(R.defaultJnr(), r1);
    j = R.mergeResult(j, { level: '1-2', medaillen: 1, funken: 9, xp: 0, timeMs: 60000 });
    expect(j.levels['1-2']).toEqual({ medals: 2, bestTimeMs: 60000, bestFunken: 9 });
    expect(j.funkenTotal).toBe(16);
  });
  test('verändert das Eingabeobjekt nicht', () => {
    const j0 = R.defaultJnr();
    R.mergeResult(j0, r1);
    expect(j0.levels).toEqual({});
  });
});

describe('Freischaltung', () => {
  const order = ['1-2', '1-3'];
  test('erstes Level der Reihenfolge ist immer offen, das naechste nach Abschluss des vorigen', () => {
    const j0 = R.defaultJnr();
    expect(R.isUnlocked(j0, '1-2', order)).toBe(true);
    expect(R.isUnlocked(j0, '1-3', order)).toBe(false);
    const j1 = R.mergeResult(j0, { level: '1-2', medaillen: 1, funken: 0, xp: 50, timeMs: 1 });
    expect(R.isUnlocked(j1, '1-3', order)).toBe(true);
  });
  test('ein Level ausserhalb der Reihenfolge (z.B. die gestrichene 1-1) ist nie offen', () => {
    expect(R.isUnlocked(R.defaultJnr(), '1-1', order)).toBe(false);
  });
});

describe('sanitizeJnr', () => {
  test('kaputte Daten ergeben Standardwerte', () => {
    expect(R.sanitizeJnr(null)).toEqual(R.defaultJnr());
    expect(R.sanitizeJnr('quatsch')).toEqual(R.defaultJnr());
    expect(R.sanitizeJnr({ levels: 5, options: 'x' })).toEqual(R.defaultJnr());
  });
  test('gültige Teile bleiben, ungültige Medaillen werden begrenzt', () => {
    const j = R.sanitizeJnr({ levels: { '1-1': { medals: 9, bestTimeMs: -3, bestFunken: 'a' } }, funkenTotal: 12, options: { steuerung: 'einfach' } });
    expect(j.levels['1-1'].medals).toBe(3);
    expect(j.levels['1-1'].bestTimeMs).toBeNull();
    expect(j.levels['1-1'].bestFunken).toBe(0);
    expect(j.funkenTotal).toBe(12);
    expect(j.options.steuerung).toBe('einfach');
    expect(j.options.mathe).toBe('ziel');
  });
  test('alter Spielstand mit der gestrichenen Stufe 1-1 bleibt unangetastet und stoert 1-2 nicht', () => {
    const alt = { levels: { '1-1': { medals: 3, bestTimeMs: 4000, bestFunken: 12 } }, xpAwarded: { '1-1': true }, lastLevel: '1-1', funkenTotal: 12 };
    const j = R.sanitizeJnr(alt);
    expect(j.levels['1-1']).toEqual({ medals: 3, bestTimeMs: 4000, bestFunken: 12 }); // nichts geht verloren
    expect(j.xpAwarded['1-1']).toBe(true);
    // erster Abschluss von 1-2 neben altem 1-1-Eintrag: Medaillen zaehlen, XP gibt es keine
    const r = R.buildResult('1-2', { ...base, funken: 5, timeMs: 1000 }, j);
    expect(r.medaillen).toBe(3);
    expect(r.xp).toBe(0);
    const j2 = R.mergeResult(j, r);
    expect(j2.funkenTotal).toBe(17);
    expect(j2.lastLevel).toBe('1-2');
    expect(j2.levels['1-1'].medals).toBe(3);
  });
  test('Standard-Optionen', () => {
    expect(R.defaultJnr().options).toEqual({ steuerung: 'standard', mathe: 'ziel', farbhilfe: true, musik: true });
  });
});

describe('verlorener Lauf (alle Leben weg)', () => {
  const lost = { reached: false, lost: true, leben: 0, richtig: 9, totalGood: 10, fehltreffer: 9, funken: 4, timeMs: 30000 };
  test('buildResult: keine Medaille, kein XP', () => {
    const r = R.buildResult('1-2', lost, R.defaultJnr());
    expect(r.medaillen).toBe(0);
    expect(r.xp).toBe(0);
  });
  test('shouldReport: nur geschaffte Laeufe gehen als jnr:result an den Trainer', () => {
    expect(R.shouldReport(lost)).toBe(false);
    expect(R.shouldReport({ ...base, lost: false })).toBe(true);
    expect(R.shouldReport({ ...base, reached: true, lost: true })).toBe(false);
  });
});

describe('Tutorial-Flag (tutorialGesehen)', () => {
  test('Standard: noch nicht gesehen', () => {
    expect(R.defaultJnr().tutorialGesehen).toBe(false);
  });
  test('sanitizeJnr übernimmt nur ein echtes true', () => {
    expect(R.sanitizeJnr({ tutorialGesehen: true }).tutorialGesehen).toBe(true);
    expect(R.sanitizeJnr({ tutorialGesehen: 'ja' }).tutorialGesehen).toBe(false);
    expect(R.sanitizeJnr({ tutorialGesehen: 1 }).tutorialGesehen).toBe(false);
    expect(R.sanitizeJnr({}).tutorialGesehen).toBe(false);
  });
  test('mergeResult (Trainer bei jnr:result) verliert das Flag nicht', () => {
    const j = R.mergeResult({ tutorialGesehen: true }, { level: '1-2', medaillen: 1, funken: 2, xp: 30, timeMs: 5 });
    expect(j.tutorialGesehen).toBe(true);
  });
});

describe('naechstesLevel: was „Losspielen“ startet (SB11, ZH38, ZH39)', () => {
  const ORDER = ['1-2', '1-3', '2-1'];
  const stand = (medaillen, lastLevel) => R.sanitizeJnr({ lastLevel, levels: Object.fromEntries(medaillen.map((m, i) => [ORDER[i], { medals: m }])) });
  test.each([
    ['leerer Stand', [], null, '1-2'],
    ['Medaille nur im ersten', [1], '1-2', '1-3'],
    ['Medaillen in den ersten zwei', [3, 1], '1-2', '2-1'],
    ['alle, zuletzt das erste', [1, 1, 1], '1-2', '1-2'],
    ['alle, zuletzt das zweite', [1, 1, 1], '1-3', '1-3'],
    ['alle, zuletzt das dritte', [3, 3, 3], '2-1', '2-1'],
    ['alle, zuletzt unbekannt', [1, 1, 1], null, '1-2'],
    ['alle, zuletzt die gestrichene 1-1', [1, 1, 1], '1-1', '1-2'],
    ['alle, zuletzt ein fremdes Level', [1, 1, 1], '9-9', '1-2'],
    ['Eintrag ohne Medaille zählt als offen', [0], '1-2', '1-2']
  ])('%s', (_, medaillen, letztes, soll) => {
    expect(R.naechstesLevel(stand(medaillen, letztes), ORDER)).toBe(soll);
  });
});
