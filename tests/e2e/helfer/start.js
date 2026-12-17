// Gemeinsamer Start für Trainer-Specs (Klassenstufen, #37).
// Klasse 5 („5 und älter“) zeigt alle Inhalte, so wie der Trainer vor den Klassenstufen.
const { expect } = require('@playwright/test');

// Beantwortet die Klassenfrage, falls sie gerade offen ist.
async function klasseWaehlen(page, klasse = 5) {
  const frage = page.locator('#screen-klasse');
  if (await frage.isVisible({ timeout: 1500 }).catch(() => false)) {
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
  if (await nameInput.isVisible({ timeout: 1500 }).catch(() => false)) {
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

// Profil-Teil für Spielstände, die eine Spec direkt in localStorage schreibt.
// Ohne Angabe gilt das laufende Schuljahr, damit keine Wechselfrage aufspringt.
function aktuellesSchuljahr(d = new Date()) { return d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; }
function profilFuer(klasse = 5, schuljahr = aktuellesSchuljahr()) {
  return { klasse, schuljahr, gefragtSchuljahr: schuljahr, abgelehnt: 0, abgelehntAm: null, zusatz: [] };
}

// Datum und Profil aus der Uhr der Seite (z. B. nach page.clock.setFixedTime), nicht aus der
// Uhr des Testprozesses. Die Seite muss geladen sein.
async function heuteDerSeite(page) {
  return page.evaluate(() => new Date().toDateString());
}
async function profilDerSeite(page, klasse = 5) {
  return page.evaluate((klasse) => {
    const sj = ProfilLogic.schuljahrVon(new Date());
    return { klasse, schuljahr: sj, gefragtSchuljahr: sj, abgelehnt: 0, abgelehntAm: null, zusatz: [] };
  }, klasse);
}

module.exports = { klasseWaehlen, frischerStart, zuEinmaleins, zuModus, zuKarte, zuSpiel, profilFuer, aktuellesSchuljahr, heuteDerSeite, profilDerSeite };
