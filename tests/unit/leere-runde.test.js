// #50: Eine Blitz-Runde ohne eine einzige Antwort gilt nicht als geübt.
const { rundeHatAntworten } = require('../../1x1-trainer/logic.js');

describe('rundeHatAntworten (#50)', () => {
  test('keine Antwort → false', () => {
    expect(rundeHatAntworten({ correct: 0, wrong: 0 })).toBe(false);
  });
  test('nur falsche Antworten → true (es wurde gerechnet)', () => {
    expect(rundeHatAntworten({ correct: 0, wrong: 2 })).toBe(true);
  });
  test('eine richtige Antwort → true', () => {
    expect(rundeHatAntworten({ correct: 1, wrong: 0 })).toBe(true);
  });
  test('fehlende Felder oder kein Spiel → false', () => {
    expect(rundeHatAntworten({})).toBe(false);
    expect(rundeHatAntworten(null)).toBe(false);
  });
});
