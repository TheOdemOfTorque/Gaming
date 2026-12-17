/**
 * Blitz: Aufgabe nach einer Zeit ohne Antwort überspringen (Henry, Marco 14.12.2026).
 * Die übersprungene Aufgabe zählt wie falsch: kurz die Lösung, Serie bricht, dann die nächste.
 * Einstellung „Blitz: Aufgabe überspringen“: Aus, 3, 5, 8, 10 s; ohne Wahl 5 s, Klasse 1 und 2: 8 s.
 * „Aus“ ist das alte Verhalten. Kein echter Netzverkehr.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');
const { ohneNull } = require('./helfer/ohne-null');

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

// Review 15.12.2026
test('nur übersprungene Aufgaben: die Runde zählt nicht als gespielt (#50)', async ({ page }) => {
  await vorbereitet(page);
  const vorher = await page.evaluate(() => ({ spiele: state.totalGames, serie: state.streak }));
  await page.evaluate(() => startBlitz());
  await laeuft(page);
  await expect.poll(() => page.evaluate(() => game.wrong), { timeout: 9000 }).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect.poll(() => page.evaluate(() => game.active), { timeout: 5000 }).toBe(false);
  expect(await page.evaluate(() => ({ spiele: state.totalGames, serie: state.streak }))).toEqual(vorher);
});

test('Eintippen: wer gerade tippt, wird nicht abgeschnitten (jede Eingabe startet die Zeit neu)', async ({ page }) => {
  await vorbereitet(page, { inputMode: 'type' });
  // Nur die 10er-Reihe mal, ohne die 0 aus #48 (helfer/ohne-null.js): jedes Ergebnis hat zwei oder
  // drei Stellen, eine Ziffer ist also noch keine fertige Antwort (sonst schickt die App sie sofort ab).
  await ohneNull(page);
  await page.evaluate(() => { state.settings.rechenart = 'mult'; state.blitzConfig = { ...state.blitzConfig, alleReihen: false, reihen: [10], rechenart: 'mult' }; startBlitz(); });
  await laeuft(page);
  const inp = page.locator('#type-answer-input');
  await page.waitForTimeout(2200); // Überspringen ist hier auf 3 s gestellt (vorbereitet)
  await page.evaluate(() => { const i = document.getElementById('type-answer-input'); i.value = String(game.q.ans)[0]; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(1800); // 4 s nach Start (ohne Neustart wäre bei 3 s übersprungen), 1,8 s nach dem Tippen
  expect((await stand(page)).wrong).toBe(0);
  await expect(inp).toHaveClass(/wrong/, { timeout: 3000 }); // ohne weitere Eingabe 3 s nach dem Tippen weiter
});
