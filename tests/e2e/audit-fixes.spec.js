/**
 * Befunde der UI-Prüfung (01.12.2026), freigegeben von Marco: Punkte 1 bis 5, Trophäe
 * „Alle Reihen trainiert“ und „Punkte“ oben links im Spiel entfernen.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');
const { blitzMinuteAblaufen } = require('./helfer/uhr-schritte');

test.beforeEach(async ({ page }) => {
  // Uhr der Seite vor dem ersten Laden; sie läuft in Echtzeit, bis ein Test sie anhält (Blitz-Minute).
  await page.clock.install();
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: '{"error":"nicht gemockt"}',
  }));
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

// ── 2. Blitz-Ergebnis: Rekord der gespielten Rechenart, „Neuer Rekord“ ───────────

// Blitz über die Oberfläche: Rechenart im Dialog wählen, starten, `richtig` Aufgaben richtig antippen,
// dann die Minute über die Uhr der Seite ablaufen lassen.
async function blitzMitErgebnis(page, rechenart, richtig) {
  await page.evaluate(() => { state.blitzConfig.verdecken = 0; saveState(); });
  await zuModus(page, 'blitz');
  await page.click(`#blitz-rechenart-toggle .rechenart-btn[data-r="${rechenart}"]`);
  await page.click('#blitz-start-btn');
  for (let i = 0; i < richtig; i++) {
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.correct)).toBe(i + 1);
  }
  expect(await page.evaluate(() => game.rechenart)).toBe(rechenart);
  await blitzMinuteAblaufen(page);
}

test('2: Nach einem ÷-Blitz steht der ÷-Rekord im Ergebnis, nicht der ×-Rekord', async ({ page }) => {
  await page.evaluate(() => { state.highScores.blitz = 30; state.highScores.blitzDiv = 5; saveState(); });
  await blitzMitErgebnis(page, 'div', 2);
  await expect(page.locator('#results-subtitle')).toContainText('Rekord: 5');
  await expect(page.locator('#results-subtitle')).not.toContainText('Rekord: 30');
});

test('2: Blitz mit neuem Rekord zeigt „Neuer Rekord“ wie der Marathon', async ({ page }) => {
  await page.evaluate(() => { state.highScores.blitzGemischt = 3; saveState(); });
  await blitzMitErgebnis(page, 'gemischt', 7);
  await expect(page.locator('#results-title')).toContainText('Neuer Rekord');
  await expect(page.locator('#results-subtitle')).toContainText('Rekord: 7');
});

test('2: Blitz ohne neuen Rekord zeigt kein „Neuer Rekord“', async ({ page }) => {
  await page.evaluate(() => { state.highScores.blitz = 30; saveState(); });
  await blitzMitErgebnis(page, 'mult', 4);
  await expect(page.locator('#results-title')).not.toContainText('Neuer Rekord');
});

// ── 4. Antwortart-Dialog lässt sich verlassen ──────────────────────────────────

const MODI = [
  { name: 'Training', karte: '.mode-card.training', start: '#start-training-btn', dialog: '#training-modal' },
  { name: 'Blitz', karte: '.mode-card.blitz', start: '#blitz-start-btn', dialog: '#blitz-modal' },
  { name: 'Marathon', karte: '.mode-card.turnier', start: '#turnier-modal button:has-text("Los geht")', dialog: '#turnier-modal' },
];

for (const m of MODI) {
  test(`4: ${m.name}: „Abbrechen“ im Antwortart-Dialog führt zurück zum Modus-Dialog, ohne Spiel`, async ({ page }) => {
    await page.evaluate(() => { state.settings.inputMode = 'both'; saveState(); });
    await zuKarte(page, m.karte);
    await page.click(m.start);
    await expect(page.locator('#input-type-modal')).toHaveClass(/active/);
    await page.click('#input-type-modal button:has-text("Abbrechen")');
    await expect(page.locator('#input-type-modal')).not.toHaveClass(/active/);
    await expect(page.locator(m.dialog)).toHaveClass(/active/);
    await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
  });
}

test('4: Tippen außerhalb schließt den Antwortart-Dialog wie die anderen Dialoge', async ({ page }) => {
  await page.evaluate(() => { state.settings.inputMode = 'both'; saveState(); });
  await zuModus(page, 'training');
  await page.click('#start-training-btn');
  await expect(page.locator('#input-type-modal')).toHaveClass(/active/);
  await page.locator('#input-type-modal').click({ position: { x: 10, y: 10 } });
  await expect(page.locator('#input-type-modal')).not.toHaveClass(/active/);
  await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
});

// ── 5. Trophäe „Perfekter Marathon“ ist erreichbar ─────────────────────────────

async function marathonRichtig(page, n) {
  for (let i = 0; i < n; i++) {
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
  }
}
async function marathonVerlieren(page) {
  await page.evaluate(() => { game.lives = 1; renderLives(); });
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
}

test('5: Die ersten 10 Marathon-Aufgaben ohne Fehler bringen „Perfekter Marathon“', async ({ page }) => {
  test.setTimeout(60_000); // 11 Antworten mit Rückmeldephasen
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await marathonRichtig(page, 10);
  await marathonVerlieren(page);
  expect(await page.evaluate(() => state.achievements.includes('perfect'))).toBe(true);
  const name = await page.evaluate(() => ACHIEVEMENTS.find(a => a.id === 'perfect'));
  expect(name.name).toBe('Perfekter Marathon');
  expect(name.desc).not.toMatch(/Turnier/);
});

test('5: Ein Fehler vor der zehnten Aufgabe bringt die Trophäe nicht', async ({ page }) => {
  test.setTimeout(60_000); // 13 Antworten mit Rückmeldephasen
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await marathonRichtig(page, 3);
  const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
  await page.click('#choice-' + idx);
  await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
  await marathonRichtig(page, 8);
  await marathonVerlieren(page);
  expect(await page.evaluate(() => state.achievements.includes('perfect'))).toBe(false);
});

// ── Trophäe „Alle Reihen trainiert“: jede Aufgabe aller Reihen einmal geübt ────

async function kurzesTrainingAlle(page) {
  await page.evaluate(() => { state.trainingConfig.reihen = []; state.trainingConfig.alleReihen = true; saveState(); });
  await zuModus(page, 'training');
  await page.click('#start-training-btn');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
  await page.evaluate(() => { game.sequence.length = 1; });
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
  await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
}

test('Trophäe „Alle Reihen trainiert“: ein kurzes Training mit „Alle Reihen“ reicht nicht', async ({ page }) => {
  await kurzesTrainingAlle(page);
  expect(await page.evaluate(() => state.achievements.includes('allreihen'))).toBe(false);
});

test('Trophäe „Alle Reihen trainiert“: wenn jede Aufgabe aller Reihen geübt ist', async ({ page }) => {
  await page.evaluate(() => {
    for (let r = 1; r <= 10; r++) for (let f = 1; f <= 10; f++) {
      const qs = getQS(r, f); qs.correct = 1;
    }
    saveState();
  });
  await kurzesTrainingAlle(page);
  expect(await page.evaluate(() => state.achievements.includes('allreihen'))).toBe(true);
});

// ── 7. „Punkte“ oben links im Spiel ist weg ────────────────────────────────────

test('7: Im Spiel steht oben links nur die XP-Anzeige, kein „Punkte“', async ({ page }) => {
  await zuModus(page, 'training');
  await page.click('#start-training-btn');
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect(page.locator('#game-xp-live')).toBeVisible();
  await expect(page.locator('#screen-game .game-topbar')).not.toContainText('Punkte');
});
