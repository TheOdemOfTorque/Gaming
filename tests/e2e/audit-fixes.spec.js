/**
 * Befunde der UI-Prüfung (01.12.2026), freigegeben von Marco: Punkte 1 bis 5, Trophäe
 * „Alle Reihen trainiert“ und „Punkte“ oben links im Spiel entfernen.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

// Blitz-Minute über die Uhr der Seite ablaufen lassen (page.clock vor dem ersten Laden installiert):
// Uhr anhalten, dann sekundenweise vorspulen. Jeder Schritt löst genau einen Takt des Blitz-Timers aus,
// die Runde endet also nach genau so vielen Schritten, wie Sekunden übrig waren.
async function blitzMinuteAblaufen(page) {
  await uhrAnhalten(page);
  const rest = await page.evaluate(() => game.timeLeft);
  expect(rest).toBeGreaterThan(0);
  let schritte = 0;
  while (!(await page.evaluate(() => document.getElementById('screen-results').classList.contains('active')))) {
    expect(schritte, 'Blitz endet nach den übrigen Sekunden').toBeLessThan(rest);
    await page.clock.fastForward(1000);
    schritte++;
  }
  expect(schritte).toBe(rest);
}

const HOST = 'https://1x1-api.marco-moebus.workers.dev';
const json = (body) => (route) => route.fulfill({ contentType: 'application/json',
  headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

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

// ── 1. Challenge-Ergebnis: Spalten passen zu den Überschriften ─────────────────

test('1: Challenge-Ergebnis hat so viele Spalten wie Überschriften, Punkte stehen unter „Punkte“', async ({ page }) => {
  await page.evaluate(() => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'G', nickname: 'Henry', token: 't', pendingUploads: [] };
    mpShowChallengeResult({ result: 'won', myScore: 120, myCorrect: 12, theirScore: 90, theirCorrect: 9, theirNickname: 'Lina' });
  });
  const kopf = await page.locator('#screen-mp-leaderboard thead th').allTextContents();
  const zeilen = page.locator('#mp-leaderboard-body tr');
  await expect(zeilen).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    expect(await zeilen.nth(i).locator('td').count()).toBe(kopf.length);
  }
  const spalte = (name) => kopf.findIndex(k => k.trim() === name);
  const zelle = (zeile, name) => zeilen.nth(zeile).locator('td').nth(spalte(name)).textContent();
  expect((await zelle(0, 'Name')).trim()).toContain('Henry');
  expect((await zelle(0, 'Punkte')).trim()).toBe('120');
  expect((await zelle(0, 'Aufgaben')).trim()).toBe('12');
  expect((await zelle(1, 'Punkte')).trim()).toBe('90');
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

// ── 3. Challenge-Einladung: „× ÷“ wird angezeigt ───────────────────────────────

test('3: Einladung zu einer gemischten Challenge zeigt „× ÷“', async ({ page }) => {
  await page.route(`${HOST}/api/challenges/pending`, json({ challenges: [
    { id: 'c1', challenger_nickname: 'Lina', challenger_score: 90, seed: 1, seed_date: '2026-12-01',
      reihen_config: { alleReihen: true, rechenart: 'gemischt' } },
  ] }));
  await page.route(`${HOST}/api/challenges/outgoing`, json({ challenges: [] }));
  await page.evaluate(() => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'G', nickname: 'Henry', token: 't', pendingUploads: [] };
    showScreen('mp-challenge-inbox'); mpShowChallengeInbox();
  });
  await expect(page.locator('#challenge-inbox-list')).toContainText('Lina');
  await expect(page.locator('#challenge-inbox-list')).toContainText('× ÷');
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

test('4: Abbrechen bei einer angenommenen Challenge hinterlässt keinen Challenge-Zustand', async ({ page }) => {
  // Eingehende Herausforderung mit eigenen Einstellungen (÷) und festem Seed, angenommen über den Knopf im Posteingang.
  await page.route(`${HOST}/api/challenges/pending`, json({ challenges: [
    { id: 'c1', challenger_nickname: 'Lina', challenger_score: 90, seed: 4242, seed_date: '2026-12-01',
      reihen_config: { alleReihen: true, reihen: [], rechenart: 'div' } },
  ] }));
  await page.route(`${HOST}/api/challenges/outgoing`, json({ challenges: [] }));
  await page.evaluate(() => {
    state.settings.inputMode = 'both';
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'G', nickname: 'Henry', token: 't', pendingUploads: [] };
    saveState();
    showScreen('mp-challenge-inbox'); mpShowChallengeInbox();
  });
  await page.locator('#challenge-inbox-list button', { hasText: 'Annehmen' }).click();
  await expect(page.locator('#input-type-modal')).toHaveClass(/active/);
  // Vorbedingung: die Challenge ist wirklich angenommen
  expect(await page.evaluate(() => ({ challenge: state.mp._activeChallengeId, config: _challengeConfig && _challengeConfig.rechenart })))
    .toEqual({ challenge: 'c1', config: 'div' });
  await page.click('#input-type-modal button:has-text("Abbrechen")');
  const rest = await page.evaluate(() => ({
    challenge: state.mp._activeChallengeId || null,
    gespeichert: JSON.parse(localStorage.getItem('henry_einmaleins')).mp._activeChallengeId || null,
    config: _challengeConfig,
    // Nach resetRNG ist _rng wieder die Math.random-Funktion, nicht der feste Generator.
    zufallFrei: String(_rng).includes('Math.random'),
  }));
  expect(rest).toEqual({ challenge: null, gespeichert: null, config: null, zufallFrei: true });
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  await expect(page.locator('#blitz-modal')).not.toHaveClass(/active/);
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
