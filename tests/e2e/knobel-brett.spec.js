// Das Brett der Knobelwerkstatt passt sich nach jeder Meldung sofort an (Spec „Spiele einheitlich bedienen“,
// SB17a; ZH62 bis ZH66). Das Fenster ändert nach dem Öffnen nie die Größe: Sonst passt sich das Brett von selbst an,
// und der Fehler verschwindet.
const { test, expect } = require('./fixtures');
const { verlasse } = require('./helfer/spiele');
const { frischerStart } = require('./helfer/start');
const { ohneTutorials } = require('./helfer/knobel');
const L = require('../../knobel/knobel-logic.js');
test.use({ serviceWorkers: 'block' });

const STARTZAHLEN = [7, 41, 1323883455];
const spiel = page => page.frameLocator('#game-frame');
const breite = (art, n, r) => (art === 'kaefige' ? n : n - r);
const zweiBilder = page => spiel(page).locator('body').evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

async function start(page, w, h) {
  await page.setViewportSize({ width: w, height: h });
  await ohneTutorials(page);
  await frischerStart(page, { klasse: 5 });
}
// Öffnet das Rätsel über „Weiterknobeln“ und liefert die leeren Felder als [Zeile, Spalte, Lösung].
async function oeffne(page, modus, stufe, seed, mehr = {}) {
  const p = L.generatePuzzle(modus, stufe, seed);
  const eingabe = Array.from({ length: p.n }, (_, r) => Array(breite(modus, p.n, r)).fill(modus === 'kaefige' ? 0 : null));
  await page.evaluate(l => localStorage.setItem('henry_knobel', JSON.stringify({ laufend: l })),
    { modus, stufe, seed, genVersion: L.GEN_VERSION, notizen: {}, hinweise: {}, tipps: 0, sek: 5, tagesraetsel: false, eingabe, ...mehr });
  await page.locator('#kachel-knobeln').click();
  await spiel(page).locator('#resume').click();
  await expect(spiel(page).locator('#board')).toBeVisible();
  await zweiBilder(page);
  const frei = [];
  for (let r = 0; r < p.n; r++) for (let c = 0; c < breite(modus, p.n, r); c++) if (!L.istFest(modus, p, r, c)) frei.push([r, c, p.loesung[r][c]]);
  return frei;
}
const schliesse = verlasse;
const steinhoehe = page => spiel(page).locator('#board [data-r]').first().evaluate(e => Math.round(e.getBoundingClientRect().height));
async function nachResize(page) {
  await spiel(page).locator('body').evaluate(() => { dispatchEvent(new Event('resize')); });
  await zweiBilder(page);
  return steinhoehe(page);
}
const verdeckt = page => spiel(page).locator('#board').evaluate(b => {
  const a = document.getElementById('area').getBoundingClientRect();
  return [...b.querySelectorAll('[data-r]')].filter(e => {
    const q = e.getBoundingClientRect();
    return q.top < a.top - 1 || q.bottom > Math.min(a.bottom + 1, innerHeight);
  }).length;
});
const feld = (page, [r, c]) => spiel(page).locator(`#board [data-r="${r}"][data-c="${c}"]`).evaluate(e => e.click());
const taste = (page, z) => spiel(page).locator(`#pad .key[data-k="${z}"]`).evaluate(e => e.click());

const BRETTER = [];
for (const [w, h] of [[375, 667], [390, 664]]) for (const [art, stufe] of [['plus', 4], ['mauer', 2], ['kaefige', 5]]) BRETTER.push([art, stufe, w, h]);
for (const art of ['plus', 'mauer', 'kaefige']) for (const stufe of [2, 3, 4, 5]) BRETTER.push([art, stufe, 1024, 696]);
for (const [art, stufe, w, h] of BRETTER) {
  test(`ZH62: ${art}, Stufe ${stufe}, ${w} × ${h}: nach „Tipp“ ist jeder Stein zu sehen`, async ({ page }) => {
    await start(page, w, h);
    for (const seed of STARTZAHLEN) {
      await oeffne(page, art, stufe, seed);
      expect(await verdeckt(page), `Startzahl ${seed}, frisch`).toBe(0);
      await spiel(page).locator('#t-hint').click();
      await expect(spiel(page).locator('#status')).toBeVisible();
      await zweiBilder(page);
      expect(await verdeckt(page), `Startzahl ${seed}, nach „Tipp“`).toBe(0);
      await schliesse(page);
    }
  });
}

const FOLGEN = [];
for (const [art, stufe] of [['plus', 4], ['mauer', 3], ['kaefige', 5]]) for (const [w, h] of [[320, 568], [375, 667], [1024, 696]]) FOLGEN.push([art, stufe, w, h]);
for (const art of ['plus', 'mauer']) FOLGEN.push([art, 5, 1024, 652]); // passt gerade noch, mit Meldung nicht mehr
for (const [art, stufe, w, h] of FOLGEN) {
  test(`ZH63, ZH64, ZH66: ${art}, Stufe ${stufe}, ${w} × ${h}: jede Meldung passt das Brett an, ohne Zittern`, async ({ page }) => {
    const fehler = [];
    page.on('pageerror', e => fehler.push(e.message));
    page.on('console', m => { if (/ResizeObserver/.test(m.text())) fehler.push(m.text()); });
    await page.addInitScript(() => addEventListener('error', e => { (top.__fehler ??= []).push(e.message); }));
    await start(page, w, h);
    const frei = await oeffne(page, art, stufe, 7);
    const frisch = await steinhoehe(page);
    const falsch = [];
    const pruefe = async schritt => {
      await zweiBilder(page);
      const ist = await steinhoehe(page), soll = await nachResize(page);
      if (ist !== soll) falsch.push(`${schritt}: ${ist} statt ${soll}`);
      // Höchstens 1 px daneben: Ein leeres Kästchen macht das Hinweisfeld knapp 1 px höher als eine Ziffer.
      if (await spiel(page).locator('#status').isHidden()) expect(Math.abs(ist - frisch), `${schritt}: ohne Meldung so groß wie am Anfang (${frisch}, jetzt ${ist})`).toBeLessThanOrEqual(1);
    };
    const knopf = id => spiel(page).locator(id).click();
    const letztes = frei[frei.length - 1];
    await knopf('#t-hint'); await pruefe('Tipp');
    await feld(page, letztes); await pruefe('anderes Feld');
    await taste(page, letztes[2] === 1 ? 2 : 1); await pruefe('falsche Ziffer');
    await knopf('#t-check'); await pruefe('Prüfen mit Fehler');
    await knopf('#t-undo'); await pruefe('Rückgängig');
    await knopf('#t-check'); await pruefe('Prüfen ohne Fehler');
    if (art === 'kaefige') {
      await knopf('#t-notes'); await pruefe('Notizen an');
      await knopf('#t-notes'); await pruefe('Notizen aus');
    }
    await feld(page, letztes);
    await taste(page, letztes[2] === 1 ? 2 : 1); await pruefe('Zahl geändert');
    expect(falsch).toEqual([]);
    const ruhig = await spiel(page).locator('#board').evaluate(async b => {
      const o = new Set();
      for (let i = 0; i < 10; i++) { o.add(b.querySelector('[data-r]').getBoundingClientRect().height); await new Promise(r => setTimeout(r, 100)); }
      return o.size;
    });
    expect(ruhig, 'verschiedene Größen in einer Sekunde Ruhe').toBe(1);
    expect([...fehler, ...await page.evaluate(() => window.__fehler || [])]).toEqual([]);
  });
}

test('ZH65: „Weiterknobeln“ nach einem Tipp und danach ein anderes Rätsel: Die Größe stimmt sofort', async ({ page }) => {
  await start(page, 375, 667);
  await oeffne(page, 'plus', 4, 7);
  await spiel(page).locator('#t-hint').click();
  await zweiBilder(page);
  await schliesse(page);
  await page.locator('#kachel-knobeln').click();
  await spiel(page).locator('#resume').click();
  await zweiBilder(page);
  expect(await steinhoehe(page)).toBe(await nachResize(page));
  expect(await verdeckt(page)).toBe(0);
  await schliesse(page);
  await oeffne(page, 'kaefige', 5, 41);
  expect(await steinhoehe(page)).toBe(await nachResize(page));
  expect(await verdeckt(page)).toBe(0);
});

// Am Computer mit Maus nimmt eine Rollleiste Breite weg. Playwright blendet sie sonst aus, deshalb ein eigener Browser.
test('ZH66: Rechenkäfige mit fester Rollleiste: Das Brett wird nach „Tipp“ nicht kleiner als nötig', async ({ browserName, playwright, baseURL }, info) => {
  test.skip(browserName !== 'chromium', 'Nur Chromium lässt sich mit fester Rollleiste starten');
  const browser = await playwright.chromium.launch({ ...info.project.use.launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const page = await (await browser.newContext({ baseURL, serviceWorkers: 'block' })).newPage();
    await start(page, 375, 690);
    // Hier reicht die Höhe frisch für das volle Brett und nach „Tipp“ knapp nicht mehr.
    for (const h of [682, 690]) {
      await page.setViewportSize({ width: 375, height: h });
      await oeffne(page, 'kaefige', 5, 7);
      await spiel(page).locator('#t-hint').click();
      await zweiBilder(page);
      const brett = () => spiel(page).locator('#board').evaluate(b => b.style.getPropertyValue('--bs'));
      const ist = await brett();
      await nachResize(page);
      expect(ist, `Fensterhöhe ${h}`).toBe(await brett());
      await schliesse(page);
    }
  } finally { await browser.close(); }
});
