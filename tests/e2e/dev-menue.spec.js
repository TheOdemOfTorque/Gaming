// Dev-Menü: Wer die Spiele-Seite offen hat, sieht die Wirkung sofort.
const { test, expect } = require('./fixtures');

test('Dev-Knöpfe zeichnen die Spiele-Seite neu', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('henry_einmaleins')) return;
    localStorage.setItem('henry_einmaleins', JSON.stringify({ name: 'Mia', profil: { klasse: 5, schuljahr: 2026 }, streak: 0, stars: 0, gameSecondsLeft: 0, changelogSeenVersion: '99.0' }));
  });
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => { document.querySelectorAll('.modal.active').forEach(m => m.classList.remove('active')); showScreen('spiele'); });
  const invader = page.locator('#spiele-karten .spielen-btn').first();
  const sterne = page.locator('#spiele-sterne');
  const druecke = fn => page.locator(`#dev-panel-modal [onclick="${fn}"]`).evaluate(b => b.click());
  await expect(invader).toBeDisabled();
  await druecke('devSetStreak(3)');
  await expect(invader).toBeEnabled();
  await expect(sterne).toHaveText('1');
  await druecke('devAddStar()');
  await expect(sterne).toHaveText('2');
  const zeit = await page.locator('#spiele-sternzeit').textContent();
  await druecke('devAddPlaytime()');
  await expect(page.locator('#spiele-sternzeit')).not.toHaveText(zeit);
  await druecke('devResetStreak()');
  await expect(invader).toBeDisabled();
  await expect(sterne).toHaveText('0');
});
