const { test, expect } = require('@playwright/test');
const { profilFuer } = require('./helfer/start');

// Hintergrund-Themen (Marco, 08.12.2026): Auto (7 bis 19 Uhr Tag, sonst Nacht), Tag, Nacht, Dino.
// Entwürfe: Claude Design „1x1-Trainer: Klassenstufen-Entwürfe“, Reihen Nacht, Tag und Dino.

const HEUTE = new Date().toDateString();
async function stand(page, uhr, settings = {}) {
  await page.clock.setFixedTime(uhr);
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ settings, HEUTE }) => {
    const s = migrateState(defaultState());
    Object.assign(s, { name: 'Henry', profil: null, lastPlayDate: HEUTE, changelogSeenVersion: '9.9' });
    Object.assign(s.settings, settings);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { settings, HEUTE });
  await page.evaluate((p) => {
    const s = JSON.parse(localStorage.getItem('henry_einmaleins')); s.profil = p;
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, profilFuer(3));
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
  await expect(seg).toHaveText(['Auto', 'Tag', 'Nacht', 'Dino']);
  await expect(page.locator('#hintergrund-seg .seg-btn.active')).toHaveText('Auto');
  await expect(page.locator('#hintergrund-hinweis')).toHaveText('Auto: 7 bis 19 Uhr Himmel, danach Sterne');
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
