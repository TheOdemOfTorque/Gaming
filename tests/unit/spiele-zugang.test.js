const { GAME_RULES, getGameAccess, spielGeladen, tickStarTime } = require('../../1x1-trainer/logic.js');

function baseState(over) {
  return Object.assign({ streak: 0, stars: 0, gameSecondsLeft: 0 }, over);
}

describe('GAME_RULES', () => {
  test('invader und jnr kosten Stern-Zeit und brauchen 3 Tage Streak', () => {
    expect(GAME_RULES.invader).toEqual({ kostetSternZeit: true, minStreak: 3 });
    expect(GAME_RULES.jnr).toEqual({ kostetSternZeit: true, minStreak: 3 });
  });

  test('knobel ist immer offen: ohne Sterne, ohne Streak, ohne Training', () => {
    expect(GAME_RULES.knobel).toEqual({ kostetSternZeit: false, minStreak: 0 });
  });

  test('Zahlenjagd ist immer offen: ohne Sterne, ohne Streak, ohne Training', () => {
    expect(GAME_RULES.jagd).toEqual({ kostetSternZeit: false, minStreak: 0 });
    expect(getGameAccess(baseState(), 'jagd').spielbar).toBe(true);
  });

  test('Zahlenjagd gilt erst als geladen, wenn ihre Logik da ist', () => {
    expect(spielGeladen('jagd', { JagdLogic: {} })).toBe(true);
    expect(spielGeladen('jagd', {})).toBe(false);
  });
});

describe('getGameAccess', () => {
  test('unbekanntes Spiel ist nie spielbar', () => {
    expect(getGameAccess(baseState(), 'unbekannt')).toEqual({ spielbar: false, grund: 'unbekannt' });
  });

  test('invader: Streak unter 3 sperrt, unabhängig von Sternen', () => {
    const state = baseState({ streak: 2, stars: 5, gameSecondsLeft: 600 });
    expect(getGameAccess(state, 'invader')).toEqual({ spielbar: false, grund: 'streak' });
  });

  test('invader: Streak reicht, aber keine Sterne und keine Zeit', () => {
    const state = baseState({ streak: 3, stars: 0, gameSecondsLeft: 0 });
    expect(getGameAccess(state, 'invader')).toEqual({ spielbar: false, grund: 'keine_sterne' });
  });

  test('invader: Streak reicht und Sterne vorhanden', () => {
    const state = baseState({ streak: 3, stars: 1, gameSecondsLeft: 0 });
    expect(getGameAccess(state, 'invader')).toEqual({ spielbar: true, grund: null });
  });

  test('invader: Streak reicht und laufende Spielzeit reicht auch ohne Sterne', () => {
    const state = baseState({ streak: 5, stars: 0, gameSecondsLeft: 120 });
    expect(getGameAccess(state, 'invader')).toEqual({ spielbar: true, grund: null });
  });

  test('jnr verhält sich wie invader (gleiche Sperren)', () => {
    const state = baseState({ streak: 2, stars: 5 });
    expect(getGameAccess(state, 'jnr')).toEqual({ spielbar: false, grund: 'streak' });
  });

  // KOU1, KOU2: lastRoundDate (Tag des letzten Trainings, bis 2.19 der Schlüssel zum Knobeln) sperrt nichts mehr.
  const TAGE = [['leer', { lastRoundDate: null }], ['gestern', { lastRoundDate: new Date(Date.now() - 864e5).toDateString() }],
    ['heute', { lastRoundDate: new Date().toDateString() }], ['ohne Feld', {}]];
  describe.each(TAGE)('lastRoundDate %s', (_, tag) => {
    test('knobel ist offen, ohne Serie, Sterne und Stern-Zeit', () => {
      expect(getGameAccess(baseState(tag), 'knobel')).toEqual({ spielbar: true, grund: null });
    });
    test('die anderen Spiele behalten ihre Regeln', () => {
      for (const spiel of ['invader', 'jnr']) {
        const grund = (streak, stars) => getGameAccess(baseState({ ...tag, streak, stars }), spiel).grund;
        expect([grund(0, 0), grund(2, 0), grund(2, 1), grund(3, 0), grund(3, 1)]).toEqual(['streak', 'streak', 'streak', 'keine_sterne', null]);
      }
      expect(getGameAccess(baseState(tag), 'jagd')).toEqual({ spielbar: true, grund: null });
    });
  });
});

describe('tickStarTime', () => {
  test('zählt eine Sekunde runter, solange Zeit übrig ist', () => {
    const result = tickStarTime(baseState({ gameSecondsLeft: 10 }));
    expect(result.state.gameSecondsLeft).toBe(9);
    expect(result.abgelaufen).toBe(false);
  });

  test('meldet Ablauf, wenn die letzte Sekunde verstreicht', () => {
    const result = tickStarTime(baseState({ gameSecondsLeft: 1 }));
    expect(result.state.gameSecondsLeft).toBe(0);
    expect(result.abgelaufen).toBe(true);
  });

  test('tut nichts, wenn schon 0 Sekunden übrig sind', () => {
    const input = baseState({ gameSecondsLeft: 0 });
    const result = tickStarTime(input);
    expect(result.state.gameSecondsLeft).toBe(0);
    expect(result.abgelaufen).toBe(false);
    expect(result.state).toBe(input); // keine unnötige Kopie
  });

  test('mutiert den Eingabe-State nicht', () => {
    const input = baseState({ gameSecondsLeft: 5 });
    tickStarTime(input);
    expect(input.gameSecondsLeft).toBe(5);
  });
});
