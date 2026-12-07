// #47: Blitz-Option „Aufgabe verdecken“.
const { verdeckZeit, VERDECK_STUFEN, migrateState, defaultState, STATE_VERSION } = require('../../1x1-trainer/logic.js');

describe('verdeckZeit (#47)', () => {
  test('Stufen: aus, 0,5 s, 1 s, 2 s', () => {
    expect(VERDECK_STUFEN).toEqual([0, 500, 1000, 2000]);
  });
  test.each([[0, 0], [500, 500], [1000, 1000], [2000, 2000]])('gültiger Wert %i bleibt %i', (v, ms) => {
    expect(verdeckZeit({ verdecken: v })).toBe(ms);
  });
  test.each([[undefined], [null], [-1], [750], ['500'], [99999]])('ungültiger Wert %p ist aus', (v) => {
    expect(verdeckZeit({ verdecken: v })).toBe(0);
  });
  test('ohne Konfiguration ist aus', () => {
    expect(verdeckZeit(null)).toBe(0);
    expect(verdeckZeit(undefined)).toBe(0);
  });
});

describe('Spielstand (#47)', () => {
  test('neuer Spielstand: Verdecken ist aus', () => {
    expect(defaultState().blitzConfig.verdecken).toBe(0);
  });
  test('Migration v14 → v15 ergänzt verdecken = 0 und lässt die Blitz-Auswahl stehen', () => {
    const alt = { _version: 14, blitzConfig: { reihen: [3, 7], alleReihen: false, rechenart: 'div' } };
    const neu = migrateState(alt);
    expect(neu._version).toBe(STATE_VERSION);
    expect(neu.blitzConfig).toEqual({ reihen: [3, 7], alleReihen: false, rechenart: 'div', verdecken: 0 });
  });
  test('Migration überschreibt eine gewählte Stufe nicht', () => {
    const neu = migrateState({ _version: 14, blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult', verdecken: 1000 } });
    expect(neu.blitzConfig.verdecken).toBe(1000);
  });
});
