const { test, expect } = require('./fixtures');
const { profilDerSeite, heuteDerSeite } = require('./helfer/start');

// Angleichung der übrigen Seiten an die Claude-Design-Entwürfe (Marco, 08.12.2026):
// Kopf mit Zurück und Titel in einer Zeile, neutrale Modus-Karten mit Strich-Symbolen,
// „Dein Fortschritt“ als Liste, Auswahlknöpfe einzeln mit Rahmen, Ergebnis „8 von 10“.

async function stand(page, over = {}) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ over, profil, heute }) => {
    const s = migrateState(defaultState());
    Object.assign(s, { name: 'Henry', changelogSeenVersion: '9.9', lastPlayDate: heute, profil }, over);
    s.settings.hintergrund = 'nacht';
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { over, profil: await profilDerSeite(page, 3), heute: (await heuteDerSeite(page)).toDateString() });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}
const box = (loc) => loc.boundingBox();

test.describe('Kopfzeile', () => {
  for (const [seite, titel] of [['einmaleins', 'Einmaleins'], ['spiele', 'Spiele'], ['settings', 'Einstellungen'], ['stats', 'Reihen-Power'], ['trophies', 'Trophäen'], ['blitz-highscores', 'Rekorde']]) {
    test(`${seite}: Zurück und Titel stehen nebeneinander, Titel links`, async ({ page }) => {
      await stand(page);
      await page.evaluate((s) => showScreen(s), seite);
      const kopf = page.locator(`#screen-${seite} .seiten-kopf`);
      await expect(kopf).toBeVisible();
      await expect(kopf.locator('h1')).toContainText(titel);
      const z = await box(kopf.locator('button').first());
      const h = await box(kopf.locator('h1'));
      expect(h.x).toBeGreaterThan(z.x + z.width - 1);
      expect(Math.abs((h.y + h.height / 2) - (z.y + z.height / 2))).toBeLessThan(12);
      expect(await kopf.locator('h1').evaluate((el) => getComputedStyle(el).textAlign)).not.toBe('center');
    });
  }
});

test.describe('Einmaleins-Seite', () => {
  test('Training und Blitz nebeneinander, Marathon darunter über die volle Breite', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => showScreen('einmaleins'));
    const t = await box(page.locator('#screen-einmaleins .mode-card.training'));
    const b = await box(page.locator('#screen-einmaleins .mode-card.blitz'));
    const m = await box(page.locator('#screen-einmaleins .mode-card.turnier'));
    expect(Math.abs(t.y - b.y)).toBeLessThan(2);
    expect(b.x).toBeGreaterThan(t.x);
    expect(m.y).toBeGreaterThan(t.y + t.height);
    expect(m.width).toBeGreaterThan(t.width + b.width);
  });

  test('Modus-Karten sind neutral und zeigen Strich-Symbole statt Emojis', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => showScreen('einmaleins'));
    for (const m of ['training', 'blitz', 'turnier']) {
      const karte = page.locator(`#screen-einmaleins .mode-card.${m}`);
      await expect(karte.locator('svg.modus-symbol')).toHaveCount(1);
      const st = await karte.evaluate((el) => {
        const c = getComputedStyle(el);
        return { rand: c.borderTopWidth, grund: c.backgroundColor, karte: getComputedStyle(document.documentElement).getPropertyValue('--karte').trim() };
      });
      expect(st.rand).toBe('0px');
      expect(st.grund).toBe('rgb(66, 66, 160)'); // --karte im Nacht-Thema
    }
  });

  test('Dein Fortschritt: Reihen-Power, Rekorde und Trophäen als Liste mit Pfeil', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => showScreen('einmaleins'));
    await expect(page.locator('#screen-einmaleins .fortschritt-titel')).toHaveText('Dein Fortschritt');
    const zeilen = page.locator('#screen-einmaleins .fortschritt-zeile');
    await expect(zeilen.locator('.zeile-name')).toHaveText(['Reihen-Power', 'Rekorde', 'Trophäen']);
    await expect(zeilen.locator('.zeile-pfeil')).toHaveCount(3);
    await zeilen.nth(2).click();
    await expect(page.locator('#screen-trophies')).toBeVisible();
  });
});

test.describe('Einstellungen', () => {
  test('Abschnittstitel ohne Großbuchstaben', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => { showScreen('settings'); populateSettings(); });
    const tt = await page.locator('#screen-settings .settings-section-title').first().evaluate((el) => getComputedStyle(el).textTransform);
    expect(tt).toBe('none');
  });

  test('Auswahlknöpfe stehen einzeln mit Abstand, die Wahl hat einen kräftigen Rahmen', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => { showScreen('settings'); populateSettings(); });
    const a = await box(page.locator('#hintergrund-seg .seg-btn').nth(0));
    const b = await box(page.locator('#hintergrund-seg .seg-btn').nth(1));
    expect(b.x - (a.x + a.width)).toBeGreaterThanOrEqual(6);
    const rand = await page.locator('#hintergrund-seg .seg-btn.active').evaluate((el) => getComputedStyle(el).borderTopWidth);
    expect(rand).toBe('3px');
  });
});

test.describe('Ergebnis', () => {
  test('nach einer echten Plus-Trainingsrunde (8 richtig, 2 falsch): groß „8 von 10“ und die XP', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
    const xpVorher = await page.evaluate(() => state.xp);
    await page.locator('#kachel-plus').click();
    const erkl = page.locator('#erklaer-modal');
    if (await erkl.isVisible({ timeout: 1500 }).catch(() => false)) await page.locator('#erklaer-ueberspringen').click();
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    // Antworten 3 und 7 falsch, die übrigen richtig
    for (let i = 0; i < 10; i++) {
      // Nach einer falschen Antwort steht die Lösung im Training 4 s (rueckmeldeZeit), dazu die Reaktionszeit
      // des Rechners: 5 s (Standard) sind dafür zu knapp.
      await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered)), { timeout: 10000 }).toBe(true);
      const richtig = i !== 2 && i !== 6;
      const idx = await page.evaluate((r) => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex((c) => c !== game.q.ans)), richtig);
      await page.locator('#choice-' + idx).click();
    }
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#results-zahl')).toHaveText('8 von 10');
    expect(await page.locator('#results-zahl').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(48);
    const xpNachher = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).xp);
    expect(xpNachher).toBeGreaterThan(xpVorher);
    await expect(page.locator('#xp-gained')).toHaveText(`+${xpNachher - xpVorher} XP`);
  });
});

test.describe('Reihen-Dialog', () => {
  test('jede Reihe hat einen Fortschrittsbalken, die Wahl einen kräftigen Rahmen ohne Orange', async ({ page }) => {
    await stand(page);
    await page.evaluate(() => showTrainingPicker());
    const karte = page.locator('#reihe-grid .training-reihe-btn[data-reihe="3"]');
    await expect(karte.locator('.reihe-balken > span')).toHaveCount(1);
    await karte.click();
    await expect(karte).toHaveClass(/selected/);
    const st = await karte.evaluate((el) => ({ rand: getComputedStyle(el).borderTopWidth, farbe: getComputedStyle(el).borderTopColor }));
    expect(st.rand).toBe('3px');
    expect(st.farbe).toBe('rgb(255, 255, 255)'); // --wahl-rand im Nacht-Thema
    const start = page.locator('#start-training-btn');
    expect(await start.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
  });
});
