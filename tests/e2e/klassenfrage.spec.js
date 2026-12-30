const { test, expect } = require('./fixtures');
const { frischerStart, profilDerSeite } = require('./helfer/start');

// Klassenfrage beim ersten Start und Startseite je Klasse (#37, Spec Abschnitte 5.2 und 5.3).

test.describe('Klassenfrage', () => {
  test('Neuinstallation: nach dem Namen kommt die Klassenfrage', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#name-input').fill('Mia');
    await page.click('button:has-text("Los geht")');
    await expect(page.locator('#screen-klasse')).toBeVisible();
    await expect(page.locator('#screen-klasse h1')).toHaveText('In welche Klasse gehst du?');
    await expect(page.locator('#screen-klasse .klasse-btn')).toHaveCount(5);
    await expect(page.locator('#screen-klasse .klasse-btn[data-klasse="5"]')).toHaveText('5 und älter');
  });

  test('Klasse 1: Startseite zeigt Plus und Minus, kein Einmaleins', async ({ page }) => {
    await frischerStart(page, { klasse: 1 });
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 1');
    await expect(page.locator('#kachel-plus')).toBeVisible();
    await expect(page.locator('#kachel-minus')).toBeVisible();
    await expect(page.locator('#kachel-einmaleins')).toBeHidden();
    await expect(page.locator('#kachel-knobeln')).toBeVisible();
    await expect(page.locator('#kachel-spiele')).toBeVisible();
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).profil);
    expect(s.klasse).toBe(1);
    expect(typeof s.schuljahr).toBe('number');
  });

  test('Klasse 3: alle drei Rechen-Kacheln', async ({ page }) => {
    await frischerStart(page, { klasse: 3 });
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 3');
    for (const k of ['plus', 'minus', 'einmaleins']) await expect(page.locator('#kachel-' + k)).toBeVisible();
  });

  test('5 und älter: Abzeichen „Klasse 5+“', async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 5+');
  });

  test('alter Spielstand (v15): Klassenfrage einmal, danach nicht wieder', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => {
      const s = defaultState();
      delete s.profil; delete s.pm;
      s._version = 15; s.name = 'Henry'; s.xp = 500;
      localStorage.setItem('henry_einmaleins', JSON.stringify(s));
    });
    await page.reload();
    await expect(page.locator('#screen-klasse')).toBeVisible();
    await expect(page.locator('#screen-klasse .klasse-hallo')).toContainText('Henry');
    await page.locator('#screen-klasse .klasse-btn[data-klasse="4"]').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#screen-klasse')).toBeHidden();
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 4');
  });

  test('Einmaleins-Seite hat die bisherigen Modi und einen Zurück-Knopf', async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await page.locator('#kachel-einmaleins').click();
    await expect(page.locator('#screen-einmaleins')).toBeVisible();
    for (const m of ['blitz', 'turnier', 'training']) {
      await expect(page.locator(`#screen-einmaleins .mode-card.${m}`)).toBeVisible();
    }
    await expect(page.locator('#einmaleins-fortschritt')).toBeVisible();
    await page.locator('#screen-einmaleins .zurueck-btn').click();
    await expect(page.locator('#screen-home')).toBeVisible();
  });

  // Attrappe der Sprachausgabe: prüft, dass die App den Fragetext übergibt, nicht ob Ton kommt.
  test('Vorlesen-Knopf übergibt die Klassenfrage an speechSynthesis.speak (Attrappe, kein echter Ton)', async ({ page }) => {
    await page.addInitScript(() => {
      window.__gesprochen = [];
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: (u) => window.__gesprochen.push(u.text), cancel: () => {} } });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: function (t) { this.text = t; } });
    });
    // Feste Seitenzeit im Oktober: die Frage lautet dann immer gleich. Die Fassung für Juli und August
    // („nach den Ferien“) prüft der Block „Klassenwahl im Juli“.
    await page.clock.setFixedTime(new Date('2026-10-01T10:00:00'));
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#name-input').fill('Mia');
    await page.click('button:has-text("Los geht")');
    await page.locator('#screen-klasse .vorlesen-btn').click();
    await expect.poll(() => page.evaluate(() => window.__gesprochen.length)).toBe(1);
    // Gelesen wird genau der sichtbare Titel.
    await expect(page.locator('#klasse-titel')).toHaveText('In welche Klasse gehst du?');
    expect(await page.evaluate(() => window.__gesprochen)).toEqual(['In welche Klasse gehst du?']);
  });

  test('gespeicherter Stand mit Klasse: keine Frage', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.evaluate((profil) => {
      const s = defaultState(); s.name = 'Ole'; s.profil = profil;
      localStorage.setItem('henry_einmaleins', JSON.stringify(s));
    }, await profilDerSeite(page, 2));
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 2');
  });
});

// Marco, 08.12.2026: Im Juli zählt die Klassenwahl schon fürs neue Schuljahr.
test.describe('Klassenwahl im Juli', () => {
  test('Klassenfrage fragt nach der Klasse nach den Ferien, Wahl gilt ab August ohne Wechselfrage', async ({ page }) => {
    await page.goto('/1x1-trainer/?heute=2027-07-20');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#name-input').fill('Mia');
    await page.click('button:has-text("Los geht")');
    await expect(page.locator('#klasse-titel')).toHaveText('In welche Klasse kommst du nach den Ferien?');
    await page.click('#screen-klasse .klasse-btn[data-klasse="1"]');
    await expect(page.locator('#screen-home')).toBeVisible();
    await page.goto('/1x1-trainer/?heute=2027-08-03');
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#screen-schuljahr')).toBeHidden();
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 1');
  });

  test('außerhalb des Juli bleibt die gewohnte Frage, Einstellungen ohne Hinweis', async ({ page }) => {
    await page.goto('/1x1-trainer/?heute=2027-06-30');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#name-input').fill('Mia');
    await page.click('button:has-text("Los geht")');
    await expect(page.locator('#klasse-titel')).toHaveText('In welche Klasse gehst du?');
    await page.click('#screen-klasse .klasse-btn[data-klasse="2"]');
    await page.evaluate(() => showScreen('settings'));
    await expect(page.locator('#klasse-ferien-hinweis')).toBeHidden();
  });

  test('Einstellungen im Juli: Hinweis, dass die Wahl fürs neue Schuljahr gilt', async ({ page }) => {
    await page.goto('/1x1-trainer/?heute=2027-07-20');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#name-input').fill('Mia');
    await page.click('button:has-text("Los geht")');
    await page.click('#screen-klasse .klasse-btn[data-klasse="2"]');
    await page.evaluate(() => showScreen('settings'));
    await expect(page.locator('#klasse-ferien-hinweis')).toHaveText('Wähle die Klasse, in die du nach den Ferien kommst.');
  });
});
