// Gruppe mit Mia und Tom (Code EINS-0001), dazu eine zweite Mia (ZWEI-0002). Hinter der Seite läuft der echte
// Server-Code mit einer Datenbank im Speicher und gestellter Uhr.
const crypto = require('crypto');
const { expect } = require('../fixtures');
const { neueUmgebung } = require('../../unit/helfer/worker-d1');
const { frischerStart } = require('./start');
const { pmBlitzStarten } = require('./runde-starten');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const TAG = 86400000, START = Date.UTC(2027, 1, 1, 10); // Montag, 1.2.2027, 11 Uhr
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');
const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

// Die Umgebung des laufenden Tests. neueWelt() ersetzt ihren Inhalt.
const w = {};
async function neueWelt(ordner) {
  let jetzt = START;
  class Uhr extends Date {
    constructor(...a) { super(...(a.length ? a : [jetzt])); }
    static now() { return jetzt; }
  }
  const u = neueUmgebung(ordner, Uhr);
  u.env.MASTER_ADMIN_PIN_HASH = h('master');
  for (const [id, code, pin] of [['g1', 'EINS-0001', '9001'], ['g2', 'ZWEI-0002', '9002']]) {
    u.db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES (?, ?, ?, ?, 0)').run(id, code, 'Gruppe ' + id, h(pin));
  }
  for (const name of Object.keys(w)) delete w[name];
  const k = Object.assign(w, { ...u, token: {}, id: {}, anfragen: [], stoerung: null, stelle: ms => { jetzt = ms; }, uhr: () => jetzt });
  for (const [nickname, groupCode, pin] of [['Mia', 'EINS-0001', '1111'], ['Tom', 'EINS-0001', '2222'], ['Mia', 'ZWEI-0002', '3333']]) {
    const { body } = await u.anfrage('POST', '/api/players/join', { groupCode, nickname, pinHash: h(pin), zustimmung: 'eltern-1' });
    const wer = nickname + (groupCode === 'ZWEI-0002' ? '2' : '');
    k.token[wer] = body.token; k.id[wer] = body.id;
  }
  k.runden = wer => k.db.prepare('SELECT datum, correct_count AS n FROM blitz_runden WHERE player_id = ? ORDER BY datum, n').all(k.id[wer]).map(z => [z.datum, z.n]);
  k.neuePin = (wer, pin) => u.anfrage('POST', `/api/admin/players/${k.id[wer]}/pin?group=EINS-0001`, { pinHash: h(pin) }, { 'X-Admin-Pin': h('9001') });
  k.zahl = teil => k.anfragen.filter(a => a.url.includes(teil)).length;
}

// w.stoerung(pfad, methode, inhalt) gibt [Status, Inhalt], 'netz' oder undefined (echter Server) zurück, auch erst später.
async function verbinde(page) {
  await page.route(`${API}/**`, async route => {
    const r = route.request(), url = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: KOPF });
    w.anfragen.push({ url: r.url(), methode: r.method(), token: r.headers()['x-player-token'], body: r.postData() });
    const s = w.stoerung && await w.stoerung(url.pathname, r.method(), r.postData());
    if (s === 'netz') return route.abort().catch(() => {});
    if (s) return route.fulfill({ status: s[0], headers: KOPF, contentType: 'application/json', body: JSON.stringify(s[1]) }).catch(() => {});
    const res = await w.worker.fetch(new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() ?? undefined }), w.env);
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() }).catch(() => {});
  });
}
const runde = (n, datum = '2027-01-2' + n) => ({ type: 'blitz-runden', createdAt: n,
  payload: { bereich: 'plus', datum, score: n * 100, correctCount: n, offlinePlayed: true } });
async function oeffne(page, wer = 'Mia', wartend = []) {
  await verbinde(page);
  await page.clock.install({ time: w.uhr() });
  await frischerStart(page, { name: 'Henry', klasse: 3 });
  await page.evaluate(([token, nickname, pendingUploads]) => {
    state.settings.inputMode = 'tap'; state.changelogSeenVersion = '999.0';
    if (token) Object.assign(state.mp, { enabled: true, groupCode: 'EINS-0001', nickname, token, pendingUploads });
    saveState();
  }, [wer && w.token[wer], wer, wartend]);
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}
// Tage vergehen, auf dem Server und auf dem Gerät
async function spaeter(page, tage) {
  w.stelle(w.uhr() + tage * TAG);
  await page.clock.setSystemTime(w.uhr());
}
const zeige = (page, name) => page.evaluate(n => showScreen(n), name);
const feld = (page, id) => page.locator('#mp-' + id);
const knopf = (page, name) => page.getByRole('button', { name, exact: true });
const mp = page => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp);
const wartet = async page => (await mp(page)).pendingUploads.map(u => u.payload.correctCount);
const dialog = page => page.locator('#sicherung-dialog');
// Seite „Für Eltern“: Häkchen und „Weiter“
async function elternJa(page) {
  await page.locator('#mp-eltern-ja').check();
  await page.locator('#mp-eltern').getByRole('button', { name: 'Weiter', exact: true }).click();
}
// Ohne Gruppe zeigt „Freunde und Gruppe“ zwei Karten, das Formular liegt hinter der Karte „Gruppe“.
async function zumFormular(page) {
  if (await page.locator('#mp-gruppe-karte').isVisible()) await page.locator('#mp-gruppe-karte').click();
  await expect(page.locator('#mp-form-panel')).toBeVisible();
}
async function tritt(page, { code = 'EINS-0001', nick = 'Lia', pin = '1111' } = {}) {
  await zumFormular(page);
  await knopf(page, 'Neu beitreten').click();
  await elternJa(page);
  await feld(page, 'join-code').fill(code);
  await feld(page, 'join-nick').fill(nick);
  await feld(page, 'join-pin').fill(pin);
  await knopf(page, 'Gruppe beitreten ✓').click();
}
async function meldeAn(page, { code, nick, pin }) {
  await zumFormular(page);
  await knopf(page, 'Anmelden').click();
  if (code) await feld(page, 'login-code').fill(code);
  if (nick) await feld(page, 'login-nick').fill(nick);
  await feld(page, 'login-pin').fill(pin);
  await knopf(page, 'Anmelden →').click();
}
// Eine Blitz-Runde in Plus mit einer richtigen Aufgabe, bis zum Bildschirm danach
async function spieleRunde(page) {
  await zeige(page, 'home');
  await pmBlitzStarten(page, 'plus');
  await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
  await page.evaluate(() => { game.timeLeft = 1; });
  await page.clock.runFor(1000);
  await expect(page.locator('#screen-results')).toBeVisible();
  await page.clock.resume();
}

// ── Duelle ──
const einladungen = page => page.locator('#duell-einladungen .dl');
// Tom hat Mia herausgefordert (oder umgekehrt), der Server kennt das Duell.
const duell = (von, an) => w.anfrage('POST', '/api/challenges', { challengedNickname: an, seed: 5, seedDate: '2027-02-01', score: 0, correctCount: 0,
  reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } }, { 'X-Player-Token': w.token[von] });
const duelle = () => w.db.prepare('SELECT status, challenger_correct AS von, challenged_correct AS an FROM direct_challenges ORDER BY created_at').all().map(z => ({ ...z }));
// Ein Duell bis zur ersten richtigen Aufgabe: Tom hat herausgefordert, oder das Kind fordert Tom heraus.
async function beginneDuell(page, richtung) {
  if (richtung === 'antwort') {
    await zeige(page, 'mp-join');
    await einladungen(page).getByRole('button', { name: 'Spielen', exact: true }).click();
  } else {
    await zeige(page, 'mp-challenge-send');
    await page.locator('#challenge-player-list [data-nickname="Tom"]').click();
  }
  await page.locator('#duell-los').click();
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
}
async function beendeDuell(page) {
  await page.evaluate(() => endGame('timeout'));
  await expect(page.locator('#screen-mp-duell')).toBeVisible();
}

module.exports = { w, neueWelt, API, TAG, START, KOPF, h, verbinde, runde, oeffne, spaeter, zeige, feld, knopf, mp, wartet, dialog,
  elternJa, zumFormular, tritt, meldeAn, spieleRunde, einladungen, duell, duelle, beginneDuell, beendeDuell };
