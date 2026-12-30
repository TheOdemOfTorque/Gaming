// Dino-Sammelalbum: Spielstände bauen und Runden spielen (album*.spec.js)
const { expect } = require('@playwright/test');
const { frischerStart } = require('./start');
const { uhrBis } = require('./uhr-schritte');

const BEREICHE = ['quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche', 'einmaleins', 'plus', 'minus'];
const fach = (n, mehr = {}) => ({ punkte: Array.from({ length: n }, (_, i) => 'x' + i), tag: null, heute: 0, da: null, ...mehr });
const lies = (page, k = 'henry_einmaleins') => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
const punkte = async (page, id) => ((await lies(page)).album?.faecher[id]?.punkte || []).length;

// Kind mit Klasse und Album auf der Startseite. faecher: { 'plus:P4': 7 } für 7 Punkte oder ein ganzes Fach
async function start(page, { klasse = 3, faecher = {}, eingefuehrt = true, uhr = false, zusatz = [], stand = {} } = {}) {
  if (uhr) await page.clock.install(typeof uhr === 'string' ? { time: new Date(uhr) } : undefined);
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"entries":[],"challenges":[]}' }));
  await frischerStart(page, { klasse });
  const album = { eingefuehrt, faecher: Object.fromEntries(Object.entries(faecher).map(([id, f]) => [id, typeof f === 'number' ? fach(f) : f])) };
  await page.evaluate(([album, zusatz, stand]) => {
    state.settings.inputMode = 'tap';
    state.profil.zusatz = zusatz;
    PM_BEREICHE.forEach(b => { state.pm[b].erklaert = true; });
    Object.assign(state, stand, { album });
    saveState();
  }, [album, zusatz, stand]);
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}

const offen = page => expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered && !game.pausiert))).toBe(true);
// Startet eine Runde ohne die Auswahl. eins: Paket oder Reihe
async function runde(page, modus, bereich, eins) {
  await page.evaluate(([modus, bereich, eins]) => {
    if (bereich === 'einmaleins') {
      if (modus === 'training') return startGame('training', [eins]);
      return startGame(modus);
    }
    if (eins) state.pm[bereich].pakete = [eins];
    startGame(modus, null, bereich);
  }, [modus, bereich, eins]);
  await offen(page);
}
async function antworte(page, richtig = true) {
  await offen(page);
  const idx = await page.evaluate(r => r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex(c => c !== game.q.ans), richtig);
  await page.locator('#choice-' + idx).click();
}
// Angehaltene Uhr: ganze Runde mit richtigen Antworten bis zur Ergebnisseite
async function rundeZuEnde(page, richtig = () => true) {
  for (let i = 0; !(await page.locator('#screen-results').isVisible()); i++) {
    expect(i).toBeLessThan(40);
    await antworte(page, richtig(i));
    await uhrBis(page, () => !game.answered || !game.active);
  }
}

module.exports = { BEREICHE, fach, lies, punkte, start, offen, runde, antworte, rundeZuEnde };
