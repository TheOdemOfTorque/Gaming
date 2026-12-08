const { test, expect } = require('@playwright/test');

// Wechselfrage im neuen Schuljahr (#37, Spec Abschnitt 5.4). Datum per page.clock.

async function standMitKlasse(page, klasse, schuljahr, extra = {}) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ klasse, schuljahr, extra }) => {
    const s = defaultState(); s.name = 'Mia';
    s.profil = Object.assign({ klasse, schuljahr, gefragtSchuljahr: schuljahr, abgelehnt: 0, abgelehntAm: null, zusatz: [] }, extra);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { klasse, schuljahr, extra });
}

test.describe('Schuljahreswechsel', () => {
  test('im Mai angemeldet, im August: Frage nach Klasse 2', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-08-02T10:00:00'));
    await standMitKlasse(page, 1, 2026);
    await page.reload();
    await expect(page.locator('#screen-schuljahr')).toBeVisible();
    await expect(page.locator('#schuljahr-text')).toContainText('Soll ich dir die Aufgaben für die 2. Klasse freischalten?');
  });

  test('„Ja, klar!“: Klasse 2, Einmaleins sichtbar', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-08-02T10:00:00'));
    await standMitKlasse(page, 1, 2026);
    await page.reload();
    await page.locator('#schuljahr-ja').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 2');
    await expect(page.locator('#kachel-einmaleins')).toBeVisible();
    await page.reload();
    await expect(page.locator('#screen-schuljahr')).toBeHidden();
  });

  test('„Noch nicht“: Klasse bleibt, am selben Tag keine neue Frage', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-08-02T10:00:00'));
    await standMitKlasse(page, 1, 2026);
    await page.reload();
    await page.locator('#schuljahr-nein').click();
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 1');
    await expect(page.locator('#kachel-einmaleins')).toBeHidden();
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#screen-schuljahr')).toBeHidden();
  });

  test('Klasse 4: Frage nach „5 und älter“', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-08-10T10:00:00'));
    await standMitKlasse(page, 4, 2026);
    await page.reload();
    await expect(page.locator('#schuljahr-text')).toContainText('Soll ich dir alle Aufgaben freischalten?');
    await page.locator('#schuljahr-ja').click();
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 5+');
  });

  test('vor dem 1. August keine Frage', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-07-31T10:00:00'));
    await standMitKlasse(page, 1, 2026);
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#screen-schuljahr')).toBeHidden();
  });

  test('Debug-Parameter heute stellt das Datum für den Testserver', async ({ page }) => {
    await standMitKlasse(page, 2, 2026);
    await page.goto('/1x1-trainer/?heute=2027-08-03');
    await expect(page.locator('#screen-schuljahr')).toBeVisible();
    await expect(page.locator('#schuljahr-text')).toContainText('3. Klasse');
  });
});
