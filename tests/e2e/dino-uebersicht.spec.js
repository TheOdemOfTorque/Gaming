// „Meine Dinos“ im Dino-Album und das Übungs-Ei, das wirklich aufgeht
// (Spec „Dino-Übersicht Design“, MD1 bis MD14; Testfälle ÜD1 bis ÜD30).
const { test, expect } = require('./fixtures');
const { fach, lies, start, rundeZuEnde, runde } = require('./helfer/album');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { pruefeKontrast } = require('./helfer/bild-kontrast');
const { DINOS } = require('../../1x1-trainer/dinos.js');
const AL = require('../../1x1-trainer/album-logic.js');

const da = (tag = '2026-12-20') => fach(10, { da: tag });
const name = id => DINOS.L[AL.EI[id].zeichnung][AL.EI[id].nr][0];
const NAMEN = AL.EIER.map(e => name(e.id));
const ALLE = Object.fromEntries(AL.EIER.map((e, i) => [e.id, da(`2026-${i < 28 ? '11' : '12'}-${String(i % 28 + 1).padStart(2, '0')}`)]));
const ALLE_NEUESTE_ZUERST = Object.keys(ALLE).reverse();
const nackt = t => t.replace(/\u00ad/g, '').trim();

const szene = page => page.locator('#album-szene');
const seite = page => page.locator('#screen-dinos');
const karte = (page, id) => page.locator(`.md-karte[data-dino="${id}"]`);
const karten = page => page.locator('.md-karte').evaluateAll(l => l.map(k => k.dataset.dino));
const erstes = page => page.locator('#md-erstes-ei');
const brief = page => page.locator('#steckbrief');
const briefName = async page => nackt(await page.locator('#steckbrief-titel').textContent());
const album = async page => (await lies(page)).album;
const setze = (page, faecher) => page.evaluate(f => { state.album.faecher = f; saveState(); }, Object.fromEntries(Object.entries(faecher).map(([id, f]) => [id, typeof f === 'number' ? fach(f) : f])));

async function ausgeruht(page) {
  if (await page.locator('.ruht').count()) await page.waitForTimeout(450);
  if (await page.locator('.ruht').count()) await page.clock.runFor(400);
  await expect(page.locator('.ruht')).toHaveCount(0);
}
async function oeffneAlbum(page) {
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-album').click();
  await expect(page.locator('#screen-album')).toBeVisible();
  await ausgeruht(page);
}
async function oeffneDinos(page) {
  await oeffneAlbum(page);
  await szene(page).click();
  await expect(seite(page)).toBeVisible();
  await ausgeruht(page);
}
const zurueck = page => seite(page).getByRole('button', { name: '← Zurück' }).click();
const daneben = page => page.mouse.click(5, 5);
const SCHLIESSEN = { Knopf: page => page.locator('.album-dialog.active').getByRole('button', { name: 'Zurück' }).click(), Escape: page => page.keyboard.press('Escape'), daneben };
const ganzImBild = loc => loc.evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; });
const SIEBEN = { 'plus:P1': da('2026-12-03'), 'minus:P2': da('2026-12-10'), 'reihe:2': da('2026-12-01'), 'plus:P4': da('2026-12-22'),
  'minus:P1': da('2026-12-05'), 'reihe:10': da('2026-12-15'), 'plus:P3': da('2026-12-04'), 'plus:P5': 6, 'minus:P3': 10 };
const SIEBEN_FOLGE = ['plus:P4', 'reihe:10', 'minus:P2', 'minus:P1', 'plus:P3', 'plus:P1', 'reihe:2'];

// ── Album und Seite ──
test('ÜD1: Landschaft, Zahl und „Meine Dinos ›“ öffnen die Seite, auch mit der Tastatur; das nächste Ei öffnet sein Blatt', async ({ page }) => {
  await start(page, { faecher: SIEBEN });
  const wege = [
    () => szene(page).click({ position: { x: 20, y: 180 } }),
    () => page.locator('#album-kopf b').click(),
    () => szene(page).getByText('Meine Dinos').click(),
    async () => { await szene(page).focus(); await page.keyboard.press('Enter'); },
    async () => { await szene(page).focus(); await page.keyboard.press('Space'); },
  ];
  for (const weg of wege) {
    await oeffneAlbum(page);
    await weg();
    await expect(seite(page)).toBeVisible();
    await expect(seite(page).getByRole('heading', { name: 'Meine Dinos' })).toBeVisible();
  }
  await setze(page, { 'plus:P1': da(), 'plus:P5': 6 });
  await oeffneAlbum(page);
  await page.locator('#album-naechstes').click();
  await expect(page.locator('#ei-blatt')).toBeVisible();
});

test('ÜD2: ein einziger Knopf mit Zahl für Vorleseprogramme', async ({ page }) => {
  await start(page);
  for (const [faecher, klasse, text] of [[{}, 3, '0 von 30'], [{ 'plus:P1': da() }, 3, '1 von 30'], [SIEBEN, 3, '7 von 30'], [ALLE, 5, '53 von 53']]) {
    await page.evaluate(k => { state.profil.klasse = k; }, klasse);
    await setze(page, faecher);
    await oeffneAlbum(page);
    await expect(page.getByRole('button', { name: `${text} Dinos geschlüpft, Meine Dinos`, exact: true })).toHaveCount(1);
    await expect(page.locator('#album-szene button')).toHaveCount(0);
  }
});

test('ÜD3: genau die geschlüpften Dinos, jeder einmal, der neueste zuerst', async ({ page }) => {
  await start(page, { faecher: { 'plus:P1': da(), 'plus:P2': 4 } });
  await oeffneDinos(page);
  expect(await karten(page)).toEqual(['plus:P1']);
  await start(page, { faecher: SIEBEN });
  await oeffneDinos(page);
  expect(await karten(page)).toEqual(SIEBEN_FOLGE);
  expect((await page.locator('.md-karte').allTextContents()).map(nackt)).toEqual(SIEBEN_FOLGE.map(name));
  await start(page, { klasse: 5, faecher: ALLE });
  await oeffneDinos(page);
  expect(await karten(page)).toEqual(ALLE_NEUESTE_ZUERST);
  await expect(page.locator('#screen-dinos [data-ei]')).toHaveCount(0);
});

test('ÜD4: am selben Tag steht der später geschlüpfte vorn, auch nach Neuladen, neuen Punkten und Wiederherstellen', async ({ page }) => {
  await start(page, { faecher: { 'plus:P1': 10, 'plus:P5': 2, 'minus:P2': 10 } });
  for (const id of ['minus:P2', 'plus:P1']) { // zuerst das hintere
    await oeffneAlbum(page);
    await page.locator(`.album-fach[data-ei="${id}"]`).click();
    for (let i = 0; i < 3; i++) await page.locator('#schluepf-ei').click();
    await page.locator('#schluepf-album').click();
  }
  const pruefe = async wann => { await oeffneDinos(page); expect(await karten(page), wann).toEqual(['plus:P1', 'minus:P2']); };
  await pruefe('gleich danach');
  await page.reload();
  await pruefe('neu geladen');
  await page.evaluate(() => { AlbumLogic.antwort(state.album, AlbumLogic.neueRunde(), { bereich: 'plus', paket: 'P5', key: 'neu' }, true, '2026-12-29'); saveState(); });
  await pruefe('anderes Ei mit neuem Punkt');
  const text = await page.evaluate(() => JSON.stringify(SicherungLogic.baueSicherung(state, k => localStorage.getItem(k), { appVersion: APP_VERSION, jetzt: new Date() })));
  await setze(page, {});
  await page.evaluate(t => holeSicherung(SicherungLogic.pruefeSicherung(t)), text);
  await pruefe('wiederhergestellt');
});

test('ÜD5: beide Zahlen wie im Album und auf der Startseite, auch nach dem Wechsel in eine niedrigere Klasse', async ({ page }) => {
  const faecher = { 'plus:P1': da(), 'minus:P1': da('2026-12-21') };
  const pruefe = async () => {
    await page.evaluate(() => showScreen('home'));
    const start = (await page.locator('#kachel-album').innerText()).match(/\d+ von \d+/)[0];
    await oeffneAlbum(page);
    await expect(page.locator('#album-kopf b')).toHaveText(start);
    await szene(page).click();
    await expect(page.locator('.md-zahl')).toHaveText(`${start} geschlüpft. Tipp auf einen Dino!`);
    return start;
  };
  for (const [klasse, zahl] of [[1, '2 von 10'], [3, '2 von 30'], [5, '4 von 53']]) {
    await start(page, { klasse, faecher: klasse === 5 ? { ...faecher, 'bruchrechnen:R4': da('2026-12-22'), 'quadrat:Q2': da('2026-12-23') } : faecher });
    expect(await pruefe()).toBe(zahl);
  }
  await page.evaluate(() => { state.profil.klasse = 1; saveState(); });
  await pruefe();
  expect(await karten(page)).toEqual(['quadrat:Q2', 'bruchrechnen:R4', 'minus:P1', 'plus:P1']);
});

test('ÜD6: Blättern in der Reihenfolge der Seite, über beide Enden', async ({ page }) => {
  await start(page, { faecher: { 'plus:P1': da('2026-12-10'), 'plus:P5': da('2026-12-03'), 'minus:P1': da('2026-12-20') } });
  await oeffneDinos(page);
  const folge = ['minus:P1', 'plus:P1', 'plus:P5'];
  expect(await karten(page)).toEqual(folge);
  await karte(page, folge[0]).click();
  for (const id of [folge[1], folge[2], folge[0]]) { await page.getByRole('button', { name: 'Nächster Dino' }).click(); expect(await briefName(page)).toBe(name(id)); }
  for (const id of [folge[2], folge[1], folge[0]]) { await page.getByRole('button', { name: 'Vorheriger Dino' }).click(); expect(await briefName(page)).toBe(name(id)); }
});

for (const [wie, schliesse] of Object.entries(SCHLIESSEN)) {
  test(`ÜD7: nach dem Blättern (${wie}) ist die Karte des gezeigten Dinos ganz im Bild und hat den Fokus`, async ({ page }) => {
    await start(page, { klasse: 5, faecher: ALLE });
    await page.setViewportSize({ width: 320, height: 568 });
    await oeffneDinos(page);
    await karte(page, ALLE_NEUESTE_ZUERST[0]).click();
    await page.getByRole('button', { name: 'Vorheriger Dino' }).click();
    await ausgeruht(page);
    await expect(page.locator('#steckbrief-album')).toHaveText('Zurück');
    await schliesse(page);
    await expect(brief(page)).toBeHidden();
    await expect(seite(page)).toBeVisible();
    const letzte = karte(page, ALLE_NEUESTE_ZUERST.at(-1));
    await expect(letzte).toBeFocused();
    expect(await ganzImBild(letzte)).toBe(true);
  });
}

test('ÜD8: bei einem Dino keine Pfeile', async ({ page }) => {
  await start(page, { faecher: { 'plus:P1': da() } });
  await oeffneDinos(page);
  await karte(page, 'plus:P1').click();
  await expect(brief(page).locator('.portrait button')).toHaveCount(0);
  await SCHLIESSEN.Knopf(page);
  await expect(karte(page, 'plus:P1')).toBeFocused();
});

test('ÜD9: der Steckbrief aus dem Album bleibt wie bisher, auch direkt nach „Meine Dinos“', async ({ page }) => {
  const imAlbum = ['plus:P1', 'plus:P5', 'minus:P1'];
  await start(page, { faecher: { 'plus:P1': da('2026-12-10'), 'plus:P5': da('2026-12-03'), 'minus:P1': da('2026-12-20') } });
  const pruefe = async () => {
    await page.locator('.album-fach[data-ei="plus:P1"]').click();
    for (const id of [...imAlbum.slice(1), imAlbum[0], imAlbum[1]]) {
      await page.getByRole('button', { name: 'Nächster Dino' }).click();
      expect(await briefName(page)).toBe(name(id));
    }
    await expect(page.locator('#steckbrief-album')).toHaveText('Ins Album');
    await page.locator('#steckbrief-album').click();
    await expect(page.locator('#screen-album')).toBeVisible();
    await expect(page.locator('.album-fach[data-ei="plus:P5"]')).toBeFocused();
  };
  await oeffneAlbum(page);
  await pruefe();
  await oeffneDinos(page);
  await karte(page, 'plus:P5').click();
  await SCHLIESSEN.Knopf(page);
  await zurueck(page);
  await pruefe();
});

test('ÜD10: nach einer Runde führt der Steckbrief ins Album und nicht auf „Meine Dinos“', async ({ page }) => {
  await start(page, { uhr: true, faecher: { 'plus:P1': da(), 'plus:P5': 9 } });
  await oeffneDinos(page);
  await karte(page, 'plus:P1').click();
  await SCHLIESSEN.Knopf(page);
  await uhrAnhalten(page);
  await runde(page, 'training', 'plus', 'P5');
  await page.evaluate(() => { game.sequence.forEach((q, j) => { q.key = 'neu' + j; }); game.q.key = 'neu0'; });
  await rundeZuEnde(page);
  await page.locator('#ei-oeffnen').click();
  await ausgeruht(page);
  for (let i = 0; i < 3; i++) await page.locator('#schluepf-ei').click();
  await page.clock.runFor(1000);
  await page.locator('#schluepf-kennen').click();
  await expect(page.locator('#steckbrief-album')).toHaveText('Ins Album');
  await ausgeruht(page);
  await page.locator('#steckbrief-album').click();
  await expect(page.locator('#screen-album')).toBeVisible();
  await expect(seite(page)).toBeHidden();
});

test('ÜD11: die Ansage endet beim Blättern und bei jedem Schließen', async ({ page }) => {
  await page.addInitScript(() => {
    window.__stopps = 0;
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() { window.__stopps++; }, getVoices: () => [], addEventListener() {}, speaking: true } });
  });
  await start(page, { faecher: { 'plus:P4': da(), 'plus:P5': da() } });
  await oeffneDinos(page);
  for (const [wie, weg] of Object.entries({ Pfeil: p => p.getByRole('button', { name: 'Nächster Dino' }).click(), ...SCHLIESSEN })) {
    if (!await brief(page).isVisible()) await karte(page, 'plus:P4').click();
    await ausgeruht(page);
    await page.locator('#steckbrief-vorlesen').click();
    const vorher = await page.evaluate(() => window.__stopps);
    await weg(page);
    expect(await page.evaluate(() => window.__stopps), wie).toBeGreaterThan(vorher);
  }
});

test('ÜD12: „← Zurück“ führt ins Album, der Fokus liegt auf der Landschaft', async ({ page }) => {
  await start(page, { faecher: SIEBEN });
  await oeffneAlbum(page);
  await page.locator('#album-filter button', { hasText: 'Minus' }).click();
  await szene(page).click();
  await zurueck(page);
  await expect(page.locator('#screen-album')).toBeVisible();
  await expect(szene(page)).toBeFocused();
});

// ── Noch kein Dino ──
const LEER = 'Bei einem Ei 10 Aufgaben schaffen, dann geht es auf und dein erster Dino kommt heraus.';
const VOLL = 'Dein erstes Ei ist voll. Mach es auf, dann kommt dein erster Dino heraus.';
// Zeichnungen zählen ihre inneren Kennungen hoch, deshalb ohne sie vergleichen
const ohneKennung = html => html.replace(/id="[^"]*"|url\(#[^)]*\)/g, '');
const zeigtDino = async (umriss, id) => expect(ohneKennung(await umriss.innerHTML())).toBe(ohneKennung(await umriss.evaluate((u, id) => { const v = document.createElement('div'); v.innerHTML = dinoBild(id); return v.innerHTML; }, id)));
const namenAufSeite = page => page.evaluate(namen => {
  const html = [document.querySelector('.screen.active'), ...document.querySelectorAll('.modal-overlay.active')].map(e => e.outerHTML).join('').replace(/\u00ad/g, '');
  return namen.filter(n => html.includes(n));
}, NAMEN);

for (const klasse of [1, 5]) {
  test(`ÜD13, ÜD18: noch kein Dino in Klasse ${klasse}: Umriss, Text und Knopf gehören zum nächsten Ei, ohne Namen`, async ({ page }) => {
    const hinten = klasse === 1 ? 'minus:P2' : 'minus:P7', erstesEi = klasse === 1 ? 'plus:P1' : 'quadrat:Q1';
    for (const [faecher, ei, text] of [[{}, erstesEi, LEER], [{ [hinten]: 4 }, hinten, LEER], [{ [hinten]: 10, [erstesEi]: 4 }, hinten, VOLL]]) {
      await start(page, { klasse, faecher });
      await oeffneAlbum(page);
      await expect(page.locator('#album-naechstes')).toHaveAttribute('data-ei', ei);
      await szene(page).click();
      await expect(page.locator('#md-leer h2')).toHaveText('Hier wohnen bald deine Dinos');
      await expect(page.locator('#md-leer p')).toHaveText(text);
      await expect(seite(page)).not.toContainText('Tipp auf einen Dino!');
      await zeigtDino(page.locator('#md-leer .umriss'), ei);
      expect(await namenAufSeite(page)).toEqual([]);
      await expect(erstes(page)).toHaveText('Zu meinem ersten Ei');
      await erstes(page).click();
      if (text === LEER) await expect(page.locator('#ei-titel')).toHaveText(AL.EI[ei].titel);
      else await expect(page.locator('#schluepf-titel')).toHaveText('Tipp auf das Ei!');
      expect(await namenAufSeite(page)).toEqual([]);
    }
  });
}

test('ÜD14: Blatt zum ersten Ei auf jedem Weg schließen, danach Fokus auf „Zu meinem ersten Ei“', async ({ page }) => {
  for (const faecher of [{}, { 'plus:P4': 4 }]) {
    await start(page, { faecher });
    await oeffneDinos(page);
    for (const [wie, schliesse] of Object.entries(SCHLIESSEN)) {
      await erstes(page).click();
      await expect(page.locator('#ei-ueben')).toHaveText('Jetzt üben');
      await ausgeruht(page);
      await schliesse(page);
      await expect(page.locator('#ei-blatt'), wie).toBeHidden();
      await expect(seite(page), wie).toBeVisible();
      await expect(erstes(page), wie).toBeFocused();
    }
  }
});

test('ÜD14, ÜD15: auch wenn ein Tipp dem Knopf keinen Fokus gibt (Safari), liegt er danach auf „Zu meinem ersten Ei“', async ({ page }) => {
  await page.addInitScript(() => document.addEventListener('mousedown', e => e.preventDefault(), true));
  for (const faecher of [{}, { 'plus:P4': 10 }]) {
    await start(page, { faecher });
    await oeffneDinos(page);
    await erstes(page).click();
    await expect(erstes(page)).not.toBeFocused();
    await page.keyboard.press('Escape');
    await expect(erstes(page)).toBeFocused();
  }
});

test('ÜD15: volles Ei: Escape nach 0, 1 und 2 Tipps lässt es voll und ungeöffnet', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 10 } });
  await oeffneDinos(page);
  for (const tipps of [0, 1, 2]) {
    await erstes(page).click();
    for (let i = 0; i < tipps; i++) await page.locator('#schluepf-ei').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#schluepfen')).toBeHidden();
    await expect(seite(page)).toBeVisible();
    await expect(erstes(page)).toBeFocused();
    expect((await album(page)).faecher['plus:P4']).toEqual(fach(10));
  }
});

for (const [wie, weg] of Object.entries({
  'Ins Album': page => page.locator('#schluepf-album').click(),
  'Kennenlernen, Ins Album': async page => { await page.locator('#schluepf-kennen').click(); await expect(page.locator('#steckbrief-album')).toHaveText('Ins Album'); await page.locator('#steckbrief-album').click(); },
  Escape: page => page.keyboard.press('Escape'),
})) {
  test(`ÜD16: nach dem Schlüpfen führt „${wie}“ ins Album, „Meine Dinos“ zeigt den Dino`, async ({ page }) => {
    await start(page, { faecher: { 'plus:P4': 10 } });
    await oeffneDinos(page);
    await erstes(page).click();
    for (let i = 0; i < 3; i++) await page.locator('#schluepf-ei').click();
    await expect(page.locator('#schluepf-kennen')).toBeVisible();
    await weg(page);
    await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
    await expect(page.locator('#screen-album')).toBeVisible();
    await szene(page).click();
    expect(await karten(page)).toEqual(['plus:P4']);
    // Danach ist es wieder ein gewöhnlicher Steckbrief dieser Seite
    await karte(page, 'plus:P4').click();
    await SCHLIESSEN.Knopf(page);
    await expect(seite(page)).toBeVisible();
  });
}

test('ÜD17: „Jetzt üben“ übt nur dieses Ei, die gespeicherte Auswahl bleibt', async ({ page }) => {
  await start(page, { uhr: true, faecher: { 'plus:P4': 4 } });
  await page.evaluate(() => { state.pm.plus.pakete = ['P1']; saveState(); });
  await oeffneDinos(page);
  await erstes(page).click();
  await ausgeruht(page);
  await uhrAnhalten(page);
  await page.locator('#ei-ueben').click();
  expect(await page.evaluate(() => [...new Set(game.sequence.map(q => q.paket))])).toEqual(['P4']);
  await rundeZuEnde(page);
  expect((await lies(page)).pm.plus.pakete).toEqual(['P1']);
});

// ── Übungs-Ei und Einführung ──
const hilfe = page => page.locator('#album-hilfe');
const uebungsEi = page => page.locator('#uebungs-ei');
const AUF = ['So geht ein Ei auf!', 'Dieses hier war nur zum Üben und ist leer. In deinen Eiern sitzen Dinos. Rechne, dann knacken sie.'];

test('ÜD19: das Übungs-Ei geht beim dritten Tipp auf und ist leer', async ({ page }) => {
  await start(page);
  await oeffneAlbum(page);
  await page.locator('#album-fragezeichen').click();
  for (const [titel, text] of [['Hier ist ein Übungs-Ei', 'Tipp auf das Ei!'], ['Es knackt!', 'Nochmal!'], ['Gleich!', 'Noch einmal!']]) {
    await expect(page.locator('#hilfe-titel')).toHaveText(titel);
    await expect(page.locator('#hilfe-text')).toHaveText(text);
    await expect(page.locator('#hilfe-weiter')).toBeHidden();
    await uebungsEi(page).click();
  }
  await expect(page.locator('#hilfe-titel')).toHaveText(AUF[0]);
  await expect(page.locator('#hilfe-text')).toHaveText(AUF[1]);
  for (const id of ['#hilfe-titel', '#hilfe-text']) await expect(page.locator(id)).toHaveAttribute('aria-live', 'polite');
  await expect(uebungsEi(page)).toHaveCount(0);
  const offen = hilfe(page).getByRole('img', { name: 'Offenes, leeres Übungs-Ei' });
  await expect(offen).toBeVisible();
  // Schale und Deckel liegen getrennt nebeneinander, ganz im Blatt
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
  for (const [breite, hoehe] of [[1280, 720], [390, 659], [320, 568], [734, 343]]) {
  await page.setViewportSize({ width: breite, height: hoehe });
  const [schale, deckel] = await offen.locator('svg').evaluateAll(l => l.map(s => s.getBoundingClientRect().toJSON()));
  expect(schale.right).toBeLessThanOrEqual(deckel.left + 1);
  const blatt = await hilfe(page).locator('.modal-sheet').evaluate(b => b.getBoundingClientRect().toJSON());
  const text = await page.locator('#hilfe-titel').evaluate(b => b.getBoundingClientRect().toJSON());
  expect(schale.left, `${breite} × ${hoehe}`).toBeGreaterThanOrEqual(blatt.left + 10);
  expect(breite === 734 ? text.left : blatt.right - 10, `${breite} × ${hoehe}`).toBeGreaterThanOrEqual(deckel.right);
  }
});

for (const [breite, hoehe] of [[390, 659], [320, 568]]) for (const womit of ['Maus', 'Finger']) {
  test.describe(`${breite} × ${hoehe}, ${womit}`, () => {
    test.use({ hasTouch: womit === 'Finger', viewport: { width: breite, height: hoehe } });
    test('ÜD20: sechs schnelle Tipps überspringen das offene Ei nicht', async ({ page }) => {
      await start(page, { uhr: true });
      await oeffneAlbum(page);
      await page.locator('#album-fragezeichen').click();
      await ausgeruht(page);
      await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getComputedTiming().endTime !== Infinity).map(a => a.finished.catch(() => {}))));
      await uhrAnhalten(page); // Die Ruhe von 350 ms hängt sonst am Tempo des Rechners
      const b = await uebungsEi(page).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height * 0.8;
      for (let i = 0; i < 6; i++) { await (womit === 'Maus' ? page.mouse.click(x, y) : page.touchscreen.tap(x, y)); await page.clock.runFor(100); }
      await expect(page.locator('#hilfe-titel')).toHaveText(AUF[0]);
      // auch genau auf „Weiter“, solange das Kind schnell weitertippt
      const w = await page.locator('#hilfe-weiter').boundingBox();
      for (let i = 0; i < 6; i++) { await (womit === 'Maus' ? page.mouse.click(w.x + 50, w.y + 20) : page.touchscreen.tap(w.x + 50, w.y + 20)); await page.clock.runFor(100); }
      await expect(page.locator('#hilfe-titel')).toHaveText(AUF[0]);
      await ausgeruht(page);
      await page.locator('#hilfe-weiter').click();
      await expect(page.locator('#hilfe-titel')).toHaveText('Wer ist das?');
    });
  });
}

async function bisZweiteSeite(page) {
  await oeffneAlbum(page);
  await page.locator('#album-fragezeichen').click();
  for (let i = 0; i < 3; i++) await uebungsEi(page).click();
  await page.locator('#hilfe-weiter').click();
}
test('ÜD21, ÜD18: ohne Dino zeigt die Einführung den Umriss aus dem nächsten Ei, ohne Namen', async ({ page }) => {
  for (const [klasse, faecher, ei, wo] of [[1, {}, 'plus:P1', 'Plus: Bis 10'], [5, {}, 'quadrat:Q1'], [3, { 'minus:P3': 4 }, 'minus:P3', 'Minus: Bis 20'], [3, { 'reihe:7': 10, 'plus:P1': 3 }, 'reihe:7']]) {
    await start(page, { klasse, faecher });
    await bisZweiteSeite(page);
    const ort = wo || await page.evaluate(id => `${bereichName(eiBereich(id))}: ${AlbumLogic.EI[id].titel}`, ei);
    await expect(page.locator('#hilfe-titel')).toHaveText('Wer ist das?');
    await expect(hilfe(page).locator('p')).toHaveText(`Diesen Dino kannst du dir als Ersten holen. Er sitzt im Ei „${ort}“. Er bleibt, auch wenn du mal Fehler machst.`);
    await zeigtDino(hilfe(page).locator('.umriss'), ei);
    expect(await namenAufSeite(page)).toEqual([]);
    await page.locator('#hilfe-weiter').click();
    await expect(page.locator('#album-naechstes')).toHaveAttribute('data-ei', ei);
  }
});

test('ÜD22: mit Dinos bleiben Bild und Text wie in 2.19', async ({ page }) => {
  for (const [neuester, faecher, text] of [['plus:P1', { 'plus:P1': da() }, '1 Dino ist schon da, weil du so viel kannst. Er bleibt, auch wenn du mal Fehler machst.'],
    ['minus:P1', { 'plus:P1': da('2026-12-10'), 'minus:P1': da('2026-12-21'), 'plus:P4': da('2026-12-11') }, '3 Dinos sind schon da, weil du so viel kannst. Sie bleiben, auch wenn du mal Fehler machst.']]) {
    await start(page, { faecher });
    await bisZweiteSeite(page);
    await expect(page.locator('#hilfe-titel')).toHaveText('Ist das Ei voll, schlüpft ein Dino');
    await expect(hilfe(page).locator('p')).toHaveText(text);
    await expect(hilfe(page).locator('.umriss')).toHaveCount(0);
    await zeigtDino(hilfe(page).locator('.uebungs-platz .dino'), neuester);
  }
});

test('ÜD23: Einführung und „Meine Dinos“ ändern am Spielstand nur „eingefuehrt“', async ({ page }) => {
  await start(page, { eingefuehrt: false, faecher: { 'plus:P1': da(), 'minus:P1': da(), 'plus:P5': 9 } });
  const vorher = await lies(page);
  await page.locator('#kachel-album').click();
  for (let i = 0; i < 3; i++) await uebungsEi(page).click();
  await page.locator('#hilfe-weiter').click();
  await ausgeruht(page);
  await page.locator('#hilfe-weiter').click();
  await szene(page).click();
  await karte(page, 'plus:P1').click();
  await page.getByRole('button', { name: 'Nächster Dino' }).click();
  await page.locator('#steckbrief-vorlesen').click();
  await SCHLIESSEN.Knopf(page);
  await zurueck(page);
  await page.evaluate(() => saveState());
  vorher.album.eingefuehrt = true;
  expect(await lies(page)).toEqual(vorher);
  await page.reload();
  await oeffneAlbum(page);
  await expect(hilfe(page)).toBeHidden();
});

test('ÜD23: die übersprungene Einführung ändert auch nur „eingefuehrt“', async ({ page }) => {
  for (const tipps of [0, 2]) {
    await start(page, { eingefuehrt: false, faecher: { 'plus:P1': da(), 'plus:P5': 9 } });
    const vorher = await lies(page);
    await page.locator('#kachel-album').click();
    for (let i = 0; i < tipps; i++) await uebungsEi(page).click();
    await page.locator('#hilfe-ueberspringen').click();
    vorher.album.eingefuehrt = true;
    expect(await lies(page)).toEqual(vorher);
  }
});

test('ÜD24: „Überspringen“ nach 0, 1 und 2 Tipps; beim nächsten „?“ ist das Ei wieder ganz', async ({ page }) => {
  await start(page);
  await oeffneAlbum(page);
  let ganz;
  for (const tipps of [0, 1, 2, 3]) {
    await page.locator('#album-fragezeichen').click();
    ganz = ganz || ohneKennung(await uebungsEi(page).innerHTML());
    expect(ohneKennung(await uebungsEi(page).innerHTML())).toBe(ganz);
    await expect(page.locator('#hilfe-titel')).toHaveText('Hier ist ein Übungs-Ei');
    for (let i = 0; i < tipps; i++) await uebungsEi(page).click();
    if (tipps < 3) await page.locator('#hilfe-ueberspringen').click(); else await page.keyboard.press('Escape');
    await expect(hilfe(page)).toBeHidden();
  }
});

// ── Bedienung und Bestand ──
for (const breite of [320, 344, 360, 375, 389, 390, 414, 419, 420, 430, 639, 640, 700, 734, 768, 819, 820, 1024]) {
  test(`ÜD25: Zahl und Text überlappen „Meine Dinos ›“ nicht, ${breite} breit`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 700 });
    await start(page, { klasse: 5 });
    // Manche Geräte setzen dieselbe Schrift bis zu einem halben Pixel je Zeichen breiter
    await page.addStyleTag({ content: '#album-kopf { letter-spacing: 0.53px; } #album-kopf b { letter-spacing: 0.31px; }' });
    for (const faecher of [{}, SIEBEN, ALLE]) {
      await setze(page, faecher);
      await oeffneAlbum(page);
      expect(await page.evaluate(() => {
        const p = document.querySelector('.album-alle').getBoundingClientRect(), r = document.createRange();
        // nur die Schrift selbst: Die Zahl ist ein Block über die ganze Breite
        const kopf = document.getElementById('album-kopf'), zeilen = [kopf.querySelector('b').firstChild, kopf.lastChild].flatMap(t => { r.selectNodeContents(t); return [...r.getClientRects()]; });
        return zeilen.filter(q => q.right > p.left - 2 && q.left < p.right && q.bottom > p.top && q.top < p.bottom + 3).map(q => [q.right - p.left, p.bottom + 3 - q.top]);
      })).toEqual([]);
    }
  });
}
async function ansichten(page, pruefe) {
  await start(page, { klasse: 5 });
  await oeffneDinos(page);
  await pruefe('leer');
  await zurueck(page);
  await ausgeruht(page);
  await pruefe('Album ohne Dino');
  await page.locator('#album-fragezeichen').click();
  for (let i = 0; i < 3; i++) await uebungsEi(page).click();
  await pruefe('offenes Übungs-Ei');
  await page.locator('#hilfe-weiter').click();
  await pruefe('Wer ist das?');
  await page.keyboard.press('Escape');
  for (const [was, faecher] of [['1 Dino', { 'plus:P1': da() }], ['53 Dinos', ALLE]]) {
    await setze(page, faecher);
    await oeffneAlbum(page);
    await pruefe('Album, ' + was);
    await szene(page).click();
    await pruefe(was);
  }
  await page.locator('.md-karte').first().click();
  await pruefe('Steckbrief');
}
// Manche Geräte zeichnen die Buchstaben etwas breiter, der Rechner auf GitHub zum Beispiel um rund 0,7 px je Zeichen.
// Lange Wörter brauchen dafür eine Trennstelle. Auf GitHub kommt der Aufschlag hier noch dazu, zusammen rund 1,4 px.
test('ÜD25: 320 × 568, breitere Buchstaben: Jeder Name im Album passt ins Fach oder hat eine Trennstelle', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await start(page, { klasse: 5 });
  for (const faecher of [{}, ALLE]) {
    await setze(page, faecher);
    await oeffneAlbum(page);
    await page.addStyleTag({ content: '.album-fach .name { letter-spacing: 0.7px; }' });
    const namen = page.locator('.album-fach .name');
    expect(await namen.count()).toBeGreaterThan(40);
    expect(await namen.evaluateAll(alle => alle.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => `${n.textContent}: ${n.scrollWidth} > ${n.clientWidth}`))).toEqual([]);
  }
});

for (const [breite, hoehe] of [[390, 659], [320, 568], [734, 343], [1280, 800]]) {
  test(`ÜD25: ${breite} × ${hoehe}: Knöpfe groß genug, erreichbar, nichts abgeschnitten`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: breite, height: hoehe });
    await ansichten(page, async ansicht => {
      const fehler = await page.evaluate(async () => {
        await Promise.all(document.getAnimations().filter(a => a.effect.getComputedTiming().endTime !== Infinity).map(a => a.finished.catch(() => {})));
        while (document.querySelector('.ruht')) await new Promise(f => setTimeout(f, 50));
        const wurzel = document.querySelector('.modal-overlay.active') || document.querySelector('.screen.active'), raus = [];
        if (document.documentElement.scrollWidth > innerWidth) raus.push('Seite breiter als das Bild');
        wurzel.querySelectorAll('button').forEach(b => {
          if (!b.offsetParent) return;
          b.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          const r = b.getBoundingClientRect(), n = b.id || b.textContent.trim().slice(0, 30);
          if (r.width < 44 || r.height < 44) raus.push(`${n}: ${r.width.toFixed()} × ${r.height.toFixed()}`);
          if (r.left < 0 || r.right > innerWidth + 0.5) raus.push(`${n}: seitlich draußen`);
          if (!b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) raus.push(`${n}: verdeckt`);
        });
        wurzel.querySelectorAll('*').forEach(e => {
          if (e.closest('svg') || !e.offsetParent || ![...e.childNodes].some(k => k.nodeType === 3 && k.textContent.trim())) return;
          if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) raus.push(`„${e.textContent.trim().slice(0, 30)}“ läuft über`);
          if (!e.closest('button')) return;
          const rand = document.createRange(); rand.selectNodeContents(e);
          const t = rand.getBoundingClientRect(), k = e.closest('button').getBoundingClientRect();
          if (t.left < k.left - 0.5 || t.right > k.right + 0.5 || t.bottom > k.bottom + 0.5) raus.push(`„${e.textContent.trim().slice(0, 30)}“ ragt aus dem Knopf`);
        });
        return raus;
      });
      expect([...new Set(fehler)], ansicht).toEqual([]);
    });
  });
}

for (const thema of ['tag', 'nacht', 'dino', 'sterne']) {
  test(`ÜD26: Kontrast im Thema ${thema}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await ansichten(page, async ansicht => {
      await page.evaluate(t => setzeHintergrund(t), thema);
      const b = await pruefeKontrast(page, await page.evaluate(() => '#' + (document.querySelector('.modal-overlay.active') || document.querySelector('.screen.active')).id));
      expect(b.schlecht ?? b.fehler ?? b, ansicht).toEqual([]);
    });
  });
}

test('ÜD27: ganzer Weg nur mit der Tastatur, auch mit 53 Dinos', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari erreicht Knöpfe mit Option+Tab statt Tab');
  await start(page, { klasse: 5, faecher: ALLE, uhr: true });
  const fokusId = () => page.evaluate(() => document.activeElement.id || document.activeElement.dataset.dino || document.activeElement.textContent.trim());
  const sichtbar = () => page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; });
  const bis = async ziel => { for (let i = 0; i < 80; i++) { if (await fokusId() === ziel) return; await page.keyboard.press('Tab'); } throw new Error(ziel + ' nicht erreicht'); };
  await page.locator('#kachel-album').focus();
  await page.keyboard.press('Enter');
  await bis('album-szene');
  expect(await sichtbar()).toBe(true);
  await page.keyboard.press('Enter');
  await bis(ALLE_NEUESTE_ZUERST.at(-1));
  expect(await sichtbar()).toBe(true);
  await page.keyboard.press('Enter');
  for (let i = 0; i < 6; i++) {
    expect(await page.evaluate(() => !!document.activeElement.closest('#steckbrief'))).toBe(true);
    await page.keyboard.press(i < 3 ? 'Tab' : 'Shift+Tab');
  }
  await page.keyboard.press('Escape');
  await expect(karte(page, ALLE_NEUESTE_ZUERST.at(-1))).toBeFocused();
  await seite(page).getByRole('button', { name: '← Zurück' }).focus();
  await page.keyboard.press('Enter');
  await expect(szene(page)).toBeFocused();
  // Übungs-Ei und das leere „Meine Dinos“
  await setze(page, {});
  await page.evaluate(() => showScreen('album'));
  await uhrAnhalten(page);
  await page.locator('#album-fragezeichen').focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  await expect(page.locator('#hilfe-weiter')).toBeFocused();
  await expect(page.locator('#hilfe-titel')).toHaveText(AUF[0]);
  await page.keyboard.press('Enter'); // zu schnell, zählt nicht
  await expect(page.locator('#hilfe-titel')).toHaveText(AUF[0]);
  await ausgeruht(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('#hilfe-titel')).toHaveText('Wer ist das?');
  await page.keyboard.press('Escape');
  await szene(page).focus();
  await page.keyboard.press('Enter');
  await bis('md-erstes-ei');
  expect(await sichtbar()).toBe(true);
});

test('ÜD28: „Bewegung reduzieren“: das Übungs-Ei ist ohne Animation offen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await oeffneAlbum(page);
  await page.locator('#album-fragezeichen').click();
  for (let i = 0; i < 3; i++) await uebungsEi(page).click();
  await expect(hilfe(page).getByRole('img', { name: 'Offenes, leeres Übungs-Ei' })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.effect.target.closest('.album-dialog')).length)).toBe(0);
});

test('ÜD29: ein Doppeltipp löst auf der neuen Ansicht nichts aus', async ({ page }) => {
  await start(page, { klasse: 5, faecher: ALLE, uhr: true });
  await uhrAnhalten(page);
  const doppelt = async (loc, anteil = 0.5) => {
    await ausgeruht(page);
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox(), x = b.x + b.width * anteil, y = b.y + b.height / 2;
    await page.mouse.click(x, y); await page.clock.runFor(100); await page.mouse.click(x, y);
    return [x, y];
  };
  await oeffneAlbum(page);
  const ort = await doppelt(szene(page), 0.3);
  await expect(seite(page)).toBeVisible();
  await expect(brief(page)).toBeHidden();
  await ausgeruht(page); // Der zweite Tipp hätte sonst wirklich eine Karte getroffen
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('.md-karte'), ort)).toBe(true);
  for (const id of ALLE_NEUESTE_ZUERST.slice(0, 4)) {
    await doppelt(karte(page, id));
    await expect(brief(page)).toBeVisible();
    expect(await briefName(page)).toBe(name(id));
    await doppelt(page.locator('#steckbrief-album'));
    await expect(brief(page)).toBeHidden();
  }
  await doppelt(seite(page).getByRole('button', { name: '← Zurück' }));
  await expect(page.locator('#screen-album')).toBeVisible();
  await setze(page, {});
  await oeffneDinos(page);
  await doppelt(erstes(page));
  await expect(page.locator('#ei-blatt')).toBeVisible();
});

test.describe('ohne Netz', () => {
  test.use({ serviceWorkers: 'allow' });
  test('ÜD30: ohne Netz lässt sich „Meine Dinos“ zum ersten Mal öffnen', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'wie offline.spec.js: Service Worker unter Playwright nur in Chromium');
    await start(page, { faecher: SIEBEN });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await context.setOffline(true);
    await page.reload();
    await oeffneDinos(page);
    await expect(page.locator('.md-karte')).toHaveCount(7);
    await context.setOffline(false);
  });
});
