/**
 * Sterne für echte Übungszeit (Marco, 18.12.2026): Je 30 Minuten aktives Üben (1800 s) gibt es am
 * Rundenende einen Stern. Je Aufgabe zählen höchstens 30 s, Marathon-Pausen zählen nicht, ab 3 Sternen
 * ruht der Zähler. Die Spiele-Seite sagt, wie lange es noch bis zum nächsten Stern ist.
 * Die Uhr der Seite steht (page.clock); Zeit vergeht nur mit runFor oder fastForward. Kein echter Netzverkehr: /api/ ist gemockt.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  // Uhr der Seite vor dem ersten Laden einsetzen (helfer/uhr-schritte.js); sie läuft, bis vorbereitet sie anhält.
  await page.clock.install();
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
  await uhrAnhalten(page);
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
  await vorbereitet(page, { uebungSek: 1735 });
  await page.evaluate(() => startBlitz());
  await aufgabeSteht(page);
  await page.clock.runFor(2000);
  await richtig(page); // 2 s: 1737
  await page.clock.runFor(600);
  await aufgabeSteht(page);
  await blitzAblaufen(page); // die zweite Aufgabe steht bis zum Ende, gut 59 s: zählt 30 s
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  expect(await page.evaluate(() => state.uebungSek)).toBe(1767); // ohne Deckel 1797
  await spieleSeite(page);
  // 1767, noch 33 s: 1 min. Ohne die offene Aufgabe (1737) fehlten 63 s: 2 min.
  await expect(fortschritt(page)).toHaveText('Noch 1 min üben bis zum nächsten Stern.');
  await expect(page.locator('#spiele-sterne')).toHaveText('0');
});

// Review W1 (Marcos Vorgabe „nur aktive Zeit“): eine automatisch übersprungene Aufgabe zählt 0 s,
// sonst brächte ein weggelegtes Gerät mit „Nochmal“ fast eine Minute je Runde.
async function blitzMitUeberspringen(page, uebungSek) {
  await vorbereitet(page, { uebungSek });
  await page.evaluate(() => { state.blitzConfig.ueberspringen = 3000; saveState(); });
  await page.evaluate(() => startBlitz());
  await aufgabeSteht(page);
}
test('Blitz: eine Runde ganz ohne Antwort verbucht keine Übungszeit', async ({ page }) => {
  await blitzMitUeberspringen(page, 1000);
  // Aufgabe 1 bis 3 s, übersprungen, Lösung 1,5 s; Aufgabe 2 ab 4,5 s, übersprungen bei 7,5 s; Aufgabe 3 ab 9 s.
  await page.clock.runFor(10000);
  expect(await page.evaluate(() => game.uebersprungen)).toBe(2);
  await page.click('#runde-beenden-btn');
  expect(await page.evaluate(() => state.uebungSek)).toBe(1000);
});
test('Blitz: übersprungene Aufgaben zählen 0 s, Antworten und die offene Aufgabe zählen', async ({ page }) => {
  await blitzMitUeberspringen(page, 1000);
  await page.clock.runFor(2000);
  await richtig(page); // +2; Aufgabe 2 ab 2,6 s, übersprungen bei 5,6 s; Aufgabe 3 ab 7,1 s, übersprungen bei 10,1 s
  await page.clock.runFor(10600); // Aufgabe 4 ab 11,6 s, offen bis 12,6 s: +1
  expect(await page.evaluate(() => game.uebersprungen)).toBe(2);
  await page.click('#runde-beenden-btn');
  expect(await page.evaluate(() => state.uebungSek)).toBe(1003); // mit den übersprungenen wären es 1009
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

// Beantwortet eine Aufgabe nach ms und beendet die Runde (die Uhr steht, es kommt keine neue Aufgabe).
async function antwortenUndBeenden(page, ms, wie = richtig) {
  await aufgabeSteht(page);
  await page.clock.runFor(ms);
  await wie(page);
  await page.click('#runde-beenden-btn');
}
async function falsch(page) {
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(true);
}
const zaehler = (page) => page.evaluate(() => state.uebungSek);

test('mit 3 Sternen ruht der Zähler; nach einem Stern im Space Invader zählt er wieder', async ({ page }) => {
  await vorbereitet(page, { stars: 3, uebungSek: 1790 });
  await page.evaluate(() => { state.streak = 5; saveState(); });
  await spieleSeite(page);
  await expect(fortschritt(page)).toHaveText('Du hast 3 Sterne. Setz erst einen Stern beim Spielen ein, dann sammelst du weiter.');
  await page.evaluate(() => startBlitz());
  await antwortenUndBeenden(page, 5000); // ruht: bleibt 1790
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('3');
  // Einen Stern über die Oberfläche einsetzen: Space Invader starten und wieder verlassen.
  await page.locator('#spiele-karten .game-card[data-game="invader"] button').click();
  await expect(page.locator('#space-invader')).toHaveClass(/active/);
  await page.evaluate(() => exitInvaderScreen());
  await expect(page.locator('#spiele-sterne')).toHaveText('2');
  await expect(fortschritt(page)).toHaveText('Noch 1 min üben bis zum nächsten Stern.'); // 10 s fehlen
  await page.evaluate(() => startBlitz());
  await antwortenUndBeenden(page, 5000); // zählt wieder: 1795 (hätte der Zähler nicht geruht: 1800 und ein dritter Stern)
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('2');
  expect(await zaehler(page)).toBe(1795);
});

// Review W3: die Lösung nach einem Fehler steht 4 s; diese Zeit zählt nicht (festgeschrieben).
test('Training: die Lösungsanzeige nach einem Fehler zählt nicht', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1000 });
  await page.evaluate(() => startGame('training', [7], 'einmaleins'));
  await aufgabeSteht(page);
  await page.clock.runFor(5000);
  await falsch(page); // +5
  await page.clock.runFor(4000); // Lösung
  await antwortenUndBeenden(page, 3000); // +3
  expect(await zaehler(page)).toBe(1008); // mit der Lösungszeit 1012
});

test('Training durchgespielt: am regulären Ende gibt es den Stern', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1795 });
  await page.evaluate(() => startGame('training', [7], 'einmaleins'));
  while (!(await page.locator('#screen-results').evaluate(e => e.classList.contains('active')))) {
    await aufgabeSteht(page);
    await page.clock.runFor(1000);
    await richtig(page);
    await page.clock.runFor(600);
  }
  await expect(page.getByText('⭐ Neuer Stern!')).toBeVisible();
  await spieleSeite(page);
  await expect(page.locator('#spiele-sterne')).toHaveText('1');
});

test('Marathon ohne Leben: am regulären Ende gibt es den Stern', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1797 });
  await page.evaluate(() => startGame('turnier', null, 'einmaleins'));
  for (let i = 0; i < 3; i++) {
    await aufgabeSteht(page);
    await page.clock.runFor(1000);
    await falsch(page); // je +1
    await page.clock.runFor(2000);
  }
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await expect(page.getByText('⭐ Neuer Stern!')).toBeVisible();
  expect(await page.evaluate(() => state.stars)).toBe(1);
});

// Review K1: „Später weiterspielen“ nimmt die schon geübte Zeit der offenen Aufgabe mit.
test('Marathon „Später“: die offene Aufgabe zählt nach dem Fortsetzen weiter, die Wartezeit nicht', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1000 });
  await page.evaluate(() => startGame('turnier', null, 'einmaleins'));
  await aufgabeSteht(page);
  await page.clock.runFor(2000);
  await richtig(page); // +2
  await page.clock.runFor(600);
  await aufgabeSteht(page);
  await page.clock.runFor(10000);
  await page.click('#pause-btn');
  await page.click('#spaeter-btn');
  await page.clock.fastForward(60000); // weg vom Marathon
  await page.click('#marathon-weiter-btn');
  await aufgabeSteht(page);
  await page.clock.runFor(2000);
  await richtig(page); // 10 s + 2 s = +12
  expect(await zaehler(page)).toBe(1014); // ohne die Sicherung 1004
});

// Review W3: nach Neuladen läuft die Uhr erst mit „Weiter“; der Zähler ist nach jedem Marathon-Zug gespeichert.
test('Marathon nach Neuladen: Zähler gespeichert, die Uhr läuft erst nach „Weiter“', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1000 });
  await page.evaluate(() => startGame('turnier', null, 'einmaleins'));
  await aufgabeSteht(page);
  await page.clock.runFor(2000);
  await richtig(page); // +2, gleich gespeichert
  await page.clock.runFor(600);
  await page.reload();
  await expect(page.locator('#weiter-btn')).toBeVisible();
  expect(await zaehler(page)).toBe(1002);
  await page.clock.fastForward(60000); // Pause nach dem Neuladen
  await page.click('#weiter-btn');
  await aufgabeSteht(page);
  await page.clock.runFor(2000);
  await richtig(page);
  expect(await zaehler(page)).toBe(1004); // liefe die Uhr schon vor „Weiter“, wären es 1032
});

test('Eintippen: die Zeit bis zur getippten Antwort zählt', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1000 });
  await page.evaluate(() => { state.settings.inputMode = 'type'; saveState(); });
  await page.evaluate(() => startGame('training', [7], 'einmaleins'));
  await aufgabeSteht(page);
  await page.clock.runFor(7000);
  await page.locator('#type-answer-input').fill(String(await page.evaluate(() => game.q.ans)));
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(true);
  await page.click('#runde-beenden-btn');
  expect(await zaehler(page)).toBe(1007);
});

test('Klasse 5 und 6 (Quadratzahlen): Übungszeit zählt', async ({ page }) => {
  await vorbereitet(page, { uebungSek: 1000 });
  await page.evaluate(() => startGame('training', null, 'quadrat'));
  await antwortenUndBeenden(page, 5000);
  expect(await zaehler(page)).toBe(1005);
});
