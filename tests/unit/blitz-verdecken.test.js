// #47: Blitz-Option „Aufgabe verdecken“.
const { verdeckZeit, VERDECK_STUFEN, migrateState, defaultState, STATE_VERSION } = require('../../1x1-trainer/logic.js');

describe('verdeckZeit (#47)', () => {
  test('Stufen: aus, 0,5 s, 1 s, 2 s', () => {
    expect(VERDECK_STUFEN).toEqual([0, 500, 1000, 2000]);
  });
  test.each([[0, 0], [500, 500], [1000, 1000], [2000, 2000]])('gültiger Wert %i bleibt %i', (v, ms) => {
    expect(verdeckZeit({ verdecken: v })).toBe(ms);
  });
  // Marco, 08.12.2026: Blitz heißt „Aufgabe nur kurz sehen“. Ohne eigene Wahl gilt 1 s, in Klasse 1 2 s.
  test.each([[undefined], [null], [-1], [750], ['500'], [99999]])('ohne gültige Wahl (%p) gilt der Standard 1 s', (v) => {
    expect(verdeckZeit({ verdecken: v })).toBe(1000);
    expect(verdeckZeit({ verdecken: v }, 3)).toBe(1000);
    expect(verdeckZeit({ verdecken: v }, 5)).toBe(1000);
  });
  test('Standard in Klasse 1: 2 s', () => {
    expect(verdeckZeit({ verdecken: null }, 1)).toBe(2000);
  });
  test('eine eigene Wahl gilt in jeder Klasse, auch „Aus“', () => {
    expect(verdeckZeit({ verdecken: 0 }, 1)).toBe(0);
    expect(verdeckZeit({ verdecken: 500 }, 1)).toBe(500);
    expect(verdeckZeit({ verdecken: 2000 }, 4)).toBe(2000);
  });
  test('ohne Konfiguration gilt der Standard', () => {
    expect(verdeckZeit(null)).toBe(1000);
    expect(verdeckZeit(undefined, 1)).toBe(2000);
  });
});

describe('Spielstand (#47)', () => {
  test('neuer Spielstand: keine eigene Wahl, es gilt der Standard der Klasse', () => {
    expect(defaultState().blitzConfig.verdecken).toBeNull();
  });
  test('Migration bis v16 ergänzt verdecken und lässt die Blitz-Auswahl stehen', () => {
    const alt = { _version: 14, blitzConfig: { reihen: [3, 7], alleReihen: false, rechenart: 'div' } };
    const neu = migrateState(alt);
    expect(neu._version).toBe(STATE_VERSION);
    expect(neu.blitzConfig).toEqual({ reihen: [3, 7], alleReihen: false, rechenart: 'div', verdecken: null });
  });
  test('Migration v16 → v17: das alte „Aus“ als Vorgabe wird zum Standard der Klasse', () => {
    const neu = migrateState({ _version: 16, blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult', verdecken: 0 } });
    expect(neu.blitzConfig.verdecken).toBeNull();
  });
  test('Migration überschreibt eine gewählte Stufe nicht', () => {
    const neu = migrateState({ _version: 14, blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult', verdecken: 1000 } });
    expect(neu.blitzConfig.verdecken).toBe(1000);
    expect(migrateState({ _version: 16, blitzConfig: { verdecken: 500 } }).blitzConfig.verdecken).toBe(500);
  });
});
