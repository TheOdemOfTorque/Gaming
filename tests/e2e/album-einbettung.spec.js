// Dino-Sammelalbum, Teil 3: Kachel, Eier in der Auswahl, Karte nach der Runde
// (Spec „Dino-Sammelalbum Design“, Abschnitt 5, A19 bis A21; Testfälle DE1 bis DE10, DB15).
const { test, expect } = require('./fixtures');
const { fach, lies, start, runde, rundeZuEnde } = require('./helfer/album');
const { uhrAnhalten, blitzMinuteAblaufen } = require('./helfer/uhr-schritte');
const { pruefeKontrast } = require('./helfer/bild-kontrast');

const SATT = 'Für heute ist das Ei satt. Morgen geht es weiter.';
const da = (tag = '2026-12-20') => fach(10, { da: tag });
const karte = page => page.locator('#ei-karte');
// Welches Bild: Dino oder Ei mit Rissstufe (Risse sind der einzige dunkle Strich im Ei)
const bild = loc => loc.locator('svg').last().evaluate(svg => {
  if (svg.getAttribute('viewBox') !== '0 0 84 112') return 'dino';
  const riss = svg.querySelector('path[stroke="#3b3348"]');
  return 'ei:' + (riss ? riss.getAttribute('d') : '');
});

// Training oder Marathon mit festen neuen Aufgaben: je Eintrag { id, neu } so viele Punkte wie „neu“
async function spiele(page, bereich, aufgaben, modus = 'training') {
  await runde(page, modus, bereich, bereich === 'einmaleins' ? 7 : undefined);
  await page.evaluate(auf => {
    const nr = game.qCount;
    const setze = (q, i) => { const a = auf[Math.min(i, auf.length - 1)]; if (game.bereich === 'einmaleins') Object.assign(q, { a: a[0], b: a[1] }); else Object.assign(q, { paket: a[0], key: a[1] }); };
    window.__alt = window.__alt || nextQuestion;
    setze(game.q, 0);
    nextQuestion = () => { window.__alt(); if (game.active && game.q && !game.answered) setze(game.q, game.qCount - nr); };
  }, aufgaben);
}
const zurueck = page => page.evaluate(() => { if (window.__alt) nextQuestion = window.__alt; });
async function training(page, bereich, aufgaben) {
  await spiele(page, bereich, aufgaben);
  await rundeZuEnde(page);
  await zurueck(page);
}
const k = (paket, ...keys) => keys.map(x => [paket, x]);

test('DE3: Kachel in jeder Klasse, mit und ohne Dino, unter Knobeln und Spiele', async ({ page }) => {
  await start(page);
  const kachel = page.locator('#kachel-album');
  for (const [klasse, n] of [[1, 10], [2, null], [3, 30], [4, 30], [5, 53]]) {
    await page.evaluate(k => waehleKlasse(k), klasse);
    await expect(kachel).toContainText(n ? `${n} Eier warten auf dich` : /2[06] Eier warten auf dich/);
  }
  await page.evaluate(d => { state.album.faecher = Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['plus:P' + (i + 1), d])); waehleKlasse(3); }, da());
  await expect(kachel).toContainText('9 von 30 geschlüpft');
  const y = async sel => (await page.locator(sel).boundingBox()).y;
  expect(await y('#kachel-album')).toBeGreaterThan(await y('#kachel-spiele'));
  expect(await y('#kachel-album')).toBeGreaterThan(await y('#level-karte'));
});

test('DE1: Kachel, Auswahl und Album zeigen dieselbe Stufe; Reihen über 10 haben kein Ei', async ({ page }) => {
  const faecher = { 'plus:P6': 1, 'plus:P7': 4, 'plus:P8': 7, 'plus:P9': 10, 'plus:P10': da(), 'reihe:2': 1, 'reihe:3': 4, 'reihe:4': 7, 'reihe:5': 10, 'reihe:6': da(), 'quadrat:Q1': 7, 'dezimalbrueche:U4': da() };
  await start(page, { klasse: 5, faecher });
  await page.evaluate(() => { state.settings.grosses1x1 = true; showScreen('album'); });
  const imAlbum = {};
  for (const id of Object.keys(faecher).concat('plus:P1', 'reihe:1')) imAlbum[id] = await bild(page.locator(`.album-fach[data-ei="${id}"]`));
  expect(new Set(['plus:P1', 'plus:P6', 'plus:P7', 'plus:P8', 'plus:P9', 'plus:P10'].map(id => imAlbum[id])).size).toBe(6);
  for (const bereich of ['plus', 'quadrat', 'dezimalbrueche']) {
    await page.evaluate(b => { oeffnePM(b); zeigePMPicker('training'); document.getElementById('pm-mehr').open = true; }, bereich);
    for (const id of Object.keys(imAlbum).filter(i => i.startsWith(bereich + ':'))) {
      expect(await bild(page.locator(`.paket-btn[data-paket="${id.split(':')[1]}"]`)), id).toBe(imAlbum[id]);
    }
    await page.evaluate(() => schliessePMPicker());
  }
  await page.evaluate(() => { showScreen('einmaleins'); showTrainingPicker(); });
  for (const id of Object.keys(imAlbum).filter(i => i.startsWith('reihe:'))) {
    expect(await bild(page.locator(`[data-reihe="${id.slice(6)}"]`)), id).toBe(imAlbum[id]);
  }
  await expect(page.locator('[data-reihe="20"]')).toBeVisible();
  await expect(page.locator('[data-reihe="11"] svg, [data-reihe="20"] svg')).toHaveCount(0);
  await page.evaluate(() => { closeTrainingModal(); showScreen('home'); });
  expect(await bild(page.locator('#kachel-album'))).toBe(imAlbum['plus:P9']);
});

test('Im Blitz gibt es keine Punkte, also auch keine Eier in der Auswahl', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { oeffnePM('plus'); zeigePMPicker('blitz'); });
  await expect(page.locator('.paket-btn').first()).toBeVisible();
  await expect(page.locator('.paket-btn svg')).toHaveCount(0);
  await page.evaluate(() => { schliessePMPicker(); zeigePMPicker('turnier'); });
  await expect(page.locator('.paket-btn svg').first()).toBeVisible();
});

test('DE4: die Karte nach dem Training in allen Varianten', async ({ page }) => {
  test.setTimeout(120000);
  await start(page, { uhr: '2027-01-11T15:00:00' });
  await uhrAnhalten(page);
  const heute = '2027-01-11';
  const setze = f => page.evaluate(f => { state.album.faecher = f; }, f);
  const zeilen = async () => (await karte(page).innerText()).split('\n').map(z => z.trim()).filter(Boolean);

  await setze({ 'plus:P5': fach(3) });
  await training(page, 'plus', k('P5', 'a', 'a'));
  expect(await zeilen()).toEqual(['Dein Ei hat einen neuen Riss!', 'Verdoppeln: 4 von 10 geschafft']);

  await setze({ 'plus:P5': fach(4) });
  await training(page, 'plus', k('P5', 'a', 'b'));
  expect(await zeilen()).toEqual(['Dein Ei wird wärmer!', 'Verdoppeln: 6 von 10 geschafft']);

  await setze({ 'plus:P5': fach(4) });
  await training(page, 'plus', k('P5', 'a', 'b', 'c', 'd'));
  expect(await zeilen()).toEqual(['Dein Ei hat einen neuen Riss!', 'Verdoppeln: 8 von 10 geschafft', SATT]);

  await setze({ 'plus:P5': fach(9), 'reihe:7': fach(2) });
  await training(page, 'plus', k('P5', 'a'));
  expect(await zeilen()).toEqual(['Dein Dino will raus!', 'Verdoppeln: 10 von 10 geschafft', 'Ei öffnen']);

  await setze({ 'plus:P5': fach(4) });
  await training(page, 'plus', [['P5', 'a'], ['P4', 'b']]);
  expect(await zeilen()).toEqual(['Dein Ei wird wärmer!', 'Verdoppeln: 5 von 10 geschafft', '1 weiteres Ei hat neue Punkte']);

  await setze({ 'plus:P5': fach(4) });
  await training(page, 'plus', [['P5', 'a'], ['P4', 'b'], ['P3', 'c']]);
  expect((await zeilen()).at(-1)).toBe('2 weitere Eier haben neue Punkte');

  await setze({ 'plus:P5': fach(6, { tag: heute, heute: 4 }) });
  await training(page, 'plus', k('P5', 'neu'));
  expect(await zeilen()).toEqual(['Dein Ei ruht sich aus', 'Verdoppeln: 6 von 10 geschafft', SATT]);

  await setze({ 'plus:P5': fach(6) });
  await training(page, 'plus', k('P5', 'x1'));
  await expect(karte(page)).toBeHidden();
  await expect(karte(page)).toBeEmpty();
});

test('DE4, DE10: Karte im Marathon, zusammen mit neuer Trophäe', async ({ page }) => {
  await start(page, { uhr: true, faecher: { 'reihe:7': 9 }, stand: { achievements: [] } });
  await uhrAnhalten(page);
  await spiele(page, 'einmaleins', [[7, 5], [7, 6]], 'turnier');
  await rundeZuEnde(page, i => i === 0);
  await zurueck(page);
  await expect(karte(page)).toContainText('Dein Dino will raus!');
  await expect(karte(page)).toContainText('7er-Reihe: 10 von 10 geschafft');
  await expect(page.locator('#new-achievements')).toBeVisible();
});

test('DE5: keine Karte nach Blitz, auch keine von vorher', async ({ page }) => {
  await start(page, { uhr: true });
  await uhrAnhalten(page);
  await training(page, 'plus', k('P4', 'a'));
  await expect(karte(page)).toBeVisible();
  await page.evaluate(() => startGame('blitz', null, 'plus'));
  await page.evaluate(() => document.getElementById('choice-' + game.q.choices.indexOf(game.q.ans)).click());
  expect(await page.evaluate(() => game.correct)).toBe(1);
  await blitzMinuteAblaufen(page);
  await expect(page.locator('#screen-results')).toBeVisible();
  await expect(karte(page)).toBeHidden();
});

test('DE6: „Ei öffnen“ öffnet das Ei der Karte, das andere volle steht danach oben', async ({ page }) => {
  await start(page, { uhr: true, faecher: { 'plus:P1': 10, 'plus:P5': 9, 'plus:P4': 2 } });
  await uhrAnhalten(page);
  await training(page, 'plus', [['P5', 'a'], ['P4', 'b']]);
  await page.clock.resume();
  await karte(page).getByRole('button', { name: 'Ei öffnen' }).click();
  await page.keyboard.press('Escape'); // abgebrochen: wieder auf der Ergebnisseite
  await expect(page.locator('#screen-results')).toBeVisible();
  await karte(page).getByRole('button', { name: 'Ei öffnen' }).click();
  for (let i = 0; i < 3; i++) await page.locator('#schluepf-ei').click();
  await expect(page.locator('#schluepf-titel')).toHaveText('Ankylosaurus!');
  await page.locator('#schluepf-kennen').click();
  await page.locator('#steckbrief-album').click();
  await expect(page.locator('#screen-album')).toBeVisible();
  await expect(page.locator('#album-naechstes')).toHaveAttribute('data-ei', 'plus:P1');
  // DE2: ohne Neuladen überall der neue Stand
  await page.evaluate(() => { oeffnePM('plus'); zeigePMPicker('training'); document.getElementById('pm-mehr').open = true; });
  expect(await bild(page.locator('.paket-btn[data-paket="P5"]'))).toBe('dino');
  await page.evaluate(() => { schliessePMPicker(); showScreen('home'); });
  await expect(page.locator('#kachel-album')).toContainText('1 von 30 geschlüpft');
});

test('DE6: „weitere Eier“ führt ins Album', async ({ page }) => {
  await start(page, { uhr: true });
  await uhrAnhalten(page);
  await training(page, 'plus', [['P5', 'a'], ['P4', 'b']]);
  await karte(page).getByRole('button', { name: '1 weiteres Ei hat neue Punkte' }).click();
  await expect(page.locator('#screen-album')).toBeVisible();
});

test('DE7: nach dem Fortsetzen zählt für die Karte nur, was danach dazukam', async ({ page }) => {
  await start(page, { uhr: true });
  await uhrAnhalten(page);
  for (const neu of [true, false]) {
    await page.evaluate(() => { state.album.faecher = {}; });
    await spiele(page, 'plus', k('P4', 'a'), 'turnier');
    await page.evaluate(() => { const i = game.q.choices.indexOf(game.q.ans); document.getElementById('choice-' + i).click(); });
    await page.reload();
    await page.locator('#weiter-btn').click();
    await page.evaluate(() => { game.lives = 1; });
    await page.evaluate(n => { Object.assign(game.q, { paket: 'P4', key: n ? 'b' : 'a' }); }, neu);
    await rundeZuEnde(page, i => i === 0);
    if (neu) await expect(karte(page)).toContainText('Dein Ei wird wärmer!');
    else await expect(karte(page)).toBeHidden();
  }
});

for (const [breite, hoehe] of [[320, 568], [734, 343]]) {
  test(`DE8: Ergebnisseite mit Karte bei ${breite} × ${hoehe}`, async ({ page }) => {
    await start(page, { uhr: true, faecher: { 'plus:P7': 9 } });
    await page.setViewportSize({ width: breite, height: hoehe });
    await uhrAnhalten(page);
    await training(page, 'plus', [['P7', 'a'], ['P4', 'b']]);
    for (const b of [karte(page).getByRole('button', { name: 'Ei öffnen' }), karte(page).getByRole('button', { name: /weiteres Ei/ }), page.locator('#results-again-btn')]) {
      await b.click({ trial: true });
      const r = await b.boundingBox();
      expect(r.height).toBeGreaterThanOrEqual(44);
      expect(r.x + r.width).toBeLessThanOrEqual(breite);
    }
    const [a, b] = [await karte(page).boundingBox(), await page.locator('#results-again-btn').boundingBox()];
    expect(a.y + a.height).toBeLessThanOrEqual(b.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('Auswahl der Reihen und Pakete bleibt bei 320 px Breite lesbar', async ({ page }) => {
  await start(page, { faecher: { 'reihe:7': da(), 'reihe:8': 7, 'plus:P7': da() }, stand: { trainingConfig: { reihen: [7], alleReihen: false, rechenart: 'mult' } } });
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [oeffne, sel] of [["showScreen('einmaleins'); showTrainingPicker()", '.training-reihe-btn'], ["oeffnePM('plus'); zeigePMPicker('training')", '.paket-btn']]) {
    await page.evaluate(oeffne);
    const zuBreit = await page.locator(sel).evaluateAll(l => l.filter(b => b.offsetParent && [b, ...b.querySelectorAll('div, span')].some(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')).map(b => b.textContent));
    expect(zuBreit).toEqual([]);
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active')));
  }
});

for (const thema of ['tag', 'nacht', 'dino', 'sterne']) {
  test(`DB15: Kontrast im Thema ${thema}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page, { klasse: 5, uhr: true, faecher: { 'plus:P4': 10, 'plus:P5': 9, 'komma:D2': 7, 'minus:P7': da() } });
    await page.evaluate(t => setzeHintergrund(t), thema);
    const pruefe = async sel => { const b = await pruefeKontrast(page, sel); expect(b.schlecht ?? b.fehler ?? b, sel).toEqual([]); };
    await pruefe('#kachel-album');
    await page.evaluate(() => showScreen('album'));
    await pruefe('#screen-album');
    for (const [id, sel] of [['komma:D2', '#ei-blatt'], ['minus:P7', '#steckbrief'], ['plus:P4', '#schluepfen']]) {
      await page.locator(`.album-fach[data-ei="${id}"]`).click();
      await pruefe(sel);
      await page.keyboard.press('Escape');
    }
    await page.locator('#album-fragezeichen').click();
    await pruefe('#album-hilfe');
    await page.keyboard.press('Escape');
    await uhrAnhalten(page);
    await training(page, 'plus', [['P5', 'a'], ['P1', 'b']]);
    await pruefe('#ei-karte');
  });
}

test('DE9: das Album ändert XP, Sterne, Serie, Trophäen, Rekorde und Statistik nicht', async ({ page }) => {
  test.setTimeout(90000);
  await start(page, { uhr: '2027-01-11T15:00:00' });
  await uhrAnhalten(page);
  const stand = () => page.evaluate(() => { const s = JSON.parse(JSON.stringify(state)); delete s.album; return s; });
  const vorher = await stand();
  // Vergleich mit einer App, in der das Album nichts tut
  const spieleMit = async (faecher, mitAlbum) => {
    await page.evaluate(([s, f, mit]) => {
      window.__antwort = window.__antwort || AlbumLogic.antwort;
      AlbumLogic.antwort = mit ? window.__antwort : () => {};
      state = Object.assign(JSON.parse(JSON.stringify(s)), { album: { eingefuehrt: true, faecher: f } });
      trainedSet = new Set(state.trainedReihen); Math.random = () => 0.3; saveState();
    }, [vorher, faecher, mitAlbum]);
    for (const modus of ['training', 'turnier', 'blitz']) {
      await runde(page, modus, 'einmaleins', 7);
      if (modus === 'blitz') { await page.evaluate(() => document.getElementById('choice-' + game.q.choices.indexOf(game.q.ans)).click()); await blitzMinuteAblaufen(page); }
      else await rundeZuEnde(page, i => i !== 2 && i < 8);
      await expect(page.locator('#screen-results')).toBeVisible();
    }
    const s = await stand();
    s.uebungSek = Math.round(s.uebungSek / 30); // läuft mit den Schritten der Testuhr
    return s;
  };
  const ohne = await spieleMit({}, false);
  expect(ohne.xp).toBeGreaterThan(vorher.xp);
  expect(await spieleMit({}, true)).toEqual(ohne);
  expect(await page.evaluate(() => Object.keys(state.album.faecher).length)).toBeGreaterThan(0);
  expect(await spieleMit(Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['reihe:' + (i + 1), da()])), true)).toEqual(ohne);
});

test('DB19: Blitz mit Rangliste, Lernstand und Spielzeit senden nichts vom Album', async ({ page }) => {
  const anfragen = [];
  await start(page, { uhr: true, faecher: { 'plus:P5': da(), 'reihe:7': da(), 'plus:P4': 9 },
    stand: { mp: { enabled: true, groupCode: 'EINS-0001', nickname: 'Mia', token: 'x', pendingUploads: [] } } });
  await page.route(u => u.hostname !== 'localhost', r => { anfragen.push(r.request().url() + ' ' + (r.request().postData() || '')); return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"entries":[],"challenges":[]}' }); });
  await uhrAnhalten(page);
  await runde(page, 'blitz', 'plus');
  await page.evaluate(() => { const i = game.q.choices.indexOf(game.q.ans); document.getElementById('choice-' + i).click(); });
  await blitzMinuteAblaufen(page);
  await expect(page.locator('#screen-results')).toBeVisible();
  await page.evaluate(() => { mpUploadProgress(); mpUploadSession('training', 5); mpShowLeaderboard(null, 'plus'); });
  const wege = () => anfragen.map(a => new URL(a.split(' ')[0]).pathname.split('/')[2]);
  for (const weg of ['blitz-runden', 'leaderboard', 'sessions', 'progress']) await expect.poll(wege).toContain(weg);
  const namen = await page.evaluate(() => Object.values(DINOS.L).flat().map(d => d[0]));
  expect(namen.length).toBeGreaterThanOrEqual(53);
  for (const a of anfragen) {
    expect(a.startsWith(await page.evaluate(() => MP_API) + '/api/')).toBe(true);
    expect(a).not.toMatch(/album|faecher|dino/i);
    expect(namen.filter(n => a.includes(n))).toEqual([]);
  }
});

test('Erstes Öffnen über „Ei öffnen“: Danach kommt die Einführung', async ({ page }) => {
  await start(page, { uhr: true, eingefuehrt: false, faecher: { 'plus:P5': 9 } });
  await uhrAnhalten(page);
  await training(page, 'plus', k('P5', 'a'));
  await page.clock.resume();
  await page.locator('#ei-oeffnen').click();
  for (let i = 0; i < 3; i++) await page.locator('#schluepf-ei').click();
  await page.locator('#schluepf-album').click();
  await expect(page.locator('#album-hilfe')).toBeVisible();
  await page.locator('#hilfe-ueberspringen').click();
  expect((await lies(page)).album.eingefuehrt).toBe(true);
});
