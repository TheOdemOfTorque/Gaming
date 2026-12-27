const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { heuteDerSeite, profilDerSeite } = require('./helfer/start');
const { bildKontrastBereit } = require('./helfer/bild-kontrast');

// Spielkarten (Knobeln auf der Startseite, Space Invader, Lumo und Zahlenjagd auf der Spiele-Seite):
// Untertitel müssen lesbar sein (mind. 12px und Kontrast nach WCAG 2.2, 1.4.3: 4,5:1, großer
// Text 3:1, gemessen mit helfer/bild-kontrast.js samt Deckkraft der Karte und aller Vorfahren)
// und den Text des Zustands zeigen. Sie dürfen bei 320/375/390 px Breite und im Querformat
// nicht abgeschnitten werden. Die Karten der Spiele-Seite bleiben gleich hoch. Ein
// Seed-State je Untertitel-Variante; mp.enabled bleibt false, sonst würde der
// Produktionsserver angerufen. Datum und Schuljahr kommen aus der fest gestellten Uhr der Seite.

const FEST = new Date(2027, 2, 15, 12, 0);
const HEUTE = 'HEUTE'; // Platzhalter, seedState setzt das Datum der Seite ein

// Je Zustand: Spielstand und erwartete Untertitel (Texte aus renderHome und renderSpieleSeite).
const GESPERRT_KNOBEL = '🔒 Erst ein Training durchspielen';
const OFFEN_KNOBEL = 'heute offen';
const SPIELBAR = { invader: 'Rechnen und schießen', jnr: 'Hüpf durch die Zahlennacht' };
const OHNE_SERIE = 'Spiele gibt es ab 3 Tagen hintereinander. Noch 3 Tage!';
const OHNE_STERNE = 'Keine Stern-Zeit übrig. Beim Rechnen verdienst du neue.';
const ZUSTAENDE = {
  'streak-und-runde-gesperrt': { stand: { streak: 0, stars: 0, gameSecondsLeft: 0, lastRoundDate: null },
    texte: { knobel: GESPERRT_KNOBEL, invader: OHNE_SERIE, jnr: OHNE_SERIE } },
  'keine-sterne':              { stand: { streak: 5, stars: 0, gameSecondsLeft: 0, lastRoundDate: HEUTE },
    texte: { knobel: OFFEN_KNOBEL, invader: OHNE_STERNE, jnr: OHNE_STERNE } },
  'zwei-sterne-keine-runde':   { stand: { streak: 5, stars: 2, gameSecondsLeft: 0, lastRoundDate: null },
    texte: { knobel: GESPERRT_KNOBEL, ...SPIELBAR } },
  'viele-sterne':              { stand: { streak: 5, stars: 7, gameSecondsLeft: 90, lastRoundDate: HEUTE },
    texte: { knobel: OFFEN_KNOBEL, ...SPIELBAR } },
};

async function seedState(page, over) {
  await page.clock.setFixedTime(FEST);
  await page.goto('/1x1-trainer/');
  const heute = (await heuteDerSeite(page)).toDateString();
  const base = migrateState(defaultState());
  const seeded = Object.assign({}, base, {
    name: 'TestKind', profil: await profilDerSeite(page, 4), lastPlayDate: heute, changelogSeenVersion: '9.9',
  }, over);
  if (seeded.lastRoundDate === HEUTE) seeded.lastRoundDate = heute;
  if (seeded.mp.enabled) throw new Error('mp.enabled muss im Test false bleiben');
  await page.evaluate((state) => {
    localStorage.setItem('henry_einmaleins', JSON.stringify(state));
  }, seeded);
  await page.reload();
  await page.waitForLoadState('networkidle');
}

async function kartenMasse(page, container) {
  await bildKontrastBereit(page);
  return page.evaluate((container) => {
    const karten = [...document.querySelectorAll(`${container}.game-card, ${container} .game-card`)];
    return karten.map(k => {
      const sub = k.querySelector('.game-card-sub');
      const cs = getComputedStyle(sub);
      return {
        game: k.dataset.game || k.id.replace('kachel-', ''),
        text: sub.textContent,
        fontPx: parseFloat(cs.fontSize),
        kontrast: window.__bildKontrast.messe(sub),
        inaktiv: !!sub.closest(':disabled, [aria-disabled="true"]'),
        rolle: window.__bildKontrast.inaktivRolle(sub),
        subScrollW: sub.scrollWidth, subClientW: sub.clientWidth,
        kartScrollW: k.scrollWidth, kartClientW: k.clientWidth,
        // Untertitel-Box innerhalb der Karten-Box (senkrecht abgeschnitten wäre: Unterkante darunter).
        subUnten: sub.getBoundingClientRect().bottom, kartUnten: k.getBoundingClientRect().bottom,
        // „Spielen“-Knopf (nur Karten der Spiele-Seite, index.html renderSpieleSeite): ebenfalls innerhalb.
        btnUnten: k.querySelector('.spielen-btn') ? k.querySelector('.spielen-btn').getBoundingClientRect().bottom : null,
        kartH: k.getBoundingClientRect().height,
      };
    });
  }, container);
}

// Die gesperrte Knobel-Kachel ist ein deaktivierter Knopf. Ihr Untertitel ist trotzdem ein
// Hinweistext (Kachel mit Titel und Untertitel, Regel in helfer/bild-kontrast.js; Marco,
// 18.12.2026: „Hinweistexte ja, Knöpfe nein.“) und wird gemessen wie bei aktiven Karten.
// Welche Karten inaktiv sind, prüft der Test genau.
function pruefeLesbar(karten, texte, spiele, inaktiv) {
  expect(karten.map(k => k.game), 'Karten').toEqual(spiele);
  expect(karten.filter(k => k.inaktiv).map(k => k.game), 'inaktive Karten').toEqual(inaktiv);
  expect(karten.map(k => k.rolle), 'Rolle des Untertitels: Hinweistext in inaktiver Karte, sonst aktiv')
    .toEqual(karten.map(k => (k.inaktiv ? 'hinweis' : null)));
  for (const k of karten) {
    expect(k.text, `${k.game} Untertitel`).toBe(texte[k.game]);
    expect(k.fontPx, `${k.game} Schriftgröße`).toBeGreaterThanOrEqual(12);
    expect(k.kontrast.uebersprungen, `${k.game} Kontrast messbar`).toBeUndefined();
    expect.soft(k.kontrast.kontrast, `${k.game}${k.inaktiv ? ' (inaktiv)' : ''} Kontrast des Untertitels „${k.text}“ (Schwelle ${k.kontrast.grenze}:1, WCAG 1.4.3)`).toBeGreaterThanOrEqual(k.kontrast.grenze);
    expect(k.subScrollW, `${k.game} Untertitel "${k.text}" läuft über`).toBeLessThanOrEqual(k.subClientW);
    expect(k.kartScrollW, `${k.game} Karte läuft über`).toBeLessThanOrEqual(k.kartClientW);
    // Auch senkrecht nicht abgeschnitten: der Untertitel endet innerhalb der Karte (Zeilenumbruch in
    // einer zu niedrigen Karte). Gemessen an den Boxen; scrollHeight zählte überstehende Emoji-Glyphen mit.
    expect(k.subUnten, `${k.game} Untertitel "${k.text}" ragt unten aus der Karte`).toBeLessThanOrEqual(k.kartUnten);
    if (k.btnUnten !== null) expect(k.btnUnten, `${k.game} „Spielen“-Knopf ragt unten aus der Karte`).toBeLessThanOrEqual(k.kartUnten);
  }
  // Auf der Spiele-Seite hat jede Karte einen „Spielen“-Knopf: die Knopfprüfung lief dort wirklich.
  if (spiele.includes('jnr')) expect(karten.every(k => k.btnUnten !== null), '„Spielen“-Knopf in jeder Spielkarte').toBe(true);
}

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
];

for (const vp of VIEWPORTS) {
  test.describe(`Spielkarten ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    for (const [name, { stand, texte }] of Object.entries(ZUSTAENDE)) {
      test(`${name}: Untertitel mit erwartetem Text, Kontrast nach WCAG 1.4.3 (auch in der gesperrten Kachel), nicht abgeschnitten, Karten gleich hoch`, async ({ page }) => {
        await seedState(page, stand);
        await expect(page.locator('#kachel-knobeln.game-card')).toHaveCount(1);
        pruefeLesbar(await kartenMasse(page, '#kachel-knobeln'), texte, ['knobel'], texte.knobel === GESPERRT_KNOBEL ? ['knobel'] : []);
        await page.click('#kachel-spiele');
        await expect(page.locator('#spiele-karten .game-card')).toHaveCount(3);
        const karten = await kartenMasse(page, '#spiele-karten');
        pruefeLesbar(karten, { ...texte, jagd: 'Fang die richtigen Zahlen' }, ['invader', 'jnr', 'jagd'], []); // in Klasse 3 und 4 immer offen
        const hoehen = karten.map(k => k.kartH);
        expect(Math.max(...hoehen) - Math.min(...hoehen), 'Kartenhöhen').toBeLessThanOrEqual(1);
      });
    }
  });
}
