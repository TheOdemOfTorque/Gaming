/**
 * #50: Blitz ohne eine einzige Antwort. Kein „Gut geübt“, keine Tage-Serie, kein Spielzähler.
 * Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt (501).
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins, profilFuer } = require('./helfer/start');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
});

async function starteBlitz(page) {
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  await zuModus(page, 'blitz');
  await page.click('#blitz-start-btn');
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
}

async function lasseZeitAblaufen(page) {
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
}

test('Ohne Antwort: kein „Gut geübt“, sondern ein Hinweis zum Nochmal-Probieren', async ({ page }) => {
  await starteBlitz(page);
  await lasseZeitAblaufen(page);
  const titel = page.locator('#results-title');
  await expect(titel).not.toContainText('Gut geübt');
  await expect(titel).toContainText('Die Zeit ist um');
  await expect(page.locator('#screen-results')).toContainText('Probier');
});

test('Ohne Antwort zählt die Runde weder für die Tage-Serie noch für den Spielzähler', async ({ page }) => {
  const vorher = await page.evaluate(() => ({ streak: state.streak, totalGames: state.totalGames, last: state.lastPlayDate }));
  await starteBlitz(page);
  await lasseZeitAblaufen(page);
  const nachher = await page.evaluate(() => ({ streak: state.streak, totalGames: state.totalGames, last: state.lastPlayDate }));
  expect(nachher).toEqual(vorher);
});

test('Mit einer (auch falschen) Antwort bleibt alles wie bisher: „Gut geübt“ und Zählung', async ({ page }) => {
  await starteBlitz(page);
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.wrong)).toBe(1);
  await lasseZeitAblaufen(page);
  await expect(page.locator('#results-title')).toContainText('Gut geübt');
  const s = await page.evaluate(() => ({ streak: state.streak, totalGames: state.totalGames }));
  // Frischer Stand ohne gespielten Tag: die Serie beginnt mit 1.
  expect(s).toEqual({ streak: 1, totalGames: 1 });
});
