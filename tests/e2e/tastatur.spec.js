// Der Space Invader hört auf die Tastatur. Außerhalb des Spiels darf er keine Taste schlucken.
const { test, expect } = require('./fixtures');

test('In Textfeldern gehen auch P, Leertaste und Pfeiltasten', async ({ page }) => {
  await page.goto('/1x1-trainer/index.html');
  const name = page.locator('#name-input');
  await expect(name).toBeVisible();
  await name.focus();
  await page.keyboard.type('Pia pp');
  await expect(name).toHaveValue('Pia pp');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('x');
  await expect(name).toHaveValue('Pia pxp');
});

// Das Spiel liest die Tasten einmal je Bild. Auf einem langsamen Rechner fiel ein kurzer Druck zwischen zwei Bilder,
// darum bleibt die Taste unten, bis das Spiel reagiert.
async function druecke(page, taste, soll) {
  await page.keyboard.down(taste);
  await expect.poll(() => page.evaluate(() => invState)).toBe(soll);
  await page.keyboard.up(taste);
}

test('Im Space Invader steuern die Tasten weiter das Spiel, der Name für die Bestenliste nimmt jeden Buchstaben', async ({ page }) => {
  await page.goto('/1x1-trainer/index.html');
  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById('space-invader').classList.add('active');
  });
  await druecke(page, 'Space', 'playing');
  await druecke(page, 'p', 'paused');
  await page.evaluate(() => { document.getElementById('pauseOv').classList.remove('show'); lives = 0; showGoOverlay(); });
  const name = page.locator('#goName');
  await expect(name).toBeVisible();
  await name.fill('');
  await name.focus();
  await page.keyboard.type('Pia P');
  await expect(name).toHaveValue('Pia P');
  // Danach gehören die Tasten wieder dem Spiel
  await page.evaluate(() => { hideAll(); invState = 'menu'; });
  await druecke(page, 'Space', 'playing');
});
