/**
 * „Gemeistert“ überall gleich (Option 1, 01.12.2026): jede Aufgabe einer Reihe 6× in Folge richtig.
 * Startseite, Training-Dialog, Reihen-Power und Trophäen-Text zeigen dieselbe Regel.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');

test.beforeEach(async ({ page }) => {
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
});

// Reihe 3: alle Aufgaben 6× in Folge richtig (Aufgaben-Regel erfüllt), aber nie eine fehlerfreie
// Einzelreihen-Runde gezählt (alte Runden-Regel nicht erfüllt). Reihe 4: 7 von 10 sicher.
// Reihe 5: nach der alten Runden-Regel gemeistert (6 perfekte Runden), Aufgaben aber nicht sicher.
// Reihe 6: wie Reihe 3. Neue Regel: 2 gemeistert (3, 6); alte Regel: 1 (nur 5).
async function profil(page) {
  await page.evaluate(() => {
    for (let f = 1; f <= 10; f++) {
      Object.assign(getQS(3, f), { correct: 6, wrong: 0, consecutiveCorrect: 6 });
      Object.assign(getQS(4, f), { correct: 6, wrong: 1, consecutiveCorrect: f <= 7 ? 6 : 2 });
      Object.assign(getQS(5, f), { correct: 3, wrong: 0, consecutiveCorrect: 3 });
      Object.assign(getQS(6, f), { correct: 6, wrong: 0, consecutiveCorrect: 6 });
    }
    Object.assign(state.reiheStats[3], { sessions: 4, totalQuestions: 60, totalCorrect: 60, consecutivePerfect: 0 });
    Object.assign(state.reiheStats[4], { sessions: 3, totalQuestions: 70, totalCorrect: 60, consecutivePerfect: 1 });
    Object.assign(state.reiheStats[5], { sessions: 6, totalQuestions: 30, totalCorrect: 30, consecutivePerfect: 6 });
    Object.assign(state.reiheStats[6], { sessions: 2, totalQuestions: 60, totalCorrect: 60, consecutivePerfect: 0 });
    saveState(); updateHomeUI();
  });
}

test('Startseite zählt nach der Aufgaben-Regel: 3er und 6er gemeistert, 5er nicht', async ({ page }) => {
  await profil(page);
  await expect(page.locator('#stats-home-desc')).toHaveText('2 von 10 Reihen gemeistert');
});

test('Reihen-Power zählt gleich und zeigt „N/M sicher“', async ({ page }) => {
  await profil(page);
  await page.evaluate(() => showScreen('stats'));
  await expect(page.locator('#stats-mastered-count')).toHaveText('2 / 10');
  const karte = (n) => page.locator('#stats-grid .stats-card').nth(n - 1);
  await expect(karte(3)).toHaveClass(/green/);
  await expect(karte(4)).toContainText('7/10 sicher');
  await expect(karte(5)).not.toHaveClass(/green/);
  await expect(page.locator('#screen-stats')).not.toContainText('Gem:');
});

test('Training-Dialog: „gemeistert ✅“ bzw. „N von M Aufgaben sicher“, keine Runden-Sterne mehr', async ({ page }) => {
  await profil(page);
  await zuModus(page, 'training');
  const kachel = (n) => page.locator(`#reihe-grid .training-reihe-btn[data-reihe="${n}"]`);
  await expect(kachel(3)).toContainText('gemeistert ✅');
  await expect(kachel(3)).toHaveClass(/mastered/);
  await expect(kachel(4)).toContainText('7 von 10 Aufgaben sicher');
  await expect(kachel(5)).toContainText(/\b0 von 10 Aufgaben sicher/);
  await expect(kachel(5)).not.toHaveClass(/mastered/);
  await expect(kachel(8)).toContainText('noch nicht geübt');
  await expect(page.locator('#reihe-grid')).not.toContainText('von 6 ⭐');
});

test('Reihen-Power erklärt die Regel, die Legende passt zu den Farben der Kacheln', async ({ page }) => {
  await page.evaluate(() => showScreen('stats'));
  const root = page.locator('#screen-stats');
  await expect(root).toContainText('Jede Aufgabe 6× in Folge richtig');
  await expect(root.locator('.stats-legend')).toContainText('Noch nicht geübt');
  await expect(root.locator('.stats-legend')).not.toContainText('🔴');
});

test('Trophäe „Ner-Reihe gemeistert“ beschreibt dieselbe Regel', async ({ page }) => {
  // Der Text auf der Trophäen-Seite, so wie das Kind ihn liest.
  await page.click('#home-trophaeen');
  await expect(page.locator('#screen-trophies')).toHaveClass(/active/);
  // Genau die 3er-Reihe; ein hasText '3er-Reihe' träfe auch die 13er-Reihe.
  const karte = page.locator('#trophies-grid .trophy-card')
    .filter({ has: page.locator('.trophy-name', { hasText: /^3er-Reihe gemeistert$/ }) });
  await expect(karte).toHaveCount(1);
  await expect(karte.locator('.trophy-desc')).toHaveText('Jede Aufgabe der 3er-Reihe 6× in Folge richtig');
});

test('Reihen-Power und Training-Dialog sind sich nach „Runde beenden“ einig: die Reihe ist geübt', async ({ page }) => {
  await page.evaluate(() => {
    state.settings.inputMode = 'tap';
    state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; state.trainingConfig.rechenart = 'mult';
    saveState();
  });
  await zuModus(page, 'training');
  await page.click('#start-training-btn');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.click('#choice-' + idx);
  await page.click('#runde-beenden-btn');
  // Training-Dialog: geübt
  await zuModus(page, 'training');
  // Eine Antwort macht noch keine Aufgabe sicher (6× in Folge nötig): geübt, 0 von 10.
  await expect(page.locator('#reihe-grid .training-reihe-btn[data-reihe="7"]')).toContainText(/\b0 von 10 Aufgaben sicher/);
  await page.click('#training-modal .btn-secondary');
  // Reihen-Power: ebenfalls geübt (orange, mit „N/M sicher“)
  await page.evaluate(() => showScreen('stats'));
  const karte = page.locator('#stats-grid .stats-card').nth(6);
  await expect(karte).toHaveClass(/orange/);
  await expect(karte).toContainText(/(^|\D)0\/10 sicher/);
  await expect(karte).not.toContainText('noch nicht geübt');
});
