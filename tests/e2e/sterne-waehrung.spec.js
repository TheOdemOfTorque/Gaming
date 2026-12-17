/**
 * Sterne als eigene Währung (Marco, 17.12.2026): Ein neuer Stern nach einer echten Blitz-Runde
 * kostet keine XP, die Stufe bleibt. Kein echter Netzverkehr: /api/ ist gemockt (501).
 */
const { test, expect } = require('./fixtures');
const { frischerStart, zuModus } = require('./helfer/start');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  await frischerStart(page);
});

test('Blitz-Runde über die Stern-Schwelle: ein Stern, alle XP bleiben, Stufe bleibt', async ({ page }) => {
  // 1 XP unter dem ersten Stern; eine richtige Antwort bringt mindestens 1 XP.
  const vorher = await page.evaluate(() => {
    state.xp = STAR_COSTS[0] - 1; state.stars = 0; state.sternBasis = 0;
    state.settings.inputMode = 'tap'; saveState();
    return { xp: state.xp, stufe: getLevelInfo(state.xp).level };
  });
  await zuModus(page, 'blitz');
  await page.click('#blitz-start-btn');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
  const richtig = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.locator(`#choice-${richtig}`).click();
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });

  const nachher = await page.evaluate(() => ({
    xp: state.xp, verdient: game.xpEarned, sterne: state.stars, basis: state.sternBasis,
    stufe: getLevelInfo(state.xp).level,
  }));
  expect(nachher.verdient).toBeGreaterThan(0);
  expect(nachher.xp).toBe(vorher.xp + nachher.verdient); // kein Abzug für den Stern
  expect(nachher.sterne).toBe(1);
  expect(nachher.basis).toBe(vorher.xp + 1);
  expect(nachher.stufe).toBeGreaterThanOrEqual(vorher.stufe);
  await expect(page.getByText('⭐ Neuer Stern!')).toBeVisible();
});
