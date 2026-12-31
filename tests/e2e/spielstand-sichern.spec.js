// Spielstand sichern und wiederherstellen in der App (Spec „Spielstand sichern und wiederherstellen Design“).
// Reine Regeln (Aufbau, Ablehnung, Gruppe) prüft tests/unit/sicherung-logic.test.js.
const { test, expect } = require('./fixtures');
const fs = require('fs');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const S = require('../../1x1-trainer/sicherung-logic.js');
const { defaultState } = require('../../1x1-trainer/logic.js');
const { voll, marathon, speicherVoll } = require('../helfer/sicherung-stand.js');

const KEINE = 'Das ist keine Sicherung von Rechenheld, oder sie ist beschädigt. Dein Spielstand ist unverändert.';
const NEUER = 'Diese Sicherung kommt aus einer neueren Version. Lade erst die neue Version von Rechenheld. Dein Spielstand ist unverändert.';
const PLATZ = 'Auf dem Gerät ist kein Platz. Dein Spielstand ist unverändert.';
const NICHT = 'Das Sichern hat nicht geklappt. Versuch es noch einmal.';
const LADEN = 'Gesichert. Die Datei liegt bei deinen Downloads.';
const MP = { ...defaultState().mp, enabled: true, nickname: 'Mia7', groupCode: 'ABC123', token: 'GEHEIM-T', pinHash: 'GEHEIM-P' };
const ZEIT = new Date('2026-12-28T11:00:00');
const HEUTE = ZEIT.toDateString();
const STAND = (o = {}) => ({ ...voll(), lastPlayDate: HEUTE, lastRoundDate: HEUTE, changelogSeenVersion: '9.9', ...o });

const knopf = (page, name) => page.getByRole('button', { name, exact: true });
const meldung = page => page.locator('#sicherung-meldung');
const dialog = page => page.locator('#sicherung-dialog');
const speicher = page => page.evaluate(() => Object.fromEntries(Object.entries({ ...localStorage })));
const inhalt = (stand = STAND(), plaetze = speicherVoll(), o = {}) =>
  JSON.stringify({ ...S.baueSicherung(stand, k => plaetze[k] ?? null, { appVersion: '2.18', jetzt: ZEIT }), ...o });

// stand: Objekt, Text (defekt) oder null (neues Gerät)
async function oeffne(page, { stand = STAND(), plaetze = {}, zeit = ZEIT } = {}) {
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"challenges":[],"entries":[]}' }));
  await page.clock.setFixedTime(zeit);
  await page.goto('/1x1-trainer/manifest.json');
  await page.evaluate(([s, p]) => {
    localStorage.clear();
    if (s !== null) localStorage.setItem('henry_einmaleins', typeof s === 'string' ? s : JSON.stringify(s));
    Object.entries(p).forEach(([k, v]) => localStorage.setItem(k, v));
  }, [stand, plaetze]);
  await page.goto('/1x1-trainer/');
}
const einstellungen = page => page.evaluate(() => { showScreen('settings'); populateSettings(); });
async function waehle(page, text, name = 'Spielstand wiederherstellen') {
  const wahl = page.waitForEvent('filechooser');
  await knopf(page, name).click();
  await (await wahl).setFiles({ name: 'sicherung.txt', mimeType: 'text/plain', buffer: Buffer.isBuffer(text) ? text : Buffer.from(text) });
}
// Teilen-Menü nachbauen: finger (grober Zeiger), kann (canShare), fehler (Name des Fehlers beim Teilen), standalone (Home-Bildschirm-App)
const teilen = (page, o) => page.addInitScript(o => {
  window.__geteilt = [];
  const mm = window.matchMedia.bind(window);
  window.matchMedia = q => (/pointer:\s*coarse/.test(q) ? { matches: o.finger, addEventListener() {}, removeEventListener() {} } : mm(q));
  const setze = (k, v) => Object.defineProperty(navigator, k, { configurable: true, value: v });
  setze('canShare', o.kann === undefined ? undefined : d => o.kann && !!d.files);
  setze('share', o.kann === undefined ? undefined : d => {
    window.__geteilt.push({ name: d.files[0].name, typ: d.files[0].type, anzahl: d.files.length, aktiv: navigator.userActivation ? navigator.userActivation.isActive : true });
    return o.fehler ? Promise.reject(new DOMException('x', o.fehler)) : Promise.resolve();
  });
  setze('standalone', !!o.standalone);
}, o);
const geteilt = page => page.evaluate(() => window.__geteilt);
async function mitDownload(page, tu) {
  const d = page.waitForEvent('download');
  await tu();
  const datei = await d;
  return { name: datei.suggestedFilename(), text: fs.readFileSync(await datei.path(), 'utf8') };
}

test.describe('Sichern', () => {
  for (const [width, height] of [[390, 659], [320, 568]]) test(`S1: Abschnitt „Spielstand“ bei ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await oeffne(page);
    await einstellungen(page);
    const [a, b, z] = await Promise.all(['Spielstand sichern', 'Spielstand wiederherstellen', '🗑️ Alle Daten zurücksetzen'].map(n => knopf(page, n).boundingBox()));
    for (const k of [a, b]) { expect(k.height).toBeGreaterThanOrEqual(44); expect(k.x).toBeGreaterThanOrEqual(0); expect(k.x + k.width).toBeLessThanOrEqual(width); }
    expect(b.y).toBeGreaterThan(a.y);
    expect(z.y).toBeGreaterThan(b.y);
    await expect(page.getByText('Für Eltern: Die Sicherung enthält Name und Lernstand. Heb sie auf und gib sie nicht weiter.')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test('S5: mit der Maus als Download, S7: ändert keinen Speicherplatz', async ({ page }) => {
    await teilen(page, { finger: false, kann: true });
    await oeffne(page, { plaetze: speicherVoll() });
    await einstellungen(page);
    const vorher = await speicher(page);
    const d = await mitDownload(page, () => knopf(page, 'Spielstand sichern').click());
    expect(d.name).toBe('Rechenheld-Mia-2026-12-28.txt');
    const s = JSON.parse(d.text);
    expect(s).toMatchObject({ art: 'rechenheld-sicherung', version: 1, spielstand: { name: 'Mia', xp: 1450 }, knobel: { v: 1 } });
    expect(s.appVersion).toBe(await page.evaluate(() => APP_VERSION));
    await expect(meldung(page)).toHaveText(LADEN);
    expect(await geteilt(page)).toEqual([]);
    expect(await speicher(page)).toEqual(vorher);
  });

  test('S4: mit dem Finger über das Teilen-Menü, solange das Antippen gilt', async ({ page }) => {
    await teilen(page, { finger: true, kann: true });
    await oeffne(page);
    await einstellungen(page);
    let downloads = 0; page.on('download', () => downloads++);
    await knopf(page, 'Spielstand sichern').click();
    await expect(meldung(page)).toHaveText('Gesichert.');
    expect(await geteilt(page)).toEqual([{ name: 'Rechenheld-Mia-2026-12-28.txt', typ: 'text/plain', anzahl: 1, aktiv: true }]);
    expect(downloads).toBe(0);
  });

  for (const [was, o] of [['ohne canShare', { finger: true }], ['canShare nein', { finger: true, kann: false }], ['Teilen scheitert', { finger: true, kann: true, fehler: 'NotAllowedError' }],
    ['Teilen im falschen Zustand', { finger: true, kann: true, fehler: 'InvalidStateError' }]]) {
    test(`S5, S6: Finger, ${was}: Download`, async ({ page }) => {
      await teilen(page, o);
      await oeffne(page);
      await einstellungen(page);
      expect((await mitDownload(page, () => knopf(page, 'Spielstand sichern').click())).name).toBe('Rechenheld-Mia-2026-12-28.txt');
      await expect(meldung(page)).toHaveText(LADEN);
    });
    test(`S5, S6: Home-Bildschirm-App, ${was}: nie ein Download`, async ({ page }) => {
      await teilen(page, { ...o, standalone: true });
      await oeffne(page);
      await einstellungen(page);
      let downloads = 0; page.on('download', () => downloads++);
      await knopf(page, 'Spielstand sichern').click();
      await expect(meldung(page)).toHaveText(NICHT);
      expect(downloads).toBe(0);
    });
  }

  test('S6: Doppeltipp bei offenem Teilen-Menü: kein zweites Teilen, kein Download', async ({ page }) => {
    await teilen(page, { finger: true, kann: true });
    await oeffne(page);
    await einstellungen(page);
    let downloads = 0; page.on('download', () => downloads++);
    await page.evaluate(() => {
      let offen = false;
      Object.defineProperty(navigator, 'share', { configurable: true, value: () => {
        if (offen) return Promise.reject(new DOMException('x', 'InvalidStateError'));
        offen = true;
        return new Promise(f => { window.__fertig = f; });
      } });
    });
    await knopf(page, 'Spielstand sichern').click();
    await knopf(page, 'Spielstand sichern').click();
    await page.waitForTimeout(200);
    await expect(meldung(page)).toBeHidden();
    expect(downloads).toBe(0);
    await page.evaluate(() => window.__fertig());
    await expect(meldung(page)).toHaveText('Gesichert.');
  });

  for (const standalone of [false, true]) test(`S6: Teilen abgebrochen, Home-App ${standalone}: keine Meldung`, async ({ page }) => {
    await teilen(page, { finger: true, kann: true, fehler: 'AbortError', standalone });
    await oeffne(page);
    await einstellungen(page);
    let downloads = 0; page.on('download', () => downloads++);
    await knopf(page, 'Spielstand sichern').click();
    await expect.poll(() => geteilt(page)).toHaveLength(1);
    await page.waitForTimeout(200);
    await expect(meldung(page)).toBeHidden();
    expect(downloads).toBe(0);
  });

  test('S8: in einer Gruppe erst der Hinweis mit Code und Spitzname, ohne PIN', async ({ page }) => {
    await teilen(page, { finger: true, kann: true });
    await oeffne(page, { stand: STAND({ mp: { ...MP, nickname: '<b>Mia7</b>' } }) });
    await einstellungen(page);
    for (const weg of ['Abbrechen', 'daneben', 'Escape']) {
      await knopf(page, 'Spielstand sichern').click();
      await expect(dialog(page)).toContainText('Für deine Gruppe');
      await expect(dialog(page)).toContainText('Gruppen-Code: ABC123');
      await expect(dialog(page)).toContainText('Spitzname: <b>Mia7</b>');
      await expect(dialog(page)).toContainText('Deine PIN zeigen wir hier nicht. Die kennst nur du.');
      await expect(dialog(page)).not.toContainText('GEHEIM');
      if (weg === 'Abbrechen') await knopf(page, weg).click(); else if (weg === 'Escape') await page.keyboard.press('Escape'); else await page.mouse.click(5, 5);
      await expect(dialog(page)).toBeHidden();
      expect(await geteilt(page)).toEqual([]);
    }
    await knopf(page, 'Spielstand sichern').click();
    await knopf(page, 'Sichern').click();
    await expect(meldung(page)).toHaveText('Gesichert.');
    expect(await geteilt(page)).toMatchObject([{ aktiv: true }]);
  });
});

test.describe('Wiederherstellen', () => {
  test('W1, W8, W10: Rundreise über den Download, danach neu laden', async ({ page }) => {
    const plaetze = { ...speicherVoll(), henry_knobel_ui: '{"dubletteWarnung":true}', sb_settings: '{"x":1}' };
    await oeffne(page, { plaetze });
    await einstellungen(page);
    await page.evaluate(() => saveState()); // älterer Stand: erst auf die heutige Fassung gehoben speichern
    const vorher = await speicher(page);
    const { text } = await mitDownload(page, () => knopf(page, 'Spielstand sichern').click());
    // Neues Gerät; die Anzeige-Einstellungen der Spiele bleiben, wie sie auf dem Gerät sind
    await page.goto('/1x1-trainer/manifest.json');
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (!/_ui$|^sb_/.test(k)) localStorage.removeItem(k); });
    await page.goto('/1x1-trainer/');
    await waehle(page, text, 'Ich habe eine Sicherung');
    await expect(dialog(page)).not.toContainText('Wird ersetzt');
    await knopf(page, 'Holen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(meldung(page)).toHaveText('Willkommen zurück, Mia!');
    await expect(page.locator('#changelog-modal')).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#marathon-wartet')).toBeVisible();
    const nachher = await speicher(page);
    const ohneAusnahmen = o => {
      const { mp, changelogSeenVersion, ...stand } = JSON.parse(o.henry_einmaleins);
      const r = { stand };
      Object.keys(o).filter(k => k !== 'henry_einmaleins').forEach(k => { r[k] = JSON.parse(o[k]); if (/marathon/.test(k)) delete r[k].spaeter; });
      return r;
    };
    expect(ohneAusnahmen(nachher)).toEqual(ohneAusnahmen(vorher));
  });

  test('W2: Rückfrage wörtlich; abbrechen auf jedem Weg ändert nichts; dieselbe Datei geht erneut', async ({ page }) => {
    await oeffne(page, { stand: STAND({ xp: 210 }), plaetze: speicherVoll() });
    await einstellungen(page);
    const vorher = await speicher(page);
    const text = inhalt();
    for (const weg of ['Abbrechen', 'daneben', 'Escape']) {
      await waehle(page, text);
      await expect(dialog(page)).toBeVisible(); // der Text steht vom letzten Mal schon da
      await expect(dialog(page)).toContainText('Diesen Spielstand holen?');
      const zeilen = page.locator('#sicherung-zeilen > div');
      await expect(zeilen.nth(0)).toHaveText('Aus der Sicherung vom 28.12.2026, 11:00 Uhr: Mia, 🎯 Mathe-Fan, 1450 XP');
      await expect(zeilen.nth(1)).toHaveText('Wird ersetzt: Mia, 🌟 Lehrling, 210 XP');
      await expect(dialog(page)).toContainText('Den jetzigen Spielstand gibt es danach nicht mehr.');
      if (weg === 'Abbrechen') await knopf(page, weg).click(); else if (weg === 'Escape') await page.keyboard.press('Escape'); else await page.mouse.click(5, 5);
      await expect(dialog(page)).toBeHidden();
      expect(await speicher(page)).toEqual(vorher);
    }
  });

  test('W3: neues Gerät: Startseite ohne Namens- und Klassenfrage; im neuen Schuljahr die Wechselfrage', async ({ page }) => {
    await oeffne(page, { stand: null });
    await waehle(page, inhalt(), 'Ich habe eine Sicherung');
    await expect(dialog(page)).not.toContainText('jetzigen');
    await knopf(page, 'Holen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#home-greeting')).toHaveText('Hallo Mia!');
    await oeffne(page, { stand: null, zeit: new Date('2027-09-10T11:00:00') });
    await waehle(page, inhalt(), 'Ich habe eine Sicherung');
    await knopf(page, 'Holen').click();
    await expect(page.locator('#screen-home')).toBeHidden();
    await expect(page.locator('#screen-name')).toBeHidden();
  });

  test('W4, W5: Unbrauchbares wird abgelehnt, nichts ändert sich', async ({ page }) => {
    await oeffne(page, { plaetze: speicherVoll() });
    await einstellungen(page);
    const vorher = await speicher(page);
    const genau = n => { const t = inhalt(); return t + ' '.repeat(n - Buffer.byteLength(t)); };
    for (const [text, satz] of [['', KEINE], [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 255]), KEINE], [inhalt().slice(0, 300), KEINE],
      [genau(2 * 1024 * 1024 + 1), KEINE], [inhalt(undefined, undefined, { version: 2 }), NEUER]]) {
      await waehle(page, text);
      await expect(meldung(page)).toHaveText(satz);
      await expect(dialog(page)).toBeHidden();
      expect(await speicher(page)).toEqual(vorher);
      await page.evaluate(() => { document.getElementById('sicherung-meldung').textContent = ''; });
    }
    await waehle(page, genau(2 * 1024 * 1024));
    await expect(dialog(page)).toBeVisible();
  });

  test('W4: eine zu große Datei wird nicht gelesen', async ({ page }) => {
    await page.addInitScript(() => { window.__gelesen = 0; const t = Blob.prototype.text; Blob.prototype.text = function () { window.__gelesen++; return t.call(this); }; });
    await oeffne(page);
    await einstellungen(page);
    await waehle(page, 'x'.repeat(2 * 1024 * 1024 + 1));
    await expect(meldung(page)).toHaveText(KEINE);
    expect(await page.evaluate(() => window.__gelesen)).toBe(0);
  });

  test('W7: Speicher voll bei jedem Schreiben: alles wie vorher, die App läuft mit dem alten Stand weiter', async ({ page }) => {
    const alt = STAND({ name: 'Ben', xp: 210 });
    await oeffne(page, { stand: alt, plaetze: { henry_marathon_minus: '{"alt":1}' } });
    await einstellungen(page);
    const vorher = await speicher(page);
    let schreiben = 0;
    for (let n = 1; ; n++) {
      await page.evaluate(n => {
        window.__n = 0; window.__setItem = window.__setItem || Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (++window.__n === n) throw new DOMException('voll', 'QuotaExceededError'); return window.__setItem.call(this, k, v); };
      }, n);
      await waehle(page, inhalt());
      await knopf(page, 'Ersetzen').click();
      const text = await meldung(page).textContent();
      if (text !== PLATZ) break;
      schreiben = n;
      await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; document.getElementById('sicherung-meldung').textContent = ''; });
      expect(await speicher(page), `Schreiben ${n}`).toEqual(vorher);
      expect(await page.evaluate(() => [state.name, state.xp])).toEqual(['Ben', 210]);
      expect(n).toBeLessThan(20);
    }
    expect(schreiben).toBeGreaterThanOrEqual(7); // Spielstand, zwei Marathons, Knobel, Zahlenjagd, zwei Bestenlisten
  });

  test('W8, W8a: fremde Marathons und Rekorde verschwinden, ein laufender Marathon schreibt nicht zurück', async ({ page }) => {
    await oeffne(page, { plaetze: { ...speicherVoll(), henry_marathon_minus: JSON.stringify(marathon('minus')), henry_knobel_ui: '{"a":1}', sb_settings: '{"b":2}' } });
    await page.evaluate(() => setzeMarathonFort('minus'));
    await einstellungen(page);
    await waehle(page, inhalt(STAND(), { henry_marathon_plus: speicherVoll().henry_marathon_plus }));
    await knopf(page, 'Ersetzen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(page.locator('#marathon-wartet')).toBeVisible();
    await expect(page.locator('#marathon-wartet')).toHaveAttribute('data-bereich', 'plus');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide'));
    });
    expect(Object.keys(await speicher(page)).sort()).toEqual(['henry_einmaleins', 'henry_knobel_ui', 'henry_marathon_plus', 'sb_settings']);
  });

  for (const [name, angemeldet, bleibt, hinweis] of [['Mia', true, true, false], ['Ben', true, false, true], ['Ben', false, false, false]]) {
    test(`W9: Gerät mit ${name}, angemeldet ${angemeldet}`, async ({ page }) => {
      const fehlt = { ...MP, pendingUploads: [{ type: 'score', payload: { score: 1 } }] };
      await oeffne(page, { stand: STAND({ name, ...(angemeldet ? { mp: { ...MP } } : {}) }) });
      await einstellungen(page);
      if (angemeldet) await page.evaluate(p => { state.mp.pendingUploads = p; }, fehlt.pendingUploads);
      const gesendet = [];
      page.on('request', r => { if (r.method() === 'POST') gesendet.push(r.url()); });
      await waehle(page, inhalt(STAND({ changelogSeenVersion: '2.16' }))); // aus einer älteren App
      await knopf(page, 'Ersetzen').click();
      await expect(meldung(page)).toHaveText('Willkommen zurück, Mia!' + (hinweis ? ' Melde dich in deiner Gruppe neu an.' : ''));
      const mp = await page.evaluate(() => state.mp);
      expect(mp).toEqual(bleibt ? expect.objectContaining({ token: 'GEHEIM-T', nickname: 'Mia7' }) : defaultState().mp);
      if (!bleibt) expect(gesendet).toEqual([]);
      await expect(page.locator('#changelog-modal')).toBeHidden();
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
      await page.waitForTimeout(1500); // „Was ist neu?“ geht erst kurz nach dem Start auf
      await expect(page.locator('#changelog-modal')).toBeHidden();
    });
  }

  test('W9: laufende Anfragen des vorigen Kindes wirken nicht mehr auf den geholten Stand', async ({ page }) => {
    await oeffne(page, { stand: STAND({ name: 'Ben', mp: { ...MP } }) });
    await page.waitForLoadState('networkidle'); // die Abfragen vom Start der App zählen nicht mit
    const wartend = [];
    await page.unroute('**/api/**');
    await page.route('**/api/**', r => { wartend.push(r); });
    await page.evaluate(() => { mpUploadBlitzRunde({ score: 777 }); mpUploadScore({ score: 778 }); mpCheckPendingChallenges(); });
    await expect.poll(() => wartend.length).toBe(3);
    await einstellungen(page);
    await waehle(page, inhalt());
    await knopf(page, 'Ersetzen').click();
    await expect(meldung(page)).toContainText('Willkommen zurück, Mia!');
    for (const r of wartend) {
      if (r.request().method() === 'POST') await r.abort();
      else await r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"eingehend":[{"id":"c1"}],"ausgehend":[{"id":"c2"}],"ergebnisse":[]}' });
    }
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [state.mp.pendingUploads, _pendingChallenges, _outgoingChallenges])).toEqual([[], [], []]);
    expect(JSON.parse((await speicher(page)).henry_einmaleins).mp).toEqual(defaultState().mp);
  });

  test('W9: bleibt die Anmeldung, bleibt auch die Runde, deren Senden scheitert', async ({ page }) => {
    await oeffne(page, { stand: STAND({ mp: { ...MP } }) });
    let wartend;
    await page.unroute('**/api/**');
    await page.route('**/api/**', r => { if (r.request().method() === 'POST') wartend = r; else r.fulfill({ body: '{}' }); });
    await page.evaluate(() => { mpUploadBlitzRunde({ score: 777 }); });
    await expect.poll(() => !!wartend).toBe(true);
    await einstellungen(page);
    await waehle(page, inhalt());
    await knopf(page, 'Ersetzen').click();
    await expect(meldung(page)).toContainText('Willkommen zurück, Mia!');
    await wartend.abort();
    await expect.poll(() => page.evaluate(() => state.mp.pendingUploads.map(u => u.payload.score))).toEqual([777]);
  });

  for (const [art, status, body] of [['join', 200, '{"token":"TOMS","nickname":"Tom"}'], ['login', 200, '{"token":"TOMS"}'], ['join', 409, '{"error":"x"}'], ['login', 401, '{"error":"x"}'], ['login', 0, '']]) {
    test(`W9: späte Antwort auf das Anmelden des vorigen Kindes ändert nichts (${art}, ${status || 'kein Netz'})`, async ({ page }) => {
      await oeffne(page, { stand: STAND({ name: 'Tom' }) });
      let wartend;
      await page.unroute('**/api/**');
      await page.route('**/api/**', r => { wartend = r; });
      await page.evaluate(art => {
        showScreen('mp-join');
        for (const [f, w] of [['code', 'TOMS'], ['nick', 'Tom'], ['pin', '1234']]) document.getElementById(`mp-${art}-${f}`).value = w;
        window.__fertig = false;
        (art === 'join' ? mpJoin() : mpLogin()).then(() => { window.__fertig = true; });
      }, art);
      await expect.poll(() => !!wartend).toBe(true);
      await einstellungen(page);
      await waehle(page, inhalt());
      await knopf(page, 'Ersetzen').click();
      await expect(meldung(page)).toContainText('Willkommen zurück, Mia!');
      const vorher = await speicher(page);
      await page.evaluate(() => showScreen('stats'));
      if (status) await wartend.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body });
      else await wartend.abort();
      await expect.poll(() => page.evaluate(() => window.__fertig)).toBe(true);
      expect(await page.evaluate(() => state.mp)).toEqual(defaultState().mp);
      expect(await speicher(page)).toEqual(vorher);
      await expect(page.locator('#screen-stats')).toHaveClass(/active/);
      expect(await page.evaluate(art => document.getElementById(`mp-${art}-error`).style.display, art)).toBe('none');
    });
  }

  test('W9: Das Anmeldeformular zeigt nicht mehr die Angaben des vorigen Kindes', async ({ page }) => {
    await oeffne(page, { stand: STAND({ name: 'Ben' }) });
    await page.evaluate(() => {
      showScreen('mp-join');
      for (const art of ['join', 'login']) for (const [f, w] of [['code', 'BENS'], ['nick', 'Ben'], ['pin', '1234']]) document.getElementById(`mp-${art}-${f}`).value = w;
    });
    await einstellungen(page);
    await waehle(page, inhalt());
    await knopf(page, 'Ersetzen').click();
    await expect(meldung(page)).toHaveText('Willkommen zurück, Mia!');
    await page.evaluate(() => showScreen('mp-join'));
    const werte = await page.evaluate(() => ['join', 'login'].map(a => ['code', 'nick', 'pin'].map(f => document.getElementById(`mp-${a}-${f}`).value)));
    expect(werte).toEqual([['', '', ''], ['', '', '']]);
  });

  test('W10: Tage-Serie nach den normalen Regeln', async ({ page }) => {
    for (const [tag, diamonds, streak] of [[28, 0, 12], [29, 0, 12], [30, 0, 0], [30, 1, 12], [31, 0, 0], [31, 2, 12]]) {
      await oeffne(page, { stand: null, zeit: new Date(2026, 11, tag, 11) });
      await waehle(page, inhalt(STAND({ diamonds })), 'Ich habe eine Sicherung');
      await knopf(page, 'Holen').click();
      await expect(page.locator('#screen-home')).toBeVisible();
      expect(await page.evaluate(() => state.streak), `am ${tag}.12.`).toBe(streak);
    }
  });

  test('W11: doppelt auf „Ersetzen“ und zweimal dieselbe Datei', async ({ page }) => {
    await oeffne(page);
    let erster;
    for (let i = 0; i < 2; i++) {
      await einstellungen(page);
      await waehle(page, inhalt());
      await expect(dialog(page)).toBeVisible();
      await page.evaluate(() => { const b = [...document.querySelectorAll('#sicherung-dialog button')].find(b => b.textContent === 'Ersetzen'); b.click(); b.click(); });
      await expect(meldung(page)).toHaveText('Willkommen zurück, Mia!');
      if (i) expect(await speicher(page)).toEqual(erster); else erster = await speicher(page);
    }
  });

  // SSB24 (Spec „Schlanke Startseite Design“, F19)
  for (const [name, alt, erwartet] of [
    ['2.20', voll(), { einmaleins: ['21 richtig20.12.2026', '33 richtig21.12.2026'], plus: ['14 richtig19.12.2026'] }],
    ['2.18', JSON.parse(fs.readFileSync(require.resolve('../unit/fixtures/spielstaende/v19-app-2.18.json'))), null],
    ['2.19', JSON.parse(fs.readFileSync(require.resolve('../unit/fixtures/spielstaende/v20-app-2.19.json'))), null],
  ]) {
    test(`SSB24: Sicherung aus ${name}: Die Rekorde stehen auf „Mein Fortschritt“`, async ({ page }) => {
      await oeffne(page, { stand: null });
      await waehle(page, inhalt({ ...alt, name: 'Mia', changelogSeenVersion: '9.9' }), 'Ich habe eine Sicherung');
      await knopf(page, 'Holen').click();
      await expect(page.locator('#screen-home')).toBeVisible();
      await page.locator('#level-karte').click();
      await page.click('#fs-tab-rekorde');
      for (const k of await page.locator('.fs-mehr').all()) await k.click();
      const zeilen = b => page.locator(`.fs-rek[data-bereich="${b}"] .fs-liste li`);
      if (erwartet) { for (const b of Object.keys(erwartet)) await expect(zeilen(b)).toHaveText(erwartet[b]); return; }
      const mitRekord = Object.keys(alt.pm).filter(b => alt.pm[b].blitzRekord || alt.pm[b].marathonRekord);
      expect(mitRekord.length).toBeGreaterThan(0);
      for (const b of mitRekord) {
        await expect(zeilen(b)).toHaveText([alt.pm[b].blitzRekord, alt.pm[b].marathonRekord].filter(Boolean).map(n => `${n} richtigfrüher`));
      }
    });
  }

  test('W12: Text aus der Datei wird nie zu HTML', async ({ page }) => {
    const x = '<img src=x onerror="window.__xss=1">';
    const boese = STAND({ name: x, achievements: [x], trainedReihen: [x] });
    boese.highScores.blitzListe = [{ score: 9, reihen: [x], alleReihen: false, rechenart: x, inputType: x, datum: x }, { score: x, datum: x }];
    boese.highScores.marathonListe = [{ score: 9, rechenart: x, inputType: x, datum: x }];
    boese.pm.plus.blitzRekord = x; boese.pm.plus.marathonRekord = 9; boese.pm.plus.blitzListe = boese.pm.plus.marathonListe = [{ score: 9, datum: x }]; boese.pm.plus.stats = { [x]: { correct: x } };
    boese.reiheStats = { ...boese.reiheStats, [x]: {}, 7: { sessions: x, lastAccuracy: x } };
    boese.questionStats = { [x]: {}, 7: { 8: { correct: 9, wrong: 1, consecutiveCorrect: 2 }, [x]: {} } };
    boese.settings = { ...boese.settings, grosses1x1: true, reiheMax: { ...boese.settings.reiheMax, 3: x } };
    const m = marathon('einmaleins'); m.q.display = x;
    await oeffne(page, { stand: null });
    await waehle(page, inhalt(boese, { henry_marathon: JSON.stringify(m), hiscores_0: JSON.stringify([{ name: x, score: 5 }]) }), 'Ich habe eine Sicherung');
    await expect(dialog(page)).toContainText('<img src=x onerror="');
    await knopf(page, 'Holen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(await page.evaluate(() => state.name)).toHaveLength(20);
    await page.evaluate(() => {
      for (const s of ['fortschritt', 'stats', 'settings', 'einmaleins', 'spiele', 'home']) showScreen(s);
      showReiheDetail(7); closeReiheDetail(); setzeMarathonFort('einmaleins'); gameDiff = 0; showHsOverlay();
    });
    await page.evaluate(() => { showScreen('fortschritt'); document.querySelectorAll('.fs-mehr').forEach(k => k.click()); });
    await expect(page.locator('#fs-rekorde .fs-liste li span', { hasText: x })).toHaveCount(4);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [window.__xss, document.querySelectorAll('img[src="x"]').length])).toEqual([undefined, 0]);
    await expect(page.locator('#hsTbody .hs-name')).toHaveText(x);
  });

  test('W13: sichern und holen ohne Netz, keine Anfrage', async ({ page, context, browserName }) => {
    await oeffne(page);
    await einstellungen(page);
    const anfragen = [];
    // Das Tab-Icon lädt der Browser selbst, unter Last auch erst jetzt
    page.on('request', r => { if (!/^(blob|data):|\/favicon[^/]*$/.test(r.url())) anfragen.push(r.url()); });
    // Playwrights Offline-Schalter sperrt in WebKit auch das Lesen gewählter Dateien (NotReadableError bei text() und
    // FileReader). Dort sperrt der Test deshalb jede Anfrage und meldet „offline“. Das echte iPhone im Flugmodus
    // steht in der Geräteprüfung.
    if (browserName === 'webkit') {
      await page.route('**', r => r.abort());
      await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false }));
    } else await context.setOffline(true);
    const { text } = await mitDownload(page, () => knopf(page, 'Spielstand sichern').click());
    // Hält fest, wie der Browser die gewählte Datei ohne Netz liest: Die App meldet jeden Lesefehler gleich.
    await page.evaluate(() => {
      const echt = Blob.prototype.text;
      window.__lesen = {};
      const merke = (weg, p) => p.then(t => { window.__lesen[weg] = 'ok ' + t.length; }, e => { window.__lesen[weg] = String(e); });
      Blob.prototype.text = function () {
        const p = echt.call(this);
        merke('text', p);
        merke('reader', new Promise((ja, nein) => { const r = new FileReader(); r.onload = () => ja(r.result); r.onerror = () => nein(r.error); r.readAsText(this); }));
        return p;
      };
    });
    await waehle(page, text);
    const ok = 'ok ' + text.length;
    await expect.poll(async () => [await page.evaluate(() => window.__lesen), await meldung(page).textContent()]).toEqual([{ text: ok, reader: ok }, '']);
    await knopf(page, 'Ersetzen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(anfragen).toEqual([]);
  });
});

test('Ohne Tippen verschwindet die Meldung nach 10 Sekunden', async ({ page }) => {
  await page.clock.install();
  await page.goto('/1x1-trainer/');
  await uhrAnhalten(page);
  await page.evaluate(() => zeigeSicherungMeldung('Gesichert.'));
  await page.clock.runFor(9000);
  await expect(meldung(page)).toHaveText('Gesichert.');
  await page.clock.runFor(2000);
  await expect(meldung(page)).toHaveText('');
});

test('Die Meldung schluckt keinen Tipp', async ({ page }) => {
  await oeffne(page);
  await page.evaluate(() => zeigeSicherungMeldung('Gesichert.'));
  const m = await meldung(page).boundingBox();
  const darunter = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, [m.x + m.width / 2, m.y + m.height / 2]);
  expect(darunter).not.toBe('sicherung-meldung');
  await page.mouse.click(m.x + m.width / 2, m.y + m.height / 2);
  await expect(meldung(page)).toBeHidden();
});

test.describe('Defekter Spielstand', () => {
  test('K3: „Sicherung holen“ legt erst die Kopie an; Abbrechen und voller Speicher lassen den Text stehen', async ({ page }) => {
    await oeffne(page, { stand: '{"kaputt', plaetze: { henry_knobel: '{"v":1}' } });
    const vorher = await speicher(page);
    await waehle(page, inhalt(), 'Sicherung holen');
    await expect(dialog(page)).not.toContainText('Wird ersetzt');
    await knopf(page, 'Abbrechen').click();
    expect(await speicher(page)).toEqual(vorher);

    await page.evaluate(() => { window.__setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
    await waehle(page, inhalt(), 'Sicherung holen');
    await knopf(page, 'Holen').click();
    await expect(meldung(page)).toHaveText(PLATZ);
    expect(await speicher(page)).toEqual(vorher);
    await expect(page.locator('#screen-defekt')).toBeVisible();

    await page.evaluate(() => {
      window.__folge = [];
      Storage.prototype.setItem = function (k, v) { window.__folge.push(k); return window.__setItem.call(this, k, v); };
    });
    await waehle(page, inhalt(), 'Sicherung holen');
    await knopf(page, 'Holen').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    const folge = await page.evaluate(() => window.__folge);
    expect(folge[0]).toBe('henry_einmaleins_defekt');
    expect((await speicher(page)).henry_einmaleins_defekt).toBe('{"kaputt');
    await page.reload();
    await expect(page.locator('#home-greeting')).toHaveText('Hallo Mia!');
  });
});

test('Tastatur: Fokus im Dialog, danach wieder auf dem Knopf', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari erreicht Knöpfe nur mit Option+Tab');
  await oeffne(page, { stand: STAND({ mp: MP }) });
  await einstellungen(page);
  await knopf(page, 'Spielstand sichern').focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 4; i++) {
    expect(await page.evaluate(() => { const a = document.activeElement; return a === document.body || !!a.closest('#sicherung-dialog'); })).toBe(true);
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Escape');
  await expect(knopf(page, 'Spielstand sichern')).toBeFocused();

  await waehle(page, inhalt());
  await expect(knopf(page, 'Abbrechen')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(knopf(page, 'Ersetzen')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(meldung(page)).toHaveText('Willkommen zurück, Mia!');
});
