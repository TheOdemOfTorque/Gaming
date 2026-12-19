/**
 * Sterne für echte Übungszeit (Marco, 18.12.2026): Je 30 Minuten aktives Üben (1800 s) gibt es am
 * Rundenende einen Stern. Je Aufgabe zählen höchstens 30 s, Marathon-Pausen zählen nicht, ab 3 Sternen
 * ruht der Zähler. Die Spiele-Seite sagt, wie lange es noch bis zum nächsten Stern ist.
 * Die Uhr der Seite steht (page.clock); Zeit vergeht nur mit runFor oder fastForward. Kein echter Netzverkehr: /api/ ist gemockt.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  await frischerStart(page);
});

// Spielstand für den Test: Sterne, Übungssekunden; Blitz ohne Überspringen und Verdecken, Antwort per Knopf.
async function vorbereitet(page, { stars = 0, uebungSek = 0 } = {}) {
  await page.evaluate(([st, sek]) => {
    state.stars = st; state.uebungSek = sek; state.gameSecondsLeft = 0;
    state.blitzConfig.ueberspringen = 0; state.blitzConfig.verdecken = 0;
    state.settings.inputMode = 'tap';
    saveState();
  }, [stars, uebungSek]);
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 100);
}
async function aufgabeSteht(page) {
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}
async function richtig(page) {
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(true);
}
async function spieleSeite(page) {
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-spiele').click();
  await expect(page.locator('#screen-spiele')).toBeVisible();
}
// Blitz mit unbeantworteter Aufgabe bis zum Ende: 59 s überspringen (runFor über 60 s sprengt in WebKit
// die Testzeit), dann die Restzeit auf 1 s setzen und die letzte Sekunde echt laufen lassen.
async function blitzAblaufen(page) {
  await page.clock.fastForward(59000);
  await page.evaluate(() => { game.timeLeft = 1; });
  await page.clock.runFor(1100);
}
const fortschritt = (page) => page.locator('#spiele-stern-fortschritt');

test('Spiele-Seite: zeigt die Minuten bis zum nächsten Stern, aufgerundet', async ({ page }) => {
  await page.evaluate(() => { state.stars = 1; state.uebungSek = 900; saveState(); });
  await spieleSeite(page);
  await expect(fortschritt(page)).toHaveText('Noch 15 min üben bis zum nächsten Stern.');
});

test('Blitz: die offene Aufgabe bei Zeitablauf zählt mit, aber höchstens 30 s', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1739 });
  await page.evaluate(() => startBlitz());
  await aufgabeSteht(page);
  await blitzAblaufen(page); // eine Aufgabe steht die ganzen 60 s: zählt 30 s
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  expect(await page.evaluate(() => state.uebungSek)).toBe(1769); // ohne Deckel 1799
  await spieleSeite(page);
  // 1739 + 30 = 1769, noch 31 s: 1 min. Ohne die offene Aufgabe fehlten 61 s: 2 min.
  await expect(fortschritt(page)).toHaveText('Noch 1 min üben bis zum nächsten Stern.');
  await expect(page.locator('#spiele-sterne')).toHaveText('0');
});

test('Plus-Training: Antwortzeit zählt, über 30 min gibt es beim Beenden einen Stern, XP bleiben', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1790 });
  const xpVorher = await page.evaluate(() => state.xp);
  await page.evaluate(() => startGame('training', null, 'plus'));
  await aufgabeSteht(page);
  await page.clock.runFor(12000);
  await richtig(page); // 12 s: 1790 + 12 = 1802
  await page.click('#runde-beenden-btn');
  await expect(page.getByText('⭐ Neuer Stern!')).toBeVisible();
  expect(await page.evaluate(() => state.xp)).toBe(xpVorher); // Training beenden bringt keine XP, der Stern kostet keine
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('1');
  await expect(fortschritt(page)).toHaveText('Noch 30 min üben bis zum nächsten Stern.'); // Rest 2 s
});

test('Marathon: die Pause zählt nicht', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1790 });
  await page.evaluate(() => startGame('turnier', null, 'einmaleins'));
  await aufgabeSteht(page);
  await page.clock.runFor(3000);
  await page.click('#pause-btn');
  await page.clock.fastForward(60000); // Pause
  await page.click('#weiter-btn');
  await page.clock.runFor(3000);
  await richtig(page); // 3 s + 3 s = 6 s: 1796, kein Stern. Zählte die Pause, wären es 30 s und ein Stern.
  await page.click('#runde-beenden-btn');
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('0');
  await expect(fortschritt(page)).toHaveText('Noch 1 min üben bis zum nächsten Stern.');
  // Gegenprobe im selben Lauf: eine weitere Antwort nach 4 s gibt beim Beenden den Stern.
  await page.evaluate(() => startGame('turnier', null, 'einmaleins'));
  await aufgabeSteht(page);
  await page.clock.runFor(4000);
  await richtig(page);
  await page.click('#runde-beenden-btn');
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('1');
});

test('mit 3 Sternen ruht der Zähler, nach einem eingesetzten Stern sammelt das Kind weiter', async ({ page }) => {
  await vorbereitet(page, { stars: 3, uebungSek: 1780 });
  await spieleSeite(page);
  await expect(fortschritt(page)).toHaveText('Du hast 3 Sterne. Spiel erst einen, dann sammelst du weiter.');
  await page.evaluate(() => startBlitz());
  await aufgabeSteht(page);
  await blitzAblaufen(page);
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('3');
  // Einen Stern einsetzen (wie beim Spielstart). Der Zähler steht noch bei 1780: es fehlen 20 s.
  // Hätte er weitergezählt (1810), käme „Nach deiner nächsten Runde gibt es einen Stern.“
  await page.evaluate(() => { Object.assign(state, sternZeitEinloesen(state, 'jnr').state); saveState(); renderSpieleSeite(); });
  await expect(page.locator('#spiele-sterne')).toHaveText('2');
  await expect(fortschritt(page)).toHaveText('Noch 1 min üben bis zum nächsten Stern.');
});
