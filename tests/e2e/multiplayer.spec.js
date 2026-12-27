/**
 * Multiplayer E2E Tests (Playwright)
 *
 * Testet die vollständige Browser-UX: Gruppe beitreten, Blitz spielen,
 * Rangliste, direkte Challenge annehmen.
 *
 * Die Tests injizieren MP-State direkt in localStorage, um das Onboarding-
 * Formular zu überspringen — der Fokus liegt auf dem Spiel-Flow, nicht auf
 * der Dateneingabe (die wird durch separate Unit-Tests abgedeckt).
 *
 * ⚠️  HITTET LIVE-CLOUDFLARE-WORKER (Production!) — jeder Test-Run erzeugt
 *     echte Scores, Sessions und Challenges in der Production-D1 der
 *     TEST-E2E-Gruppe. Manuelle Runs only, NICHT in CI.
 *
 *     TODO: Migration auf lokalen wrangler-dev mit gesetztem D1 — siehe
 *     Issue #28 Strategie C. Bis dahin: vorsicht beim Frequent-Run.
 *
 *     Schnelle, deterministische, Production-frei: siehe `multiplayer.
 *     mocked.spec.js` (Playwright Route-Mocks, Issue #28 Strategie B).
 */

const { test, expect } = require('./fixtures');
const { zuModus, profilDerSeite } = require('./helfer/start');
const { ersteAufgabe } = require('./helfer/mp-erste-aufgabe');
const { createHash } = require('node:crypto');

const API  = 'https://1x1-api.marco-moebus.workers.dev';
const CODE = 'TEST-E2E'; // feste Test-Gruppe — muss einmalig im Worker angelegt sein

function sha256hex(s) {
  return createHash('sha256').update(s).digest('hex');
}

// Erstellt einen minimalen state, der einen eingeloggten MP-Spieler simuliert.
async function buildMpState(profil, nickname, token, extraMp = {}) {
  return {
    _version: 6,
    profil,
    name: nickname,
    xp: 0, stars: 0, streak: 0,
    lastPlayDate: null, streakFreezeUsedDate: null, streakFreezeTotal: 0,
    totalCorrect: 0, totalGames: 0,
    achievements: [], questionStats: {}, gameSecondsLeft: 0,
    highScores: {
      blitz: 0, turnier: 0, blitzDiv: 0, blitzGemischt: 0,
      turnierDiv: 0, turnierGemischt: 0, blitzListe: [],
    },
    blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
    trainingConfig: { rechenart: 'mult' },
    turnierConfig: { rechenart: 'mult' },
    settings: { grosses1x1: false, reiheMax: Object.fromEntries(Array.from({length:20},(_,i)=>[i+1,20])), inputMode: 'tap', rechenart: 'both' },
    trainedReihen: [],
    reiheStats: Object.fromEntries(Array.from({length:20},(_,i)=>[i+1,{sessions:0,totalCorrect:0,totalQuestions:0,consecutivePerfect:0,divConsecutivePerfect:0,divCorrect:0,divWrong:0}])),
    mp: {
      enabled: true,
      groupCode: CODE,
      nickname,
      pinHash: sha256hex('1234'),
      token,
      pendingUploads: [],
      lastSeed: null,
      lastSeedDate: null,
      lastChallengeId: null,
      _activeChallengeId: null,
      ...extraMp,
    },
  };
}

// Setzt localStorage auf den gegebenen State und lädt die Seite neu.
async function loginAs(page, nickname, token, extraMp = {}) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(([state]) => {
    localStorage.setItem('henry_einmaleins', JSON.stringify(state));
  }, [await buildMpState(await profilDerSeite(page), nickname, token, extraMp)]);
  await page.reload();
  // Warte bis die App initialisiert ist: irgendein Bildschirm ist aktiv (#screen-home steht immer im DOM,
  // ein Selektor ohne .active wartete auf nichts).
  await page.locator('.screen.active').waitFor({ timeout: 5000 });
}

// ── Hilfsfunktion: Test-Spieler-Tokens holen ─────────────────────────────────

let _p1Token, _p2Token;

async function getTokens() {
  if (_p1Token && _p2Token) return { p1Token: _p1Token, p2Token: _p2Token };

  // Versuche einzuloggen; falls Spieler nicht existiert, erst beitreten
  async function authOrJoin(nickname, pin) {
    const pinHash = sha256hex(pin);
    let res = await fetch(`${API}/api/players/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupCode: CODE, nickname, pinHash }),
    });
    if (res.status === 401 || res.status === 404) {
      res = await fetch(`${API}/api/players/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupCode: CODE, nickname, pinHash }),
      });
    }
    const data = await res.json();
    if (!data.token) throw new Error(`Konnte ${nickname} nicht einloggen: ${JSON.stringify(data)}`);
    return data.token;
  }

  _p1Token = await authOrJoin('E2E-Anna', '1234');
  _p2Token = await authOrJoin('E2E-Ben', '5678');
  return { p1Token: _p1Token, p2Token: _p2Token };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test.describe('Multiplayer Onboarding', () => {
  test('Gruppe-beitreten-Formular wird angezeigt', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
    await page.reload();

    // Name eingeben falls nötig
    const nameInput = page.locator('#name-input');
    if (await nameInput.isVisible()) {
      await nameInput.fill('Tester');
      await page.locator('#screen-name button').click();
    }

    // MP-Button auf Home-Screen anklicken
    await page.locator('#mp-home-card').click({ timeout: 3000 });
    await expect(page.locator('#screen-mp-join')).toBeVisible();
    await expect(page.locator('#mp-join-code')).toBeVisible();
  });

  test('Falsche Gruppe → Fehlermeldung', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
    await page.reload();
    const nameInput = page.locator('#name-input');
    if (await nameInput.isVisible()) {
      await nameInput.fill('Tester');
      await page.locator('#screen-name button').click();
    }
    await page.locator('#mp-home-card').click({ timeout: 3000 });

    await page.fill('#mp-join-code', 'XXXX-9999');
    await page.fill('#mp-join-nick', 'Tester');
    await page.fill('#mp-join-pin', '1234');
    await page.click('button:has-text("Gruppe beitreten")');

    await expect(page.locator('#mp-join-error')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Blitz mit Multiplayer', () => {
  test('Gruppe-Screen zeigt Namen und Aktionen wenn eingeloggt', async ({ page }) => {
    const { p1Token } = await getTokens();
    await loginAs(page, 'E2E-Anna', p1Token);

    await page.locator('#mp-home-card').click({ timeout: 3000 });
    await expect(page.locator('#screen-mp-join')).toBeVisible();
    await expect(page.locator('#mp-group-actions')).toBeVisible();
    await expect(page.locator('button:has-text("Rangliste")').first()).toBeVisible();
  });

  test('Rangliste-Screen öffnet sich und lädt Daten', async ({ page }) => {
    const { p1Token } = await getTokens();
    await loginAs(page, 'E2E-Anna', p1Token);

    await page.locator('#mp-home-card').click({ timeout: 3000 });
    await page.locator('button:has-text("Rangliste")').click();

    await expect(page.locator('#screen-mp-leaderboard')).toBeVisible();
    // Vor dem Abruf steht der Platzhalter „Lade…“ in der Tabelle (mpShowLeaderboard); erst danach zählt sie.
    await expect(page.locator('#mp-leaderboard-body')).not.toContainText('Lade…', { timeout: 8000 });
    // Entweder Einträge oder "Noch keine Einträge" — beides ist valide, eine Fehler- oder Offline-Zeile nicht
    // („📴 Offline: keine Rangliste“ in mpShowLeaderboard).
    await expect(page.locator('#mp-leaderboard-body tr').first()).toBeVisible();
    await expect(page.locator('#mp-leaderboard-body')).not.toContainText(/konnte nicht geladen|Offline/);
  });

  test('nach Blitz-Runde erscheint Rangliste automatisch', async ({ page }) => {
    test.setTimeout(80000); // Blitz dauert 60s + Transition + Upload — Default 30s ist zu kurz
    const { p1Token } = await getTokens();
    await loginAs(page, 'E2E-Anna', p1Token);

    // Blitz direkt starten (inputMode=tap, alleReihen)
    await zuModus(page, 'blitz');
    await page.locator('#blitz-modal').waitFor({ state: 'visible' });
    await page.click('#blitz-start-btn');
    await page.locator('#screen-game.active').waitFor({ timeout: 5000 });

    // Warte bis der 60s-Timer abgelaufen ist (oder Ergebnis erscheint)
    await page.locator('#screen-results.active, #screen-mp-leaderboard.active').waitFor({ timeout: 65000 });

    // Nach 1.5s sollte automatisch die Rangliste erscheinen
    await page.locator('#screen-mp-leaderboard.active').waitFor({ timeout: 5000 });
    await expect(page.locator('#screen-mp-leaderboard')).toBeVisible();
  });
});

test.describe('Direkte Challenges', () => {
  test('Challenge-Inbox zeigt offene Herausforderungen', async ({ page }) => {
    const { p1Token, p2Token } = await getTokens();

    // Anna fordert Ben heraus (direkt via API). Datum in UTC wie die App (heuteUTC in index.html).
    const today = new Date().toISOString().split('T')[0];
    const res = await fetch(`${API}/api/challenges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Player-Token': p1Token },
      body: JSON.stringify({
        challengedNickname: 'E2E-Ben',
        seed: 20260425,
        seedDate: today,
        score: 400,
        correctCount: 22,
        reihenConfig: { alleReihen: true, rechenart: 'mult' },
      }),
    });
    // Ohne diese Prüfung reichten alte Herausforderungen von E2E-Anna aus früheren Läufen.
    expect(res.status).toBe(200);
    const { id: challengeId } = await res.json();

    // Ben öffnet seine Inbox
    await loginAs(page, 'E2E-Ben', p2Token);
    await page.locator('#mp-home-card').click({ timeout: 3000 });
    await page.locator('button:has-text("Herausforderungen")').click();

    await expect(page.locator('#screen-mp-challenge-inbox')).toBeVisible();
    // Mindestens eine offene Challenge sollte sichtbar sein
    await expect(page.locator('#challenge-inbox-list')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('#challenge-inbox-list').locator('text=E2E-Anna').first()).toBeVisible({ timeout: 3000 });
    // Genau die eben angelegte Herausforderung ist in der Inbox.
    expect(await page.evaluate((id) => _pendingChallenges.some(c => c.id === id), challengeId)).toBe(true);
  });

  test('Challenge annehmen startet Blitz mit korrektem Seed', async ({ page, browser, baseURL }) => {
    const { p1Token, p2Token } = await getTokens();
    const seed = 20260101;
    const today = new Date().toISOString().split('T')[0];

    // Anna erstellt Challenge mit bekanntem Seed
    const res = await fetch(`${API}/api/challenges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Player-Token': p1Token },
      body: JSON.stringify({
        challengedNickname: 'E2E-Ben',
        seed,
        seedDate: today,
        score: 300,
        correctCount: 18,
        reihenConfig: { alleReihen: true, rechenart: 'mult' },
      }),
    });
    expect(res.status).toBe(200);
    const { id: challengeId } = await res.json();

    // Ben loggt ein und nimmt genau diese Challenge an (die Inbox kann ältere enthalten).
    await loginAs(page, 'E2E-Ben', p2Token);
    await page.locator('#mp-home-card').click({ timeout: 3000 });
    await page.locator('button:has-text("Herausforderungen")').click();
    await page.locator('#screen-mp-challenge-inbox').waitFor();
    await expect(page.locator('#challenge-inbox-list button:has-text("Annehmen")').first()).toBeVisible({ timeout: 5000 });
    const index = await page.evaluate((id) => _pendingChallenges.findIndex(c => c.id === id), challengeId);
    expect(index, 'neue Challenge in der Inbox').toBeGreaterThanOrEqual(0);
    const reihenConfig = await page.evaluate((i) => _pendingChallenges[i].reihen_config, index);
    await page.locator('#challenge-inbox-list button:has-text("Annehmen")').nth(index).click();

    // Das Spiel sollte starten
    await page.locator('#screen-game.active').waitFor({ timeout: 8000 });
    expect(await page.evaluate(() => state.mp._activeChallengeId)).toBe(challengeId);
    const echt = await ersteAufgabe(page);

    // Gegenstück: eine zweite App ohne Netz nimmt ein Duell mit demselben Seed und derselben
    // Reihen-Einstellung an. Mit dem Seed des Duells beginnen beide mit derselben Aufgabe.
    // Danach ein Duell mit seed + 1 bei gleichem Datum: Säte die App aus dem Datum oder einer
    // Konstante, begänne es gleich. 20260101 und 20260102 beginnen mit Bens Einstellungen
    // verschieden (deterministisch, gemockt auf dem Mini geprüft).
    const spiegel = await browser.newContext({ baseURL, serviceWorkers: 'block' });
    try {
      const sp = await spiegel.newPage();
      await sp.route('**/api/**', route => route.fulfill({ status: 501, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' }, body: '{"error":"kein Netz im Gegenstück"}' }));
      await loginAs(sp, 'E2E-Ben', 'kein-token');
      await sp.evaluate(([s, d, cfg]) => mpAcceptChallenge('gegenstueck', s, d, 300, cfg), [seed, today, reihenConfig]);
      await sp.locator('#screen-game.active').waitFor({ timeout: 8000 });
      expect(await ersteAufgabe(sp)).toEqual(echt);
      // Runde ablaufen lassen (Restzeit eine Sekunde), dann das Duell mit anderem Seed.
      await sp.evaluate(() => { game.timeLeft = 1; });
      await expect.poll(() => sp.evaluate(() => game.active), { timeout: 5000 }).toBe(false);
      await sp.evaluate(([s, d, cfg]) => mpAcceptChallenge('gegenstueck-2', s, d, 300, cfg), [seed + 1, today, reihenConfig]);
      await expect.poll(() => sp.evaluate(() => game.active && state.mp._activeChallengeId)).toBe('gegenstueck-2');
      expect(await ersteAufgabe(sp)).not.toEqual(echt);
    } finally {
      await spiegel.close();
    }
  });
});

test.describe('Offline-Verhalten', () => {
  test('pendingUploads werden beim Start synchronisiert', async ({ page }) => {
    const { p1Token } = await getTokens();
    const datum = new Date().toISOString().split('T')[0];

    // Die App schickt die wartende Runde beim Start an /api/blitz-runden. Sie verwirft einen
    // Eintrag auch bei 400 und 404, deshalb zählt die Antwort des Servers, nicht nur die leere Liste.
    const antwort = page.waitForResponse(r =>
      r.url() === `${API}/api/blitz-runden` && r.request().method() === 'POST', { timeout: 10000 });
    await loginAs(page, 'E2E-Anna', p1Token, {
      pendingUploads: [{
        type: 'blitz-runden',
        payload: { bereich: 'plus', datum, score: 90, correctCount: 9, offlinePlayed: true },
        createdAt: Date.now() - 60000,
      }],
    });
    const res = await antwort;
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ bereich: 'plus', score: 90, correctCount: 9 });

    await expect.poll(() => page.evaluate(() =>
      JSON.parse(localStorage.getItem('henry_einmaleins') || '{}').mp?.pendingUploads?.length ?? -1)).toBe(0);

    // Auf dem Server nachlesen: Anna steht in der Plus-Rangliste dieser Woche. Dort steht ihre
    // beste Runde der Woche, aus früheren Läufen können es mehr als 9 Aufgaben sein.
    const lb = await (await fetch(`${API}/api/leaderboard/${CODE}?zeitraum=woche&bereich=plus&date=${datum}`)).json();
    const anna = (lb.entries || []).find(e => e.nickname === 'E2E-Anna');
    expect(anna).toBeTruthy();
    expect(anna.correct_count).toBeGreaterThanOrEqual(9);
  });
});
