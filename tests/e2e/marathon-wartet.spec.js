/**
 * Wartender Marathon nach „Später“: Hinweis im Marathon-Startdialog und kein Durcheinander
 * durch die alte Rückmelde-Verzögerung (Review-Befunde, 29.11.).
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
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
});

const LOS = '#turnier-modal button:has-text("Los geht")';

async function marathonMitAntwortUndSpaeter(page) {
  await zuModus(page, 'turnier');
  await page.click(LOS);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
  const display = await page.evaluate(() => game.q.display);
  await page.click('#pause-btn');
  await page.click('#spaeter-btn');
  // „Später“ führt eine Ebene hoch, zur Einmaleins-Seite (Marco, 09.12.2026).
  await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
  return display;
}

test('Marathon-Dialog: wartet ein Lauf, steht ein Hinweis mit Fragenzahl und „Weiterspielen“ da', async ({ page }) => {
  await marathonMitAntwortUndSpaeter(page);
  await zuModus(page, 'turnier');
  const hinweis = page.locator('#turnier-wartet');
  await expect(hinweis).toBeVisible();
  await expect(hinweis).toContainText('Dein Marathon wartet');
  await expect(hinweis).toContainText('Frage 2');
});

test('Marathon-Dialog: „Weiterspielen“ setzt den wartenden Lauf fort', async ({ page }) => {
  const display = await marathonMitAntwortUndSpaeter(page);
  await zuModus(page, 'turnier');
  await page.click('#turnier-weiter-btn');
  await expect(page.locator('#turnier-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
  await expect(page.locator('#question-text')).toHaveText(display);
  expect(await page.evaluate(() => game.correct)).toBe(1);
});

test('Marathon-Dialog: „Los geht\'s“ beginnt bewusst neu', async ({ page }) => {
  await marathonMitAntwortUndSpaeter(page);
  await zuModus(page, 'turnier');
  await page.click(LOS);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
  expect(await page.evaluate(() => ({ correct: game.correct, qCount: game.qCount }))).toEqual({ correct: 0, qCount: 0 });
});

test('Marathon-Dialog ohne wartenden Lauf: kein Hinweis', async ({ page }) => {
  await zuModus(page, 'turnier');
  await expect(page.locator(LOS)).toBeVisible();
  await expect(page.locator('#turnier-wartet')).toBeHidden();
});

const offeneFrage = () => !!(game.active && game.q && !game.answered);

for (const weg of ['spaeter', 'beenden']) {
  test(`Neues Spiel direkt nach ${weg === 'spaeter' ? '„Später“' : '„Runde beenden“'} in der Rückmeldephase: die erste Aufgabe bleibt stehen`, async ({ page }) => {
    await zuModus(page, 'turnier');
    await page.click(LOS);
    await expect.poll(() => page.evaluate(offeneFrage)).toBe(true);
    // Uhr anhalten: die 2 s Rückmeldung nach der falschen Antwort laufen erst mit runFor ab, alle Klicks
    // liegen also sicher in der Rückmeldephase.
    await uhrAnhalten(page);
    await page.click('#choice-' + await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans)));
    expect(await page.evaluate(() => game.answered)).toBe(true);
    if (weg === 'spaeter') { await page.click('#pause-btn'); await page.click('#spaeter-btn'); }
    else await page.click('#runde-beenden-btn');
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    // Gleich ein Blitz über die Karte. Blitz: eine zweite nextQuestion zöge sicher eine andere Aufgabe
    // (keine direkte Wiederholung).
    await zuModus(page, 'blitz');
    await page.click('#blitz-start-btn');
    await uhrBis(page, () => game.mode === 'blitz' && !!(game.active && game.q && !game.answered), { schrittMs: 50, maxMs: 1000 });
    const erste = await page.evaluate(() => ({ display: game.q.display, qCount: game.qCount }));
    expect(erste.qCount).toBe(0);
    await page.clock.runFor(2600); // länger als die alte Rückmeldephase (2 s)
    expect(await page.evaluate(() => ({ display: game.q.display, qCount: game.qCount }))).toEqual(erste);
  });
}

test('„Später“ in der Rückmeldephase und sofort „Weiterspielen“: keine Aufgabe wird übersprungen', async ({ page }) => {
  await zuModus(page, 'turnier');
  await page.click(LOS);
  await expect.poll(() => page.evaluate(offeneFrage)).toBe(true);
  await uhrAnhalten(page);
  await page.click('#choice-' + await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans))); // falsch: 2 s Rückmeldung
  await page.click('#pause-btn');
  await page.click('#spaeter-btn');
  await page.click('#marathon-weiter-btn');
  await uhrBis(page, offeneFrage, { schrittMs: 50, maxMs: 3000 });
  const erste = await page.evaluate(() => ({ display: game.q.display, qCount: game.qCount }));
  expect(erste.qCount).toBe(1);
  await page.clock.runFor(2600); // länger als die Rückmeldephase, deren Zeitgeber vor „Später“ lief
  expect(await page.evaluate(() => ({ display: game.q.display, qCount: game.qCount }))).toEqual(erste);
});

test('Neuer Marathon ersetzt den wartenden auch im Speicher', async ({ page }) => {
  await marathonMitAntwortUndSpaeter(page);
  await zuModus(page, 'turnier');
  await page.click(LOS);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_marathon')));
  expect({ qCount: s.qCount, correct: s.correct, spaeter: s.spaeter }).toEqual({ qCount: 0, correct: 0, spaeter: undefined });
});

test('Training dazwischen: der Marathon wartet weiter', async ({ page }) => {
  await marathonMitAntwortUndSpaeter(page);
  await page.evaluate(() => { state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; saveState(); });
  await zuModus(page, 'training');
  await page.click('#start-training-btn');
  await page.click('#runde-beenden-btn');
  await expect(page.locator('#marathon-wartet')).toBeVisible();
});

test('„Später“, dann Weiterspielen bis Game Over: Ergebnis, Karte und Speicher weg', async ({ page }) => {
  await marathonMitAntwortUndSpaeter(page);
  await page.click('#marathon-weiter-btn');
  await page.evaluate(() => { game.lives = 1; renderLives(); });
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
  expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).toBeNull();
  await page.click('#screen-results .zurueck-oben');
  await expect(page.locator('#marathon-wartet')).toBeHidden();
});
