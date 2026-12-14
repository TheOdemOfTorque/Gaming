/**
 * Blitz: Aufgabe nach einer Zeit ohne Antwort überspringen (Henry, Marco 14.12.2026).
 * Die übersprungene Aufgabe zählt wie falsch: kurz die Lösung, Serie bricht, dann die nächste.
 * Einstellung „Blitz: Aufgabe überspringen“: Aus, 3, 5, 8, 10 s; ohne Wahl 5 s, Klasse 1 und 2: 8 s.
 * „Aus“ ist das alte Verhalten. Kein echter Netzverkehr.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'nicht gemockt' }) }));
});

async function vorbereitet(page, { klasse = 5, ueberspringen = 3000, inputMode = 'tap' } = {}) {
  await frischerStart(page, { klasse });
  await page.evaluate(([u, m]) => {
    state.blitzConfig.ueberspringen = u;
    state.blitzConfig.verdecken = 0;
    state.settings.inputMode = m;
    saveState();
  }, [ueberspringen, inputMode]);
}
async function laeuft(page) {
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}
const stand = (page) => page.evaluate(() => ({ wrong: game.wrong, correct: game.correct, q: game.q && game.q.display, combo: game.combo }));

test('ohne Antwort: nach der Zeit kommt die Lösung, es zählt als falsch, dann die nächste Aufgabe', async ({ page }) => {
  await vorbereitet(page);
  await page.evaluate(() => startBlitz());
  await laeuft(page);
  const vorher = await stand(page);
  await expect(page.locator('#question-text')).toHaveClass(/loesung/, { timeout: 4500 });
  expect((await stand(page)).wrong).toBe(1);
  await expect.poll(() => page.evaluate(() => game.answered), { timeout: 4000 }).toBe(false);
  const danach = await stand(page);
  expect(danach.wrong).toBe(1);
  expect(await page.evaluate(() => game.qCount)).toBe(1);
  expect(vorher.correct).toBe(0);
});

test('mit Antwort vor Ablauf: nichts wird übersprungen', async ({ page }) => {
  await vorbereitet(page);
  await page.evaluate(() => startBlitz());
  await laeuft(page);
  await page.evaluate(() => selectAnswer(game.q.choices.indexOf(game.q.ans)));
  // die nächste Aufgabe beantworten wir auch gleich, dann 3,5 s warten
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(false);
  await page.evaluate(() => selectAnswer(game.q.choices.indexOf(game.q.ans)));
  await page.waitForTimeout(2500);
  expect((await stand(page)).wrong).toBe(0);
});

test('„Aus“: die Aufgabe bleibt stehen wie bisher', async ({ page }) => {
  await vorbereitet(page, { ueberspringen: 0 });
  await page.evaluate(() => startBlitz());
  await laeuft(page);
  const q = (await stand(page)).q;
  await page.waitForTimeout(4000);
  const s = await stand(page);
  expect(s.wrong).toBe(0);
  expect(s.q).toBe(q);
});

test('Eintippen: auch hier wird übersprungen, das Feld zeigt falsch', async ({ page }) => {
  await vorbereitet(page, { inputMode: 'type' });
  await page.evaluate(() => startBlitz());
  await laeuft(page);
  await expect(page.locator('#type-answer-input')).toHaveClass(/wrong/, { timeout: 4500 });
  expect((await stand(page)).wrong).toBe(1);
});

test('Plus-Blitz: übersprungen wird auch in Plus und Minus', async ({ page }) => {
  await vorbereitet(page);
  await page.evaluate(() => { oeffnePM('plus'); zeigePMPicker('blitz'); startePM(); });
  await laeuft(page);
  await expect(page.locator('#question-text')).toHaveClass(/loesung/, { timeout: 4500 });
  expect((await stand(page)).wrong).toBe(1);
});

test('Training ist nicht betroffen', async ({ page }) => {
  await vorbereitet(page);
  await page.evaluate(() => startGame('training', [2]));
  await laeuft(page);
  await page.waitForTimeout(3800);
  expect((await stand(page)).wrong).toBe(0);
});

test('Einstellungen: „Blitz: Aufgabe überspringen“ mit Aus, 3, 5, 8, 10 s; Standard 5 s', async ({ page }) => {
  await vorbereitet(page, { ueberspringen: null });
  await page.evaluate(() => showScreen('settings'));
  const seg = page.locator('#ueberspringen-seg .seg-btn');
  await expect(seg).toHaveText(['Aus', '3 s', '5 s', '8 s', '10 s']);
  await expect(page.locator('#ueberspringen-seg .seg-btn.active')).toHaveText('5 s');
  await page.click('#ueberspringen-seg .seg-btn:has-text("Aus")');
  expect(await page.evaluate(() => state.blitzConfig.ueberspringen)).toBe(0);
  await expect(page.locator('#ueberspringen-seg .seg-btn.active')).toHaveText('Aus');
});

test('Klasse 2 ohne eigene Wahl: 8 s', async ({ page }) => {
  await vorbereitet(page, { klasse: 2, ueberspringen: null });
  await page.evaluate(() => showScreen('settings'));
  await expect(page.locator('#ueberspringen-seg .seg-btn.active')).toHaveText('8 s');
});
