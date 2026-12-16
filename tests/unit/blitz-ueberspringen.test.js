// Blitz: Aufgabe nach einer Zeit ohne Antwort überspringen (Henry, Marco 14.12.2026).
// 0 = aus (altes Verhalten). Ohne eigene Wahl: 5 s, in Klasse 1 und 2: 8 s.
const { UEBERSPRING_STUFEN, ueberspringZeit } = require('../../1x1-trainer/logic.js');

test('wählbare Stufen: Aus, 3, 5, 8, 10 s', () => {
  expect(UEBERSPRING_STUFEN).toEqual([0, 3000, 5000, 8000, 10000]);
});
test.each([[null, 5000], [1, 8000], [2, 8000], [3, 5000], [4, 5000], [5, 5000]])('ohne Wahl, Klasse %s: %i ms', (k, ms) => {
  expect(ueberspringZeit({ ueberspringen: null }, k)).toBe(ms);
});
test('eigene Wahl gilt in jeder Klasse, auch „Aus“', () => {
  expect(ueberspringZeit({ ueberspringen: 0 }, 1)).toBe(0);
  expect(ueberspringZeit({ ueberspringen: 10000 }, 5)).toBe(10000);
});
test('unbekannte Werte und alter Spielstand ohne Feld: Standard', () => {
  expect(ueberspringZeit({ ueberspringen: 1234 }, 4)).toBe(5000);
  expect(ueberspringZeit({}, 2)).toBe(8000);
  expect(ueberspringZeit(undefined, 3)).toBe(5000);
});
