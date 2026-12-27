/**
 * Multiplayer E2E Tests — MOCKED (Playwright Route-Mocks)
 *
 * Diese Suite testet UI-/Flow-Verhalten ohne den echten Cloudflare-Worker zu
 * berühren. Alle /api/*-Calls werden via page.route() abgefangen und mit
 * kontrollierten Responses beantwortet. Deterministisch, schnell, kein
 * Production-Daten-Risiko.
 *
 * Regression-Schutz für die Bug-Fixes in Issues #20, #21, #26.
 * Issue #28 Strategie B.
 */

const { test, expect } = require('./fixtures');
const { profilDerSeite } = require('./helfer/start');

const API_HOST = 'https://1x1-api.marco-moebus.workers.dev';

// Minimaler eingeloggter MP-State zum Injizieren via localStorage. Vermeidet
// das Onboarding-Formular und reale API-Calls.
function loggedInMpState(profil, over = {}) {
  return {
    _version: 7,
    profil,
    name: 'TestUser',
    xp: 0, totalCorrect: 0, totalGames: 0, streak: 0,
    lastPlayDate: null, achievements: [],
    highScores: { blitz: 0, turnier: 0, blitzListe: [], blitzDiv: 0,
                  blitzGemischt: 0, turnierDiv: 0, turnierGemischt: 0 },
    blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
    trainingConfig: { rechenart: 'mult' },
    turnierConfig: { rechenart: 'mult' },
    trainedReihen: [],
    settings: { grosses1x1: false, reiheMax: {}, inputMode: 'both', rechenart: 'both' },
    reiheStats: {}, questionStats: {},
    streakFreezeUsedDate: null, streakFreezeTotal: 0,
    stars: 0, gameSecondsLeft: 0,
    // Neuigkeiten schon gesehen: sonst legt sich der Neuigkeiten-Dialog über die Startseite.
    changelogSeenVersion: '999.0',
    mp: {
      enabled: true, groupCode: 'MOCK-GROUP', nickname: 'TestUser',
      pinHash: 'mock-hash', token: 'mock-token',
      pendingUploads: [],
      lastSeedDate: 'HEUTE_UTC', // loginMocked setzt das UTC-Datum der Seite (heuteUTC in index.html)
      lastSeed: 1234567,
      lastChallengeId: 'mock-challenge',
      ...over,
    },
  };
}

// Default-Mocks für Routen die Tests nicht selber anfassen. Wegen Playwright's
// LIFO-Route-Matching müssen test-spezifische page.route()-Aufrufe VOR
// loginMocked passieren — sonst gewinnen die Defaults. setupBaseMocks() unten
// ist optional und wird NUR aufgerufen wenn der Test keine eigenen Routen
// registriert hat (sessions / fallback-Endpoints).
async function setupBaseMocks(page) {
  // mpCheckPendingChallenges holt eingehend UND ausgehend per Promise.all. Ohne Mock für
  // /outgoing ging der Aufruf an den echten Worker (oder scheiterte bei gesperrtem Netz, dann
  // fehlte das ganze Ergebnis). Tests mit eigenem /pending-Mock brauchen hier nichts zu tun.
  await page.route(/\/api\/challenges\/outgoing$/, route =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ challenges: [] }) }));
  await page.route(`${API_HOST}/api/sessions`, route =>
    route.fulfill({ contentType: 'application/json', body: '{"ok":true}' }));
  await page.route(`${API_HOST}/api/progress`, route =>
    route.fulfill({ contentType: 'application/json', body: '{"ok":true}' }));
}

// Reine State-Injection. Test-Routen müssen VOR diesem Aufruf gesetzt sein,
// damit sie beim reload() greifen (DOMContentLoaded triggert sofort
// mpCheckPendingChallenges).
async function loginMocked(page, stateOverride = {}) {
  await setupBaseMocks(page);
  await page.goto('/1x1-trainer/');
  const s = loggedInMpState(await profilDerSeite(page), stateOverride);
  // Datum aus der Seite, wie die App es setzt (heuteUTC), damit Vorbedingung und App denselben Tag sehen.
  if (s.mp.lastSeedDate === 'HEUTE_UTC') s.mp.lastSeedDate = await page.evaluate(() => heuteUTC());
  await page.evaluate((s) => {
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, s);
  await page.reload();
  // Warte bis App-Boot fertig ist — egal welcher Screen aktiv ist
  await page.locator('.screen.active').waitFor({ timeout: 5000 });
}

// ─────────────────────────────────────────────────────────────────────────────

// Netz-Sicherung: Playwright wertet die zuletzt registrierte Route zuerst aus. beforeEach läuft vor
// den Routen der Tests, deshalb fängt dieses Fallback nur Aufrufe ab, die kein Test und kein
// Base-Mock beantwortet. Sie erreichen nie den echten Worker (501). Weil die App fehlgeschlagene
// Fetches still abfängt, sammelt das Fallback sie, und afterEach lässt den Test daran scheitern.
// Ein Test, der einen Fehlerfall braucht, mockt ihn ausdrücklich.
let unmocked = [];
test.beforeEach(async ({ page }) => {
  unmocked = [];
  await page.route(`${API_HOST}/**`, route => {
    const u = new URL(route.request().url());
    unmocked.push(route.request().method() + ' ' + u.pathname);
    return route.fulfill({ status: 501, contentType: 'application/json',
      body: JSON.stringify({ error: 'nicht gemockt' }) });
  });
});
test.afterEach(() => {
  expect(unmocked, 'Worker-Aufrufe ohne Mock').toEqual([]);
});

test.describe('Issue #20 — Rangliste-Race', () => {
  // Echter Weg: ein Einmaleins-Blitz läuft in der App zu Ende (endGame), die App meldet die Runde
  // an /api/blitz-runden und öffnet danach die Rangliste. Restzeit auf eine Sekunde statt 60 s.
  async function blitzBisZumEnde(page) {
    // Antippen: bei „Beides“ fragte die App vor dem Start nach der Eingabeart.
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); startBlitz(); });
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await page.evaluate(() => { game.timeLeft = 1; });
  }
  const PENDING_LEER = route =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ challenges: [] }) });

  test('Runden-Upload ist abgeschlossen, bevor die Rangliste geladen wird', async ({ page }) => {
    const ablauf = [];
    await page.route(/\/api\/challenges\/pending$/, PENDING_LEER);
    // Der Server antwortet erst nach 3 s, also deutlich später als die 1,5 s, die die App nach dem
    // Upload bis zur Rangliste wartet. Öffnete die App die Rangliste ohne auf den Upload zu warten,
    // käme der Ranglisten-Abruf vor dem Upload-Ende.
    await page.route(/\/api\/blitz-runden$/, async route => {
      ablauf.push('upload-start');
      await new Promise(r => setTimeout(r, 3000));
      ablauf.push('upload-ende');
      await route.fulfill({ contentType: 'application/json', body: '{"ok":true}' });
    });
    await page.route(/\/api\/leaderboard\//, async route => {
      ablauf.push('rangliste');
      await route.fulfill({ contentType: 'application/json',
        body: JSON.stringify({ entries: [{ nickname: 'TestUser', score: 0, correct_count: 0 }] }) });
    });

    await loginMocked(page);
    await blitzBisZumEnde(page);

    await expect(page.locator('#screen-mp-leaderboard')).toHaveClass(/active/, { timeout: 10000 });
    // mpShowLeaderboard zeigt den Bildschirm vor dem Abruf; der Route-Handler läuft danach.
    await expect.poll(() => ablauf).toEqual(['upload-start', 'upload-ende', 'rangliste']);
  });

  test('Rangliste öffnet sich auch bei fehlgeschlagenem Runden-Upload, die Runde wartet', async ({ page }) => {
    const ablauf = [];
    await page.route(/\/api\/challenges\/pending$/, PENDING_LEER);
    await page.route(/\/api\/blitz-runden$/, route => { ablauf.push('upload'); return route.abort('failed'); });
    await page.route(/\/api\/leaderboard\//, route => {
      ablauf.push('rangliste');
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ entries: [] }) });
    });

    await loginMocked(page);
    await blitzBisZumEnde(page);

    await expect(page.locator('#screen-mp-leaderboard')).toHaveClass(/active/, { timeout: 10000 });
    // mpShowLeaderboard zeigt den Bildschirm vor dem Abruf; der Route-Handler läuft danach.
    await expect.poll(() => ablauf).toEqual(['upload', 'rangliste']);
    // Der fehlgeschlagene Upload liegt zum späteren Nachsenden bereit.
    expect(await page.evaluate(() => state.mp.pendingUploads.map(u => [u.type, u.payload.bereich])))
      .toEqual([['blitz-runden', 'einmaleins']]);
  });
});

test.describe('Issue #21 — Challenge-Polling-Refetch', () => {
  // Beim Start holt die App /pending genau zweimal: showScreen('home') und der Startblock.
  const START_AUFRUFE = 2;

  test('Inbox-Open triggert frischen Fetch (nicht nur Cache-Render)', async ({ page }) => {
    let aufrufe = 0;
    await page.route(/\/api\/challenges\/pending$/, route => {
      aufrufe++;
      // Erst der Aufruf nach dem Start kennt Annas Herausforderung.
      const challenges = aufrufe > START_AUFRUFE
        ? [{ id: 'c1', challenger_nickname: 'Anna', challenger_score: 42,
             seed: 7, seed_date: '2026-05-17',
             reihen_config: { alleReihen: true, rechenart: 'mult' } }]
        : [];
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ challenges }) });
    });

    await loginMocked(page);
    await expect.poll(() => aufrufe).toBe(START_AUFRUFE);

    // Über die Gruppen-Seite zur Inbox, wie ein Kind.
    await page.locator('#mp-home-card').click();
    await expect(page.locator('#screen-mp-join')).toHaveClass(/active/);
    expect(aufrufe, 'die Gruppen-Seite selbst holt nichts').toBe(START_AUFRUFE);
    await page.locator('#mp-inbox-btn').click();

    await expect(page.locator('#challenge-inbox-list')).toContainText('Anna');
    expect(aufrufe).toBe(START_AUFRUFE + 1);
  });

  test('visibilitychange-Event triggert Refetch wenn App wieder sichtbar wird', async ({ page }) => {
    let aufrufe = 0;
    await page.route(/\/api\/challenges\/pending$/, route => {
      aufrufe++;
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ challenges: [] }) });
    });

    await loginMocked(page);
    await expect.poll(() => aufrufe).toBe(START_AUFRUFE);

    // Zählt in der Seite, wie oft das Ereignis /pending anfragt. mpCheckPendingChallenges ruft
    // fetch vor dem ersten await auf, also noch innerhalb von dispatchEvent: ein zweiter
    // Listener mit demselben Abruf fiele hier als 2 auf. Genau ein Listener (Startblock) holt
    // /pending; der allgemeine Listener für Timer und Updates holt nichts.
    const imEreignis = await page.evaluate(() => {
      let n = 0;
      const original = window.fetch;
      window.fetch = (url, opt) => { if (String(url).endsWith('/api/challenges/pending')) n++; return original(url, opt); };
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.fetch = original;
      return n;
    });
    expect(imEreignis).toBe(1);
    await expect.poll(() => aufrufe).toBe(START_AUFRUFE + 1);
  });

  test('Home-Card-Badge UND Gruppe-Inbox-Button werden beide aktualisiert', async ({ page }) => {
    await page.route(/\/api\/challenges\/pending$/, route =>
      route.fulfill({ contentType: 'application/json',
        body: JSON.stringify({ challenges: [
          { id: 'c1', challenger_nickname: 'Anna', challenger_score: 30,
            seed: 1, seed_date: '2026-05-17',
            reihen_config: { alleReihen: true, rechenart: 'mult' } },
          { id: 'c2', challenger_nickname: 'Ben', challenger_score: 45,
            seed: 2, seed_date: '2026-05-17',
            reihen_config: { alleReihen: true, rechenart: 'mult' } },
        ]}) }));

    await loginMocked(page);

    // Home-Card-Badge (mp-challenge-badge) zeigt "2 Challenges offen"
    const badge = page.locator('#mp-challenge-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toContainText('2');

    // Gruppe-Screen → Inbox-Button zeigt "Offene Herausforderungen (2)"
    await page.evaluate(() => showScreen('mp-join'));
    await expect(page.locator('#mp-inbox-btn')).toContainText('(2)');
  });
});

test.describe('Issue #26 — Nickname-Prefill', () => {
  test('Spitzname-Felder werden mit state.name vorbelegt beim mp-join-Öffnen', async ({ page }) => {
    await setupBaseMocks(page);
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => {
      localStorage.setItem('henry_einmaleins', JSON.stringify({
        _version: 7, name: 'Henry-Test',
        profil: (() => { const d = new Date(); const sj = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return { klasse: 5, schuljahr: sj, gefragtSchuljahr: sj, abgelehnt: 0, abgelehntAm: null, zusatz: [] }; })(),
        settings: { grosses1x1: false, reiheMax: {}, inputMode: 'both', rechenart: 'both' },
        highScores: {}, reiheStats: {}, questionStats: {}, // Pflichtteile, sonst gilt der Stand als defekt
        mp: { enabled: false, groupCode: null, nickname: null,
              pinHash: null, token: null, pendingUploads: [],
              lastSeedDate: null, lastSeed: null, lastChallengeId: null }
      }));
    });
    await page.reload();
    await page.locator('#screen-home').waitFor({ timeout: 5000 });

    // Navigate to mp-join (sollte Pre-Fill triggern)
    await page.evaluate(() => showScreen('mp-join'));
    await page.locator('#screen-mp-join.active').waitFor();

    // Beide Felder befüllt
    expect(await page.locator('#mp-join-nick').inputValue()).toBe('Henry-Test');
    expect(await page.locator('#mp-login-nick').inputValue()).toBe('Henry-Test');
  });

  test('User-Override gewinnt — Pre-Fill nur wenn Feld leer', async ({ page }) => {
    await setupBaseMocks(page);
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => {
      localStorage.setItem('henry_einmaleins', JSON.stringify({
        _version: 7, name: 'Henry-Test',
        profil: (() => { const d = new Date(); const sj = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return { klasse: 5, schuljahr: sj, gefragtSchuljahr: sj, abgelehnt: 0, abgelehntAm: null, zusatz: [] }; })(),
        settings: { grosses1x1: false, reiheMax: {}, inputMode: 'both', rechenart: 'both' },
        highScores: {}, reiheStats: {}, questionStats: {}, // Pflichtteile, sonst gilt der Stand als defekt
        mp: { enabled: false, groupCode: null, nickname: null,
              pinHash: null, token: null, pendingUploads: [],
              lastSeedDate: null, lastSeed: null, lastChallengeId: null }
      }));
    });
    await page.reload();
    await page.locator('#screen-home').waitFor({ timeout: 5000 });

    // Vor Pre-Fill: User tippt eigenen Namen ein
    await page.evaluate(() => {
      document.getElementById('mp-join-nick').value = 'BlitzKönig';
    });

    await page.evaluate(() => showScreen('mp-join'));
    await page.locator('#screen-mp-join.active').waitFor();

    // User-Wert bleibt — Pre-Fill überschreibt nicht
    expect(await page.locator('#mp-join-nick').inputValue()).toBe('BlitzKönig');
  });

  test('state.name leer → kein Pre-Fill, Feld bleibt leer mit Placeholder', async ({ page }) => {
    await setupBaseMocks(page);
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => {
      localStorage.setItem('henry_einmaleins', JSON.stringify({
        _version: 7, name: '',
        profil: (() => { const d = new Date(); const sj = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return { klasse: 5, schuljahr: sj, gefragtSchuljahr: sj, abgelehnt: 0, abgelehntAm: null, zusatz: [] }; })(),
        settings: { grosses1x1: false, reiheMax: {}, inputMode: 'both', rechenart: 'both' },
        highScores: {}, reiheStats: {}, questionStats: {}, // Pflichtteile, sonst gilt der Stand als defekt
        mp: { enabled: false, groupCode: null, nickname: null,
              pinHash: null, token: null, pendingUploads: [],
              lastSeedDate: null, lastSeed: null, lastChallengeId: null }
      }));
    });
    await page.reload();
    // state.name === '' → App startet auf name-screen, nicht home. Egal — wir
    // navigieren direkt zu mp-join via showScreen.
    await page.locator('#screen-name').waitFor({ timeout: 5000 });

    await page.evaluate(() => showScreen('mp-join'));
    await page.locator('#screen-mp-join.active').waitFor();

    expect(await page.locator('#mp-join-nick').inputValue()).toBe('');
  });
});

test('Rangliste offline ohne gespielte Runde: kein „null“ und keine Ergebnis-Meldung', async ({ page, context }) => {
  await page.route(/\/api\/challenges\/pending$/, route =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ challenges: [] }) }));
  await loginMocked(page);
  await context.setOffline(true);
  await page.evaluate(() => mpShowLeaderboard(null));
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Offline');
  await expect(page.locator('#screen-mp-leaderboard')).not.toContainText('null');
  await expect(page.locator('#mp-leaderboard-offline')).toHaveText('');
  await context.setOffline(false);
});
