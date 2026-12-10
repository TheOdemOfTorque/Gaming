const { test, expect } = require('./fixtures');
const { frischerStart, zuModus } = require('./helfer/start');

// Nach einer Runde führt „Zurück“ eine Ebene hoch (Marco, 09.12.2026): Ergebnis → Seite des
// Bereichs (Einmaleins, Plus, Minus) → Startseite. Gleiches gilt für „Runde beenden“ und
// „Später weiterspielen“. Vorher sprangen alle drei direkt zur Startseite.

test.beforeEach(async ({ page }) => {
  await frischerStart(page, { klasse: 5 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
});

const aktiv = (page, name) => expect(page.locator('#screen-' + name)).toHaveClass(/active/);
const laeuft = (page) => expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);

async function einmaleinsTraining(page) {
  await zuModus(page, 'training');
  await page.locator('#training-modal .reihe-btn, #training-modal .training-reihe-btn').first().click();
  await page.locator('#start-training-btn').click();
  await laeuft(page);
}
async function pmTraining(page, bereich) {
  await page.locator('#kachel-' + bereich).click();
  await page.locator('#screen-pm .mode-card.pm-training').click();
  await page.locator('#pm-start').click();
  await laeuft(page);
}

test('Einmaleins-Training: Ergebnis → Zurück → Einmaleins-Seite → Zurück → Startseite', async ({ page }) => {
  await einmaleinsTraining(page);
  await page.evaluate(() => endGame('complete'));
  await aktiv(page, 'results');
  await page.click('#screen-results .zurueck-oben');
  await aktiv(page, 'einmaleins');
  await page.click('#screen-einmaleins .zurueck-oben');
  await aktiv(page, 'home');
});

test('Blitz: Ergebnis → Zurück → Einmaleins-Seite', async ({ page }) => {
  await zuModus(page, 'blitz');
  await page.click('#blitz-start-btn');
  await laeuft(page);
  await page.evaluate(() => { game.timeLeft = 1; });
  await aktiv(page, 'results');
  await page.click('#screen-results .zurueck-oben');
  await aktiv(page, 'einmaleins');
});

for (const bereich of ['plus', 'minus']) {
  test(`${bereich}-Training: Ergebnis → Zurück → ${bereich}-Seite → Zurück → Startseite`, async ({ page }) => {
    await pmTraining(page, bereich);
    await page.evaluate(() => endGame('complete'));
    await aktiv(page, 'results');
    await page.click('#screen-results .zurueck-oben');
    await aktiv(page, 'pm');
    await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', bereich);
    await page.click('#screen-pm .zurueck-oben');
    await aktiv(page, 'home');
  });
}

test('„Runde beenden“ im Einmaleins-Training führt zur Einmaleins-Seite', async ({ page }) => {
  await einmaleinsTraining(page);
  await page.click('#runde-beenden-btn');
  await aktiv(page, 'einmaleins');
});

test('„Runde beenden“ im Minus-Training führt zur Minus-Seite', async ({ page }) => {
  await pmTraining(page, 'minus');
  await page.click('#runde-beenden-btn');
  await aktiv(page, 'pm');
  await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', 'minus');
});

test('Marathon „Später weiterspielen“ führt zur Einmaleins-Seite', async ({ page }) => {
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await laeuft(page);
  await page.click('#pause-btn');
  await page.click('#spaeter-btn');
  await aktiv(page, 'einmaleins');
  // Die Karte „Dein Marathon wartet“ steht auf der Seite, auf der das Kind landet, und auf der Startseite.
  await expect(page.locator('#screen-einmaleins #marathon-wartet')).toBeVisible();
  await page.click('#screen-einmaleins .zurueck-oben');
  await aktiv(page, 'home');
  await expect(page.locator('#screen-home #marathon-wartet')).toBeVisible();
});
