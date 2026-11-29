// Marathon nach dem Verlassen der App fortsetzen (Marcos Wunsch, 29.11.2026).
// Sicherung und Wiederherstellung sind reine Funktionen in logic.js.
const { marathonSicherung, marathonWiederherstellen } = require('../../1x1-trainer/logic.js');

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
    expect(marathonSicherung(laufenderMarathon())).toEqual({
      v: 1, mode: 'turnier', inputType: 'tap', rechenart: 'mult',
      score: 46, correct: 4, wrong: 1, combo: 2, maxCombo: 3,
      lives: 2, xpEarned: 30, qCount: 5, q: FRAGE,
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
    ['keine Leben mehr', { lives: 0 }],
  ])('%s → nichts zu sichern', (_, over) => {
    expect(marathonSicherung(laufenderMarathon(over))).toBeNull();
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

  test.each([
    ['nichts', null],
    ['kein Objekt', 'kaputt'],
    ['falsche Version', { ...marathonSicherung(laufenderMarathon()), v: 2 }],
    ['anderer Modus', { ...marathonSicherung(laufenderMarathon()), mode: 'blitz' }],
    ['keine Leben', { ...marathonSicherung(laufenderMarathon()), lives: 0 }],
    ['zu viele Leben', { ...marathonSicherung(laufenderMarathon()), lives: 4 }],
    ['Zahl fehlt', { ...marathonSicherung(laufenderMarathon()), score: undefined }],
    ['negative Fragenzahl', { ...marathonSicherung(laufenderMarathon()), qCount: -1 }],
    ['kaputte Aufgabe', { ...marathonSicherung(laufenderMarathon()), q: { display: '7 × 8 = ?' } }],
    ['unbekannte Eingabeart', { ...marathonSicherung(laufenderMarathon()), inputType: 'stift' }],
  ])('%s → null', (_, s) => {
    expect(marathonWiederherstellen(s)).toBeNull();
  });
});
