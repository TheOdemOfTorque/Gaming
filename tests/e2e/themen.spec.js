const { test, expect } = require('./fixtures');
const { profilDerSeite, heuteDerSeite } = require('./helfer/start');

// Hintergrund-Themen (Marco, 08.12.2026): Auto (7 bis 19 Uhr Tag, sonst Nacht), Tag, Nacht, Dino.
// Entwürfe: Claude Design „1x1-Trainer: Klassenstufen-Entwürfe“, Reihen Nacht, Tag und Dino.

// Diese Datei prüft die echte Umschaltung nach Uhrzeit, also ohne festes Test-Design.
test.use({ autoThema: null });

async function stand(page, uhr, settings = {}, klasse = 3) {
  await page.clock.setFixedTime(uhr);
  await page.goto('/1x1-trainer/');
  const HEUTE = (await heuteDerSeite(page)).toDateString(); // der Tag der festen Seitenuhr
  await page.evaluate(({ settings, HEUTE }) => {
    const s = migrateState(defaultState());
    Object.assign(s, { name: 'Henry', profil: null, lastPlayDate: HEUTE, changelogSeenVersion: '9.9' });
    Object.assign(s.settings, settings);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { settings, HEUTE });
  await page.evaluate((p) => {
    const s = JSON.parse(localStorage.getItem('henry_einmaleins')); s.profil = p;
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, await profilDerSeite(page, klasse));
  await page.reload();
}
const thema = (page) => page.evaluate(() => document.documentElement.dataset.thema);

test('ohne Einstellung gilt Auto: um 10 Uhr Tag', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  expect(await thema(page)).toBe('tag');
});

test('ohne Einstellung gilt Auto: um 21 Uhr Nacht', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 21, 0));
  expect(await thema(page)).toBe('nacht');
});

test('Tag-Thema: dunkle Schrift auf hellem Grund, Karten weiß', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  const farben = await page.evaluate(() => ({
    text: getComputedStyle(document.body).color,
    grund: getComputedStyle(document.body).backgroundColor,
    karte: getComputedStyle(document.querySelector('#screen-home .level-card')).backgroundColor,
  }));
  expect(farben).toEqual({ text: 'rgb(43, 43, 94)', grund: 'rgb(214, 237, 255)', karte: 'rgb(255, 255, 255)' });
});

test('Nacht-Thema: helleres Nachtblau, Sternenhimmel sichtbar', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 21, 0));
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(43, 43, 124)');
  await expect(page.locator('#bg-canvas')).toBeVisible();
  await expect(page.locator('#hintergrund-bild[data-motiv="nacht"]')).toBeAttached();
});

test('Einstellungen: Hintergrund wählen, Dino bleibt nach dem Neuladen', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  await page.evaluate(() => showScreen('settings'));
  const seg = page.locator('#hintergrund-seg .seg-btn');
  await expect(seg).toHaveText(['Auto', 'Sterne', 'Tag', 'Nacht', 'Dino']);
  await expect(page.locator('#hintergrund-seg .seg-btn.active')).toHaveText('Auto');
  await expect(page.locator('#hintergrund-hinweis')).toHaveText('Auto: 7 bis 19 Uhr Himmel, danach Nacht');
  await page.click('#hintergrund-seg .seg-btn[data-wahl="dino"]');
  expect(await thema(page)).toBe('dino');
  await expect(page.locator('#hintergrund-bild[data-motiv="dino"]')).toBeAttached();
  await expect(page.locator('#bg-canvas')).toBeHidden();
  await page.reload();
  expect(await thema(page)).toBe('dino');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).settings.hintergrund)).toBe('dino');
});

test('Nacht fest gewählt: auch mittags Sterne', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), { hintergrund: 'nacht' });
  expect(await thema(page)).toBe('nacht');
});

test('Auto: kommt die App nach 19 Uhr aus dem Hintergrund zurück, zeigt sie die Nacht', async ({ page }) => {
  // Den Zeitpunkt des Wechsels bei offener App decken die Unit-Tests von naechsterWechsel ab.
  await stand(page, new Date(2027, 2, 15, 18, 50));
  expect(await thema(page)).toBe('tag');
  await page.clock.setFixedTime(new Date(2027, 2, 15, 19, 5));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await thema(page)).toBe('nacht');
});

test('Hintergrundbild liegt hinter allem und fängt keine Klicks ab', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  const s = await page.evaluate(() => {
    const el = document.getElementById('hintergrund-bild');
    const cs = getComputedStyle(el);
    return { pe: cs.pointerEvents, pos: cs.position };
  });
  expect(s).toEqual({ pe: 'none', pos: 'fixed' });
  await page.click('#kachel-plus');
  await expect(page.locator('#screen-pm')).toBeVisible();
});

// Review 08.12.2026: Nach der Umstellung auf Themen darf nirgends Schrift auf gleichfarbigem Grund stehen.
// Prüft jedes sichtbare Textelement gegen den nächsten deckenden Hintergrund (WCAG-Kontrast, mindestens 3:1).
async function kontrastFehler(page, wurzel) {
  return page.evaluate((wurzel) => {
    const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.length === 3 ? [...m, 1] : m; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const grund = (el) => { for (let p = el; p; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.backgroundImage !== 'none' && !p.matches('html, body')) return null; const c = parse(cs.backgroundColor); if (c[3] === 1) return c; } return parse(getComputedStyle(document.body).backgroundColor); };
    const fehler = [];
    for (const el of document.querySelectorAll(`${wurzel} *`)) {
      if (!el.offsetParent || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
      const bg = grund(el); if (!bg) continue;
      const fg = parse(cs.color); if (fg[3] < 1) { for (let i = 0; i < 3; i++) fg[i] = fg[i] * fg[3] + bg[i] * (1 - fg[3]); }
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      const k = (a + 0.05) / (b + 0.05);
      if (k < 3) fehler.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''} „${el.textContent.trim().slice(0, 20)}“ ${k.toFixed(1)}`);
    }
    return fehler;
  }, wurzel);
}

for (const wahl of ['tag', 'dino', 'nacht', 'sterne']) {
  test(`Kontrast im Thema ${wahl}: alle Seiten lesbar`, async ({ page }) => {
    await page.route('**/api/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"entries":[],"players":[],"challenges":[]}' }));
    await stand(page, new Date(2027, 2, 15, 12, 0), { hintergrund: wahl });
    const fehler = {};
    for (const s of ['home', 'einmaleins', 'pm', 'spiele', 'settings', 'stats', 'trophies', 'blitz-highscores', 'mp-join', 'space-invader']) {
      // Space Invader ist ein eigener Bildschirm ohne „screen-“-Präfix.
      const wurzel = s === 'space-invader' ? '#space-invader' : `#screen-${s}`;
      await page.evaluate(({ s, wurzel }) => {
        if (s === 'space-invader') { document.querySelectorAll('.screen').forEach((x) => x.classList.remove('active')); document.querySelector(wurzel).classList.add('active'); }
        else { showScreen(s); if (s === 'settings') populateSettings(); }
      }, { s, wurzel });
      const f = await kontrastFehler(page, wurzel);
      if (f.length) fehler[s] = f;
    }
    expect(fehler).toEqual({});
  });
}

// Sterne (Marco, 10.12.2026, Feedback Henry): ab Klasse 5 Standard, darunter Auto.
test('Klasse 5 ohne eigene Wahl: Sterne, auch mittags, dunkler Grund ohne Bild', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 5);
  expect(await thema(page)).toBe('sterne');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(13, 13, 43)');
  await expect(page.locator('#bg-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('#hintergrund-bild').textContent.trim() + document.querySelector('#hintergrund-bild svg')?.children.length)).toBe('0');
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  await expect(page.locator('#hintergrund-seg .seg-btn.active')).toHaveText('Sterne');
  await expect(page.locator('#hintergrund-hinweis')).toHaveText('Sterne: der dunkle Sternenhimmel');
});

test('Klasse 5: schon vor dem ersten Zeichnen Sterne (kein Aufblitzen)', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 5);
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { window.__ersteThema = document.documentElement.dataset.thema; }));
  await page.reload();
  expect(await page.evaluate(() => window.__ersteThema)).toBe('sterne');
});

test('Klasse 5 mit eigener Wahl Auto: mittags Tag', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), { hintergrund: 'auto' }, 5);
  expect(await thema(page)).toBe('tag');
});

test('Klasse 4 ohne eigene Wahl: Auto', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 4);
  expect(await thema(page)).toBe('tag');
});

test('Wechsel nach Klasse 5 ohne eigene Wahl: die Sterne kommen sofort', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 4);
  expect(await thema(page)).toBe('tag');
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  await page.locator('.klasse-seg[data-klasse="5"]').click();
  expect(await thema(page)).toBe('sterne');
});
