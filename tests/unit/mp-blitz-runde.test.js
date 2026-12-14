// Meldung einer Blitz-Runde an POST /api/blitz-runden (Marco, 14.12.2026): jede Runde, jeder Bereich.
const { buildBlitzRundePayload, zufallsSeed } = require('../../1x1-trainer/logic.js');

describe('buildBlitzRundePayload', () => {
  test('Bereich, Datum, Aufgaben und Punkte', () => {
    expect(buildBlitzRundePayload({ bereich: 'plus', score: 120, correct: 12 }, '2026-12-14', false))
      .toEqual({ bereich: 'plus', datum: '2026-12-14', score: 120, correctCount: 12, offlinePlayed: false });
  });
  test('ohne Bereich: Einmaleins', () => {
    expect(buildBlitzRundePayload({ score: 5, correct: 1 }, '2026-12-14', true).bereich).toBe('einmaleins');
  });
  test('offline wird mitgeschickt', () => {
    expect(buildBlitzRundePayload({ bereich: 'minus', score: 0, correct: 0 }, '2026-12-14', true).offlinePlayed).toBe(true);
  });
});

describe('zufallsSeed', () => {
  test('ganze Zahl größer 0, aus der Zufallsquelle', () => {
    expect(zufallsSeed(() => 0)).toBe(1);
    expect(zufallsSeed(() => 0.5)).toBeGreaterThan(1);
    expect(Number.isInteger(zufallsSeed())).toBe(true);
  });
  test('zwei Aufrufe ergeben fast immer verschiedene Seeds', () => {
    expect(zufallsSeed()).not.toBe(zufallsSeed());
  });
});
