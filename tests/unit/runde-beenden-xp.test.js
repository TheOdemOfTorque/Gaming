// „Runde beenden“ im Marathon: XP gibt es auch beim vorzeitigen Ende, aber weniger als beim
// Durchspielen bis zum letzten Leben (Marcos Entscheidung, 29.11.2026): die Hälfte, abgerundet.
const { xpBeimBeenden } = require('../../1x1-trainer/logic.js');

describe('xpBeimBeenden', () => {
  test.each([
    [0, 0], [1, 0], [2, 1], [7, 3], [30, 15], [31, 15], [200, 100],
  ])('%i XP in der Runde → %i XP beim Beenden', (verdient, erwartet) => {
    expect(xpBeimBeenden(verdient)).toBe(erwartet);
  });

  test('immer weniger als beim Durchspielen, sobald es etwas gibt', () => {
    for (let xp = 1; xp <= 300; xp++) expect(xpBeimBeenden(xp)).toBeLessThan(xp);
  });

  test.each([[-5], [NaN], [undefined], ['12']])('Unsinn (%p) → 0', (x) => {
    expect(xpBeimBeenden(x)).toBe(0);
  });
});
