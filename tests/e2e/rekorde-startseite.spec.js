// Rekorde und Trophäen auf der Startseite (Marco, 14.12.2026): sie lagen nur noch auf der
// Einmaleins-Seite, die Kinder in Klasse 1 und 2 gar nicht sehen. Die Rekorde-Seite zeigt jetzt
// auch die Rekorde aus Plus, Minus und den Themen ab Klasse 5; „Zurück“ führt dorthin zurück,
// woher man kam.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

async function mitRekorden(page, klasse = 5) {
  await frischerStart(page, { klasse });
  await page.evaluate(() => {
    state.highScores.blitzListe = [{ score: 42, alleReihen: true, reihen: [], inputType: 'tap', rechenart: 'mult', datum: '14.12.2026' }];
    state.pm.plus.blitzRekord = 17;
    state.pm.plus.marathonRekord = 25;
    state.pm.minus.blitzRekord = 9;
    state.pm.minus.marathonRekord = 11;
    state.achievements = state.achievements.concat(['__test1', '__test2']).slice(0, 2);
    saveState();
    updateHomeUI();
  });
}

test('Startseite zeigt Rekorde und Trophäen, auch in Klasse 1', async ({ page }) => {
  await mitRekorden(page, 1);
  const home = page.locator('#screen-home');
  await expect(home.locator('#home-rekorde')).toBeVisible();
  await expect(home.locator('#home-trophaeen')).toBeVisible();
  await expect(home.locator('#home-rekorde-desc')).toHaveText('Blitz: 42 · Plus-Blitz: 17');
  await expect(home.locator('#home-trophaeen-desc')).toHaveText(/^2 \/ \d+$/);
});

test('ohne Rekorde: „Noch keine Runden gespielt“', async ({ page }) => {
  await frischerStart(page);
  await expect(page.locator('#home-rekorde-desc')).toHaveText('Noch keine Runden gespielt');
});

test('Rekorde von der Startseite: Seite zeigt alle Bereiche, „Zurück“ führt zur Startseite', async ({ page }) => {
  await mitRekorden(page);
  await page.click('#home-rekorde');
  await expect(page.locator('#screen-blitz-highscores')).toHaveClass(/active/);
  const weitere = page.locator('#bereich-rekorde-list');
  await expect(weitere).toContainText('Plus');
  await expect(weitere.locator('[data-bereich="plus"]')).toHaveText(/Blitz 17.*Marathon 25/);
  await expect(weitere.locator('[data-bereich="minus"]')).toHaveText(/Blitz 9/);
  await expect(weitere.locator('[data-bereich="quadrat"]')).toHaveCount(0);
  await page.click('#screen-blitz-highscores .zurueck-oben');
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
});

test('Trophäen von der Startseite: „Zurück“ führt zur Startseite', async ({ page }) => {
  await mitRekorden(page);
  await page.click('#home-trophaeen');
  await expect(page.locator('#screen-trophies')).toHaveClass(/active/);
  await page.click('#screen-trophies .zurueck-oben');
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
});

test('von der Einmaleins-Seite führt „Zurück“ weiter zur Einmaleins-Seite', async ({ page }) => {
  await mitRekorden(page);
  await page.click('#kachel-einmaleins');
  await page.click('#screen-einmaleins .fortschritt-zeile:has-text("Rekorde")');
  await page.click('#screen-blitz-highscores .zurueck-oben');
  await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
});

test('„Rekorde zurücksetzen“ löscht auch die Rekorde aus Plus und Minus', async ({ page }) => {
  await mitRekorden(page);
  // Wie das Kind: Zahnrad, Knopf in den Einstellungen, Rückfrage bestätigen.
  const fragen = [];
  page.on('dialog', d => { fragen.push(d.message()); d.accept(); });
  await page.locator('#screen-home .home-zahnrad').click();
  await page.locator('#screen-settings button', { hasText: 'Rekorde zurücksetzen' }).click();
  expect(fragen).toEqual(['Rekorde wirklich zurücksetzen?']);
  const gespeichert = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')));
  expect([gespeichert.pm.plus.blitzRekord, gespeichert.pm.plus.marathonRekord, gespeichert.pm.minus.blitzRekord,
    gespeichert.pm.minus.marathonRekord, gespeichert.highScores.blitzListe])
    .toEqual([0, 0, 0, 0, []]);
  await page.locator('#screen-settings .seiten-kopf .zurueck-oben').click();
  await expect(page.locator('#home-rekorde-desc')).toHaveText('Noch keine Runden gespielt');
});
