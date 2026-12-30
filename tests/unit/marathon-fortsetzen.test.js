// Marathon nach dem Verlassen der App fortsetzen (Marcos Wunsch, 29.11.2026).
// Sicherung und Wiederherstellung sind reine Funktionen in logic.js.
const { marathonSicherung, marathonWiederherstellen, marathonSofortOeffnen } = require('../../1x1-trainer/logic.js');

const FRAGE = { a: 7, b: 8, rechenart: 'mult', ans: 56, display: '7 × 8 = ?', choices: [56, 54, 63, 48] };

function laufenderMarathon(over = {}) {
  return {
    mode: 'turnier', reihen: null, inputType: 'tap', sequence: null, perReihe: {},
    score: 46, correct: 4, wrong: 1, combo: 2, maxCombo: 3,
    lives: 2, timeLeft: 60, timer: 17, xpEarned: 30, qCount: 5,
    answered: false, active: true, q: FRAGE, rechenart: 'mult', pausiert: false,
    ...over,
  };
}

describe('marathonSicherung', () => {
  test('sichert Stand und offene Aufgabe eines laufenden Marathons', () => {
    expect(marathonSicherung(laufenderMarathon(), 1234)).toEqual({
      v: 1, mode: 'turnier', inputType: 'tap', rechenart: 'mult', bereich: 'einmaleins', pakete: null, gesichertUm: 1234,
      score: 46, correct: 4, wrong: 1, combo: 2, maxCombo: 3,
      lives: 2, xpEarned: 30, qCount: 5, q: FRAGE, ersterFehlerNach: null, frageMs: 0, falsch: [],
    });
  });

  test('in der Rückmeldephase ohne Aufgabe: nach dem Fortsetzen kommt eine neue', () => {
    expect(marathonSicherung(laufenderMarathon({ answered: true })).q).toBeNull();
  });

  test('das Ergebnis übersteht JSON (localStorage)', () => {
    const s = marathonSicherung(laufenderMarathon());
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  test.each([
    ['Blitz', { mode: 'blitz' }],
    ['Training', { mode: 'training' }],
    ['beendete Runde', { active: false }],
  ])('%s → nichts zu sichern', (_, over) => {
    expect(marathonSicherung(laufenderMarathon(over))).toBeNull();
  });

  test('letztes Leben verloren, Ergebnis steht noch aus: wird gesichert, ohne Aufgabe', () => {
    const s = marathonSicherung(laufenderMarathon({ lives: 0, answered: true }));
    expect(s).toMatchObject({ lives: 0, q: null, xpEarned: 30 });
  });

  test('leeres oder fehlendes Spiel → null', () => {
    expect(marathonSicherung({})).toBeNull();
    expect(marathonSicherung(null)).toBeNull();
  });
});

describe('marathonWiederherstellen', () => {
  test('macht aus der Sicherung ein pausiertes, laufendes Spiel', () => {
    const g = marathonWiederherstellen(marathonSicherung(laufenderMarathon()));
    expect(g).toMatchObject({
      mode: 'turnier', inputType: 'tap', rechenart: 'mult',
      score: 46, correct: 4, wrong: 1, combo: 2, maxCombo: 3,
      lives: 2, xpEarned: 30, qCount: 5, q: FRAGE,
      active: true, answered: false, pausiert: true, timer: null,
      reihen: null, sequence: null,
    });
    expect(g.perReihe).toEqual({});
  });

  test('ohne gesicherte Aufgabe wartet die nächste Frage auf „Weiter“', () => {
    const g = marathonWiederherstellen(marathonSicherung(laufenderMarathon({ answered: true })));
    expect(g.q).toBeNull();
    expect(g.frageWartet).toBe(true);
  });

  test('Sicherung mit 0 Leben: Spiel ist zu Ende zu bringen (Ergebnis zeigen)', () => {
    const g = marathonWiederherstellen(marathonSicherung(laufenderMarathon({ lives: 0, answered: true })));
    expect(g).toMatchObject({ lives: 0, q: null, active: true, xpEarned: 30 });
  });

  test.each([
    ['nichts', null],
    ['kein Objekt', 'kaputt'],
    ['falsche Version', { ...marathonSicherung(laufenderMarathon()), v: 2 }],
    ['anderer Modus', { ...marathonSicherung(laufenderMarathon()), mode: 'blitz' }],
    ['negative Leben', { ...marathonSicherung(laufenderMarathon()), lives: -1 }],
    ['0 Leben mit offener Aufgabe', { ...marathonSicherung(laufenderMarathon()), lives: 0 }],
    ['unbekannte Rechenart', { ...marathonSicherung(laufenderMarathon()), rechenart: 'plus' }],
    ['zu viele Leben', { ...marathonSicherung(laufenderMarathon()), lives: 4 }],
    ['Zahl fehlt', { ...marathonSicherung(laufenderMarathon()), score: undefined }],
    ['negative Fragenzahl', { ...marathonSicherung(laufenderMarathon()), qCount: -1 }],
    ['kaputte Aufgabe', { ...marathonSicherung(laufenderMarathon()), q: { display: '7 × 8 = ?' } }],
    ['unbekannte Eingabeart', { ...marathonSicherung(laufenderMarathon()), inputType: 'stift' }],
  ])('%s → null', (_, s) => {
    expect(marathonWiederherstellen(s)).toBeNull();
  });
});

describe('marathonSofortOeffnen', () => {
  test('gültige Sicherung ohne „Später“ → beim App-Start sofort öffnen', () => {
    expect(marathonSofortOeffnen(marathonSicherung(laufenderMarathon()))).toBe(true);
  });
  test('nach „Später“ → nur die Karte auf der Startseite', () => {
    expect(marathonSofortOeffnen({ ...marathonSicherung(laufenderMarathon()), spaeter: true })).toBe(false);
  });
  test('letztes Leben verloren → sofort (Ergebnis nachholen), auch nach „Später“ unmöglich', () => {
    expect(marathonSofortOeffnen(marathonSicherung(laufenderMarathon({ lives: 0, answered: true })))).toBe(true);
  });
  test('ungültig → false', () => {
    expect(marathonSofortOeffnen(null)).toBe(false);
    expect(marathonSofortOeffnen({ v: 2 })).toBe(false);
  });
  test('„Später“ übersteht die Wiederherstellung nicht als Pause-Grund', () => {
    const g = marathonWiederherstellen({ ...marathonSicherung(laufenderMarathon()), spaeter: true });
    expect(g).not.toBeNull();
    expect(g.spaeter).toBeUndefined();
    expect(g.pausiert).toBe(true); // pausiert ist sie ohnehin, bis das Kind weitermacht
  });
});

describe('Sicherung: erster Fehler (Trophäe „Perfekter Marathon“)', () => {
  test('wird gesichert und wiederhergestellt', () => {
    const g = marathonWiederherstellen(marathonSicherung(laufenderMarathon({ ersterFehlerNach: 12 })));
    expect(g.ersterFehlerNach).toBe(12);
  });
  test('noch kein Fehler → null', () => {
    const g = marathonWiederherstellen(marathonSicherung(laufenderMarathon({ wrong: 0, ersterFehlerNach: null })));
    expect(g.ersterFehlerNach).toBeNull();
  });
  test('alte Sicherung ohne das Feld bleibt gültig', () => {
    const s = marathonSicherung(laufenderMarathon());
    delete s.ersterFehlerNach;
    expect(marathonWiederherstellen(s)).not.toBeNull();
  });
  test('Unsinn im Feld macht die Sicherung ungültig', () => {
    expect(marathonWiederherstellen({ ...marathonSicherung(laufenderMarathon()), ersterFehlerNach: -3 })).toBeNull();
  });
});

describe('alte Sicherung ohne „ersterFehlerNach“ (vor dem Update gespeichert)', () => {
  const { perfekterMarathon } = require('../../1x1-trainer/logic.js');
  test('mit Fehlern: erster Fehler gilt als „vor der ersten Aufgabe“ (0), keine Trophäe zu Unrecht', () => {
    const s = marathonSicherung(laufenderMarathon({ wrong: 1, correct: 4 }));
    delete s.ersterFehlerNach;
    const g = marathonWiederherstellen(s);
    expect(g.ersterFehlerNach).toBe(0);
    expect(perfekterMarathon({ ...g, correct: 12 })).toBe(false);
  });
  test('ohne Fehler: bleibt offen (null)', () => {
    const s = marathonSicherung(laufenderMarathon({ wrong: 0, correct: 4 }));
    delete s.ersterFehlerNach;
    expect(marathonWiederherstellen(s).ersterFehlerNach).toBeNull();
  });
});

// Review K1 (Sterne für Übungszeit): die schon geübte Zeit der offenen Aufgabe (frageMs) geht mit in die
// Sicherung, damit sie nach „Später“ oder Neuladen weiterzählt.
describe('Sicherung: geübte Zeit der offenen Aufgabe', () => {
  const { marathonSicherung: sichern, marathonWiederherstellen: holen } = require('../../1x1-trainer/logic.js');
  const FRAGE = { a: 7, b: 8, rechenart: 'mult', ans: 56, display: '7 × 8 = ?', choices: [56, 54, 63, 48] };
  const lauf = (o) => ({ mode: 'turnier', inputType: 'tap', bereich: 'einmaleins', rechenart: 'mult',
    score: 0, correct: 1, wrong: 0, combo: 1, maxCombo: 1, xpEarned: 5, qCount: 1,
    lives: 3, answered: false, active: true, q: FRAGE, frageMs: 10000, ...o });

  test('offene Aufgabe: frageMs wird gesichert und wiederhergestellt', () => {
    const s = sichern(lauf(), 1);
    expect(s.frageMs).toBe(10000);
    expect(holen(JSON.parse(JSON.stringify(s))).frageMs).toBe(10000);
  });
  test('schon beantwortet: 0, die nächste Aufgabe beginnt neu', () => {
    expect(sichern(lauf({ answered: true }), 1).frageMs).toBe(0);
  });
  test('alte Sicherung ohne Feld oder ungültiger Wert: 0, die Sicherung bleibt gültig', () => {
    const s = sichern(lauf(), 1);
    [undefined, -5, 'x', NaN, Infinity].forEach(v => {
      const g = holen({ ...s, frageMs: v });
      expect(g).not.toBeNull();
      expect(g.frageMs).toBe(0);
    });
  });
});
