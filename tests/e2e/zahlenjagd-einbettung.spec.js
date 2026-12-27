// Zahlenjagd im Trainer (Spec „Zahlenjagd Design“, T16, T17, T19, T20). T18 steht in offline.spec.js.
const { test, expect } = require('./fixtures');
const { frischerStart, zuSpiel } = require('./helfer/start');
const J = require('../../zahlenjagd/jagd-logic.js');

const spiel = page => page.frameLocator('#game-frame');
const knopf = (page, name) => spiel(page).getByRole('button', { name, exact: true });
const karten = page => page.locator('#spiele-karten .game-card').evaluateAll(l => l.map(k => k.dataset.game));
const imSpiel = (page, fn, arg) => page.evaluate(([fn, arg]) => document.getElementById('game-frame').contentWindow.eval(`(${fn})`)(arg), [fn.toString(), arg]);
async function starteWelle(page, n = 1) {
  await spiel(page).getByRole('button', { name: new RegExp(`^Stufe ${n}`) }).click();
  const weg = knopf(page, 'Überspringen');
  if (await weg.isVisible()) await weg.click();
  await knopf(page, 'Los').click();
}

test.describe('T16: Karte und Stufen je Klasse', () => {
  for (const klasse of [1, 2, 5, null]) test(`Klasse ${klasse || 'nicht gewählt'}: keine Karte`, async ({ page }) => {
    await frischerStart(page, { klasse: klasse || 5 });
    if (!klasse) await page.evaluate(() => { state.profil.klasse = null; });
    await page.evaluate(() => showScreen('spiele'));
    expect(await karten(page)).toEqual(['invader', 'jnr']);
  });
  for (const klasse of [3, 4]) test(`Klasse ${klasse}: Karte nach Lumo, drei Stufen`, async ({ page }) => {
    await frischerStart(page, { klasse });
    await page.evaluate(() => showScreen('spiele'));
    expect(await karten(page)).toEqual(['invader', 'jnr', 'jagd']);
    const karte = page.locator('.game-card[data-game="jagd"]');
    await expect(karte.locator('.game-card-title')).toHaveText('Zahlenjagd');
    await expect(karte.locator('.game-card-sub')).toHaveText('Fang die richtigen Zahlen');
    await expect(karte.locator('.spiel-symbol svg')).toBeVisible();
    await zuSpiel(page, 'jagd');
    await expect(spiel(page).locator('body')).toBeVisible();
    await expect(spiel(page).locator('[data-stufe]')).toHaveCount(3);
  });
  test('Wechsel nach Klasse 5 und zurück: Karte weg und wieder da, Rekorde bleiben', async ({ page }) => {
    await frischerStart(page, { klasse: 4 });
    const alt = JSON.stringify({ v: 1, tutorialGesehen: true, rekorde: { 2: { medaillen: 2, fehler: 4 } } });
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [J.SPEICHER, alt]);
    for (const [klasse, da] of [[5, false], [4, true]]) {
      await page.evaluate(k => { state.profil.klasse = k; saveState(); }, klasse);
      await page.reload();
      await page.evaluate(() => showScreen('spiele'));
      expect((await karten(page)).includes('jagd')).toBe(da);
      expect(await page.evaluate(k => localStorage.getItem(k), J.SPEICHER)).toBe(alt);
    }
  });
});

test.describe('Kachel „Spiele“ auf der Startseite', () => {
  const sub = async (page, klasse, stand) => {
    await frischerStart(page, { klasse: klasse || 5 });
    if (!klasse) await page.evaluate(() => { state.profil.klasse = null; });
    await page.evaluate(s => { Object.assign(state, s); updateHomeUI(); }, stand);
    return page.locator('#kachel-spiele-sub').innerText();
  };
  const OHNE_SERIE = { streak: 0, stars: 0, gameSecondsLeft: 0 }, OHNE_STERNE = { ...OHNE_SERIE, streak: 5 };
  for (const klasse of [3, 4]) test(`Klasse ${klasse}: kein Schloss, solange die Zahlenjagd offen ist`, async ({ page }) => {
    expect(await sub(page, klasse, OHNE_SERIE)).toBe('Zahlenjagd geht immer');
    expect(await sub(page, klasse, OHNE_STERNE)).toBe('Zahlenjagd geht immer');
    expect(await sub(page, klasse, { ...OHNE_STERNE, stars: 1 })).toBe('10 min Stern-Zeit');
  });
  test('der Text folgt der Zugangsregel der Zahlenjagd', async ({ page }) => {
    await frischerStart(page, { klasse: 3 });
    await page.evaluate(() => { GAME_RULES.jagd.nachRundeHeute = true; state.lastRoundDate = null; updateHomeUI(); });
    await expect(page.locator('#kachel-spiele-sub')).toHaveText('🔒 ab 3 Tagen Serie');
  });
  for (const klasse of [1, 2, 5, null]) test(`Klasse ${klasse || 'nicht gewählt'}: wie bisher`, async ({ page }) => {
    expect(await sub(page, klasse, OHNE_SERIE)).toBe('🔒 ab 3 Tagen Serie');
    expect(await sub(page, klasse, OHNE_STERNE)).toBe('🔒 keine Stern-Zeit');
  });
});

for (const lage of ['in der laufenden Welle', 'bei offener Erklärung']) test(`T17: Schließen ${lage} meldet keinen Fehler`, async ({ page }) => {
  const fehler = []; page.on('pageerror', e => fehler.push(e.message));
  await frischerStart(page, { klasse: 3 });
  await zuSpiel(page, 'jagd');
  if (lage === 'in der laufenden Welle') await starteWelle(page);
  else {
    await spiel(page).getByRole('button', { name: /^Stufe 1/ }).click();
    await expect(knopf(page, 'Überspringen')).toBeVisible();
  }
  // Beim Schließen meldet der Browser dem Spiel visibilitychange, wenn der Rahmen schon unsichtbar ist.
  await page.evaluate(() => {
    const w = document.getElementById('game-frame').contentWindow;
    document.getElementById('game-overlay').style.display = 'none';
    Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => true });
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    document.getElementById('game-overlay').style.display = '';
  });
  await page.locator('#game-overlay-close').click();
  await expect(page.locator('#game-overlay')).toBeHidden();
  await page.waitForTimeout(200);
  expect(fehler).toEqual([]);
});

test.describe('T16: Thema', () => {
  for (const thema of ['tag', 'nacht', 'sterne', 'dino']) test(`${thema} wie in der App`, async ({ page }) => {
    await frischerStart(page, { klasse: 3 });
    await page.evaluate(t => { state.settings.hintergrund = t; themaAnwenden(); }, thema);
    await zuSpiel(page, 'jagd');
    await expect(spiel(page).locator('html')).toHaveAttribute('data-thema', await page.locator('html').getAttribute('data-thema'));
    await expect(spiel(page).locator('html')).toHaveAttribute('data-thema', thema);
  });
  test.describe('Auto', () => {
    test.use({ autoThema: null });
    for (const [uhr, thema] of [['12:00', 'tag'], ['22:00', 'nacht']]) test(`um ${uhr}: ${thema}`, async ({ page }) => {
      await page.clock.install({ time: new Date(`2026-12-10T${uhr}:00`) });
      await frischerStart(page, { klasse: 3 });
      await zuSpiel(page, 'jagd');
      await expect(spiel(page).locator('html')).toHaveAttribute('data-thema', thema);
    });
  });
});

test('T16: fremde und unsinnige Nachrichten ändern nichts, eine gültige wirkt erst nach der Runde', async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => { state.settings.hintergrund = 'tag'; themaAnwenden(); });
  await zuSpiel(page, 'jagd');
  await expect(spiel(page).locator('[data-stufe]')).toHaveCount(3);
  for (const stufen of ['1', [], [4]]) await page.evaluate(s => sendToGameFrame({ type: 'jagd:init', stufen: s, thema: 'dino' }), stufen);
  // Fremde Adresse, richtige Quelle (nachgebaut, weil der Test nur localhost erreicht)
  await imSpiel(page, () => window.dispatchEvent(new MessageEvent('message', { origin: 'https://fremd.example', source: window.parent, data: { type: 'jagd:init', stufen: [1], thema: 'dino' } })));
  // Aus dem Spiel selbst statt vom Trainer: falsche Quelle
  await imSpiel(page, () => window.postMessage({ type: 'jagd:init', stufen: [1], thema: 'dino' }, location.origin));
  await page.waitForTimeout(100);
  await expect(spiel(page).locator('[data-stufe]')).toHaveCount(3);
  await expect(spiel(page).locator('html')).toHaveAttribute('data-thema', 'tag');

  await starteWelle(page);
  await page.evaluate(() => sendToGameFrame({ type: 'jagd:init', stufen: [1, 2], thema: 'gibtsnicht' }));
  await page.waitForTimeout(100);
  await expect(spiel(page).locator('#spiel')).toBeVisible();
  await expect(spiel(page).locator('html')).toHaveAttribute('data-thema', 'tag');
  await knopf(page, 'Pause').click();
  await knopf(page, 'Runde beenden').click();
  await expect(spiel(page).locator('[data-stufe]')).toHaveCount(2);
  await expect(spiel(page).locator('html')).toHaveAttribute('data-thema', 'nacht');
});

test('T17, T20: eine ganze Runde lässt den Spielstand der App unverändert und fragt nur die eigene Adresse', async ({ page }) => {
  const fremd = [];
  page.on('request', r => { if (new URL(r.url()).hostname !== 'localhost' && !r.url().startsWith('data:')) fremd.push(r.url()); });
  await page.clock.install();
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => { state.stars = 2; state.gameSecondsLeft = 300; state.streak = 4; saveState(); showScreen('spiele'); });
  const lies = () => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')));
  const vorher = await lies();
  await zuSpiel(page, 'jagd');
  await starteWelle(page);
  for (let w = 0; w < 5; w++) {
    if (w) await knopf(page, 'Los').click();
    await page.clock.runFor(400); // Schutz vor Doppeltipps nach dem Dialog
    for (let i = 0; i < 6; i++) {
      const fang = () => imSpiel(page, () => {
        const z = runde.zahlen.find(z => JagdLogic.passt(runde.regel, z.zahl));
        if (z) z.el.click();
        return !!z;
      });
      let versuche = 0;
      while (!(await fang())) { expect(versuche++).toBeLessThan(60); await page.clock.runFor(300); }
    }
    await page.clock.runFor(1000);
  }
  await expect(spiel(page).locator('#ende')).toBeVisible();
  await expect(page.locator('#game-overlay-timer')).toBeHidden();
  await page.evaluate(() => closeGame());
  expect(await lies()).toEqual(vorher);
  expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft, state.streak])).toEqual([2, 300, 4]);
  expect(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).rekorde[1].medaillen, J.SPEICHER)).toBe(3);
  expect(fremd).toEqual([]);
});

test('T17: mitten in der Runde schließen: neu geöffnet kommt die Stufenwahl, kein Rekord', async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await zuSpiel(page, 'jagd');
  await starteWelle(page);
  await page.locator('#game-overlay button').first().click();
  await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  expect(await page.evaluate(() => document.getElementById('game-frame').src)).toBe('about:blank');
  await zuSpiel(page, 'jagd');
  await expect(spiel(page).locator('#stufen')).toBeVisible();
  await expect(spiel(page).getByText('Noch nicht gespielt')).toHaveCount(3);
});

test('T19: „Alle Daten zurücksetzen“ löscht Rekorde und Tutorial-Merker, Abbrechen nicht', async ({ page }) => {
  await frischerStart(page);
  const alt = JSON.stringify({ tutorialGesehen: true, rekorde: { 1: { medaillen: 3, fehler: 0 } } });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [J.SPEICHER, alt]);
  const lies = () => page.evaluate(k => localStorage.getItem(k), J.SPEICHER);
  page.once('dialog', d => d.dismiss());
  await page.evaluate(() => resetAll());
  expect(await lies()).toBe(alt);
  page.once('dialog', d => d.accept());
  await page.evaluate(() => resetAll());
  expect(await lies()).toBeNull();
});
