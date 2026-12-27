/**
 * #47: Blitz-Option „Aufgabe verdecken“. Die Aufgabe blitzt kurz auf und wird dann verdeckt;
 * antworten geht weiter. Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt (501).
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins, profilDerSeite } = require('./helfer/start');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

test.beforeEach(async ({ page }) => {
  // Uhr der Seite vor dem ersten Laden: sie läuft in Echtzeit, bis ein Test sie mit uhrAnhalten anhält.
  await page.clock.install();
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

// uhrAnhalten (helfer/uhr-schritte.js): danach laufen Zeitgeber der App nur noch mit page.clock.runFor().
// So lässt sich der Zeitpunkt des Verdeckens auf die Millisekunde prüfen, unabhängig von der Last.

test('Im Blitz-Dialog gibt es „Aufgabe verdecken“, voreingestellt sind 1 s', async ({ page }) => {
  await oeffneBlitz(page);
  const leiste = page.locator('#blitz-verdecken-toggle');
  await expect(leiste).toBeVisible();
  await expect(leiste.locator('button')).toHaveText(['Aus', '0,5 s', '1 s', '2 s']);
  await expect(leiste.locator('button[data-ms="1000"]')).toHaveClass(/active-blitz/);
});

test('Die Wahl bleibt gespeichert', async ({ page }) => {
  await oeffneBlitz(page);
  await page.click('#blitz-verdecken-toggle button[data-ms="2000"]');
  await expect(page.locator('#blitz-verdecken-toggle button[data-ms="2000"]')).toHaveClass(/active-blitz/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).blitzConfig.verdecken)).toBe(2000);
});

test('Mit 0,5 s: Aufgabe erst sichtbar, dann verdeckt, Antworten geht weiter', async ({ page }) => {
  await oeffneBlitz(page);
  await page.click('#blitz-verdecken-toggle button[data-ms="500"]');
  await uhrAnhalten(page);
  await starte(page);
  const display = await page.evaluate(() => game.q.display);
  await expect(frageText(page)).toHaveText(display);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await page.clock.runFor(499);
  await expect(frageText(page)).toHaveText(display);
  await page.clock.runFor(1);
  await expect(frageText(page)).toHaveClass(/verdeckt/);
  await expect(frageText(page)).not.toContainText(display);
  // Richtige Antwort per Knopf zählt
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  // Die nächste Aufgabe (nach 0,6 s Rückmeldung) ist wieder erst sichtbar, verdeckt nach 0,5 s
  await page.clock.runFor(600);
  await expect.poll(() => page.evaluate(() => !game.answered && game.qCount === 1)).toBe(true);
  const naechste = await page.evaluate(() => game.q.display);
  await expect(frageText(page)).toHaveText(naechste);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await page.clock.runFor(499);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await page.clock.runFor(1);
  await expect(frageText(page)).toHaveClass(/verdeckt/);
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

test('Mit „Aus“ bleibt die Aufgabe stehen', async ({ page }) => {
  await oeffneBlitz(page);
  await page.click('#blitz-verdecken-toggle button[data-ms="0"]');
  await uhrAnhalten(page);
  await starte(page);
  const display = await page.evaluate(() => game.q.display);
  await page.clock.runFor(3000); // länger als die längste Stufe (2 s), kürzer als das Überspringen (Klasse 5: 5 s)
  await expect(frageText(page)).toHaveText(display);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
});

for (const [modus, start] of [['training', '#start-training-btn'], ['turnier', '#turnier-modal button:has-text("Los geht")']]) {
  test(`${modus === 'training' ? 'Training' : 'Marathon'} verdeckt nie, auch wenn die Blitz-Option an ist`, async ({ page }) => {
    await page.evaluate(() => {
      state.blitzConfig.verdecken = 500; state.settings.inputMode = 'tap';
      state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; saveState();
    });
    await zuModus(page, modus);
    await uhrAnhalten(page);
    await page.click(start);
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
    const display = await page.evaluate(() => game.q.display);
    await page.clock.runFor(2000); // viermal so lang wie die eingestellten 0,5 s
    await expect(frageText(page)).toHaveText(display);
    await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  });
}

// ── Verdecken als Standard in jedem Blitz (Marco, 08.12.2026) ────────────────

async function mitKlasse(page, klasse) {
  await page.evaluate((p) => { state.profil = p; state.settings.inputMode = 'tap'; saveState(); }, await profilDerSeite(page, klasse));
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}

test('Ohne eigene Wahl: Einmaleins-Blitz verdeckt nach 1 s', async ({ page }) => {
  await oeffneBlitz(page);
  expect(await page.evaluate(() => state.blitzConfig.verdecken)).toBeNull(); // keine eigene Wahl
  await expect(page.locator('#blitz-verdecken-toggle button.active-blitz')).toHaveAttribute('data-ms', '1000');
  await uhrAnhalten(page);
  await starte(page);
  const display = await page.evaluate(() => game.q.display);
  await expect(frageText(page)).toHaveText(display);
  await page.clock.runFor(999);
  await expect(frageText(page)).toHaveText(display);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await page.clock.runFor(1);
  await expect(frageText(page)).toHaveClass(/verdeckt/);
});

test('Klasse 1: Plus-Blitz hat die Leiste, voreingestellt 2 s, und verdeckt danach', async ({ page }) => {
  await mitKlasse(page, 1);
  await page.locator('#kachel-plus').click();
  await page.locator('.mode-card.pm-blitz').click();
  const leiste = page.locator('#pm-verdecken-toggle');
  await expect(leiste).toBeVisible();
  await expect(leiste.locator('button[data-ms="2000"]')).toHaveClass(/active-blitz/);
  await uhrAnhalten(page);
  await page.click('#pm-start');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  const display = await page.evaluate(() => game.q.display);
  await page.clock.runFor(1999);
  await expect(frageText(page)).toHaveText(display);
  await expect(frageText(page)).not.toHaveClass(/verdeckt/);
  await page.clock.runFor(1);
  await expect(frageText(page)).toHaveClass(/verdeckt/);
});

test('Plus- und Minus-Training zeigen keine Verdecken-Leiste', async ({ page }) => {
  await mitKlasse(page, 1);
  await page.locator('#kachel-plus').click();
  await page.locator('.mode-card.pm-training').click();
  await expect(page.locator('#pm-verdecken-wrap')).toBeHidden();
});

test('Einstellungen: Blitz-Verdecken lässt sich ändern und gilt dann im Blitz', async ({ page }) => {
  await mitKlasse(page, 1);
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  const seg = page.locator('#verdecken-seg .seg-btn');
  await expect(seg).toHaveText(['Aus', '0,5 s', '1 s', '2 s']);
  await expect(page.locator('#verdecken-seg .seg-btn.active')).toHaveText('2 s');
  await expect(page.locator('#verdecken-hinweis')).toContainText('in Klasse 1: 2 s');
  await page.click('#verdecken-seg .seg-btn[data-ms="500"]');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).blitzConfig.verdecken)).toBe(500);
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-plus').click();
  await page.locator('.mode-card.pm-blitz').click();
  await expect(page.locator('#pm-verdecken-toggle button[data-ms="500"]')).toHaveClass(/active-blitz/);
});

test('Wechsel in Klasse 2: ohne eigene Wahl gilt dann 1 s', async ({ page }) => {
  await mitKlasse(page, 2);
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  await expect(page.locator('#verdecken-seg .seg-btn.active')).toHaveText('1 s');
});
