// Dino-Sammelalbum, Teil 1: Punkte entstehen beim Rechnen und bleiben gespeichert
// (Spec „Dino-Sammelalbum Design“, A3 bis A9 und A18; Testfälle JDB1 bis JDB6, DB20, DB21).
// Die Regeln selbst prüft tests/unit/album-logic.test.js.
const { test, expect } = require('./fixtures');
const { BEREICHE, lies, punkte, start, runde, antworte, offen } = require('./helfer/album');

const summe = async page => Object.values((await lies(page)).album.faecher).reduce((n, f) => n + f.punkte.length, 0);
const neuLaden = async page => { await page.reload(); await page.waitForFunction(() => typeof game !== 'undefined'); };

for (const [modus, erwartet] of [['training', 1], ['turnier', 1], ['blitz', 0]]) {
  test(`JDB1, JDB6: ${modus} gibt in jedem Bereich ${erwartet} Punkt, auch wenn die App sofort neu lädt`, async ({ page }) => {
    await start(page, { klasse: 5 });
    for (const [i, bereich] of BEREICHE.entries()) {
      await runde(page, modus, bereich, bereich === 'einmaleins' ? 7 : undefined);
      // Mal 0 zählt nicht, deshalb im Marathon eine feste Aufgabe
      if (bereich === 'einmaleins' && modus !== 'training') await page.evaluate(() => { game.q.a = 7; game.q.b = 4; });
      if (bereich === 'einmaleins' && modus === 'training') await page.evaluate(() => { game.q.b = 4; });
      await antworte(page);
      // Im Blitz speichert die App erst am Ende, deshalb zählt dort der Stand im Speicher der Seite
      if (modus === 'blitz') expect(await page.evaluate(() => [game.correct, state.album.faecher])).toEqual([1, {}]);
      await neuLaden(page);
      if (modus === 'blitz') { expect((await lies(page)).album.faecher).toEqual({}); continue; }
      expect(await summe(page)).toBe(i + 1);
      await page.evaluate(b => { loescheMarathon(b); game = {}; showScreen('home'); }, bereich);
    }
  });
}

test('JDB2: ein Fehler sperrt die Aufgabe auch nach dem Fortsetzen des Marathons', async ({ page }) => {
  await start(page);
  for (const [bereich, id] of [['einmaleins', 'reihe:7'], ['plus', 'plus:P4']]) {
    await runde(page, 'turnier', bereich, 'P4');
    const q = await page.evaluate(b => {
      if (b === 'einmaleins') Object.assign(game.q, { a: 7, b: 4 });
      return game.q;
    }, bereich);
    await antworte(page, false);
    await neuLaden(page);
    await page.locator('#weiter-btn').click();
    await offen(page);
    await page.evaluate(q => { game.q = q; zeigeFrage(q); }, q);
    await antworte(page, true);
    expect(await punkte(page, id)).toBe(0);
    await page.evaluate(b => { stoppeWeiterTimer(); loescheMarathon(b); game = {}; showScreen('home'); }, bereich);
  }
});

test('JDB2: ein Marathon aus einer älteren Fassung ohne Fehlerliste geht weiter', async ({ page }) => {
  await start(page);
  await runde(page, 'turnier', 'plus', 'P4');
  const q = await page.evaluate(() => game.q);
  await antworte(page, false);
  // Beim Verlassen sichert die App den Marathon noch einmal. Deshalb erst beim nächsten Start umschreiben.
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('henry_marathon_plus'));
    if (!s) return;
    delete s.falsch;
    localStorage.setItem('henry_marathon_plus', JSON.stringify(s));
  });
  await neuLaden(page);
  await page.locator('#weiter-btn').click();
  await offen(page);
  // Der alte Stand muss wirklich angekommen sein: Ohne Fehlerliste zählt auch die eben falsch beantwortete Aufgabe.
  expect(await page.evaluate(() => game.albumRunde.falsch)).toEqual([]);
  await page.evaluate(q => { game.q = q; zeigeFrage(q); }, q);
  await antworte(page, true);
  expect(await punkte(page, 'plus:P4')).toBe(1);
});

const RICHTIG = { correct: 1, wrong: 0, consecutiveCorrect: 1 };
const altenStandSetzen = page => page.evaluate(r => {
  const s = JSON.parse(localStorage.getItem('henry_einmaleins'));
  delete s.album; s._version = 19;
  s.questionStats = { 7: { 4: r, 5: r } };
  s.pm.plus.stats = { '8+5': r, '7+6': { ...r, consecutiveCorrect: 0 } };
  localStorage.setItem('henry_einmaleins', JSON.stringify(s));
}, RICHTIG);

test('JDB3: ein Stand aus 2.17 wird einmal umgerechnet, neue Punkte bleiben', async ({ page }) => {
  await start(page);
  await altenStandSetzen(page);
  await neuLaden(page);
  expect(await page.evaluate(() => state.album.faecher)).toEqual({
    'plus:P4': { punkte: ['8+5'], tag: null, heute: 0, da: null },
    'reihe:7': { punkte: ['4', '5'], tag: null, heute: 0, da: null },
  });
  await runde(page, 'training', 'minus', 'P1');
  await antworte(page);
  // Die Statistik ändert sich, das Album richtet sich nicht mehr nach ihr.
  await page.evaluate(() => { state.questionStats = {}; saveState(); });
  await neuLaden(page);
  expect(Object.fromEntries(Object.entries((await lies(page)).album.faecher).map(([id, f]) => [id, f.punkte.length])))
    .toEqual({ 'plus:P4': 1, 'reihe:7': 2, 'minus:P1': 1 });
});

test('JDB4: das Tagesmaß beginnt um Mitternacht Ortszeit neu', async ({ page }) => {
  await start(page, { uhr: '2027-01-10T23:59:00' });
  await runde(page, 'training', 'plus', 'P8');
  await antworte(page);
  const vorher = (await lies(page)).album.faecher['plus:P8'];
  expect(vorher).toMatchObject({ tag: '2027-01-10', heute: 1 });
  await page.clock.fastForward(120000);
  await antworte(page);
  expect((await lies(page)).album.faecher['plus:P8']).toMatchObject({ tag: '2027-01-11', heute: 1 });
});

test.describe('in deutscher Zeit', () => {
  test.use({ timezoneId: 'Europe/Berlin' });
  test('JDB4: um 00:30 Uhr zählt schon der neue Tag, obwohl die Weltzeit noch den alten hat', async ({ page }) => {
    await start(page, { uhr: '2027-01-10T23:30:00Z' });
    await runde(page, 'training', 'plus', 'P8');
    await antworte(page);
    expect((await lies(page)).album.faecher['plus:P8']).toMatchObject({ tag: '2027-01-11', heute: 1 });
  });
});

test('JDB5: Punkte bleiben nach „Runde beenden“', async ({ page }) => {
  await start(page);
  await runde(page, 'training', 'einmaleins', 7);
  await page.evaluate(() => { game.q.b = 4; });
  await antworte(page);
  await page.locator('#runde-beenden-btn').click();
  await neuLaden(page);
  expect(await punkte(page, 'reihe:7')).toBe(1);
});

test('DB20: „Alle Daten zurücksetzen“ leert das Album', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 7 } });
  page.once('dialog', d => d.dismiss());
  await page.evaluate(() => resetAll());
  expect(await punkte(page, 'plus:P4')).toBe(7);
  page.once('dialog', d => d.accept());
  await page.evaluate(() => resetAll());
  expect((await lies(page)).album).toEqual({ eingefuehrt: false, faecher: {} });
});

test('DB21: Sicherung nimmt das Album mit, eine ältere wird einmal umgerechnet', async ({ page }) => {
  const F = { punkte: ['8+5'], tag: '2026-12-27', heute: 1, da: null };
  await start(page, { faecher: { 'plus:P4': F } });
  const sichern = () => page.evaluate(() => JSON.stringify(SicherungLogic.baueSicherung(state, k => localStorage.getItem(k), { appVersion: APP_VERSION, jetzt: new Date() })));
  const holen = text => page.evaluate(t => holeSicherung(SicherungLogic.pruefeSicherung(t)), text);
  const mitAlbum = await sichern();
  await page.evaluate(() => { state.album = AlbumLogic.leeresAlbum(); saveState(); });
  await holen(mitAlbum);
  expect((await lies(page)).album.faecher).toEqual({ 'plus:P4': F });

  const alt = JSON.parse(mitAlbum);
  delete alt.spielstand.album; alt.spielstand._version = 19;
  alt.spielstand.questionStats = { 7: { 4: RICHTIG } };
  await holen(JSON.stringify(alt));
  expect((await lies(page)).album.faecher).toEqual({ 'reihe:7': { punkte: ['4'], tag: null, heute: 0, da: null } });
});

test('A17: nichts aus dem Album geht an den Server', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 7 } });
  const gesendet = [];
  page.on('request', r => { if (r.postData()) gesendet.push(r.postData()); });
  await page.evaluate(() => {
    Object.assign(state.mp, { enabled: true, token: 't', nickname: 'Kind', groupCode: 'G' });
    mpUploadProgress(); mpUploadSession('training', 60);
  });
  await expect.poll(() => gesendet.length).toBeGreaterThan(1);
  expect(gesendet.join('\n')).not.toMatch(/album|faecher|punkte|plus:P4/);
});
