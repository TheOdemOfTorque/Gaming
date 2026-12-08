/**
 * Reihen-Auswahl in Blitz und Training, einheitlich (Marcos Wunsch, 01.12.2026):
 * - Beim Öffnen ist „Alle Reihen“ gewählt (Training wie Blitz), nie gar nichts.
 * - Tippt man bei „Alle Reihen“ eine Reihe an, ist nur diese gewählt (ein Klick statt zwei).
 * - Weitere Reihen lassen sich dazutippen; wird die letzte abgewählt, gilt wieder „Alle Reihen“.
 * - „Alle Reihen“ antippen wählt die einzelnen Reihen ab und bleibt dann gewählt.
 * Echte Klicks, keine direkten Funktionsaufrufe: genau das Klicken war bisher gesperrt.
 */
const { test, expect } = require('@playwright/test');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins, profilFuer } = require('./helfer/start');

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

const DIALOGE = {
  blitz: {
    karte: '.mode-card.blitz', alle: '#blitz-alle-btn', start: '#blitz-start-btn',
    reihe: (page, n) => page.locator('#blitz-reihe-grid .blitz-reihe-btn', { hasText: new RegExp(`^${n}er$`) }),
    gewaehlt: '#blitz-reihe-grid .blitz-reihe-btn.selected',
    abbrechen: '#blitz-modal .btn-secondary',
  },
  training: {
    karte: '.mode-card.training', alle: '#training-alle-btn', start: '#start-training-btn',
    reihe: (page, n) => page.locator(`#reihe-grid .training-reihe-btn[data-reihe="${n}"]`),
    gewaehlt: '#reihe-grid .training-reihe-btn.selected',
    abbrechen: '#training-modal .btn-secondary',
  },
};

for (const [name, d] of Object.entries(DIALOGE)) {
  test.describe(`${name}: Reihen-Auswahl`, () => {
    test('Beim ersten Öffnen ist „Alle Reihen“ gewählt und Starten möglich', async ({ page }) => {
      await zuKarte(page, d.karte);
      await expect(page.locator(d.alle)).toHaveClass(/selected/);
      await expect(page.locator(d.gewaehlt)).toHaveCount(0);
      await expect(page.locator(d.start)).toBeEnabled();
    });

    test('Eine Reihe antippen: nur diese ist gewählt, „Alle Reihen“ ist aus (ein Klick)', async ({ page }) => {
      await zuKarte(page, d.karte);
      await d.reihe(page, 3).click();
      await expect(d.reihe(page, 3)).toHaveClass(/selected/);
      await expect(page.locator(d.gewaehlt)).toHaveCount(1);
      await expect(page.locator(d.alle)).not.toHaveClass(/selected/);
      await expect(page.locator(d.start)).toContainText('3er');
    });

    test('Danach weitere Reihen dazutippen', async ({ page }) => {
      await zuKarte(page, d.karte);
      await d.reihe(page, 3).click();
      await d.reihe(page, 5).click();
      await expect(page.locator(d.gewaehlt)).toHaveCount(2);
      await expect(page.locator(d.start)).toContainText('3er');
      await expect(page.locator(d.start)).toContainText('5er');
    });

    test('Letzte Reihe abwählen: wieder „Alle Reihen“, nie gar nichts', async ({ page }) => {
      await zuKarte(page, d.karte);
      await d.reihe(page, 3).click();
      await d.reihe(page, 3).click();
      await expect(page.locator(d.alle)).toHaveClass(/selected/);
      await expect(page.locator(d.gewaehlt)).toHaveCount(0);
      await expect(page.locator(d.start)).toBeEnabled();
    });

    test('„Alle Reihen“ antippen wählt die einzelnen Reihen ab und bleibt beim zweiten Tippen gewählt', async ({ page }) => {
      await zuKarte(page, d.karte);
      await d.reihe(page, 3).click();
      await d.reihe(page, 4).click();
      await page.click(d.alle);
      await expect(page.locator(d.alle)).toHaveClass(/selected/);
      await expect(page.locator(d.gewaehlt)).toHaveCount(0);
      await page.click(d.alle);
      await expect(page.locator(d.alle)).toHaveClass(/selected/);
      await expect(page.locator(d.start)).toBeEnabled();
    });

    test('Die Auswahl bleibt beim nächsten Öffnen erhalten', async ({ page }) => {
      await zuKarte(page, d.karte);
      await d.reihe(page, 6).click();
      await page.click(d.abbrechen);
      await zuKarte(page, d.karte);
      await expect(d.reihe(page, 6)).toHaveClass(/selected/);
      await expect(page.locator(d.alle)).not.toHaveClass(/selected/);
    });
  });
}

test('Training: ein alter Spielstand ohne jede Auswahl öffnet mit „Alle Reihen“', async ({ page }) => {
  await page.evaluate(() => { state.trainingConfig.reihen = []; state.trainingConfig.alleReihen = false; saveState(); });
  await page.reload();
  await zuKarte(page, DIALOGE.training.karte);
  await expect(page.locator('#training-alle-btn')).toHaveClass(/selected/);
  await expect(page.locator('#start-training-btn')).toBeEnabled();
});

test('Training: „Auswahl löschen“ führt zurück zu „Alle Reihen“', async ({ page }) => {
  await zuKarte(page, DIALOGE.training.karte);
  await DIALOGE.training.reihe(page, 3).click();
  await DIALOGE.training.reihe(page, 4).click();
  await page.click('#training-clear-btn');
  await expect(page.locator('#training-alle-btn')).toHaveClass(/selected/);
  await expect(page.locator(DIALOGE.training.gewaehlt)).toHaveCount(0);
});

test('Blitz: höchstens 4 Reihen, die fünfte verdrängt die älteste (wie bisher)', async ({ page }) => {
  await zuKarte(page, DIALOGE.blitz.karte);
  for (const n of [1, 2, 3, 4, 5]) await DIALOGE.blitz.reihe(page, n).click();
  await expect(page.locator(DIALOGE.blitz.gewaehlt)).toHaveCount(4);
  await expect(DIALOGE.blitz.reihe(page, 1)).not.toHaveClass(/selected/);
  await expect(DIALOGE.blitz.reihe(page, 5)).toHaveClass(/selected/);
});
