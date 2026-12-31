// Dino-Sammelalbum, Teil 2: Album, Ei-Blatt, Schlüpfen, Steckbrief, Einführung
// (Spec „Dino-Sammelalbum Design“, A11 bis A16; Testfälle DB1 bis DB17).
const { test, expect } = require('./fixtures');
const { fach, lies, punkte, start, antworte, offen, rundeZuEnde } = require('./helfer/album');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { DINOS } = require('../../1x1-trainer/dinos.js');
const AL = require('../../1x1-trainer/album-logic.js');

const da = (tag = '2026-12-20') => fach(10, { da: tag });
const name = id => DINOS.L[AL.EI[id].zeichnung][AL.EI[id].nr][0];
const NAMEN = AL.EIER.map(e => name(e.id));
const ei = (page, id) => page.locator(`[data-ei="${id}"]`);
const kopf = page => page.locator('#album-kopf');
async function oeffneAlbum(page) {
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-album').click();
  await expect(page.locator('#screen-album')).toBeVisible();
  await ausgeruht(page);
}
// Neue Ansichten nehmen 350 ms keine Tipps an (Schutz vor Doppeltipps). Mit angehaltener Uhr vergeht diese Zeit nur hier.
async function ausgeruht(page) {
  if (await page.locator('.ruht').count()) await page.waitForTimeout(450);
  if (await page.locator('.ruht').count()) await page.clock.runFor(400);
  await expect(page.locator('.ruht')).toHaveCount(0);
}
const klopfen = page => page.locator('#schluepf-ei').click();
async function schluepfen(page, id) {
  await ei(page, id).first().click();
  for (let i = 0; i < 3; i++) await klopfen(page);
  await expect(page.locator('#schluepf-kennen')).toBeVisible();
}
const album = async page => (await lies(page)).album;
const fokus = page => page.evaluate(() => document.activeElement.id || document.activeElement.dataset.ei || document.activeElement.tagName);

test('DB1: an drei Tagen dasselbe Paket üben, das Ei öffnen, der Dino bleibt', async ({ page }) => {
  test.setTimeout(90000);
  await start(page, { klasse: 1, uhr: '2027-01-11T15:00:00' });
  await uhrAnhalten(page);
  for (const [i, stand] of [4, 8, 10].entries()) {
    if (i) { await page.clock.fastForward(24 * 3600e3 - 200e3); await page.reload(); }
    await oeffneAlbum(page);
    await ei(page, 'plus:P1').first().click();
    await ausgeruht(page);
    await page.locator('#ei-ueben').click();
    // zehn verschiedene Aufgaben, jeden Tag andere
    await page.evaluate(tag => { game.sequence.forEach((q, j) => { q.key = `${tag}+${j}`; }); game.q.key = game.sequence[0].key; }, i);
    await rundeZuEnde(page);
    expect(await punkte(page, 'plus:P1')).toBe(stand);
  }
  await oeffneAlbum(page);
  await expect(page.locator('#album-naechstes')).toContainText('Ein Dino will raus!');
  await page.locator('#album-naechstes').click();
  await ausgeruht(page);
  for (const text of ['Tipp auf das Ei!', 'Nochmal!', 'Gleich ist es da!']) {
    await expect(page.locator('#schluepf-titel')).toHaveText(text);
    await klopfen(page);
  }
  await expect(page.locator('#schluepf-titel')).toHaveText('Brachiosaurus!');
  expect((await album(page)).faecher['plus:P1'].da).toBe('2027-01-13');
  await page.reload();
  await oeffneAlbum(page);
  await expect(ei(page, 'plus:P1')).toContainText('Brachiosaurus');
  await expect(kopf(page)).toContainText('1 von 10');
});

for (const wie of ['neu laden', 'Escape']) {
  test(`DB2: Abbruch vor dem dritten Tipp (${wie}): das volle Ei liegt wieder da`, async ({ page }) => {
    await start(page, { faecher: { 'plus:P4': 10 } });
    for (const tipps of [1, 2]) {
      await oeffneAlbum(page);
      await ei(page, 'plus:P4').first().click();
      for (let i = 0; i < tipps; i++) await klopfen(page);
      if (wie === 'Escape') await page.keyboard.press('Escape'); else await page.reload();
      expect((await album(page)).faecher['plus:P4']).toEqual(fach(10));
      if (wie === 'Escape') await expect(page.locator('#schluepfen')).toBeHidden(); else await oeffneAlbum(page);
      await ei(page, 'plus:P4').first().click();
      await expect(page.locator('#schluepf-titel')).toHaveText('Tipp auf das Ei!');
      await page.keyboard.press('Escape');
    }
  });
}

test('DB3: nach dem dritten Tipp ist der Dino sofort gespeichert', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 10 } });
  await oeffneAlbum(page);
  const gespeichert = await page.evaluate(() => {
    document.querySelector('[data-ei="plus:P4"]').click();
    for (let i = 0; i < 3; i++) document.getElementById('schluepf-ei').click();
    return JSON.parse(localStorage.getItem('henry_einmaleins')).album.faecher['plus:P4'].da;
  });
  expect(gespeichert).toMatch(/^\d{4}-\d\d-\d\d$/);
});

test('DB4: schnelle Tipps nach dem dritten lösen keinen Knopf aus', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 10 } });
  await oeffneAlbum(page);
  await ei(page, 'plus:P4').first().click();
  await ausgeruht(page);
  // Erst der Ort, an dem „Kennenlernen“ gleich steht
  const { height, width } = page.viewportSize();
  const b = await page.locator('#schluepf-ei').boundingBox();
  for (let i = 0; i < 3; i++) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 8; i++) { await page.mouse.click(width / 2, height - 20 - i * 15); await page.waitForTimeout(150); }
  await expect(page.locator('#schluepfen')).toBeVisible();
  await expect(page.locator('#steckbrief')).toBeHidden();
  await page.locator('#schluepf-kennen').click();
  await expect(page.locator('#steckbrief')).toBeVisible();
});

const JE_BEREICH = ['plus:P4', 'minus:P5', 'reihe:7', 'quadrat:Q2', 'komma:D3', 'brueche:B2', 'bruchrechnen:R4', 'dezimalbrueche:U4'];
const inRunde = page => page.evaluate(() => [...new Set(game.sequence.map(q => game.bereich === 'einmaleins' ? 'reihe:' + q.a : `${game.bereich}:${q.paket}`))]);
const auswahl = async page => { const s = await lies(page); return JSON.stringify([Object.values(s.pm).map(b => [b.pakete, b.klasse]), s.trainingConfig]); };
async function startMitAuswahl(page) {
  await start(page, { klasse: 5, uhr: true });
  await page.evaluate(() => {
    PM_BEREICHE.forEach(b => { state.pm[b].pakete = inhalte()[b].sichtbar.slice(0, 1); });
    Object.assign(state.trainingConfig, { reihen: [2, 3], alleReihen: false });
    saveState();
  });
  return auswahl(page);
}
test('DB5, DB6: „Jetzt üben“ übt nur dieses Ei, die gespeicherte Auswahl bleibt', async ({ page }) => {
  const vorher = await startMitAuswahl(page);
  for (const id of JE_BEREICH) {
    await oeffneAlbum(page);
    await ei(page, id).last().click();
    await page.locator('#ei-ueben').click();
    await offen(page);
    expect(await page.evaluate(() => game.mode)).toBe('training');
    expect(await inRunde(page)).toEqual([id]);
    await page.locator('#runde-beenden-btn').click();
    await expect(page.locator('#screen-album')).toBeVisible();
  }
  expect(await auswahl(page)).toBe(vorher);
});

test('DB5, DB6: „Nochmal“ nach einer ganzen Runde übt wieder nur dieses Ei, die Auswahl bleibt', async ({ page }) => {
  const vorher = await startMitAuswahl(page);
  await oeffneAlbum(page);
  await uhrAnhalten(page);
  for (const id of ['minus:P5', 'reihe:7']) {
    await ausgeruht(page);
    await ei(page, id).last().click();
    await ausgeruht(page);
    await page.locator('#ei-ueben').click();
    await rundeZuEnde(page);
    await page.locator('#results-again-btn').click();
    expect(await inRunde(page)).toEqual([id]);
    await page.locator('#runde-beenden-btn').click();
  }
  expect(await auswahl(page)).toBe(vorher);
});

test('„Jetzt üben“ fragt nach der Antwortart, wenn beide eingestellt sind; Abbrechen führt ins Album zurück', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { state.settings.inputMode = 'both'; });
  await oeffneAlbum(page);
  await ei(page, 'plus:P4').last().click();
  await page.locator('#ei-ueben').click();
  await page.evaluate(() => abbrechenEingabeart());
  await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
  await expect(page.locator('#screen-album')).toBeVisible();
  await ei(page, 'plus:P4').last().click();
  await page.locator('#ei-ueben').click();
  await page.evaluate(() => pickInputType('type'));
  expect(await page.evaluate(() => [game.pakete, game.inputType])).toEqual([['P4'], 'type']);
});

test('DB7: Reihen üben mit der zuletzt benutzten Rechenart, wenn die Klasse sie hat', async ({ page }) => {
  await start(page, { klasse: 3 });
  const rechenart = async klasse => {
    await page.evaluate(k => { state.profil.klasse = k; state.trainingConfig.rechenart = 'div'; }, klasse);
    await oeffneAlbum(page);
    await ei(page, 'reihe:2').last().click();
    await page.locator('#ei-ueben').click();
    return page.evaluate(() => game.rechenart);
  };
  expect(await rechenart(3)).toBe('div');
  expect(await rechenart(2)).toBe('mult');
});

test('DB8: viele volle Eier: nichts öffnet sich von selbst, danach steht das nächste oben', async ({ page }) => {
  const ids = ['plus:P1', 'plus:P2', 'plus:P3', 'plus:P4', 'minus:P1', 'minus:P2', 'minus:P3', 'reihe:1', 'reihe:2', 'reihe:3', 'reihe:4', 'reihe:5'];
  await start(page, { faecher: Object.fromEntries(ids.map(id => [id, 10])) });
  await oeffneAlbum(page);
  await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
  await expect(kopf(page)).toContainText('0 von 30');
  await schluepfen(page, 'plus:P1');
  await page.locator('#schluepf-album').click();
  await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
  await expect(kopf(page)).toContainText('1 von 30');
  await expect(page.locator('#album-naechstes')).toHaveAttribute('data-ei', 'plus:P2');
  expect(await fokus(page)).toBe('album-naechstes');
});

test('DB9: vor dem Schlüpfen steht der Name des Dinos nirgends', async ({ page }) => {
  const id = 'plus:P4';
  await start(page, { eingefuehrt: false, faecher: { [id]: 10, 'plus:P5': 5, 'minus:P1': da() } });
  const namen = () => page.evaluate(namen => namen.filter(n => document.querySelector('.screen.active').outerHTML.replace(/\u00ad/g, '').includes(n)
    || [...document.querySelectorAll('.modal-overlay.active')].some(m => m.outerHTML.replace(/\u00ad/g, '').includes(n))), NAMEN);
  expect(await namen()).toEqual([]);
  await page.locator('#kachel-album').click();
  await expect(page.locator('#album-hilfe')).toBeVisible();
  for (let i = 0; i < 3; i++) await page.locator('#uebungs-ei').click();
  await page.locator('#hilfe-weiter').click();
  expect(await namen()).toEqual([name('minus:P1')]);
  await page.locator('#hilfe-weiter').click();
  await ei(page, 'plus:P5').last().click();
  expect(await namen()).toEqual([name('minus:P1')]);
  await page.keyboard.press('Escape');
  await ei(page, id).last().click();
  await klopfen(page); await klopfen(page);
  expect(await namen()).toEqual([name('minus:P1')]);
  await klopfen(page);
  expect((await namen()).sort()).toEqual([name('minus:P1'), name(id)].sort());
});

test('DB10: Texte im Album an ihren Grenzen', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 10, 'plus:P5': 7, 'plus:P6': 9 } });
  const naechstes = page.locator('#album-naechstes');
  const setze = faecher => page.evaluate(f => { state.album.faecher = f; showScreen('album'); }, faecher);
  await setze({});
  await expect(kopf(page)).toHaveText('0 von 30Welcher schlüpft zuerst?');
  await expect(naechstes).toContainText('Fang hier an');
  await expect(naechstes).toContainText('Plus: Bis 10');
  await ei(page, 'plus:P5').click();
  await expect(page.locator('#ei-text')).toHaveText('Übe hier, dann bekommt das Ei Risse.');
  await page.keyboard.press('Escape');

  await setze({ 'plus:P5': fach(1), 'minus:P1': da() });
  await expect(kopf(page)).toHaveText('1 von 30Dinos geschlüpft');
  await expect(naechstes).toContainText('Schlüpft als Nächstes');
  await ei(page, 'plus:P5').last().click();
  await expect(page.locator('#ei-text')).toHaveText('1 von 10 geschafft. Noch 9, dann schlüpft dein Dino!');
  await page.keyboard.press('Escape');

  await setze({ 'plus:P5': fach(9) });
  await expect(naechstes).toContainText('Schlüpft als Nächstes');
  await naechstes.click();
  await expect(page.locator('#ei-text')).toHaveText('9 von 10 geschafft. Noch 1, dann schlüpft dein Dino!');
  await page.keyboard.press('Escape');

  await setze({ 'plus:P5': fach(10) });
  await expect(naechstes).toContainText('Ein Dino will raus!');

  await setze(Object.fromEntries(AL.EIER.map(e => [e.id, da()])));
  await expect(kopf(page)).toHaveText('53 von 53Alle sind geschlüpft!');
  await expect(naechstes).toHaveCount(0);
  expect(await page.locator('#screen-album').innerText()).not.toMatch(/sitz/i);
});

test('DB11: Einführung kommt einmal von selbst und über „?“ immer', async ({ page }) => {
  const faecher = { 'plus:P1': 3 };
  await start(page, { eingefuehrt: false, faecher });
  const hilfe = page.locator('#album-hilfe');
  await page.locator('#kachel-album').click();
  for (const text of ['Hier ist ein Übungs-Ei', 'Es knackt!', 'Gleich!']) {
    await expect(hilfe).toContainText(text);
    await expect(page.locator('#hilfe-weiter')).toBeHidden();
    await page.locator('#uebungs-ei').click();
  }
  await expect(page.locator('#hilfe-titel')).toHaveText('So geht ein Ei auf!');
  await expect(page.locator('#hilfe-text')).toHaveText('Dieses hier war nur zum Üben und ist leer. In deinen Eiern sitzen Dinos. Rechne, dann knacken sie.');
  await page.locator('#hilfe-weiter').click();
  await expect(hilfe).toContainText('Wer ist das?');
  await page.locator('#hilfe-weiter').click();
  await expect(hilfe).toBeHidden();
  await page.reload();
  await oeffneAlbum(page);
  await expect(hilfe).toBeHidden();
  await page.locator('#album-fragezeichen').click();
  await expect(hilfe).toBeVisible();
  await page.locator('#hilfe-ueberspringen').click();
  await expect(hilfe).toBeHidden();
  expect(await album(page)).toEqual({ eingefuehrt: true, faecher: { 'plus:P1': fach(3) } });
});

test('DB11: überspringen zählt als gesehen', async ({ page }) => {
  await start(page, { eingefuehrt: false });
  await page.locator('#kachel-album').click();
  await page.locator('#hilfe-ueberspringen').click();
  await page.reload();
  await oeffneAlbum(page);
  await expect(page.locator('#album-hilfe')).toBeHidden();
});

test('DB12: Steckbrief mit Angaben, Pfeilen und Vorlesen', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true }); });
  await start(page, { faecher: { 'plus:P7': da(), 'minus:P3': da(), 'plus:P1': 4 } });
  await oeffneAlbum(page);
  const blatt = page.locator('#steckbrief');
  await ei(page, 'minus:P3').click();
  for (const t of ['Gallimimus', 'etwa 6 m, wie ein Auto', 'Das ist noch ein Rätsel', 'Hühner-Nachahmer', 'Minus: Bis 20', 'Er sah ein bisschen aus wie ein Strauß']) await expect(blatt).toContainText(t);
  await page.getByRole('button', { name: 'Nächster Dino' }).click();
  await expect(blatt).toContainText('Schaf');
  await expect(blatt).toContainText('etwa 2 m, wie ein Bett');
  await page.getByRole('button', { name: 'Nächster Dino' }).click();
  await expect(blatt).toContainText('Gallimimus');
  await page.locator('#steckbrief-vorlesen').click();
  await expect(blatt).toContainText('Vorlesen geht auf diesem Gerät leider nicht.');
  await page.locator('#steckbrief-album').click();
  await expect(blatt).toBeHidden();
});

test('DB13: ein Dino bleibt nach dem Wechsel in eine niedrigere Klasse', async ({ page }) => {
  await start(page, { klasse: 3, faecher: { 'plus:P10': da() } });
  for (const [klasse, stand] of [[1, '1 von 11'], [3, '1 von 30']]) {
    await page.evaluate(k => waehleKlasse(k), klasse);
    await expect(page.locator('#kachel-album')).toContainText(stand + ' geschlüpft');
    await oeffneAlbum(page);
    await expect(kopf(page)).toContainText(stand);
    await ei(page, 'plus:P10').click();
    await expect(page.locator('#steckbrief')).toContainText('Dreihorn-Gesicht');
    await page.keyboard.press('Escape');
  }
});

test('Filter zeigt einen Bereich und merkt sich nichts beim nächsten Öffnen', async ({ page }) => {
  await start(page);
  await oeffneAlbum(page);
  await page.locator('#album-filter button', { hasText: 'Minus' }).click();
  await expect(page.locator('.album-gruppe')).toHaveCount(1);
  await expect(page.locator('.album-gruppe')).toContainText('0 von 10');
  await oeffneAlbum(page);
  await expect(page.locator('.album-gruppe')).toHaveCount(3);
});

// Alle Ansichten nacheinander: ruft pruefe(name) in jeder auf
async function ansichten(page, pruefe) {
  await page.evaluate(() => showScreen('album'));
  await pruefe('album');
  for (const [id, sel] of [['komma:D2', '#ei-blatt'], ['minus:P7', '#steckbrief'], ['plus:P4', '#schluepfen']]) {
    await ei(page, id).last().click();
    await expect(page.locator(sel)).toBeVisible();
    await pruefe(sel);
    await page.keyboard.press('Escape');
  }
  await ei(page, 'plus:P4').last().click();
  for (let i = 0; i < 3; i++) await klopfen(page);
  await expect(page.locator('#schluepf-kennen')).toBeVisible();
  await pruefe('geschlüpft');
  await page.keyboard.press('Escape');
  await page.locator('#album-fragezeichen').click();
  await pruefe('#album-hilfe');
  for (let i = 0; i < 3; i++) await page.locator('#uebungs-ei').click();
  await page.locator('#hilfe-weiter').click();
  await pruefe('Hilfe 2');
  await page.locator('#hilfe-weiter').click();
}
const VIEL = { 'plus:P4': 10, 'komma:D2': 7, 'minus:P7': da(), 'minus:P9': da(), 'bruchrechnen:R2': 3, 'reihe:9': da() };

// Bis die Schrift der App geladen ist, zeigt der Browser seine eigene. Die ist breiter.
test('DB14: 320 × 568 ohne die Schrift der App: Kein Name läuft aus seinem Fach', async ({ page }) => {
  await page.route('**/fonts/nunito.woff2', r => r.abort());
  await start(page, { klasse: 5, faecher: VIEL });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => showScreen('album'));
  await expect(page.locator('.album-fach .name').first()).toBeVisible();
  expect(await page.locator('.album-fach .name').evaluateAll(namen => namen.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => `${n.textContent}: ${n.scrollWidth} > ${n.clientWidth}`))).toEqual([]);
});

for (const [breite, hoehe] of [[390, 659], [320, 568], [734, 343], [1280, 800]]) {
  test(`DB14: ${breite} × ${hoehe}: Knöpfe groß genug, erreichbar, nichts läuft über`, async ({ page }) => {
    await start(page, { klasse: 5, faecher: VIEL });
    await page.setViewportSize({ width: breite, height: hoehe });
    await ansichten(page, async ansicht => {
      const fehler = await page.evaluate(async () => {
        // Das Blatt schiebt sich erst herein; Bewegungen ohne Ende (volles Ei wackelt) nicht abwarten
        await Promise.all(document.getAnimations().filter(a => a.effect.getComputedTiming().endTime !== Infinity).map(a => a.finished.catch(() => {})));
        while (document.querySelector('.ruht')) await new Promise(f => setTimeout(f, 50)); // neue Ansichten nehmen kurz keine Tipps an
        const wurzel = document.querySelector('.modal-overlay.active') || document.querySelector('.screen.active');
        const raus = [];
        if (document.documentElement.scrollWidth > innerWidth) raus.push('Seite breiter als das Bild');
        wurzel.querySelectorAll('button').forEach(b => {
          if (!b.offsetParent) return;
          b.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
          const r = b.getBoundingClientRect(), n = b.id || b.textContent.slice(0, 30);
          if (r.width < 44 || r.height < 44) raus.push(`${n}: ${r.width.toFixed()} × ${r.height.toFixed()}`);
          if (r.left < 0 || r.right > innerWidth + 0.5) raus.push(`${n}: seitlich draußen`);
          const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!b.contains(t)) raus.push(`${n}: verdeckt oder nicht erreichbar`);
        });
        wurzel.querySelectorAll('*').forEach(e => {
          if (e.closest('svg') || !e.offsetParent || ![...e.childNodes].some(k => k.nodeType === 3 && k.textContent.trim())) return;
          if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) raus.push(`${e.tagName}.${e.className} „${e.textContent.trim().slice(0, 30)}“ läuft über: ${e.scrollWidth} > ${e.clientWidth}`);
        });
        return raus;
      });
      expect(fehler, ansicht).toEqual([]);
    });
  });
}

test('DB16: ganzer Weg nur mit der Tastatur, Fokus bleibt im Dialog und kommt zurück', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari erreicht Knöpfe mit Option+Tab statt Tab');
  await start(page, { faecher: { 'plus:P4': 10, 'plus:P5': 3 } });
  await page.locator('#kachel-album').focus();
  await page.keyboard.press('Enter');
  await ei(page, 'plus:P5').last().focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 5; i++) {
    expect(await page.evaluate(() => !!document.activeElement.closest('#ei-blatt'))).toBe(true);
    await page.keyboard.press(i < 3 ? 'Tab' : 'Shift+Tab');
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#ei-blatt')).toBeHidden();
  expect(await fokus(page)).toBe('plus:P5');
  await page.locator('#album-naechstes').focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await expect(page.locator('#schluepf-kennen')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#steckbrief')).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement.closest('#steckbrief'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
  await expect(page.locator('#screen-album')).toBeVisible();
  expect(await fokus(page)).not.toBe('BODY');
});

test('DB17: „Bewegung reduzieren“: keine Animation, Schlüpfen geht trotzdem', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page, { klasse: 5, faecher: VIEL });
  await ansichten(page, async ansicht => {
    expect(await page.evaluate(() => document.getAnimations().filter(a => a.effect.target.closest('#screen-album, .album-dialog')).length), ansicht).toBe(0);
  });
  expect((await album(page)).faecher['plus:P4'].da).toBeTruthy();
});

test('Vorlesen hört beim Blättern und beim Schließen auf', async ({ page }) => {
  await page.addInitScript(() => {
    window.__stopps = 0;
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() { window.__stopps++; }, getVoices: () => [], addEventListener() {}, speaking: true } });
  });
  await start(page, { faecher: { 'plus:P4': da(), 'plus:P5': da() } });
  await page.evaluate(() => showScreen('album'));
  await page.locator('.album-fach[data-ei="plus:P4"]').click();
  for (const weg of ['Nächster Dino', 'Ins Album']) {
    await page.locator('#steckbrief-vorlesen').click();
    const vorher = await page.evaluate(() => window.__stopps);
    await page.locator('#steckbrief').getByRole('button', { name: weg }).click();
    expect(await page.evaluate(() => window.__stopps), weg).toBeGreaterThan(vorher);
  }
});

test('Doppeltipp trifft nicht den Knopf, der an derselben Stelle neu erscheint', async ({ page }) => {
  await start(page, { faecher: { 'plus:P4': 3, 'plus:P5': 3, 'plus:P1': da(), 'plus:P2': da() } });
  await page.evaluate(() => showScreen('album'));
  const doppelt = async loc => {
    await loc.scrollIntoViewIfNeeded();
    const b = await loc.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.click(x, y); await page.waitForTimeout(100); await page.mouse.click(x, y);
  };
  for (const id of ['plus:P4', 'plus:P5']) {
    await ausgeruht(page);
    await doppelt(page.locator(`.album-fach[data-ei="${id}"]`));
    await expect(page.locator('#ei-blatt')).toBeVisible();
    await ausgeruht(page);
    await page.locator('#ei-blatt').getByRole('button', { name: 'Zurück' }).click();
  }
  await page.locator('#album-fragezeichen').click();
  for (let i = 0; i < 3; i++) await page.locator('#uebungs-ei').click();
  await page.evaluate(() => document.querySelector('#album-hilfe .modal-sheet').getAnimations().forEach(a => a.finish()));
  await ausgeruht(page);
  await doppelt(page.locator('#hilfe-weiter'));
  await expect(page.locator('#hilfe-titel')).toHaveText('Ist das Ei voll, schlüpft ein Dino');
  await page.waitForTimeout(450);
  await page.locator('#hilfe-weiter').click();
  await expect(page.locator('#album-hilfe')).toBeHidden();
  // Schnelles Blättern bleibt möglich
  await page.locator('.album-fach[data-ei="plus:P1"]').click();
  const name = await page.locator('#steckbrief-titel').textContent();
  await page.waitForTimeout(450);
  await doppelt(page.getByRole('button', { name: 'Nächster Dino' }));
  await expect(page.locator('#steckbrief-titel')).toHaveText(name);
});

test('Fokus: nach der Einführung und nach dem Blättern in einen anderen Bereich bleibt er im Album', async ({ page }) => {
  await start(page, { eingefuehrt: false, faecher: { 'plus:P10': da(), 'minus:P1': da() } });
  await page.locator('#kachel-album').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#album-hilfe')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#album-fragezeichen')).toBeFocused();
  await page.locator('#album-filter button', { hasText: 'Plus' }).click();
  await page.locator('.album-fach[data-ei="plus:P10"]').click();
  await page.getByRole('button', { name: 'Nächster Dino' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.album-fach[data-ei="minus:P1"]')).toBeFocused();
});
