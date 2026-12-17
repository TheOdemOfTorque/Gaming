/**
 * #48: Aufgaben mit 0 im Einmaleins-Training, antippen und eintippen. Kein echter Netzverkehr.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen } = require('./helfer/start');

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

const offeneFrage = (page) => expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered)), { timeout: 8000 }).toBe(true);

for (const art of ['tap', 'type']) {
  test(`Training 7er-Reihe: die Aufgabe mit 0 kommt vor und zählt richtig (${art})`, async ({ page }) => {
    await page.evaluate((m) => { state.settings.inputMode = m; saveState(); startGame('training', [7]); }, art);
    // Jede Frage wie ein Kind beantworten (antippen oder eintippen), bis die Aufgabe mit 0 kam.
    let gesehen = null;
    for (let i = 0; i < 20 && !gesehen; i++) {
      await offeneFrage(page);
      const q = await page.evaluate(() => ({ nr: game.qCount, b: game.q.b, ans: game.q.ans, display: game.q.display }));
      if (q.b === 0) {
        gesehen = q;
        await expect(page.locator('#question-text')).toHaveText(q.display);
      }
      if (art === 'tap') await page.locator('.choice-btn', { hasText: new RegExp(`^${q.ans}$`) }).click();
      else await page.locator('#type-answer-input').pressSequentially(String(q.ans));
      if (!gesehen) await expect.poll(() => page.evaluate(() => game.qCount), { timeout: 8000 }).toBeGreaterThan(q.nr);
    }
    expect(gesehen).not.toBeNull();
    expect(['7 × 0 = ?', '0 × 7 = ?']).toContain(gesehen.display);
    await expect.poll(() => page.evaluate(() => state.questionStats[7] && state.questionStats[7][0] && state.questionStats[7][0].correct)).toBe(1);
  });
}
