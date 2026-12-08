/**
 * #47: Blitz-Option „Aufgabe verdecken“. Die Aufgabe blitzt kurz auf und wird dann verdeckt;
 * antworten geht weiter. Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt (501).
 */
const { test, expect } = require('@playwright/test');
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

async function oeffneBlitz(page, inputMode = 'tap') {
  await page.evaluate((m) => { state.settings.inputMode = m; saveState(); }, inputMode);
  await zuModus(page, 'blitz');
  await expect(page.locator('#blitz-start-btn')).toBeVisible();
}

async function starte(page) {
  await page.click('#blitz-start-btn');
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}

const frageText = (page) => page.locator('#question-text');

test('Im Blitz-Dialog gibt es „Aufgabe verdecken“, standardmäßig aus', async ({ page }) => {
  await oeffneBlitz(page);
  const leiste = page.locator('#blitz-verdecken-toggle');
  await expect(leiste).toBeVisible();
  await expect(leiste.locator('button')).toHaveText(['Aus', '0,5 s', '1 s', '2 s']);
  await expect(leiste.locator('button[data-ms="0"]')).toHaveClass(/active-blitz/);
});

test('Die Wahl bleibt gespeichert', async ({ page }) => {
  await oeffneBlitz(page);
  await page.click('#blitz-verdecken-toggle button[data-ms="1000"]');
  await expect(page.locator('#blitz-verdecken-toggle button[data-ms="1000"]')).toHaveClass(/active-blitz/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).blitzConfig.verdecken)).toBe(1000);
});

test('Mit 0,5 s: Aufgabe erst sichtbar, dann verdeckt, Antworten geht weiter', async ({ page }) => {
  await oeffneBlitz(page);
  await page.click('#blitz-verdecken-toggle button[data-ms="500"]');
  await starte(page);
  const display = await page.evaluate(() => game.q.display);
  await expect(frageText(page)).toHaveText(display);
  await expect(frageText(page)).toHaveClass(/verdeckt/, { timeout: 2000 });
  await expect(frageText(page)).not.toContainText(display);
  // Richtige Antwort per Knopf zählt
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  // Die nächste Aufgabe ist wieder erst sichtbar
  await expect.poll(() => page.evaluate(() => !game.answered && game.qCount === 1)).toBe(true);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await expect(frageText(page)).toHaveClass(/verdeckt/, { timeout: 2000 });
});

test('Falsche Antwort auf eine verdeckte Aufgabe zeigt die ganze Lösung', async ({ page }) => {
  await oeffneBlitz(page);
  await page.click('#blitz-verdecken-toggle button[data-ms="500"]');
  await starte(page);
  await expect(frageText(page)).toHaveClass(/verdeckt/, { timeout: 2000 });
  const q = await page.evaluate(() => ({ display: game.q.display, ans: game.q.ans }));
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect(frageText(page)).toHaveClass(/loesung/);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await expect(frageText(page)).toContainText(String(q.ans));
});

test('Eintippen: verdeckt, das Antwortfeld bleibt bedienbar', async ({ page }) => {
  await oeffneBlitz(page, 'type');
  await page.click('#blitz-verdecken-toggle button[data-ms="500"]');
  await starte(page);
  await expect(frageText(page)).toHaveClass(/verdeckt/, { timeout: 2000 });
  const ans = await page.evaluate(() => game.q.ans);
  await page.locator('#type-answer-input').focus();
  await page.keyboard.type(String(ans));
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
});

test('Ohne Option bleibt die Aufgabe stehen', async ({ page }) => {
  await oeffneBlitz(page);
  await starte(page);
  const display = await page.evaluate(() => game.q.display);
  await page.waitForTimeout(1200);
  await expect(frageText(page)).toHaveText(display);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
});

test('Training und Marathon verdecken nie, auch wenn die Blitz-Option an ist', async ({ page }) => {
  await page.evaluate(() => {
    state.blitzConfig.verdecken = 500; state.settings.inputMode = 'tap';
    state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; saveState();
  });
  await zuModus(page, 'training');
  await page.click('#start-training-btn');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
  await page.waitForTimeout(1000);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
});
