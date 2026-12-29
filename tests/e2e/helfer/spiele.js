// Spiele in der App öffnen und mit „← Zurück“ wieder verlassen
const { expect } = require('@playwright/test');
const { defaultState } = require('../../../1x1-trainer/logic.js');
const { heuteEinsetzen, profilDerSeite, zuSpiel } = require('./start');
const { ohneTutorials } = require('./knobel');

const SPERRE_MS = 350; // so lange zählt nach „← Zurück“ kein weiterer Tipp
const spiel = page => page.frameLocator('#game-frame');
const knopf = page => page.locator('.spiel-zurueck:visible');

async function appStart(page, over = {}, { klasse = 3 } = {}) {
  await ohneTutorials(page);
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ over, profil }) => {
    const s = Object.assign(defaultState(), { name: 'Kim', changelogSeenVersion: '9.9', profil, streak: 5, gameSecondsLeft: 600 }, over);
    s.jnr = Object.assign({}, s.jnr, { tutorialGesehen: true }, over.jnr);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
    localStorage.setItem('henry_zahlenjagd', JSON.stringify({ v: 1, tutorialGesehen: true, rekorde: {} }));
  }, { over: await heuteEinsetzen(page, over), profil: await profilDerSeite(page, klasse) });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}
const BEREIT = { jnr: '#menu', knobel: '#menu', jagd: '#stufen' };
async function oeffneSpiel(page, id) {
  // Direkt nach closeGame() steht das vorige Spiel noch kurz im Rahmen: Ein Klick träfe dessen Menü.
  await expect.poll(() => page.evaluate(() => document.getElementById('game-frame').contentWindow.location.href)).toBe('about:blank');
  if (id === 'knobel') await page.evaluate(() => { showScreen('home'); openGame('knobel'); });
  else await zuSpiel(page, id);
  if (id === 'invader') return expect(page.locator('#space-invader')).toBeVisible();
  await expect(spiel(page).locator(BEREIT[id])).toBeVisible();
  await expect.poll(() => page.evaluate(() => spielBereit)).toBe(true);
}
// Ein Tipp auf „← Zurück“; danach ist die Sperre für Doppeltipps vorbei
async function zurueck(page) {
  await knopf(page).click();
  await page.waitForTimeout(SPERRE_MS + 30);
}
// Das Spiel ganz schließen, egal wie tief das Kind gerade darin steckt (höchstens drei Schritte)
async function verlasse(page) {
  for (let i = 0; i < 3 && await knopf(page).isVisible(); i++) await zurueck(page);
  await expect(knopf(page)).toHaveCount(0);
}
const zuGenau = async (page, id) => {
  await expect(page.locator(id === 'invader' ? '#space-invader' : '#game-overlay')).toBeHidden();
  await expect(page.locator(id === 'knobel' ? '#screen-home' : '#screen-spiele')).toBeVisible();
};
module.exports = { SPERRE_MS, spiel, knopf, appStart, oeffneSpiel, zurueck, verlasse, zuGenau };
