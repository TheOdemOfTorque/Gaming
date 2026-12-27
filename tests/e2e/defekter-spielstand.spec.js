// Defekter Spielstand (Spec „Spielstand sichern und wiederherstellen Design“, K1 bis K9; Testfälle KB1 bis
// KB14): Die App überschreibt einen Spielstand, den sie nicht lesen kann, nie von selbst.
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, profilFuer } = require('./helfer/start');
const { laeuft, blitzStarten } = require('./helfer/runde-starten');
const L = require('../../1x1-trainer/logic.js');
const { HEIL, DEFEKT, stand19 } = require('../helfer/defekte-spielstaende');

const STAND = 'henry_einmaleins', KOPIE = 'henry_einmaleins_defekt';
const RUECKFRAGE = 'Wirklich neu anfangen? Der alte Spielstand bleibt als Kopie auf dem Gerät.';
const KEIN_PLATZ = 'Auf dem Gerät ist kein Platz. Dein Spielstand ist unverändert.';

// Gültiger Einmaleins-Marathon mit 3 richtigen Antworten und 2 Leben
const MARATHON = JSON.stringify(L.marathonSicherung({
  mode: 'turnier', active: true, answered: true, lives: 2, inputType: 'tap', rechenart: 'mult', bereich: 'einmaleins',
  score: 30, correct: 3, wrong: 1, combo: 0, maxCombo: 3, xpEarned: 30, qCount: 4, ersterFehlerNach: 3, q: null,
}, 1798000000000));
// Alles, was neben dem Spielstand liegt. Der Plus-Marathon ist unbrauchbar: Auch den räumt der Bildschirm nicht weg.
const DANEBEN = {
  henry_marathon: MARATHON, henry_marathon_plus: 'auch kaputt',
  henry_knobel: '{"stufe":3}',
  ...Object.fromEntries([0, 1, 2, 3, 4].map(d => ['hiscores_' + d, `[{"name":"AAA","score":${900 + d}}]`])),
};

const speicher = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
const schirm = page => page.locator('#screen-defekt');

// Speicher füllen, bevor die App zum ersten Mal läuft: über eine leere Seite derselben Adresse.
async function oeffne(page, werte) {
  await page.route('**/leer-fuer-test.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>leer</title>' }));
  await page.goto('/leer-fuer-test.html');
  await page.evaluate(w => { localStorage.clear(); Object.entries(w).forEach(([k, v]) => localStorage.setItem(k, v)); }, werte);
  await page.goto('/1x1-trainer/');
}
function sammleFehler(page) {
  const fehler = [];
  page.on('pageerror', e => fehler.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') fehler.push(m.text()); });
  return fehler;
}
// Beantwortet die Rückfrage und merkt sich ihren Text
function rueckfrage(page, ja) {
  const texte = [];
  page.on('dialog', d => { texte.push(d.message()); return ja ? d.accept() : d.dismiss(); });
  return texte;
}
const knopf = (page, name) => schirm(page).getByRole('button', { name, exact: true });

async function defektBildschirm(page) {
  await expect(schirm(page)).toBeVisible();
  await expect(page.locator('.screen.active')).toHaveCount(1);
}

test.describe('Bildschirm', () => {
  for (const name of Object.keys(DEFEKT)) {
    test(`KB1: ${name}`, async ({ page }) => {
      const fehler = sammleFehler(page);
      await oeffne(page, { [STAND]: DEFEKT[name] });
      await defektBildschirm(page);
      await expect(schirm(page).getByRole('heading')).toHaveText('Dein Spielstand lässt sich nicht öffnen');
      await expect(schirm(page).locator('p')).toHaveText(['Hol am besten einen Erwachsenen dazu. Es wird nichts gelöscht.']);
      await expect(schirm(page).getByRole('button')).toHaveText(['Sicherung holen', 'Noch einmal versuchen', 'Neu anfangen']);
      await expect(page.locator('#screen-name')).toBeHidden();
      await expect(page.locator('.modal-overlay.active, #changelog-modal.active')).toHaveCount(0);
      expect(fehler).toEqual([]);
      expect(await speicher(page)).toEqual({ [STAND]: DEFEKT[name] });
    });
  }

  test('KB2: Neuladen, Hintergrund und eine Minute Warten ändern nichts', async ({ page }) => {
    const werte = { [STAND]: DEFEKT.abgeschnitten, ...DANEBEN };
    await page.clock.install();
    await oeffne(page, werte);
    for (let i = 0; i < 3; i++) {
      await defektBildschirm(page);
      await page.evaluate(() => {
        const sichtbar = v => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v });
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
          document.dispatchEvent(new Event('visibilitychange'));
        };
        sichtbar(false); window.dispatchEvent(new Event('pagehide')); sichtbar(true);
      });
      await page.clock.fastForward(60000);
      expect(await speicher(page)).toEqual(werte);
      await page.reload();
    }
    await defektBildschirm(page);
    expect(await speicher(page)).toEqual(werte);
  });

  test('K2: Speichern ist gesperrt, solange der Bildschirm steht', async ({ page }) => {
    await oeffne(page, { [STAND]: 'kaputt' });
    await defektBildschirm(page);
    await page.evaluate(() => saveState());
    expect(await speicher(page)).toEqual({ [STAND]: 'kaputt' });
  });

  test('KB3: „Noch einmal versuchen“ lädt neu, defekt bleibt defekt, heil öffnet die Startseite', async ({ page }) => {
    await oeffne(page, { [STAND]: 'kaputt' });
    await Promise.all([page.waitForEvent('load'), knopf(page, 'Noch einmal versuchen').click()]);
    await defektBildschirm(page);
    expect(await speicher(page)).toEqual({ [STAND]: 'kaputt' });
    const heil = { ...stand19(), changelogSeenVersion: '999.0', profil: profilFuer(5, 2099) };
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STAND, JSON.stringify(heil)]);
    await Promise.all([page.waitForEvent('load'), knopf(page, 'Noch einmal versuchen').click()]);
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(schirm(page)).toBeHidden();
    expect(await page.evaluate(() => [state.name, state.xp])).toEqual(['Testkind', 120]);
  });

  test('KB9: leerer Speicher und leerer Text zeigen das Willkommen', async ({ page }) => {
    for (const werte of [{}, { [STAND]: '' }]) {
      await oeffne(page, werte);
      await expect(page.locator('#screen-name')).toBeVisible();
      await expect(schirm(page)).toBeHidden();
    }
  });

  for (const [version, text] of Object.entries(HEIL)) {
    test(`KB10: echter Stand ${version} öffnet wie bisher`, async ({ page }) => {
      const alt = JSON.parse(text);
      await oeffne(page, { [STAND]: text });
      await expect(page.locator('.screen.active')).toHaveCount(1);
      await expect(schirm(page)).toBeHidden();
      await expect(page.locator('#screen-name')).toBeHidden();
      await klasseWaehlen(page);
      expect(await page.evaluate(() => [state.name, state.xp])).toEqual([alt.name, alt.xp]);
      await page.evaluate(() => document.getElementById('changelog-modal').classList.remove('active'));
      await expect(page.locator('#screen-home')).toBeVisible();
      await expect(page.locator('#screen-home')).toContainText(alt.name);
    });
  }

  for (const [breite, hoehe] of [[390, 659], [734, 343]]) {
    test(`KB11: ${breite} × ${hoehe}: Knöpfe groß genug, erreichbar, kein seitliches Scrollen`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: hoehe });
      await oeffne(page, { [STAND]: 'kaputt' });
      await defektBildschirm(page);
      for (const name of ['Sicherung holen', 'Noch einmal versuchen', 'Neu anfangen']) {
        await knopf(page, name).scrollIntoViewIfNeeded();
        await expect(knopf(page, name)).toBeInViewport({ ratio: 1 });
        expect((await knopf(page, name).boundingBox()).height).toBeGreaterThanOrEqual(44);
        await knopf(page, name).click({ trial: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  // Der Start ganz ohne Netz läuft über den Service Worker (offline.spec.js); hier zählt, dass nichts nach außen geht.
  test('KB12: keine Anfrage ins Internet', async ({ page }) => {
    const fremd = [];
    page.on('request', r => { if (new URL(r.url()).hostname !== 'localhost') fremd.push(r.url()); });
    const mitGruppe = { ...stand19(), mp: { ...stand19().mp, enabled: true, groupCode: 'G', nickname: 'Kind', token: 't' }, settings: null };
    await oeffne(page, { [STAND]: JSON.stringify(mitGruppe) });
    await defektBildschirm(page);
    await page.waitForLoadState('networkidle');
    expect(fremd).toEqual([]);
  });
});

test.describe('Neu anfangen', () => {
  test('KB4: Rückfrage abgelehnt, nichts ändert sich', async ({ page }) => {
    const fragen = rueckfrage(page, false);
    await oeffne(page, { [STAND]: 'kaputt', ...DANEBEN });
    await knopf(page, 'Neu anfangen').click();
    expect(fragen).toEqual([RUECKFRAGE]);
    await defektBildschirm(page);
    expect(await speicher(page)).toEqual({ [STAND]: 'kaputt', ...DANEBEN });
  });

  test('KB5: Kopie gleicht dem alten Text, das Kind spielt neu, der Marathon wartet', async ({ page }) => {
    // Ohne den unbrauchbaren Plus-Marathon: Den räumt die Startseite weg, wie bei jedem Start (K8).
    const { henry_marathon_plus, ...daneben } = DANEBEN;
    rueckfrage(page, true);
    await page.clock.install({ time: new Date('2026-12-28T12:00:00') });
    await oeffne(page, { [STAND]: DEFEKT.abgeschnitten, ...daneben });
    await knopf(page, 'Neu anfangen').click();
    await page.locator('#name-input').fill('Neu');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#marathon-wartet')).toBeVisible();
    await expect(page.locator('#marathon-wartet-stand')).toHaveText('Frage 5 · ❤️❤️');
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); }); // ohne Rückfrage „Wie antworten?“
    await blitzStarten(page, { anhalten: false });
    await page.locator('#choice-' + await page.evaluate(() => game.q.choices.indexOf(game.q.ans))).click();
    await page.evaluate(() => { game.timeLeft = 2; });
    await page.clock.runFor(6000);
    await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
    const s = await speicher(page);
    expect(s[KOPIE]).toBe(DEFEKT.abgeschnitten);
    const neu = JSON.parse(s[STAND]);
    expect([neu.name, neu.totalGames, neu.xp > 0]).toEqual(['Neu', 1, true]);
    for (const k of Object.keys(daneben)) expect(s[k]).toBe(daneben[k]);
  });

  // Schlägt das Schreiben fehl (Kopie oder neuer Stand), bleibt der alte Text stehen.
  for (const [was, voll] of [['der Kopie', KOPIE], ['des neuen Stands', STAND]]) {
    test(`KB6: Schreiben ${was} scheitert, Meldung statt Verlust`, async ({ page }) => {
      const fehler = sammleFehler(page);
      rueckfrage(page, true);
      await oeffne(page, { [STAND]: 'kaputt', ...DANEBEN });
      await page.evaluate(voll => {
        const echt = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k === voll) throw new DOMException('voll', 'QuotaExceededError');
          return echt.call(this, k, v);
        };
      }, voll);
      await knopf(page, 'Neu anfangen').click();
      await expect(schirm(page).getByRole('alert')).toHaveText(KEIN_PLATZ);
      await defektBildschirm(page);
      await page.evaluate(() => saveState());
      const s = await speicher(page);
      expect(s[STAND]).toBe('kaputt');
      for (const k of Object.keys(DANEBEN)) expect(s[k]).toBe(DANEBEN[k]);
      expect(fehler).toEqual([]);
    });
  }

  test('KB7: eine neue Kopie ersetzt die alte', async ({ page }) => {
    rueckfrage(page, true);
    await oeffne(page, { [STAND]: 'Stand B', [KOPIE]: 'Stand A' });
    await knopf(page, 'Neu anfangen').click();
    await expect(page.locator('#screen-name')).toBeVisible();
    const s = await speicher(page);
    expect(s[KOPIE]).toBe('Stand B');
    expect(Object.keys(s).sort()).toEqual([STAND, KOPIE].sort());
  });

  // Zweiter offener Tab: Dort hat das Kind schon neu angefangen und gespielt.
  test('K3: hat sich der Speicher inzwischen geändert, lädt die App neu und schreibt nichts', async ({ page }) => {
    const heil = JSON.stringify({ ...stand19(), changelogSeenVersion: '999.0', profil: profilFuer(5, 2099) });
    rueckfrage(page, true);
    await oeffne(page, { [STAND]: 'kaputt' });
    await defektBildschirm(page);
    await page.evaluate(w => Object.entries(w).forEach(([k, v]) => localStorage.setItem(k, v)), { [STAND]: heil, [KOPIE]: 'kaputt' });
    await knopf(page, 'Neu anfangen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    const s = await speicher(page);
    expect(s[KOPIE]).toBe('kaputt');
    expect([JSON.parse(s[STAND]).name, JSON.parse(s[STAND]).xp]).toEqual(['Testkind', 120]);
  });

  test('KB8: „Alle Daten zurücksetzen“ löscht auch die Kopie', async ({ page }) => {
    const heil = { ...stand19(), changelogSeenVersion: '999.0', profil: profilFuer(5, 2099) };
    rueckfrage(page, true);
    await oeffne(page, { [STAND]: JSON.stringify(heil), [KOPIE]: 'kaputt' });
    await page.locator('#screen-home .home-zahnrad').click();
    await page.locator('#screen-settings button', { hasText: 'Alle Daten zurücksetzen' }).click();
    await expect(page.locator('#screen-name')).toBeVisible();
    expect(await speicher(page)).not.toHaveProperty(KOPIE);
  });

  test('KB13: der neue Stand ist sofort gespeichert, Neuladen vor dem Namen zeigt das Willkommen', async ({ page }) => {
    rueckfrage(page, true);
    await oeffne(page, { [STAND]: 'kaputt' });
    await knopf(page, 'Neu anfangen').click();
    await expect(page.locator('#screen-name')).toBeVisible();
    const s = await speicher(page);
    expect(s[KOPIE]).toBe('kaputt');
    expect(L.ladeSpielstand(s[STAND])).toMatchObject({ defekt: false, state: { name: '', xp: 0 } });
    await page.reload();
    await expect(page.locator('#screen-name')).toBeVisible();
    await expect(schirm(page)).toBeHidden();
    expect((await speicher(page))[KOPIE]).toBe('kaputt');
  });
});

test('KB14: ohne gemerkte Auswahl startet die App normal, alle drei Modi laufen', async ({ page }) => {
  const s = { ...stand19(), changelogSeenVersion: '999.0', profil: profilFuer(5, 2099) };
  s.settings.inputMode = 'tap'; // ohne Rückfrage „Wie antworten?“
  ['blitzConfig', 'trainingConfig', 'turnierConfig'].forEach(k => delete s[k]);
  const fehler = sammleFehler(page);
  await oeffne(page, { [STAND]: JSON.stringify(s) });
  await expect(page.locator('#screen-home')).toBeVisible();
  expect(await page.evaluate(() => [state.name, state.xp])).toEqual(['Testkind', 120]);
  const start = {
    training: async () => {
      await page.locator('#reihe-grid .training-reihe-btn[data-reihe="7"]').click();
      await page.locator('#start-training-btn').click();
    },
    blitz: () => page.locator('#blitz-start-btn').click(),
    turnier: () => page.locator('#turnier-modal button:has-text("Los geht")').click(),
  };
  for (const modus of Object.keys(start)) { // Marathon zuletzt: Er würde nach dem Neuladen weiterlaufen
    await zuModus(page, modus);
    await start[modus]();
    await laeuft(page);
    if (modus === 'turnier') break;
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
  }
  expect(fehler).toEqual([]);
});
