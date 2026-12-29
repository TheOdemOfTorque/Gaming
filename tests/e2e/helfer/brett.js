// Rätsel der Knobelwerkstatt in der App mit fester Startzahl öffnen und das Brett bedienen
const { expect } = require('@playwright/test');
const { frischerStart } = require('./start');
const { ohneTutorials } = require('./knobel');
const L = require('../../../knobel/knobel-logic.js');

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
const feld = (page, [r, c]) => spiel(page).locator(`#board [data-r="${r}"][data-c="${c}"]`).evaluate(e => e.click());
const taste = (page, z) => spiel(page).locator(`#pad .key[data-k="${z}"]`).evaluate(e => e.click());
module.exports = { spiel, zweiBilder, start, oeffne, feld, taste };
