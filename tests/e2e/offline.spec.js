// Offline-Verhalten der installierten Trainer-PWA mit den eingebetteten Spielen.
// Hier laufen die Service Worker wirklich (playwright.config blockiert sie sonst).
// Netz nur localhost: alles andere wird abgebrochen, mp bleibt aus (defaultState).
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { profilFuer, aktuellesSchuljahr, heuteDerSeite, zuSpiel } = require('./helfer/start');
const { ohneTutorials, starteRaetsel, loeseRaetsel } = require('./helfer/knobel');

test.use({ serviceWorkers: 'allow' });
// Nur Chromium: Firefox hängt mit aktivem SW (siehe refactoring-smoke.spec.js), WebKit
// blieb beim ersten Installieren mit context.route und sofortigem Abfragen in 'installing'
// stehen (05.11., nicht eingegrenzt). Offline auf dem iPhone prüft die Geräte-Checkliste.
test.skip(({ browserName }) => browserName !== 'chromium', 'Service-Worker-Offline-Tests nur in Chromium');

// Cache-Namen direkt aus den Service Workern lesen: ein Release-Bump bricht den Test nicht.
const cacheVon = (rel) => require('fs').readFileSync(require('path').join(__dirname, '..', '..', rel), 'utf8')
  .match(/const CACHE = '([^']+)'/)[1];
const TRAINER_CACHE = cacheVon('1x1-trainer/sw.js'), KNOBEL_CACHE = cacheVon('knobel/sw.js'), LUMO_CACHE = cacheVon('jumpnrun/sw.js'),
  JAGD_CACHE = cacheVon('zahlenjagd/sw.js');
const LUMO_CACHE_NEU = LUMO_CACHE.replace(/\d+$/, (n) => String(Number(n) + 1));
const CACHES = [TRAINER_CACHE, KNOBEL_CACHE, LUMO_CACHE, JAGD_CACHE];

test.beforeEach(async ({ context }) => {
  await context.route((url) => url.hostname !== 'localhost', (route) => route.abort());
});

async function seed(page, over, base = '') {
  await page.goto(base + '/1x1-trainer/');
  // Datum aus der Seite: Vorbedingung (heute gespielt, laufendes Schuljahr) und App sehen denselben Tag
  const heute = await heuteDerSeite(page);
  const s = Object.assign(migrateState(defaultState()), {
    name: 'TestKind', profil: profilFuer(5, aktuellesSchuljahr(heute)), streak: 5, stars: 2, gameSecondsLeft: 0,
    lastPlayDate: heute.toDateString(),
    changelogSeenVersion: '9.9',
  }, over);
  expect(s.mp.enabled).toBe(false);
  await page.evaluate((st) => localStorage.setItem('henry_einmaleins', JSON.stringify(st)), s);
  await page.reload();
}

const cacheNamen = (page) => page.evaluate(async () => (await caches.keys()).sort());

async function wartenBisAlleSwAktiv(page) {
  await expect.poll(() => page.evaluate(async () =>
    (await navigator.serviceWorker.getRegistrations())
      .filter((r) => r.active && r.active.state === 'activated')
      .map((r) => new URL(r.scope).pathname).sort()
  ), { timeout: 15000 }).toEqual(['/1x1-trainer/', '/jumpnrun/', '/knobel/', '/zahlenjagd/']);
  await expect.poll(() => cacheNamen(page), { timeout: 15000 }).toEqual([...CACHES].sort());
}

async function offlineOhneHttpCache(context, page) {
  // Ohne HTTP-Cache, damit wirklich nur die Service Worker ausliefern.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await context.setOffline(true);
  // Die Offline-Schaltung von Chromium lässt das fetch der Service Worker (zum Beispiel den Precache
  // beim Installieren) durch (beobachtet am 19.12.2026 im Serverprotokoll). Deshalb zusätzlich jede Anfrage ans Netz
  // abbrechen: was danach lädt, kam aus einem Service-Worker-Cache, nicht vom Server.
  await context.route('**/*', (route) => route.abort('internetdisconnected'));
}

test('H1: Knobel öffnen löscht den Trainer-Cache nicht, Trainer startet danach offline', async ({ page, context }) => {
  await seed(page, {});
  await wartenBisAlleSwAktiv(page);

  // Wie das Kind: Kachel „Knobeln“ auf der Startseite (immer offen).
  await page.locator('#kachel-knobeln').click();
  await expect.poll(() => page.evaluate(() => {
    const w = document.getElementById('game-frame').contentWindow;
    return !!(w && w.KnobelLogic && w.navigator.serviceWorker.controller);
  }), { timeout: 10000 }).toBe(true);
  // Kein Knobel-SW mehr in Installation oder Wartestellung: ein activate, das räumen könnte, ist durch.
  await expect.poll(() => page.evaluate(async () => {
    const r = (await navigator.serviceWorker.getRegistrations()).find((x) => new URL(x.scope).pathname === '/knobel/');
    return r ? [!!r.installing, !!r.waiting, r.active && r.active.state] : null;
  })).toEqual([false, false, 'activated']);
  expect(await cacheNamen(page)).toEqual([...CACHES].sort());
  await page.evaluate(() => closeGame());

  await offlineOhneHttpCache(context, page);
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // Die Trainer-Seite lädt rewards.js selbst, auch die muss offline da sein
  expect(await page.evaluate(() => typeof JNR.rewards)).toBe('object');
});

test('KOB11: Knobeln geht ohne Netz, auch wenn die Knobelwerkstatt nie offen war', async ({ page, context }) => {
  await ohneTutorials(page);
  await seed(page, {});
  await wartenBisAlleSwAktiv(page);
  await offlineOhneHttpCache(context, page);
  await page.reload();
  await page.locator('#kachel-knobeln').click();
  const spiel = page.frameLocator('#game-frame');
  await expect(spiel.locator('#menu')).toBeVisible();
  await starteRaetsel(spiel, page, 'mauer', 1);
  await loeseRaetsel(spiel, page);
  await expect(spiel.locator('#s-xp')).toHaveText('Ohne Tipp geschafft!');
});

test('M1: Lumo läuft offline im Trainer, der Stern wird erst nach dem Laden abgezogen', async ({ page, context }) => {
  await seed(page, { stars: 2, gameSecondsLeft: 0 });
  await wartenBisAlleSwAktiv(page);

  await offlineOhneHttpCache(context, page);
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);

  await zuSpiel(page, 'jnr'); // Spiele-Seite, Karte „Lumo“ antippen
  const frame = page.frameLocator('#game-frame');
  await expect(frame.locator('#menu')).toBeVisible({ timeout: 10000 });
  // N2: der Knopf nennt keine feste Reihe mehr (die wählt das Kind vor dem Start)
  await expect(frame.locator('button[data-level="1-2"] small')).toHaveText('Reihe wählst du vor dem Start');
  expect(await page.evaluate(() => {
    const w = document.getElementById('game-frame').contentWindow;
    return !!(w.JNR && w.JNR.host && w.JNR.levels && w.navigator.serviceWorker.controller);
  })).toBe(true);
  await expect.poll(() => page.evaluate(() => [state.stars, state.gameSecondsLeft > 590])).toEqual([1, true]);
  await expect(page.locator('#game-overlay')).toHaveClass(/active/);
});

test('T18: Zahlenjagd startet offline, auch wenn sie nie geöffnet war', async ({ page, context }) => {
  await page.goto('/1x1-trainer/');
  await seed(page, { profil: profilFuer(3, aktuellesSchuljahr(await heuteDerSeite(page))) }); // nur in Klasse 3 und 4
  await wartenBisAlleSwAktiv(page);
  await offlineOhneHttpCache(context, page);
  await page.reload();
  await zuSpiel(page, 'jagd');
  const spiel = page.frameLocator('#game-frame');
  await spiel.getByRole('button', { name: /^Stufe 2/ }).click();
  await spiel.getByRole('button', { name: 'Überspringen' }).click();
  await spiel.getByRole('button', { name: 'Los', exact: true }).click();
  await expect(spiel.locator('#feld button[data-zahl]').first()).toBeVisible();
  expect(await page.evaluate(() => {
    const w = document.getElementById('game-frame').contentWindow;
    return [!!w.navigator.serviceWorker.controller, [...w.document.fonts].some(f => f.family.includes('Nunito') && f.status === 'loaded')];
  })).toEqual([true, true]);
});

test('M1: fehlt Lumo offline im Cache, kostet das Öffnen keinen Stern', async ({ page, context }) => {
  await seed(page, { stars: 2, gameSecondsLeft: 0 });
  await wartenBisAlleSwAktiv(page);
  // Lumos SW und Cache weg (z.B. Speicher geräumt), Trainer bleibt offline-fähig
  await page.evaluate(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) {
      if (new URL(r.scope).pathname === '/jumpnrun/') await r.unregister();
    }
    for (const k of await caches.keys()) if (k.startsWith('jumpnrun-') || k.startsWith('1x1-trainer-')) {
      // Trainer-Cache ohne Lumo-Reserve: nur die Lumo-Einträge entfernen
      const c = await caches.open(k);
      for (const req of await c.keys()) if (new URL(req.url).pathname.startsWith('/jumpnrun/')) await c.delete(req);
    }
  });

  // offlineOhneHttpCache sperrt auch die Abrufe der Service Worker: sonst holte der Trainer Lumos SW beim
  // Neuladen doch vom Server, und Lumo läge nach ein paar Sekunden wieder im Cache.
  await offlineOhneHttpCache(context, page);
  await page.reload();
  // Registrierung durch den Trainer schlägt offline fehl, das darf nichts kaputt machen
  await expect(page.locator('#screen-home')).toHaveClass(/active/);

  await zuSpiel(page, 'jnr'); // Spiele-Seite, Karte „Lumo“ antippen
  await expect(page.locator('#game-overlay')).not.toHaveClass(/active/, { timeout: 10000 });
  await expect(page.getByText('Das Spiel konnte nicht laden. Bist du online?')).toBeVisible();
  expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft])).toEqual([2, 0]);
});

// Release-Simulation an einer Kopie der Spiele mit eigenem Server: den Update-Abruf des
// SW-Skripts selbst fängt page/context.route nicht ab, also echte Dateien ändern.
test.describe('Update eines Spiels', () => {
  const fs = require('fs');
  const path = require('path');
  const { spawn } = require('child_process');
  const ROOT = path.join(__dirname, '..', '..');
  const PORT = Number(process.env.PW_PORT || 8080) + 1;
  const BASE = `http://localhost:${PORT}`;
  let dir;
  let server;

  test.beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'sw-update-'));
    for (const d of ['1x1-trainer', 'knobel', 'jumpnrun', 'zahlenjagd']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
    server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', 'localhost', '--directory', dir], { stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
      try { if ((await fetch(BASE + '/1x1-trainer/')).ok) return; } catch (e) { /* startet noch */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('Testserver startet nicht');
  });

  test.afterAll(() => {
    if (server) server.kill();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('neuer jumpnrun-Cache liefert im iframe die neuen Dateien, keine alten Kopien aus anderen Caches', async ({ page, context }) => {
    await seed(page, { stars: 2, gameSecondsLeft: 600 }, BASE);
    await wartenBisAlleSwAktiv(page);
    await zuSpiel(page, 'jnr'); // Spiele-Seite, Karte „Lumo“ antippen
    await expect(page.frameLocator('#game-frame').locator('#menu')).toBeVisible({ timeout: 10000 });
    await page.evaluate(() => closeGame());

    // Release: nur Lumos Cache-Name hochzählen, Seite und rewards.js ändern. rewards.js liegt
    // auch im Trainer-Cache (die Trainer-Seite lädt sie selbst): die alte Kopie dort darf im
    // iframe nie gewinnen.
    const datei = (rel) => path.join(dir, 'jumpnrun', rel);
    // mtime eine Minute vor: http.server antwortet sonst bei gleicher Sekunde mit 304
    const spaeter = new Date(Date.now() + 60000);
    const aendern = (rel, fn) => {
      fs.writeFileSync(datei(rel), fn(fs.readFileSync(datei(rel), 'utf8')));
      fs.utimesSync(datei(rel), spaeter, spaeter);
    };
    aendern('sw.js', (t) => t.replace("'" + LUMO_CACHE + "'", "'" + LUMO_CACHE_NEU + "'"));
    aendern('index.html', (t) => t.replace('<title>Lumo und die Zahlennacht</title>', '<title>Lumo NEU</title>'));
    aendern('core/rewards.js', (t) => t + '\n;window.__lumoNeu = true;\n');

    await page.evaluate(async () => {
      const reg = (await navigator.serviceWorker.getRegistrations()).find((r) => new URL(r.scope).pathname === '/jumpnrun/');
      await reg.update();
    });
    await expect.poll(() => cacheNamen(page), { timeout: 15000 }).toEqual([TRAINER_CACHE, LUMO_CACHE_NEU, KNOBEL_CACHE, JAGD_CACHE].sort());

    await offlineOhneHttpCache(context, page);
    await page.reload();
    await zuSpiel(page, 'jnr'); // Spiele-Seite, Karte „Lumo“ antippen
    await expect(page.frameLocator('#game-frame').locator('#menu')).toBeVisible({ timeout: 10000 });
    expect(await page.evaluate(() => {
      const w = document.getElementById('game-frame').contentWindow;
      return [w.document.title, w.__lumoNeu === true, !!w.navigator.serviceWorker.controller];
    })).toEqual(['Lumo NEU', true, true]);
  });
});

test('Dino-Album ohne Netz: erstes Öffnen, Üben und Schlüpfen gehen (DB18)', async ({ page, context }) => {
  await seed(page, { profil: profilFuer(3, aktuellesSchuljahr(new Date())), album: { eingefuehrt: true, faecher: { 'plus:P5': { punkte: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], tag: null, heute: 0, da: null } } } });
  await wartenBisAlleSwAktiv(page);
  await offlineOhneHttpCache(context, page);
  await page.reload();
  await page.locator('#kachel-album').click();
  await expect(page.locator('.album-fach')).toHaveCount(30);
  expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some(f => f.family.includes('Nunito') && f.status === 'loaded'); })).toBe(true);
  await page.locator('.album-fach[data-ei="plus:P5"]').click();
  await page.evaluate(() => { state.settings.inputMode = 'tap'; });
  await page.locator('#ei-ueben').click();
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && game.pakete[0] === 'P5'))).toBe(true);
  await page.evaluate(() => document.getElementById('choice-' + game.q.choices.indexOf(game.q.ans)).click());
  await expect.poll(() => page.evaluate(() => AlbumLogic.istVoll(state.album, 'plus:P5'))).toBe(true);
  await page.reload();
  await page.locator('#kachel-album').click();
  await page.locator('#album-naechstes').click();
  for (let i = 0; i < 3; i++) await page.locator('#schluepf-ei').click();
  await expect(page.locator('#schluepf-titel')).toHaveText('Ankylosaurus!');
});
