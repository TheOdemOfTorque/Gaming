// Gemeinsamer Start für Trainer-Specs (Klassenstufen, #37).
// Klasse 5 („5 und älter“) zeigt alle Inhalte, so wie der Trainer vor den Klassenstufen.
const { expect } = require('@playwright/test');

// Beantwortet die Klassenfrage, falls sie gerade offen ist.
// isVisible wartet nicht (eine timeout-Option ignoriert Playwright). Das reicht hier: Nach goto/reload
// ist das Start-Skript durchgelaufen, und saveName() zeigt die Klassenfrage synchron im Klick
// (profilFrageOffen in index.html), also ist der Bildschirm beim Abfragen schon gesetzt.
async function klasseWaehlen(page, klasse = 5) {
  const frage = page.locator('#screen-klasse');
  if (await frage.isVisible()) {
    await page.locator(`#screen-klasse .klasse-btn[data-klasse="${klasse}"]`).click();
    await expect(frage).toBeHidden();
  }
}

// Leerer Spielstand, Name, Klasse. Endet auf der Startseite.
async function frischerStart(page, { klasse = 5, name = 'Test', url = '/1x1-trainer/' } = {}) {
  await page.goto(url);
  await page.evaluate(() => {
    localStorage.removeItem('henry_einmaleins');
    // alle Marathon-Speicherplätze (henry_marathon, henry_marathon_<bereich>)
    Object.keys(localStorage).filter(k => k.startsWith('henry_marathon')).forEach(k => localStorage.removeItem(k));
  });
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) { // ohne Warten, siehe klasseWaehlen
    await nameInput.fill(name);
    await page.click('button:has-text("Los geht")');
  }
  await klasseWaehlen(page, klasse);
  await expect(page.locator('#screen-home')).toBeVisible();
}

// Öffnet die Einmaleins-Seite (von überall).
async function zuEinmaleins(page) {
  const seite = page.locator('#screen-einmaleins');
  if (await seite.isVisible().catch(() => false)) return;
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-einmaleins').click();
  await expect(seite).toBeVisible();
}

// Öffnet den Dialog eines Einmaleins-Modus: 'blitz' | 'training' | 'turnier'.
async function zuModus(page, modus) {
  await zuEinmaleins(page);
  await page.locator(`#screen-einmaleins .mode-card.${modus}`).click();
}

// Wie zuModus, aber mit dem alten Karten-Selektor ('.mode-card.blitz' usw.).
async function zuKarte(page, selektor) {
  const m = /\.mode-card\.(\w+)/.exec(selektor);
  if (!m) throw new Error('zuKarte: unbekannter Selektor ' + selektor);
  await zuModus(page, m[1]);
}

// Öffnet die Spiele-Seite und tippt dort ein Spiel an: 'invader' | 'jnr'.
async function zuSpiel(page, spiel) {
  if (!(await page.locator('#screen-spiele').isVisible().catch(() => false))) {
    await page.evaluate(() => showScreen('home'));
    await page.locator('#kachel-spiele').click();
  }
  await page.locator(`#spiele-karten .game-card[data-game="${spiel}"] button`).click();
}

// Datum und Schuljahr für Spielstände, die eine Spec direkt in localStorage schreibt, kommen immer aus
// der Seite (heuteDerSeite, profilDerSeite, HEUTE): so sehen Vorbedingung und App dieselbe Zeit, auch mit
// page.clock und wenn ein Lauf über Mitternacht oder den 1. August geht. Die Uhr von Node gibt es hier
// bewusst nicht mehr.

// Reine Rechnung ohne Seite: Schuljahr zu einem gegebenen Datum (Beginn 1. August).
function aktuellesSchuljahr(d) {
  if (!(d instanceof Date)) throw new Error('aktuellesSchuljahr: Datum angeben (heuteDerSeite)');
  return d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
}
// Profil-Teil ohne Seite: nur mit ausdrücklichem Schuljahr. Für das laufende Schuljahr profilDerSeite.
function profilFuer(klasse, schuljahr) {
  if (!Number.isInteger(klasse) || !Number.isInteger(schuljahr)) {
    throw new Error('profilFuer: Klasse und Schuljahr angeben, für das laufende Schuljahr profilDerSeite(page, klasse)');
  }
  return { klasse, schuljahr, gefragtSchuljahr: schuljahr, abgelehnt: 0, abgelehntAm: null, zusatz: [] };
}

// Heutiges Datum, wie die App es sieht (Uhr der Seite, auch mit page.clock). Gibt ein Datum in Node
// zurück (gleicher Kalendertag, 12 Uhr), passend für toDateString() und aktuellesSchuljahr().
// Die Seite muss geladen sein. So sehen Vorbedingung und App denselben Tag, auch um Mitternacht.
async function heuteDerSeite(page) {
  const [j, m, t] = await page.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth(), d.getDate()]; });
  return new Date(j, m, t, 12);
}
async function profilDerSeite(page, klasse = 5) {
  return profilFuer(klasse, aktuellesSchuljahr(await heuteDerSeite(page)));
}

// Platzhalter für „heute“ in Spielstand-Teilen, die eine Spec vor dem Laden baut. heuteEinsetzen ersetzt
// ihn in den Feldern der obersten Ebene durch das Datum der Seite (toDateString wie die App).
const HEUTE = '__heute_der_seite__';
async function heuteEinsetzen(page, obj) {
  if (!obj || !Object.values(obj).includes(HEUTE)) return obj;
  const heute = (await heuteDerSeite(page)).toDateString();
  return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v === HEUTE ? heute : v]));
}

module.exports = { klasseWaehlen, frischerStart, zuEinmaleins, zuModus, zuKarte, zuSpiel, profilFuer, aktuellesSchuljahr,
  heuteDerSeite, profilDerSeite, HEUTE, heuteEinsetzen };
