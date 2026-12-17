const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { profilDerSeite, HEUTE, heuteEinsetzen } = require('./helfer/start');

// Spielkarten (Knobeln auf der Startseite, Space Invader und Lumo auf der Spiele-Seite):
// Untertitel müssen lesbar sein (mind. 12px, Deckkraft >= 0.65) und dürfen bei 320/375/390 px
// Breite und im Querformat nicht abgeschnitten werden. Die beiden Karten der Spiele-Seite
// bleiben gleich hoch. Ein Seed-State je Untertitel-Variante; mp.enabled bleibt false, sonst
// würde der Produktionsserver angerufen.

const ZUSTAENDE = {
  // invader/jnr: "🔒 ab 3 Tagen Streak (0)", knobel: "🔒 Erst ein Training durchspielen"
  'streak-und-runde-gesperrt': { streak: 0, stars: 0, gameSecondsLeft: 0, lastRoundDate: null },
  // invader/jnr: "🔒 keine Sterne übrig", knobel: "heute offen"
  'keine-sterne':              { streak: 5, stars: 0, gameSecondsLeft: 0, lastRoundDate: HEUTE },
  // invader/jnr: "⭐⭐ · 20 min", knobel: "🔒 Erst ein Training durchspielen"
  'zwei-sterne-keine-runde':   { streak: 5, stars: 2, gameSecondsLeft: 0, lastRoundDate: null },
  // invader/jnr: "⭐⭐⭐⭐⭐ ×7 · 72 min", knobel: "heute offen"
  'viele-sterne':              { streak: 5, stars: 7, gameSecondsLeft: 90, lastRoundDate: HEUTE },
};

async function seedState(page, over) {
  await page.goto('/1x1-trainer/');
  const base = migrateState(defaultState());
  const seeded = await heuteEinsetzen(page, Object.assign({}, base, {
    name: 'TestKind', profil: await profilDerSeite(page), lastPlayDate: HEUTE, changelogSeenVersion: '9.9',
  }, over));
  if (seeded.mp.enabled) throw new Error('mp.enabled muss im Test false bleiben');
  await page.evaluate((state) => {
    localStorage.setItem('henry_einmaleins', JSON.stringify(state));
  }, seeded);
  await page.reload();
  await page.waitForLoadState('networkidle');
}

async function kartenMasse(page, container) {
  return page.evaluate((container) => {
    const karten = [...document.querySelectorAll(`${container}.game-card, ${container} .game-card`)];
    return karten.map(k => {
      const sub = k.querySelector('.game-card-sub');
      const btn = k.querySelector('.spielen-btn');
      const cs = getComputedStyle(sub);
      const m = cs.color.match(/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(?:,\s*([\d.]+))?\s*\)/);
      return {
        game: k.dataset.game,
        text: sub.textContent,
        fontPx: parseFloat(cs.fontSize),
        alpha: m && m[1] !== undefined ? parseFloat(m[1]) : 1,
        subScrollW: sub.scrollWidth, subClientW: sub.clientWidth,
        kartScrollW: k.scrollWidth, kartClientW: k.clientWidth,
        kartH: k.getBoundingClientRect().height,
        btnBottom: btn ? btn.getBoundingClientRect().bottom : null,
      };
    });
  }, container);
}

function pruefeLesbar(karten) {
  for (const k of karten) {
    expect(k.fontPx, `${k.game} Schriftgröße`).toBeGreaterThanOrEqual(12);
    expect(k.alpha, `${k.game} Deckkraft`).toBeGreaterThanOrEqual(0.65);
    expect(k.subScrollW, `${k.game} Untertitel "${k.text}" läuft über`).toBeLessThanOrEqual(k.subClientW);
    expect(k.kartScrollW, `${k.game} Karte läuft über`).toBeLessThanOrEqual(k.kartClientW);
  }
}

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
];

for (const vp of VIEWPORTS) {
  test.describe(`Spielkarten ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    for (const [name, over] of Object.entries(ZUSTAENDE)) {
      test(`${name}: Untertitel lesbar, nicht abgeschnitten, Karten gleich hoch`, async ({ page }) => {
        await seedState(page, over);
        await expect(page.locator('#kachel-knobeln.game-card')).toHaveCount(1);
        pruefeLesbar(await kartenMasse(page, '#kachel-knobeln'));
        await page.click('#kachel-spiele');
        await expect(page.locator('#spiele-karten .game-card')).toHaveCount(2);
        const karten = await kartenMasse(page, '#spiele-karten');
        pruefeLesbar(karten);
        const hoehen = karten.map(k => k.kartH);
        expect(Math.max(...hoehen) - Math.min(...hoehen), 'Kartenhöhen').toBeLessThanOrEqual(1);
      });
    }
  });
}
