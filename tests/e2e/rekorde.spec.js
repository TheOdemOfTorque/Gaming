/**
 * Rekorde-Seite (Marcos Wunsch, 01.12.2026): statt „Blitz-Rekorde“ eine Seite „Rekorde“ mit
 * zwei Listen untereinander, Blitz und Marathon, je die besten 5 Runden.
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
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
});

const KACHEL = '#screen-einmaleins .mode-card:has-text("Rekorde")';
const BLITZ_LISTE = '#blitz-highscores-list';
const MARATHON_LISTE = '#marathon-highscores-list';

// Vorbedingung für die Listen-Tests: ein beendeter Marathon mit `richtig` Fragen (Spielende direkt
// über endGame). Den echten Weg bis zum letzten Leben prüft der Test „Ein Marathon bis Game Over …“.
async function marathonMit(page, richtig) {
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  await page.evaluate((n) => { game.correct = n; game.lives = 0; endGame('no-lives'); }, richtig);
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await page.click('#screen-results .zurueck-oben');
}

test('Startseite: Kachel heißt „Rekorde“ und öffnet eine Seite mit Blitz oben und Marathon darunter', async ({ page }) => {
  await expect(page.locator('#screen-home')).not.toContainText('Blitz-Rekorde');
  await zuEinmaleins(page);
  await page.click(KACHEL);
  const root = page.locator('#screen-blitz-highscores');
  await expect(root).toHaveClass(/active/);
  await expect(root.locator('h1')).toHaveText(/Rekorde/);
  await expect(root.locator('h1')).not.toHaveText(/Blitz/);
  const blitz = await root.locator('h2', { hasText: 'Blitz' }).boundingBox();
  const marathon = await root.locator('h2', { hasText: 'Marathon' }).boundingBox();
  expect(blitz.y).toBeLessThan(marathon.y);
  const bListe = await page.locator(BLITZ_LISTE).boundingBox();
  const mListe = await page.locator(MARATHON_LISTE).boundingBox();
  expect(bListe.y).toBeLessThan(marathon.y);
  expect(mListe.y).toBeGreaterThan(marathon.y);
});

test('Leere Listen: je ein eigener Hinweis', async ({ page }) => {
  await zuEinmaleins(page);
  await page.click(KACHEL);
  await expect(page.locator(BLITZ_LISTE)).toContainText('Noch keine Blitz-Runde gespielt');
  await expect(page.locator(MARATHON_LISTE)).toContainText('Noch keine Marathon-Runde gespielt');
  await expect(page.locator(KACHEL)).toBeHidden(); // Einmaleins-Seite verlassen
});

test('Ein Marathon bis Game Over landet in der Marathon-Liste, nicht in der Blitz-Liste', async ({ page }) => {
  // Echter Weg: drei richtige Antworten, dann geht das letzte Leben mit einer falschen verloren.
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  for (let i = 0; i < 3; i++) {
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
    await page.click('#choice-' + await page.evaluate(() => game.q.choices.indexOf(game.q.ans)));
  }
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  await page.evaluate(() => { game.lives = 1; renderLives(); });
  await page.click('#choice-' + await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans)));
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await page.click('#screen-results .zurueck-oben');
  await zuEinmaleins(page);
  await page.click(KACHEL);
  await expect(page.locator(MARATHON_LISTE)).toContainText('3 Fragen geschafft');
  await expect(page.locator(BLITZ_LISTE)).toContainText('Noch keine Blitz-Runde gespielt');
});

test('Marathon-Liste: höchstens 5 Einträge, bester zuerst', async ({ page }) => {
  for (const n of [4, 9, 2, 7, 5, 8]) await marathonMit(page, n);
  await zuEinmaleins(page);
  await page.click(KACHEL);
  const eintraege = page.locator(`${MARATHON_LISTE} > div`);
  await expect(eintraege).toHaveCount(5);
  // Die besten fünf in absteigender Folge; die 2 fällt heraus.
  await expect(eintraege).toContainText(['9 Fragen', '8 Fragen', '7 Fragen', '5 Fragen', '4 Fragen']);
  await expect(page.locator(MARATHON_LISTE)).not.toContainText('2 Fragen');
});

test('„Runde beenden“ im Marathon trägt nichts ein', async ({ page }) => {
  await zuModus(page, 'turnier');
  await page.click('#turnier-modal button:has-text("Los geht")');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
  await page.evaluate(() => { game.correct = 6; });
  await page.click('#runde-beenden-btn');
  await zuEinmaleins(page);
  await page.click(KACHEL);
  await expect(page.locator(MARATHON_LISTE)).toContainText('Noch keine Marathon-Runde gespielt');
});

test('Alter Spielstand: der bisherige Marathon-Rekord erscheint als Eintrag „früher“', async ({ page }) => {
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('henry_einmaleins'));
    s._version = 13; s.highScores.turnier = 17; delete s.highScores.marathonListe;
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  });
  await page.reload();
  await zuEinmaleins(page);
  await page.click(KACHEL);
  await expect(page.locator(MARATHON_LISTE)).toContainText('17 Fragen geschafft');
  await expect(page.locator(MARATHON_LISTE)).toContainText('früher');
});

test('Kachel auf der Startseite zeigt beide Bestwerte', async ({ page }) => {
  await page.evaluate(() => {
    state.highScores.blitzListe = [{ score: 12, reihen: [], alleReihen: true, inputType: 'tap', rechenart: 'mult', datum: '01.12.2026' }];
    saveState(); updateHomeUI();
  });
  await zuEinmaleins(page);
  await expect(page.locator(KACHEL)).toContainText('Blitz: 12');
  await marathonMit(page, 17);
  await expect(page.locator(KACHEL)).toContainText('Marathon: 17');
});

test('„Rekorde zurücksetzen“ leert beide Listen', async ({ page }) => {
  await page.evaluate(() => {
    state.highScores.blitzListe = [{ score: 12, reihen: [], alleReihen: true, inputType: 'tap', rechenart: 'mult', datum: '01.12.2026' }];
    saveState();
  });
  await marathonMit(page, 5);
  // Vorher stehen beide Einträge in den Listen; sonst bewiese die leere Liste danach nichts.
  await page.click(KACHEL);
  await expect(page.locator(BLITZ_LISTE)).toContainText('12');
  await expect(page.locator(MARATHON_LISTE)).toContainText('5 Fragen');
  await page.click('#screen-blitz-highscores .zurueck-oben');
  await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
  // Wie das Kind: zur Startseite, Zahnrad, Knopf in den Einstellungen, Rückfrage bestätigen.
  const fragen = [];
  page.on('dialog', d => { fragen.push(d.message()); d.accept(); });
  await page.click('#screen-einmaleins .zurueck-oben');
  await page.locator('#screen-home .home-zahnrad').click();
  await page.locator('#screen-settings button', { hasText: 'Rekorde zurücksetzen' }).click();
  expect(fragen).toEqual(['Rekorde wirklich zurücksetzen?']);
  await page.locator('#screen-settings .seiten-kopf .zurueck-oben').click();
  await zuEinmaleins(page);
  await page.click(KACHEL);
  await expect(page.locator(MARATHON_LISTE)).toContainText('Noch keine Marathon-Runde gespielt');
  await expect(page.locator(BLITZ_LISTE)).toContainText('Noch keine Blitz-Runde gespielt');
});
