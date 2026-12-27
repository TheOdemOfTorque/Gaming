const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

// Texte, die das Kind wirklich sieht. Die Unit-Tests in tests/unit/app-name.test.js und
// ui-texte.test.js prüfen nur den Quelltext; hier zählt der angezeigte Text.

test('Fußzeile der Startseite nennt Rechenheld und folgt dem Schalter „Großes 1×1“', async ({ page }) => {
  await frischerStart(page, { klasse: 5 });
  const fuss = page.locator('#screen-home #footer-note');
  await fuss.scrollIntoViewIfNeeded();
  await expect(fuss).toBeVisible();
  await expect(fuss).toHaveText('Rechenheld · Kleines 1×1');

  await page.locator('#screen-home .home-zahnrad').click();
  await page.locator('#grosses1x1-toggle label.toggle').click();
  await expect(page.locator('#toggle-grosses1x1')).toBeChecked();
  await page.locator('#screen-settings .seiten-kopf .zurueck-oben').click();
  await fuss.scrollIntoViewIfNeeded();
  await expect(fuss).toBeVisible();
  await expect(fuss).toHaveText('Rechenheld · Großes 1×1 aktiv');
});
