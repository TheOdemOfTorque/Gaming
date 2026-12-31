// Pausenschalter des Servers aus Sicht der App: Was passiert mit Runden, Duellen und Anmeldung, solange er 503 antwortet?
// Hinter der Seite läuft der echte Server-Code mit einer Datenbank im Speicher; PAUSE wird wie in wrangler.toml gesetzt.
const { test, expect } = require('./fixtures');
const { neueUmgebung } = require('../unit/helfer/worker-d1');
const { frischerStart } = require('./helfer/start');
const { laeuft } = require('./helfer/runde-starten');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const PAUSE_TEXT = 'Die Gruppen machen gerade Pause. Versuch es später nochmal.';
test.use({ serviceWorkers: 'block' });

let w;
test.beforeEach(async () => {
  const { db, env, worker } = neueUmgebung();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
  w = { db, env, worker, antworten: [], token: {} };
  w.ruf = async (wer, methode, pfad, body) => {
    const headers = { 'Content-Type': 'application/json', ...(wer ? { 'X-Player-Token': w.token[wer] } : {}) };
    const res = await worker.fetch(new Request(API + pfad, { method: methode, headers, body: body && JSON.stringify(body) }), env);
    return { status: res.status, body: await res.json() };
  };
  for (const nickname of ['Tom', 'Mia']) {
    w.token[nickname] = (await w.ruf(null, 'POST', '/api/players/join', { groupCode: 'TEST-0001', nickname, pinHash: 'x' })).body.token;
  }
  w.zeilen = tabelle => db.prepare(`SELECT count(*) n FROM ${tabelle}`).get().n;
  w.status = pfad => w.antworten.filter(a => a.pfad.endsWith(pfad)).map(a => a.status);
});

async function oeffne(page, wer) {
  await page.route(`${API}/**`, async route => {
    const r = route.request();
    const res = await w.worker.fetch(new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() ?? undefined }), w.env);
    if (r.method() !== 'OPTIONS') w.antworten.push({ pfad: new URL(r.url()).pathname, status: res.status });
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() }).catch(() => {});
  });
  await frischerStart(page, { name: wer || 'Eva' });
  await page.evaluate(m => {
    state.settings.inputMode = 'tap'; state.changelogSeenVersion = '999.0';
    if (m) Object.assign(state.mp, m);
    saveState();
  }, wer && { enabled: true, groupCode: 'TEST-0001', nickname: wer, token: w.token[wer], pinHash: 'x', pendingUploads: [] });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}
async function rundeBeenden(page) {
  await laeuft(page);
  await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  await page.evaluate(() => { game.timeLeft = 1; });
  // Der Ergebnisbildschirm steht nur 1,5 s, dann kommt die Rangliste: auf das Ende der Runde warten, nicht auf ihn.
  await expect.poll(() => page.evaluate(() => game.active)).toBe(false);
}
// Vom geöffneten Kind oder der Einladung bis zur laufenden Runde
async function duellLos(page) {
  await page.locator('#duell-los').click();
  await laeuft(page);
}
async function duellBeenden(page) {
  await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
  await page.evaluate(() => endGame('timeout')); // die Uhr eines Duells folgt der echten Zeit
  await expect(page.locator('#screen-mp-duell')).toBeVisible();
}
const wartend = page => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads.length);
const zeige = (page, name) => page.evaluate(n => showScreen(n), name);
const pauseAus = async page => { delete w.env.PAUSE; await page.reload(); };

test('Eine Blitz-Runde wartet auf dem Gerät und kommt nach der Pause genau einmal an', async ({ page }) => {
  await oeffne(page, 'Mia');
  w.env.PAUSE = '1';
  await page.evaluate(() => startBlitz());
  await rundeBeenden(page);
  await expect.poll(() => wartend(page)).toBe(1);
  expect(w.status('/blitz-runden')).toEqual([503]);
  await page.reload(); // App während der Pause neu öffnen: Die Runde bleibt liegen
  await expect.poll(() => w.status('/blitz-runden')).toEqual([503, 503]);
  expect(await wartend(page)).toBe(1);
  expect(w.zeilen('blitz_runden')).toBe(0);
  await pauseAus(page);
  await expect.poll(() => wartend(page)).toBe(0);
  expect(w.zeilen('blitz_runden')).toBe(1);
  expect(w.zeilen('session_events')).toBe(0); // Spielzeiten aus der Pause fehlen, die App schickt sie nur einmal
});

test('Anmelden und Beitreten zeigen den Pausentext, danach geht es', async ({ page }) => {
  await oeffne(page, null);
  await zeige(page, 'mp-join');
  w.env.PAUSE = '1';
  for (const [art, los] of [['join', 'mpJoin'], ['login', 'mpLogin']]) {
    await page.evaluate(([art, los]) => {
      mpShowTab(art);
      for (const [f, wert] of [['code', 'TEST-0001'], ['nick', 'Eva'], ['pin', '1234']]) document.getElementById(`mp-${art}-${f}`).value = wert;
      return window.eval(los)();
    }, [art, los]);
    await expect(page.locator(`#mp-${art}-error`)).toHaveText(PAUSE_TEXT);
  }
  expect(w.zeilen('players')).toBe(2);
  delete w.env.PAUSE;
  await page.evaluate(() => mpJoin());
  await expect.poll(() => page.evaluate(() => state.mp.nickname)).toBe('Eva');
});

test('Angemeldet bleibt angemeldet, der offene Stand der Duelle kommt nach der Pause wieder', async ({ page }) => {
  await w.ruf('Tom', 'POST', '/api/challenges', { challengedNickname: 'Mia', seed: 1, seedDate: '2026-12-27', score: 180, correctCount: 12,
    reihenConfig: { alleReihen: true, rechenart: 'mult' } });
  w.env.PAUSE = '1';
  await oeffne(page, 'Mia');
  await expect.poll(() => w.status('/stand')).toContain(503);
  expect(await page.evaluate(() => state.mp.token)).toBe(w.token.Mia);
  await pauseAus(page);
  await expect(page.locator('#mp-home-desc')).toHaveText('Tom fordert dich heraus!');
});

test('Ein Duell, das in der Pause gespielt wird, wartet auf dem Gerät und zählt danach', async ({ page }) => {
  await w.ruf('Tom', 'POST', '/api/challenges', { challengedNickname: 'Mia', seed: 1, seedDate: '2026-12-27', score: 180, correctCount: 12,
    reihenConfig: { alleReihen: true, rechenart: 'mult' } });
  const duell = () => ({ ...w.db.prepare('SELECT status, challenged_correct FROM direct_challenges').get() });
  await oeffne(page, 'Mia');
  await zeige(page, 'mp-join');
  await page.locator('#duell-einladungen').getByRole('button', { name: 'Spielen' }).click();
  await duellLos(page);
  w.env.PAUSE = '1';
  await duellBeenden(page);
  await expect.poll(() => w.status('/respond')).toEqual([503]);
  expect(duell()).toEqual({ status: 'pending', challenged_correct: null });
  await pauseAus(page);
  await expect.poll(duell).toEqual({ status: 'completed', challenged_correct: 1 });
  // Kein zweiter Versuch
  await zeige(page, 'mp-join');
  await expect(page.locator('#duell-einladungen').getByRole('button', { name: 'Spielen' })).toHaveCount(0);
});

test('Eine Herausforderung aus der Pause kommt danach genau einmal an, die Runde zählt für die Rangliste', async ({ page }) => {
  await oeffne(page, 'Mia');
  await zeige(page, 'mp-challenge-send');
  await page.locator('#challenge-player-list button', { hasText: 'Tom' }).click();
  await duellLos(page);
  w.env.PAUSE = '1';
  await duellBeenden(page);
  await expect.poll(() => w.status('/api/challenges')).toEqual([503]);
  expect(w.zeilen('direct_challenges')).toBe(0);
  await pauseAus(page);
  await expect.poll(() => w.zeilen('direct_challenges')).toBe(1);
  await expect.poll(() => w.zeilen('blitz_runden')).toBe(1);
  await expect.poll(() => wartend(page)).toBe(0);
});
