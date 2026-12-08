const { test, expect } = require('@playwright/test');
const { profilFuer, frischerStart } = require('./helfer/start');

// Eigene Spiele-Seite für Space Invader und Lumo, Knobeln als Kachel (#37, Spec 5.2 und 5.6).

async function stand(page, over) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ over, profil }) => {
    const s = Object.assign(defaultState(), { name: 'Kim', changelogSeenVersion: '9.9', profil }, over);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { over, profil: profilFuer(3) });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}

test('Startseite hat keine Spieleleiste mehr', async ({ page }) => {
  await stand(page, {});
  await expect(page.locator('#games-bar')).toHaveCount(0);
  await expect(page.locator('#screen-home .game-card[data-game="invader"]')).toHaveCount(0);
});

test('Kachel Spiele öffnet die Seite mit Invader und Lumo', async ({ page }) => {
  await stand(page, { streak: 5, stars: 2 });
  await expect(page.locator('#kachel-spiele')).toContainText('20 min');
  await page.locator('#kachel-spiele').click();
  await expect(page.locator('#screen-spiele')).toBeVisible();
  await expect(page.locator('#screen-spiele .game-card[data-game="invader"]')).toBeVisible();
  await expect(page.locator('#screen-spiele .game-card[data-game="jnr"]')).toBeVisible();
  await expect(page.locator('#screen-spiele .game-card[data-game="knobel"]')).toHaveCount(0);
  await expect(page.locator('#spiele-sternzeit')).toContainText('20 min');
  await page.locator('#screen-spiele .zurueck-btn').click();
  await expect(page.locator('#screen-home')).toBeVisible();
});

test('Sperrgrund bei weniger als 3 Tagen Serie, auch auf der Kachel', async ({ page }) => {
  await stand(page, { streak: 1, stars: 1 });
  await expect(page.locator('#kachel-spiele')).toContainText('🔒');
  await page.locator('#kachel-spiele').click();
  await expect(page.locator('#screen-spiele .game-card[data-game="invader"] .game-card-sub')).toHaveText('🔒 ab 3 Tagen Streak (1)');
  await expect(page.locator('#screen-spiele .game-card[data-game="invader"] button')).toBeDisabled();
});

test('Knobeln-Kachel: gesperrt ohne Training, sonst öffnet sie die Knobelwerkstatt', async ({ page }) => {
  await stand(page, { lastRoundDate: null });
  await expect(page.locator('#kachel-knobeln .game-card-sub')).toHaveText('🔒 Erst ein Training durchspielen');
  await stand(page, { lastRoundDate: new Date().toDateString() });
  await page.locator('#kachel-knobeln button').click();
  await expect(page.locator('#game-overlay')).toHaveClass(/active/);
});

test('Knobelwerkstatt bekommt die Inhalte der Klasse', async ({ page }) => {
  await stand(page, { lastRoundDate: new Date().toDateString(), profil: profilFuer(1) });
  await page.locator('#kachel-knobeln button').click();
  const frame = page.frameLocator('#game-frame');
  await expect(frame.locator('.mode[data-modus="plus"] .lvl')).toHaveCount(2);
  await expect(frame.locator('.mode[data-modus="mauer"]')).toBeHidden();
  await expect(frame.locator('.mode[data-modus="kaefige"]')).toBeHidden();
});

test('Zurück aus dem Hintergrund: kein Skriptfehler, Kacheln werden neu berechnet', async ({ page }) => {
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await frischerStart(page);
  await page.evaluate(() => {
    document.getElementById('kachel-spiele-sub').textContent = 'alt';
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(fehler).toEqual([]);
  await expect(page.locator('#kachel-spiele-sub')).not.toHaveText('alt');
});
