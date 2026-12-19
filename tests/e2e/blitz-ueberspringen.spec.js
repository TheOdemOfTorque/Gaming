/**
 * Blitz: Aufgabe nach einer Zeit ohne Antwort überspringen (Henry, Marco 14.12.2026).
 * Die übersprungene Aufgabe zählt wie falsch: kurz die Lösung, Serie bricht, dann die nächste.
 * Einstellung „Blitz: Aufgabe überspringen“: Aus, 3, 5, 8, 10 s; ohne Wahl 5 s, Klasse 1 und 2: 8 s.
 * „Aus“ ist das alte Verhalten. Kein echter Netzverkehr.
 */
const { test, expect } = require('./fixtures');
const { frischerStart, zuModus } = require('./helfer/start');
const { ohneNull } = require('./helfer/ohne-null');
const { uhrAnhalten, blitzMinuteAblaufen } = require('./helfer/uhr-schritte');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'nicht gemockt' }) }));
});

// Die Uhr der Seite (page.clock) wird vor dem ersten Laden eingesetzt (helfer/uhr-schritte.js) und läuft
// zunächst normal weiter; die Start-Helfer unten halten sie direkt vor dem Start-Tipp an (uhrAnhalten).
async function vorbereitet(page, { klasse = 5, ueberspringen = 3000, inputMode = 'tap' } = {}) {
  await page.clock.install();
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
// Starts wie das Kind: Seite, Karte, Dialog, Start-Knopf. Die Uhr läuft, bis der Dialog offen ist,
// und hält direkt vor dem Start-Tipp an: so zählt die Zeit der ersten Aufgabe genau ab dem Start.
async function blitzStarten(page, { reihe } = {}) {
  await zuModus(page, 'blitz');
  await expect(page.locator('#blitz-modal')).toHaveClass(/active/);
  if (reihe) {
    // Eine Reihe antippen: auch bei „Alle Reihen“ ist danach nur diese gewählt.
    await page.locator('#blitz-reihe-grid').getByRole('button', { name: `${reihe}er`, exact: true }).click();
    await expect(page.locator('#blitz-start-btn')).toHaveText(`▶ Los geht's! (${reihe}er · ×)`);
  }
  await uhrAnhalten(page);
  await page.locator('#blitz-start-btn').click();
  await laeuft(page);
}
async function pmBlitzStarten(page, bereich) {
  await page.locator(`#kachel-${bereich}`).click();
  await page.locator('#screen-pm .mode-card.pm-blitz').click();
  await expect(page.locator('#pm-modal')).toHaveClass(/active/);
  await expect(page.locator('#pm-start')).toHaveText('⚡ Blitz starten');
  await uhrAnhalten(page);
  await page.locator('#pm-start').click();
  await laeuft(page);
}
async function trainingStarten(page, reihe) {
  await zuModus(page, 'training');
  await page.locator(`#reihe-grid .training-reihe-btn[data-reihe="${reihe}"]`).click();
  await expect(page.locator('#start-training-btn')).toHaveText(`▶ ${reihe}er-Reihe üben!`);
  await uhrAnhalten(page);
  await page.locator('#start-training-btn').click();
  await laeuft(page);
}
const stand = (page) => page.evaluate(() => ({ wrong: game.wrong, correct: game.correct, q: game.q && game.q.display, combo: game.combo }));

test('ohne Antwort: nach der Zeit kommt die Lösung, es zählt als falsch, dann die nächste Aufgabe', async ({ page }) => {
  await vorbereitet(page); // überspringen nach 3 s
  await blitzStarten(page);
  const vorher = await stand(page);
  await page.clock.runFor(2900);
  expect(await stand(page)).toMatchObject({ wrong: 0, q: vorher.q });
  await expect(page.locator('#question-text')).not.toHaveClass(/loesung/);
  await page.clock.runFor(200); // 3,1 s: übersprungen, die Lösung steht
  await expect(page.locator('#question-text')).toHaveClass(/loesung/);
  expect(await stand(page)).toMatchObject({ wrong: 1, correct: 0 });
  await page.clock.runFor(1600); // Lösung 1,5 s, dann die nächste Aufgabe
  expect(await page.evaluate(() => ({ answered: game.answered, qCount: game.qCount, wrong: game.wrong })))
    .toEqual({ answered: false, qCount: 1, wrong: 1 });
  expect(vorher.correct).toBe(0);
});

// Tippt den Knopf mit der richtigen Antwort an (wie das Kind).
async function richtig(page) {
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
}

test('mit Antwort vor Ablauf: nichts wird übersprungen', async ({ page }) => {
  await vorbereitet(page); // überspringen nach 3 s
  await blitzStarten(page);
  // Antwort bei 2,7 s: die Rückmeldung (0,6 s) läuft über die 3-s-Marke dieser Aufgabe.
  await page.clock.runFor(2700);
  await richtig(page);
  await page.clock.runFor(600);
  await expect.poll(() => page.evaluate(() => !game.answered && game.qCount === 1)).toBe(true);
  await page.clock.runFor(2700);
  await richtig(page);
  await page.clock.runFor(600);
  await expect.poll(() => page.evaluate(() => !game.answered && game.qCount === 2)).toBe(true);
  // Danach liegt die letzte Antwort 3,5 s zurück (mehr als die 3 s), die dritte Aufgabe steht seit 2,9 s.
  await page.clock.runFor(2900);
  expect(await stand(page)).toMatchObject({ wrong: 0, correct: 2 });
  expect(await page.evaluate(() => game.uebersprungen || 0)).toBe(0);
  // Gegenprobe im selben Lauf: die unbeantwortete dritte Aufgabe wird nach 3 s übersprungen.
  await page.clock.runFor(200);
  expect(await stand(page)).toMatchObject({ wrong: 1, correct: 2 });
});

test('„Aus“: die Aufgabe bleibt stehen wie bisher (auch länger als die größte Stufe, 10 s)', async ({ page }) => {
  await vorbereitet(page, { ueberspringen: 0 });
  await blitzStarten(page);
  const q = (await stand(page)).q;
  await page.clock.runFor(11000);
  const s = await stand(page);
  expect(s.wrong).toBe(0);
  expect(s.q).toBe(q);
  expect(await page.evaluate(() => ({ answered: game.answered, qCount: game.qCount, aktiv: game.active })))
    .toEqual({ answered: false, qCount: 0, aktiv: true });
});

test('Eintippen: auch hier wird übersprungen, das Feld zeigt falsch', async ({ page }) => {
  await vorbereitet(page, { inputMode: 'type' });
  await blitzStarten(page);
  await page.clock.runFor(2900);
  expect(await stand(page)).toMatchObject({ wrong: 0 });
  await expect(page.locator('#type-answer-input')).not.toHaveClass(/wrong/);
  await page.clock.runFor(200);
  await expect(page.locator('#type-answer-input')).toHaveClass(/wrong/);
  expect(await stand(page)).toMatchObject({ wrong: 1 });
});

test('Plus-Blitz: übersprungen wird auch in Plus und Minus', async ({ page }) => {
  await vorbereitet(page);
  await pmBlitzStarten(page, 'plus');
  expect(await page.evaluate(() => game.bereich)).toBe('plus');
  await page.clock.runFor(2900);
  expect(await stand(page)).toMatchObject({ wrong: 0 });
  await page.clock.runFor(200);
  await expect(page.locator('#question-text')).toHaveClass(/loesung/);
  expect(await stand(page)).toMatchObject({ wrong: 1 });
});

test('Training ist nicht betroffen (auch länger als die größte Stufe, 10 s)', async ({ page }) => {
  await vorbereitet(page); // überspringen nach 3 s, gilt nur im Blitz
  await trainingStarten(page, 2);
  const q = (await stand(page)).q;
  await page.clock.runFor(11000);
  expect(await stand(page)).toMatchObject({ wrong: 0, correct: 0, q });
  expect(await page.evaluate(() => ({ answered: game.answered, qCount: game.qCount, aktiv: game.active })))
    .toEqual({ answered: false, qCount: 0, aktiv: true });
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
  await blitzStarten(page);
  // Aufgabe 1 übersprungen bei 3 s, Lösung 1,5 s; Aufgabe 2 ab 4,5 s, übersprungen bei 7,5 s; Aufgabe 3 ab 9 s.
  await page.clock.runFor(10000);
  expect(await page.evaluate(() => ({ uebersprungen: game.uebersprungen, wrong: game.wrong, correct: game.correct })))
    .toEqual({ uebersprungen: 2, wrong: 2, correct: 0 });
  // Den Rest der Minute über die Uhr ablaufen lassen (weitere Aufgaben werden übersprungen):
  // reguläres Rundenende auf dem Ergebnis-Bildschirm.
  await blitzMinuteAblaufen(page);
  expect(await page.evaluate(() => ({ aktiv: game.active, correct: game.correct }))).toEqual({ aktiv: false, correct: 0 });
  expect(await page.evaluate(() => ({ spiele: state.totalGames, serie: state.streak }))).toEqual(vorher);
});

test('Eintippen: wer gerade tippt, wird nicht abgeschnitten (jede Eingabe startet die Zeit neu)', async ({ page }) => {
  await vorbereitet(page, { inputMode: 'type' });
  // Nur die 10er-Reihe mal, ohne die 0 aus #48 (helfer/ohne-null.js): jedes Ergebnis hat zwei oder
  // drei Stellen, eine Ziffer ist also noch keine fertige Antwort (sonst schickt die App sie sofort ab).
  await ohneNull(page);
  await blitzStarten(page, { reihe: 10 });
  const inp = page.locator('#type-answer-input');
  await expect(inp).toBeFocused();
  // Überspringen ist hier auf 3 s gestellt (vorbereitet). Erste Ziffer bei 2,2 s, über die Tastatur.
  await page.clock.runFor(2200);
  await page.keyboard.type(String(await page.evaluate(() => game.q.ans))[0]);
  await page.clock.runFor(1800); // 4 s nach Start (ohne Neustart wäre bei 3 s übersprungen), 1,8 s nach dem Tippen
  expect(await stand(page)).toMatchObject({ wrong: 0 });
  await page.clock.runFor(1100); // 2,9 s nach dem Tippen: noch nicht
  expect(await stand(page)).toMatchObject({ wrong: 0 });
  await page.clock.runFor(200); // 3,1 s nach dem Tippen: übersprungen
  expect(await stand(page)).toMatchObject({ wrong: 1 });
  await expect(inp).toHaveClass(/wrong/);
});
