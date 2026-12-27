const { test, expect } = require('./fixtures');
const { frischerStart, zuModus } = require('./helfer/start');

// Marathon auch für Plus und Minus, mit eigenem Speicherplatz je Bereich (Marco, 10.12.2026).

async function warteAufFrage(page) {
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered && !game.pausiert))).toBe(true);
}
async function antworte(page, richtig) {
  await warteAufFrage(page);
  const idx = await page.evaluate((r) => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex((c) => c !== game.q.ans)), richtig);
  await page.locator('#choice-' + idx).click();
}
async function pmMarathonStarten(page, bereich) {
  await page.locator('#kachel-' + bereich).click();
  await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', bereich);
  await page.locator('#screen-pm .mode-card.pm-marathon').click();
  await expect(page.locator('#pm-modal')).toBeVisible();
  await page.locator('#pm-start').click();
  await warteAufFrage(page);
}
async function pauseUndSpaeter(page) {
  await page.locator('#pause-btn').click();
  await page.locator('#spaeter-btn').click();
}
const lies = (page, k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), k);

test.beforeEach(async ({ page }) => {
  await frischerStart(page, { klasse: 2 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
});

test('Plus-Seite: Marathon-Kachel, Dialog und Spiel mit 3 Leben und Pause', async ({ page }) => {
  await page.locator('#kachel-plus').click();
  await expect(page.locator('#screen-pm .mode-card.pm-marathon')).toContainText('Marathon');
  await page.locator('#screen-pm .mode-card.pm-marathon').click();
  await expect(page.locator('#pm-modal-titel')).toHaveText('🏃 Plus-Marathon: welche Aufgaben?');
  await expect(page.locator('#pm-start')).toHaveText('🏃 Marathon starten');
  await expect(page.locator('#pm-verdecken-wrap')).toBeHidden();
  // Die im Dialog gewählten Aufgabentypen, so wie das Kind sie sieht.
  const gewaehlt = await page.locator('#pm-modal .paket-btn[aria-pressed="true"]').evaluateAll(bs => bs.map(b => b.dataset.paket));
  expect(gewaehlt.length).toBeGreaterThan(0);
  await page.locator('#pm-start').click();
  await warteAufFrage(page);
  expect(await page.evaluate(() => ({ mode: game.mode, bereich: game.bereich, lives: game.lives }))).toEqual({ mode: 'turnier', bereich: 'plus', lives: 3 });
  await expect(page.locator('#spiel-kopf')).toHaveText('+ Plus · Marathon');
  await expect(page.locator('#pause-btn')).toBeVisible();
  await expect(page.locator('#game-lives-wrap')).toBeVisible();
  // Das Spiel nimmt genau die gewählten Typen, die Aufgabe stammt aus einem davon.
  const { pakete, paket } = await page.evaluate(() => ({ pakete: game.pakete, paket: game.q.paket }));
  expect([...pakete].sort()).toEqual([...gewaehlt].sort());
  expect(gewaehlt).toContain(paket);
});

test('Minus-Marathon bis zum letzten Leben: eigener Rekord, Einmaleins-Rekorde unberührt', async ({ page }) => {
  await pmMarathonStarten(page, 'minus');
  await antworte(page, true);
  await antworte(page, true);
  for (let i = 0; i < 3; i++) await antworte(page, false);
  await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#results-subtitle')).toContainText('Minus-Marathon');
  await expect(page.locator('#results-subtitle')).toContainText('2 Fragen geschafft');
  const s = await lies(page, 'henry_einmaleins');
  expect(s.pm.minus.marathonRekord).toBe(2);
  expect(s.highScores.turnier).toBe(0);
  expect(s.highScores.marathonListe || []).toEqual([]);
  expect(await lies(page, 'henry_marathon_minus')).toBeNull();
  // Zurück führt auf die Minus-Seite, dort steht der Rekord
  await page.locator('#screen-results .zurueck-oben').click();
  await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', 'minus');
  await expect(page.locator('#pm-marathon-rekord')).toHaveText('🏆 Rekord: 2');
});

test('„Später“: Plus-Marathon wartet auf der Plus-Seite und läuft dort weiter', async ({ page }) => {
  await pmMarathonStarten(page, 'plus');
  await antworte(page, true);
  await warteAufFrage(page);
  const display = await page.evaluate(() => game.q.display);
  await pauseUndSpaeter(page);
  await expect(page.locator('#screen-pm')).toHaveClass(/active/);
  const karte = page.locator('#screen-pm #marathon-wartet');
  await expect(karte).toBeVisible();
  await expect(karte).toContainText('Frage 2');
  expect((await lies(page, 'henry_marathon_plus')).bereich).toBe('plus');
  expect(await lies(page, 'henry_marathon')).toBeNull();
  await karte.locator('#marathon-weiter-btn').click();
  await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
  await expect(page.locator('#question-text')).toHaveText(display);
  expect(await page.evaluate(() => ({ bereich: game.bereich, correct: game.correct }))).toEqual({ bereich: 'plus', correct: 1 });
});

test('Die Minus-Seite zeigt keinen wartenden Plus-Marathon', async ({ page }) => {
  await pmMarathonStarten(page, 'plus');
  await pauseUndSpaeter(page);
  await page.locator('#screen-pm .zurueck-btn').click();
  await page.locator('#kachel-minus').click();
  await expect(page.locator('#marathon-wartet')).toBeHidden();
});

test('Plus-Dialog mit wartendem Lauf: Hinweis und „Weiterspielen“', async ({ page }) => {
  await pmMarathonStarten(page, 'plus');
  await antworte(page, true);
  await pauseUndSpaeter(page);
  await page.locator('#screen-pm .mode-card.pm-marathon').click();
  const box = page.locator('#pm-wartet');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Frage 2');
  await page.locator('#pm-weiter-btn').click();
  await expect(page.locator('#pm-modal')).not.toHaveClass(/active/);
  expect(await page.evaluate(() => ({ bereich: game.bereich, correct: game.correct, pausiert: game.pausiert }))).toEqual({ bereich: 'plus', correct: 1, pausiert: false });
});

test('Plus-Training und -Blitz zeigen keinen Marathon-Hinweis', async ({ page }) => {
  await pmMarathonStarten(page, 'plus');
  await pauseUndSpaeter(page);
  const abbrechen = page.locator('#pm-modal button', { hasText: 'Abbrechen' });
  for (const karte of ['pm-training', 'pm-blitz']) {
    await page.locator(`#screen-pm .mode-card.${karte}`).click();
    await expect(page.locator('#pm-modal')).toHaveClass(/active/);
    await expect(page.locator('#pm-wartet')).toBeHidden();
    await abbrechen.click();
    await expect(page.locator('#pm-modal')).not.toHaveClass(/active/);
  }
  // Gegenprobe: der Marathon-Dialog zeigt den wartenden Lauf.
  await page.locator('#screen-pm .mode-card.pm-marathon').click();
  await expect(page.locator('#pm-wartet')).toBeVisible();
});

test('Eigene Speicherplätze: ein Plus-Marathon lässt den wartenden Einmaleins-Marathon stehen', async ({ page }) => {
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await warteAufFrage(page);
  await antworte(page, true);
  await pauseUndSpaeter(page);
  await page.locator('#screen-einmaleins .zurueck-btn').click();
  await pmMarathonStarten(page, 'plus');
  await page.locator('#runde-beenden-btn').click();
  const em = await lies(page, 'henry_marathon');
  expect(em).not.toBeNull();
  expect(em.correct).toBe(1);
  expect(await lies(page, 'henry_marathon_plus')).toBeNull();
});

test('App-Start: der zuletzt pausierte Marathon öffnet sich, auch wenn es mehrere gibt', async ({ page }) => {
  // Zwei pausierte Marathons (ohne „Später“): Einmaleins älter, Minus neuer
  await page.evaluate(() => {
    const basis = { mode: 'turnier', active: true, inputType: 'tap', lives: 2, answered: false,
      score: 10, correct: 1, wrong: 1, combo: 0, maxCombo: 1, xpEarned: 5, qCount: 2 };
    const em = marathonSicherung(Object.assign({}, basis, { bereich: 'einmaleins', rechenart: 'mult',
      q: { a: 3, b: 4, ans: 12, display: '3 × 4 = ?', choices: [12, 7, 14, 16] } }), 1000);
    const mi = marathonSicherung(Object.assign({}, basis, { bereich: 'minus', rechenart: 'minus', pakete: ['P1'],
      q: { a: 5, b: 2, ans: 3, op: '-', paket: 'P1', key: '5-2', display: '5 − 2 = ?', choices: [3, 2, 4, 7] } }), 2000);
    localStorage.setItem(marathonSchluessel('einmaleins'), JSON.stringify(em));
    localStorage.setItem(marathonSchluessel('minus'), JSON.stringify(mi));
  });
  await page.reload();
  await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
  expect(await page.evaluate(() => ({ bereich: game.bereich, display: game.q.display }))).toEqual({ bereich: 'minus', display: '5 − 2 = ?' });
  await expect(page.locator('#spiel-kopf')).toHaveText('− Minus · Marathon');
});

test('Startseite: die Karte zeigt den zuletzt pausierten Marathon und setzt ihn fort', async ({ page }) => {
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await antworte(page, true);
  await pauseUndSpaeter(page);
  await page.locator('#screen-einmaleins .zurueck-btn').click();
  await pmMarathonStarten(page, 'minus');
  await pauseUndSpaeter(page);
  await page.locator('#screen-pm .zurueck-btn').click();
  const karte = page.locator('#screen-home #marathon-wartet');
  await expect(karte).toBeVisible();
  await expect(karte).toContainText('Minus');
  await karte.locator('#marathon-weiter-btn').click();
  expect(await page.evaluate(() => game.bereich)).toBe('minus');
});

// Review-Befunde 10.12.2026
test('Gleichstand mit dem Rekord ist kein „Neuer Rekord“', async ({ page }) => {
  await page.evaluate(() => { state.pm.plus.marathonRekord = 1; saveState(); });
  await pmMarathonStarten(page, 'plus');
  await antworte(page, true);
  for (let i = 0; i < 3; i++) await antworte(page, false);
  await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#results-title')).not.toContainText('Rekord');
});

test('App-Start: ein Marathon mit verlorenem letztem Leben wird nachgeholt, auch wenn ein anderer neuer ist', async ({ page }) => {
  await page.evaluate(() => {
    const basis = { mode: 'turnier', active: true, inputType: 'tap', score: 10, correct: 4, wrong: 3, combo: 0,
      maxCombo: 2, xpEarned: 40, qCount: 7 };
    const plus = marathonSicherung(Object.assign({}, basis, { bereich: 'plus', rechenart: 'plus', pakete: ['P1'],
      lives: 0, answered: true, q: null }), 1000);
    const em = marathonSicherung(Object.assign({}, basis, { bereich: 'einmaleins', rechenart: 'mult', lives: 2, answered: false,
      q: { a: 3, b: 4, ans: 12, display: '3 × 4 = ?', choices: [12, 7, 14, 16] } }), 2000);
    localStorage.setItem(marathonSchluessel('plus'), JSON.stringify(plus));
    localStorage.setItem(marathonSchluessel('einmaleins'), JSON.stringify(em));
  });
  await page.reload();
  await expect(page.locator('#screen-results')).toBeVisible();
  await expect(page.locator('#results-subtitle')).toContainText('Plus-Marathon');
  expect(await lies(page, 'henry_marathon_plus')).toBeNull();
  expect(await lies(page, 'henry_marathon')).not.toBeNull();
});

test('„Später“: die Aufgaben-Statistik des Marathons bleibt gespeichert', async ({ page }) => {
  await pmMarathonStarten(page, 'plus');
  await antworte(page, false);
  await warteAufFrage(page);
  await pauseUndSpaeter(page);
  const s = await lies(page, 'henry_einmaleins');
  const eintraege = Object.values(s.pm.plus.stats);
  expect(eintraege.some((e) => e.wrong === 1)).toBe(true);
});

test('Gesicherter Marathon mit unbekanntem Aufgabentyp läuft mit den bekannten weiter', async ({ page }) => {
  await page.evaluate(() => {
    const s = marathonSicherung({ mode: 'turnier', active: true, inputType: 'tap', score: 0, correct: 1, wrong: 0, combo: 1,
      maxCombo: 1, xpEarned: 5, qCount: 1, lives: 3, answered: true, q: null,
      bereich: 'plus', rechenart: 'plus', pakete: ['P1', 'P99'] }, 1000);
    s.spaeter = true;
    localStorage.setItem(marathonSchluessel('plus'), JSON.stringify(s));
  });
  await page.reload();
  await page.locator('#screen-home #marathon-weiter-btn').click();
  await warteAufFrage(page);
  expect(await page.evaluate(() => ({ pakete: game.pakete, paket: game.q.paket }))).toEqual({ pakete: ['P1'], paket: 'P1' });
});
