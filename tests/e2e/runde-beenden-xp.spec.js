/**
 * „Runde beenden“ im Marathon gibt die Hälfte der verdienten XP (Marcos Entscheidung, 29.11.).
 * Blitz und Training bleiben wie bisher (keine XP beim Beenden).
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');
const { uhrAnhalten, uhrBis } = require('./helfer/uhr-schritte');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: '{"error":"nicht gemockt"}',
  }));
  // Uhr der Seite vor dem ersten Laden (helfer/uhr-schritte.js); sie läuft normal, bis ein Test sie anhält.
  await page.clock.install();
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => { localStorage.removeItem('henry_einmaleins'); localStorage.removeItem('henry_marathon'); });
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
  await page.evaluate(() => {
    state.settings.inputMode = 'tap';
    state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; state.trainingConfig.rechenart = 'mult';
    saveState();
  });
});

const KARTE = { marathon: '.mode-card.turnier', blitz: '.mode-card.blitz', training: '.mode-card.training' };
const START = { marathon: '#turnier-modal button:has-text("Los geht")', blitz: '#blitz-start-btn', training: '#start-training-btn' };

async function starte(page, modus) {
  await zuKarte(page, KARTE[modus]);
  await page.click(START[modus]);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}

async function richtig(page, n) {
  for (let i = 0; i < n; i++) {
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
  }
}

test('Marathon: „Runde beenden“ gibt die Hälfte der verdienten XP und sagt es dem Kind', async ({ page }) => {
  await starte(page, 'marathon');
  await richtig(page, 3);
  const { vorher, runde } = await page.evaluate(() => ({ vorher: state.xp, runde: game.xpEarned }));
  expect(runde).toBeGreaterThan(1);
  await page.click('#runde-beenden-btn');
  await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
  const nachher = await page.evaluate(() => state.xp);
  expect(nachher).toBe(vorher + Math.floor(runde / 2));
  // Gezielt der Hinweis (Toast), nicht die schwebenden „+N XP“ der einzelnen Antworten.
  await expect(page.locator('body > div', { hasText: 'fürs Durchhalten' })).toContainText(`+${Math.floor(runde / 2)} XP`);
  // gespeichert, nicht nur im Speicher der Seite
  await page.reload();
  expect(await page.evaluate(() => state.xp)).toBe(nachher);
});

test('Marathon bis zum letzten Leben gibt die vollen XP (mehr als Beenden)', async ({ page }) => {
  await starte(page, 'marathon');
  await richtig(page, 3);
  const { vorher, runde } = await page.evaluate(() => ({ vorher: state.xp, runde: game.xpEarned }));
  await page.evaluate(() => { game.lives = 1; renderLives(); });
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
  expect(await page.evaluate(() => state.xp)).toBe(vorher + runde);
});

test('Fortgesetzter Marathon: „Runde beenden“ gibt die Hälfte der XP aus dem ganzen Lauf', async ({ page }) => {
  await starte(page, 'marathon');
  await richtig(page, 2);
  const runde = await page.evaluate(() => game.xpEarned);
  // Zwei richtige im Marathon: Kombo 1 und 2, je computeAnswerXP (logic.js), zusammen 14 XP.
  expect(runde).toBe(await page.evaluate(() => computeAnswerXP(1, 'turnier') + computeAnswerXP(2, 'turnier')));
  expect(runde).toBe(14);
  await page.reload();
  const vorher = await page.evaluate(() => state.xp);
  await page.click('#weiter-btn');
  await page.click('#runde-beenden-btn');
  expect(await page.evaluate(() => state.xp)).toBe(vorher + 7); // Hälfte von 14 aus dem ganzen Lauf
});

test('Marathon ohne richtige Antwort: Beenden gibt keine XP und keinen Hinweis', async ({ page }) => {
  await starte(page, 'marathon');
  const vorher = await page.evaluate(() => state.xp);
  await page.click('#runde-beenden-btn');
  expect(await page.evaluate(() => state.xp)).toBe(vorher);
  await expect(page.locator('body')).not.toContainText('fürs Durchhalten');
});

for (const modus of ['blitz', 'training']) {
  test(`${modus}: „Runde beenden“ gibt weiterhin keine XP`, async ({ page }) => {
    await starte(page, modus);
    await richtig(page, 2);
    const vorher = await page.evaluate(() => state.xp);
    await page.click('#runde-beenden-btn');
    expect(await page.evaluate(() => state.xp)).toBe(vorher);
  });
}

test('Letztes Leben verloren, dann sofort „Runde beenden“: volle XP und Ergebnis, nicht die Hälfte', async ({ page }) => {
  await starte(page, 'marathon');
  await richtig(page, 3);
  const { vorher, runde } = await page.evaluate(() => ({ vorher: state.xp, runde: game.xpEarned }));
  await page.evaluate(() => { game.lives = 1; renderLives(); });
  // Uhr anhalten: die 2 s bis zum Ergebnis laufen nicht ab, „Runde beenden“ liegt sicher davor.
  await uhrAnhalten(page);
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect(page.locator('#screen-results')).not.toHaveClass(/active/);
  await page.click('#runde-beenden-btn');
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  expect(await page.evaluate(() => state.xp)).toBe(vorher + runde);
});

test('Nach dem letzten Leben sofort „Nochmal spielen“: der neue Marathon läuft weiter', async ({ page }) => {
  await starte(page, 'marathon');
  await page.evaluate(() => { game.lives = 1; renderLives(); });
  // Uhr anhalten: der alte Zeitgeber bis zum Ergebnis (2 s) läuft erst mit runFor unten.
  await uhrAnhalten(page);
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await page.click('#runde-beenden-btn'); // Ergebnis sofort
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await page.click('#results-again-btn');
  const start = page.locator(START.marathon);
  if (await start.isVisible()) await start.click();
  await uhrBis(page, () => game.mode === 'turnier' && game.active && game.lives === 3, { schrittMs: 50, maxMs: 1000 });
  await page.clock.runFor(2600); // länger als der alte Timer bis zum Ergebnis
  expect(await page.evaluate(() => ({ aktiv: game.active, leben: game.lives }))).toEqual({ aktiv: true, leben: 3 });
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
});
