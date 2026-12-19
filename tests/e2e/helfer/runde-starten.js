// Runden starten wie das Kind: Seite, Karte, Dialog, Start-Knopf (Trainer, ab der Startseite oder von
// überall, siehe zuModus). Jeder Helfer endet, wenn die erste Aufgabe offen ist.
// anhalten (Standard true): die Uhr der Seite (page.clock, vor dem ersten Laden installiert) läuft, bis
// der Dialog offen ist, und hält direkt vor dem Start-Tipp an. So zählt die Zeit der ersten Aufgabe
// genau ab dem Start. Mit anhalten: false läuft die Uhr weiter in Echtzeit.
const { expect } = require('@playwright/test');
const { zuModus } = require('./start');
const { uhrAnhalten } = require('./uhr-schritte');

// Wartet, bis die Runde läuft und eine Aufgabe offen ist.
async function laeuft(page) {
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}

async function starteMitKnopf(page, knopf, anhalten) {
  if (anhalten) await uhrAnhalten(page);
  await page.locator(knopf).click();
  await laeuft(page);
}

// Einmaleins-Blitz. Mit reihe wird diese eine Reihe im Dialog angetippt (auch bei „Alle Reihen“ ist
// danach nur sie gewählt), sonst startet der Blitz mit der Voreinstellung (alle Reihen).
async function blitzStarten(page, { reihe, anhalten = true } = {}) {
  await zuModus(page, 'blitz');
  await expect(page.locator('#blitz-modal')).toHaveClass(/active/);
  if (reihe) {
    await page.locator('#blitz-reihe-grid').getByRole('button', { name: `${reihe}er`, exact: true }).click();
    await expect(page.locator('#blitz-start-btn')).toHaveText(`▶ Los geht's! (${reihe}er · ×)`);
  }
  await starteMitKnopf(page, '#blitz-start-btn', anhalten);
}

// Blitz in Plus oder Minus ('plus' | 'minus'), von der Startseite aus.
async function pmBlitzStarten(page, bereich, { anhalten = true } = {}) {
  await page.locator(`#kachel-${bereich}`).click();
  await page.locator('#screen-pm .mode-card.pm-blitz').click();
  await expect(page.locator('#pm-modal')).toHaveClass(/active/);
  await expect(page.locator('#pm-start')).toHaveText('⚡ Blitz starten');
  await starteMitKnopf(page, '#pm-start', anhalten);
}

// Einmaleins-Training mit einer Reihe.
async function trainingStarten(page, reihe, { anhalten = true } = {}) {
  await zuModus(page, 'training');
  await page.locator(`#reihe-grid .training-reihe-btn[data-reihe="${reihe}"]`).click();
  await expect(page.locator('#start-training-btn')).toHaveText(`▶ ${reihe}er-Reihe üben!`);
  await starteMitKnopf(page, '#start-training-btn', anhalten);
}

module.exports = { laeuft, blitzStarten, pmBlitzStarten, trainingStarten };
