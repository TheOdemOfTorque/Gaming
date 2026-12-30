// Gruppen schützen, Teil 1, App und Admin-Seite (Spec „Gruppen schützen Design“, Testfälle GB1 bis GB12, GB15, GB17 bis GB23).
// GB13, GB14 und GB16 laufen mit den alten Apps 2.16 und 2.17 und brauchen deren Stände: Sie liegen beim Test Engineer.
// Hinter der Seite läuft der echte Server-Code mit einer Datenbank im Speicher und gestellter Uhr.
// Den Server allein prüft tests/unit/gruppen-schuetzen.test.js.
const crypto = require('crypto');
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { neueUmgebung, STAND_2_17 } = require('../unit/helfer/worker-d1');
const { frischerStart } = require('./helfer/start');
const { pmBlitzStarten } = require('./helfer/runde-starten');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const TAG = 86400000, START = Date.UTC(2027, 1, 1, 10); // Montag, 1.2.2027, 11 Uhr
const PHASE_B = '2027-02-01T06:00:00Z';
const NEU_ANMELDEN = 'Melde dich noch einmal in deiner Gruppe an. Deine Ergebnisse warten hier.';
const NICHT = 'Das hat nicht geklappt. Versuch es später nochmal.';
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');
const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

// Der Service Worker würde Anfragen an page.route vorbei schicken.
test.use({ serviceWorkers: 'block' });

let w;
async function baue(ordner) {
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
  const k = { ...u, token: {}, id: {}, anfragen: [], stoerung: null, stelle: ms => { jetzt = ms; }, uhr: () => jetzt };
  for (const [nickname, groupCode, pin] of [['Mia', 'EINS-0001', '1111'], ['Tom', 'EINS-0001', '2222'], ['Mia', 'ZWEI-0002', '3333']]) {
    const { body } = await u.anfrage('POST', '/api/players/join', { groupCode, nickname, pinHash: h(pin) });
    const wer = nickname + (groupCode === 'ZWEI-0002' ? '2' : '');
    k.token[wer] = body.token; k.id[wer] = body.id;
  }
  k.runden = wer => k.db.prepare('SELECT datum, correct_count AS n FROM blitz_runden WHERE player_id = ? ORDER BY datum, n').all(k.id[wer]).map(z => [z.datum, z.n]);
  k.neuePin = (wer, pin) => u.anfrage('POST', `/api/admin/players/${k.id[wer]}/pin?group=EINS-0001`, { pinHash: h(pin) }, { 'X-Admin-Pin': h('9001') });
  k.zahl = teil => k.anfragen.filter(a => a.url.includes(teil)).length;
  return k;
}
test.beforeEach(async () => { w = await baue(); });

// w.stoerung(pfad, methode) gibt [Status, Inhalt], 'netz' oder undefined (echter Server) zurück.
async function verbinde(page) {
  await page.route(`${API}/**`, async route => {
    const r = route.request(), url = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: KOPF });
    w.anfragen.push({ url: r.url(), methode: r.method(), token: r.headers()['x-player-token'], body: r.postData() });
    const s = w.stoerung && w.stoerung(url.pathname, r.method());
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
const start = page => page.locator('#mp-home-desc');
const einladungen = page => page.locator('#duell-einladungen .dl');
const ausgang = page => page.locator('#duell-ausgang');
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
async function neuAnmeldenStehtDa(page, name = 'Mia') {
  await expect(page.locator('#screen-mp-join')).toBeVisible();
  await expect(page.getByText(NEU_ANMELDEN, { exact: true })).toBeVisible();
  await expect(feld(page, 'login-code')).toBeVisible();
  await expect(feld(page, 'login-code')).toHaveValue('EINS-0001');
  await expect(feld(page, 'login-nick')).toHaveValue(name);
  await expect(feld(page, 'login-pin')).toHaveValue('');
  await expect(feld(page, 'code-hinweis')).toBeHidden();
}
async function meldeAn(page, { code, nick, pin }) {
  await knopf(page, 'Anmelden').click();
  if (code) await feld(page, 'login-code').fill(code);
  if (nick) await feld(page, 'login-nick').fill(nick);
  await feld(page, 'login-pin').fill(pin);
  await knopf(page, 'Anmelden →').click();
}
async function tritt(page, { code = 'EINS-0001', nick = 'Lia', pin = '1111' } = {}) {
  await knopf(page, 'Neu beitreten').click();
  await feld(page, 'join-code').fill(code);
  await feld(page, 'join-nick').fill(nick);
  await feld(page, 'join-pin').fill(pin);
  await knopf(page, 'Gruppe beitreten ✓').click();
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

test.describe('Beitreten', () => {
  test('GB1: Der Spitzname ist leer, auch wenn die App den Namen kennt', async ({ page }) => {
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    for (const id of ['join-nick', 'login-nick']) {
      await expect(feld(page, id)).toHaveValue('');
      await expect(feld(page, id)).toHaveAttribute('placeholder', 'z.B. Blitzfuchs');
    }
    await expect(page.getByText('Denk dir einen Namen aus. Nimm nicht deinen echten.', { exact: true })).toBeVisible();
    await knopf(page, 'Anmelden').click();
    await expect(feld(page, 'login-nick')).toHaveValue('');
    await feld(page, 'login-nick').fill('Blitz');
    await knopf(page, 'Neu beitreten').click();
    await feld(page, 'join-nick').fill('Fuchs');
    for (const id of ['join-pin', 'login-pin']) await page.evaluate(i => { document.getElementById(i).value = '1234'; }, 'mp-' + id);
    await zeige(page, 'home'); await zeige(page, 'mp-join');
    for (const id of ['join-nick', 'login-nick', 'join-pin', 'login-pin']) await expect(feld(page, id)).toHaveValue('');
  });

  test('GB2: Scheitert der Beitritt, bleibt das Eingetippte stehen', async ({ page }) => {
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    await tritt(page, { nick: 'Tom' });
    await expect(feld(page, 'join-error')).toHaveText('Den Namen gibt es in der Gruppe schon. Nimm einen anderen.');
    await expect(feld(page, 'join-nick')).toHaveValue('Tom');
    w.stoerung = () => 'netz';
    await tritt(page, { nick: 'Lia' });
    await expect(feld(page, 'join-error')).toHaveText('Kein Internet? Versuch es nochmal.');
    await expect(feld(page, 'join-nick')).toHaveValue('Lia');
  });

  test('GB11: Texte bei unbekanntem Code, Sperre und geschlossener Gruppe', async ({ page }) => {
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    const fehler = feld(page, 'join-error');
    await tritt(page, { code: 'FALSCH' });
    await expect(fehler).toHaveText('Diesen Code gibt es nicht. Schau ihn dir noch einmal genau an.');
    w.db.exec("UPDATE groups SET beitritt_zu = 1 WHERE id = 'g1'");
    await tritt(page);
    await expect(fehler).toHaveText('Diese Gruppe nimmt gerade niemanden auf. Frag die Person, von der du den Code hast.');
    for (let i = 0; i < 39; i++) await w.anfrage('GET', '/api/challenge/today?group=FALSCH');
    await tritt(page);
    await expect(fehler).toHaveText('Gerade wurden zu viele falsche Codes eingetippt. Warte 15 Minuten und versuch es dann noch einmal.');
    await meldeAn(page, { code: 'FALSCH', nick: 'Lia', pin: '1111' });
    await expect(feld(page, 'login-error')).toHaveText('Diesen Code gibt es nicht. Schau ihn dir noch einmal genau an.');
  });
});

test.describe('Anmeldung', () => {
  test('GB3: Die Rangliste kommt mit Anmeldung, Fehler sind verständlich', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    await w.anfrage('POST', '/api/blitz-runden', runde(7, '2027-02-01').payload, { 'X-Player-Token': w.token.Tom });
    await oeffne(page);
    await zeige(page, 'mp-join');
    await page.getByRole('button', { name: /^Wochen-Rangliste|^Rangliste/ }).click();
    await page.getByRole('button', { name: 'Plus', exact: true }).last().click();
    await expect(page.locator('#mp-leaderboard-body')).toContainText('Tom');
    expect(w.anfragen.find(a => a.url.includes('/leaderboard/')).token).toBe(w.token.Mia);
    for (const status of [403, 500]) {
      w.stoerung = p => (p.includes('/leaderboard/') ? [status, { error: 'x' }] : undefined);
      await page.evaluate(() => mpShowLeaderboard(null, 'plus'));
      await expect(page.locator('#mp-leaderboard-body')).toHaveText('Rangliste konnte nicht geladen werden.');
    }
    w.stoerung = p => (p.includes('/leaderboard/') ? [401, { error: 'x' }] : undefined);
    await page.evaluate(() => mpShowLeaderboard(null, 'plus'));
    await neuAnmeldenStehtDa(page);
  });

  test('GB4: Wer die App benutzt, bleibt angemeldet', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    await oeffne(page);
    for (let i = 0; i < 3; i++) {
      const vorher = (await mp(page)).token;
      await spaeter(page, 80);
      await zeige(page, 'home');
      await expect.poll(async () => (await mp(page)).token).not.toBe(vorher);
      await page.reload();
    }
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-karte-name')).toHaveText('Du heißt hier Mia');
    expect((await w.anfrage('GET', '/api/challenges/stand', null, { 'X-Player-Token': (await mp(page)).token })).status).toBe(200);
  });

  test('GB4: Eine neue Anmeldung mitten in einer Übertragung kostet keine Runde', async ({ page }) => {
    await oeffne(page);
    await spaeter(page, 2);
    let auf; const zu = new Promise(r => { auf = r; });
    await page.route(`${API}/api/blitz-runden`, async route => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      await zu; return route.abort();
    });
    await page.evaluate(p => { window.__fertig = mpUploadBlitzRunde(p).then(() => true); }, runde(5).payload);
    await page.evaluate(() => mpCheckPendingChallenges());
    const erste = (await mp(page)).token;
    expect(erste).not.toBe(w.token.Mia);
    await spaeter(page, 2); // und noch einmal
    await page.evaluate(() => mpCheckPendingChallenges());
    expect((await mp(page)).token).not.toBe(erste);
    auf();
    await page.evaluate(() => window.__fertig);
    expect(await wartet(page)).toEqual([5]);
  });

  test('GB5: abgelaufen: Runden warten und kommen nach dem Anmelden genau einmal an', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    w.stelle(START + 91 * TAG);
    await oeffne(page, 'Mia', [runde(2), runde(3)]);
    await spieleRunde(page);
    await neuAnmeldenStehtDa(page);
    expect(await wartet(page)).toEqual([2, 3, 1]);
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await zeige(page, 'mp-join');
    await neuAnmeldenStehtDa(page);
    expect(await wartet(page)).toEqual([2, 3, 1]);
    expect(w.runden('Mia')).toEqual([]);
    await feld(page, 'login-pin').fill('1111');
    await knopf(page, 'Anmelden →').click();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.runden('Mia')).toEqual([['2027-01-22', 2], ['2027-01-23', 3], ['2027-05-03', 1]]);
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-karte-name')).toHaveText('Du heißt hier Mia');
    await expect(page.getByText(NEU_ANMELDEN)).toBeHidden();
  });

  test('GB10: Der Admin setzt eine neue PIN, während die App offen ist', async ({ page }) => {
    await oeffne(page);
    await w.neuePin('Mia', '5555');
    await spieleRunde(page);
    await neuAnmeldenStehtDa(page);
    expect(await wartet(page)).toEqual([1]);
    await feld(page, 'login-pin').fill('5555');
    await knopf(page, 'Anmelden →').click();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.runden('Mia')).toEqual([['2027-02-01', 1]]);
  });

  const frage = 'Hier warten noch 2 Ergebnisse von Mia. Wenn sich jemand anderes anmeldet, sind sie weg.';
  for (const [name, wer, tu] of [
    ['anderer Spitzname', 'Tom', (p, pin = '2222') => meldeAn(p, { nick: 'Tom', pin })],
    ['gleicher Spitzname, anderer Code', 'Mia2', (p, pin = '3333') => meldeAn(p, { code: 'zwei-0002', nick: 'Mia', pin })],
    ['neu beitreten', null, (p, pin) => tritt(p, pin === undefined ? {} : { nick: 'Tom', pin })],
  ]) {
    test(`GB6: Ein anderes Kind meldet sich an (${name})`, async ({ page }) => {
      w.env.PHASE_B_AB = PHASE_B;
      w.stelle(START + 91 * TAG);
      await oeffne(page, 'Mia', [runde(2), runde(3)]);
      await zeige(page, 'mp-join');
      await neuAnmeldenStehtDa(page);
      const wege = () => w.zahl('/players/auth') + w.zahl('/players/join');
      await tu(page);
      await expect(dialog(page)).toContainText(frage);
      await expect(knopf(page, 'Zurück')).toBeFocused();
      await expect(knopf(page, 'Zurück')).toHaveClass(/btn-primary/);
      await knopf(page, 'Zurück').click();
      expect(wege()).toBe(0);
      expect(await wartet(page)).toEqual([2, 3]);
      // scheitert: falsche PIN oder vergebener Name
      await tu(page, '0000');
      await knopf(page, 'Trotzdem anmelden').click();
      await expect(page.locator('#mp-login-error:visible, #mp-join-error:visible')).not.toHaveText('');
      expect(await wartet(page)).toEqual([2, 3]);
      expect((await mp(page)).nickname).toBe('Mia');
      await tu(page);
      await knopf(page, 'Trotzdem anmelden').click();
      await expect(page.locator('#screen-home')).toBeVisible();
      expect(await wartet(page)).toEqual([]);
      await page.evaluate(() => mpSyncPending());
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM blitz_runden').get().n).toBe(0);
      if (wer) expect((await w.anfrage('GET', '/api/challenges/stand', null, { 'X-Player-Token': (await mp(page)).token })).status).toBe(200);
    });
  }
  test('GB6: Dasselbe Kind wird nicht gefragt; ein Ergebnis in der Einzahl', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    w.stelle(START + 91 * TAG);
    await oeffne(page, 'Mia', [runde(2)]);
    await zeige(page, 'mp-join');
    await neuAnmeldenStehtDa(page);
    await meldeAn(page, { nick: 'Tom', pin: '2222' });
    await expect(dialog(page)).toContainText('Hier wartet noch 1 Ergebnis von Mia. Wenn sich jemand anderes anmeldet, ist es weg.');
    await knopf(page, 'Zurück').click();
    await meldeAn(page, { code: ' eins-0001 ', nick: ' Mia ', pin: '1111' });
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => w.runden('Mia')).toEqual([['2027-01-22', 2]]);
  });
  test('GB6: Eine Runde in Übertragung geht nie unter dem anderen Namen raus', async ({ page }) => {
    await oeffne(page);
    let auf; const zu = new Promise(r => { auf = r; });
    await page.route(`${API}/api/blitz-runden`, async route => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      await zu; return route.abort();
    });
    await page.evaluate(p => { window.__fertig = mpUploadBlitzRunde(p).then(() => true); }, runde(5).payload);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => mpCheckPendingChallenges());
    await zeige(page, 'mp-join');
    await meldeAn(page, { nick: 'Tom', pin: '2222' });
    await expect(page.locator('#screen-home')).toBeVisible();
    auf();
    await page.evaluate(() => window.__fertig);
    expect(await wartet(page)).toEqual([]);
  });

  test('GB7: Blitz-Runde mit Fehler 400 und 409 wird verworfen, mit 401 nicht', async ({ page }) => {
    await oeffne(page);
    for (const [status, soll] of [[400, []], [409, []], [401, [5]]]) {
      w.stoerung = p => (p.endsWith('/blitz-runden') ? [status, {}] : undefined);
      await page.evaluate(p => mpUploadBlitzRunde(p), runde(5).payload);
      expect(await wartet(page)).toEqual(soll);
    }
  });

  test('Die Absage 503 „anmeldung_abgelaufen“ beendet die Anmeldung, eine andere 503 nicht', async ({ page }) => {
    await oeffne(page);
    for (const [antwort, soll] of [[{}, undefined], [{ code: 'wartung' }, undefined], [{ code: 'anmeldung_abgelaufen' }, true]]) {
      w.stoerung = p => (p.endsWith('/blitz-runden') ? [503, antwort] : undefined);
      await page.evaluate(p => mpUploadBlitzRunde(p), runde(5).payload);
      expect((await mp(page)).abgelaufen).toBe(soll);
    }
    expect(await wartet(page)).toEqual([5, 5, 5]);
  });

  for (const verlaengert of [false, true]) test(`„Gesehen“ bleibt gemerkt${verlaengert ? ', wenn sich die Anmeldung dabei verlängert' : ''}, auch wenn das nächste Laden scheitert`, async ({ page }) => {
    const { body } = await w.anfrage('POST', '/api/challenges', { challengedNickname: 'Tom', seed: 1, seedDate: '2027-02-01', score: 90, correctCount: 9 }, { 'X-Player-Token': w.token.Mia });
    await w.anfrage('POST', `/api/challenges/${body.id}/respond`, { score: 10, correctCount: 1 }, { 'X-Player-Token': w.token.Tom });
    await oeffne(page);
    await expect(start(page)).toHaveText('Dein Duell mit Tom ist fertig');
    if (verlaengert) w.stoerung = p => { if (p.endsWith('/gesehen')) w.stelle(START + 2 * TAG); };
    await zeige(page, 'mp-join');
    await page.locator('#duell-ergebnisse .dl').click();
    await expect(ausgang(page)).toBeVisible();
    await expect.poll(() => w.zahl('/gesehen')).toBe(1);
    w.stoerung = p => (p.endsWith('/stand') ? [500, {}] : undefined);
    await zeige(page, 'home');
    await expect(start(page)).toHaveText('Fordere jemanden heraus');
  });

  test('„Ablehnen“ wirkt auch, wenn sich die Anmeldung dabei verlängert', async ({ page }) => {
    await w.anfrage('POST', '/api/challenges', { challengedNickname: 'Mia', seed: 1, seedDate: '2027-02-01', score: 90, correctCount: 9 }, { 'X-Player-Token': w.token.Tom });
    await oeffne(page);
    await zeige(page, 'mp-join');
    await expect(einladungen(page)).toContainText('Tom fordert dich heraus!');
    w.stoerung = p => {
      if (p.endsWith('/ablehnen')) w.stelle(START + 2 * TAG);
      if (p.endsWith('/stand')) return [500, {}]; // die Karte verschwindet durch die Antwort, nicht durch neues Laden
    };
    await knopf(page, 'Ablehnen').click();
    await dialog(page).getByRole('button', { name: 'Ablehnen', exact: true }).click();
    await expect(einladungen(page)).toHaveCount(0);
    expect((await mp(page)).token).not.toBe(w.token.Mia);
  });

  test('abgelaufen: Die App fragt nicht mehr nach dem Stand der Duelle', async ({ page }) => {
    await oeffne(page);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => mpCheckPendingChallenges());
    expect((await mp(page)).abgelaufen).toBe(true);
    const vorher = w.anfragen.length;
    expect(await page.evaluate(() => mpCheckPendingChallenges())).toBe(false);
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    for (let i = 0; i < 5; i++) await page.clock.fastForward(2 * 60000);
    expect(w.anfragen.length).toBe(vorher);
  });
});

// Mias Anmeldung gilt nicht mehr: nach 91 Tagen oder durch eine neue PIN
const ENDE = {
  abgelaufen: async page => { await spaeter(page, 91); return '1111'; },
  'neue PIN': async page => { await w.neuePin('Mia', '5555'); return '5555'; },
};
const kinder = () => JSON.stringify(['players', 'blitz_runden', 'direct_challenges'].map(t => w.db.prepare(`SELECT * FROM ${t} ORDER BY id`).all()));
const DANACH = 2500; // Rangliste oder Anmeldeseite öffnen sich 1,5 s nach der Antwort
async function rundeOhneAnmeldeseite(page) {
  await spieleRunde(page);
  await page.waitForTimeout(DANACH);
  await expect(page.locator('#screen-results')).toBeVisible();
}

test.describe('Gruppe verlassen ohne gültige Anmeldung', () => {
  const verlassen = page => page.getByRole('button', { name: 'Gruppe verlassen', exact: true });

  test('Ein Doppeltipp auf „Nur abmelden“ beantwortet nicht auch die Rückfrage', async ({ page }) => {
    w.stoerung = () => 'netz';
    await oeffne(page, 'Mia', [runde(2), runde(3)]);
    await page.evaluate(() => { state.mp.abgelaufen = true; saveState(); });
    await zeige(page, 'mp-join');
    await verlassen(page).click();
    await page.clock.pauseAt(w.uhr() + 3600000);
    const tipp = () => page.evaluate(() => document.getElementById('sicherung-ja').click());
    await tipp();
    for (const ms of [0, 200, 200]) { // bis 400 ms nach dem ersten Tipp
      await page.clock.runFor(ms);
      await tipp();
      await expect(dialog(page)).toContainText('2 Ergebnisse sind noch nicht in der Gruppe angekommen.');
      expect(await wartet(page)).toEqual([2, 3]);
    }
    await page.clock.runFor(200);
    await tipp();
    await expect(dialog(page)).toBeHidden();
    expect((await mp(page)).nickname).toBeNull();
  });

  test('Wer die Gruppe verlässt, während eine Anmeldung läuft, bleibt abgemeldet', async ({ page }) => {
    await oeffne(page);
    await page.evaluate(() => { state.mp.abgelaufen = true; saveState(); });
    await zeige(page, 'mp-join');
    let weiter; const warte = new Promise(r => { weiter = r; });
    await page.route(`${API}/api/players/auth`, async route => {
      if (route.request().method() !== 'OPTIONS') await warte;
      return route.fallback();
    });
    await feld(page, 'login-pin').fill('1111');
    const antwort = page.waitForResponse(x => x.url().endsWith('/players/auth') && x.request().method() === 'POST');
    await knopf(page, 'Anmelden →').click();
    await verlassen(page).click();
    await knopf(page, 'Nur abmelden').click();
    expect((await mp(page)).nickname).toBeNull();
    weiter();
    await (await antwort).finished();
    await page.evaluate(() => new Promise(r => setTimeout(r, 100)));
    expect((await mp(page)).nickname).toBeNull();
    await expect(page.locator('#screen-mp-join')).toBeVisible();
  });

  for (const [ende, beende] of Object.entries(ENDE)) {
    test(`GB17: nichts wartet (${ende})`, async ({ page }) => {
      w.env.PHASE_B_AB = PHASE_B;
      await oeffne(page);
      const pin = await beende(page);
      await page.evaluate(() => mpCheckPendingChallenges());
      const vorher = kinder();
      await zeige(page, 'mp-join');
      await neuAnmeldenStehtDa(page);
      await verlassen(page).click();
      await expect(dialog(page)).toContainText('Gruppe verlassen?');
      await expect(dialog(page)).toContainText('Alles löschen geht erst, wenn du dich wieder angemeldet hast.');
      expect(await dialog(page).getByRole('button').allTextContents()).toEqual(['Abbrechen', 'Nur abmelden']);
      await knopf(page, 'Abbrechen').click();
      await expect(verlassen(page)).toBeFocused();
      await neuAnmeldenStehtDa(page);
      expect((await mp(page)).nickname).toBe('Mia');
      await verlassen(page).click();
      await knopf(page, 'Nur abmelden').click();
      await expect(dialog(page)).toBeHidden();
      await expect(page.getByText(NEU_ANMELDEN)).toBeHidden();
      await expect(verlassen(page)).toBeHidden();
      await expect(feld(page, 'login-nick')).toHaveValue('');
      expect((await mp(page)).nickname).toBeNull();
      await page.reload();
      await rundeOhneAnmeldeseite(page);
      expect(kinder()).toBe(vorher);
      await zeige(page, 'mp-join');
      await meldeAn(page, { code: 'EINS-0001', nick: 'Mia', pin });
      await expect(page.locator('#screen-home')).toBeVisible();
      expect((await mp(page)).nickname).toBe('Mia');
    });
  }
  for (const [wartend, text] of [
    [[runde(2)], '1 Ergebnis ist noch nicht in der Gruppe angekommen. Wenn du jetzt gehst, ist es dort weg. Dein Spielstand auf diesem Gerät bleibt.'],
    [[runde(2), runde(3)], '2 Ergebnisse sind noch nicht in der Gruppe angekommen. Wenn du jetzt gehst, sind sie dort weg. Dein Spielstand auf diesem Gerät bleibt.'],
  ]) {
    test(`GB18: wartende Ergebnisse (${wartend.length})`, async ({ page }) => {
      w.env.PHASE_B_AB = PHASE_B;
      w.stelle(START + 91 * TAG);
      await oeffne(page, 'Mia', wartend);
      await zeige(page, 'mp-join');
      await neuAnmeldenStehtDa(page);
      const lernstand = () => page.evaluate(() => { const { mp: _, ...rest } = state; return JSON.stringify(rest); });
      const vorher = await lernstand(), anfragen = w.anfragen.length, nummern = wartend.map(x => x.payload.correctCount);
      const bisFrage = async () => {
        await verlassen(page).click();
        await knopf(page, 'Nur abmelden').click();
        await expect(dialog(page)).toContainText(text, { timeout: 1000 });
        await expect(knopf(page, 'Noch bleiben')).toBeFocused();
      };
      await bisFrage();
      await page.clock.runFor(600); // Schutz vor dem Doppeltipp
      await knopf(page, 'Noch bleiben').click();
      expect(await wartet(page)).toEqual(nummern);
      await neuAnmeldenStehtDa(page);
      await bisFrage();
      await page.clock.runFor(600); // Schutz vor dem Doppeltipp
      await knopf(page, 'Trotzdem verlassen').click();
      expect((await mp(page)).nickname).toBeNull();
      expect(await wartet(page)).toEqual([]);
      expect(w.anfragen.length).toBe(anfragen);
      expect(await lernstand()).toBe(vorher);
      await page.evaluate(() => mpSyncPending());
      expect(w.anfragen.length).toBe(anfragen);
    });
  }
});

test.describe('Anmeldeseite nach einer Runde', () => {
  test.use({ timezoneId: 'Europe/Berlin' });
  for (const [ende, beende] of Object.entries(ENDE)) {
    test(`GB19: höchstens einmal je Kalendertag (${ende})`, async ({ page }) => {
      test.setTimeout(90000);
      w.env.PHASE_B_AB = PHASE_B;
      await oeffne(page);
      await beende(page);
      const n = { runden: 0 };
      const mit = async () => { await spieleRunde(page); await neuAnmeldenStehtDa(page); n.runden++; };
      const ohne = async () => { await rundeOhneAnmeldeseite(page); n.runden++; };
      await mit(); await ohne();
      await page.reload();
      await ohne();
      await zeige(page, 'mp-join');
      await neuAnmeldenStehtDa(page);
      // 0:30 Uhr in Berlin ist in Weltzeit noch der Tag davor
      w.stelle(Math.floor(w.uhr() / TAG) * TAG + TAG - 30 * 60000 - (await page.evaluate(() => -new Date().getTimezoneOffset()) - 60) * 60000);
      await page.clock.setSystemTime(w.uhr());
      expect(await page.evaluate(() => new Date().getHours() * 60 + new Date().getMinutes())).toBe(30);
      await mit(); await ohne();
      expect((await wartet(page)).length).toBe(n.runden);
      expect(w.zahl('/blitz-runden')).toBe(0); // die Startseite hat die Absage schon vor der Runde bekommen
    });
  }

  test('GB20: Sie öffnet sich nicht über einer anderen Seite, und das zählt nicht', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    await oeffne(page);
    await ENDE['neue PIN'](page);
    await spieleRunde(page);
    await zeige(page, 'home');
    await page.waitForTimeout(DANACH);
    await expect(page.locator('#screen-home')).toBeVisible();
    await spieleRunde(page);
    await zeige(page, 'home');
    await pmBlitzStarten(page, 'plus');
    await page.clock.resume();
    await page.waitForTimeout(DANACH);
    await expect(page.locator('#screen-game')).toBeVisible();
    await page.evaluate(() => { game.timeLeft = 1; });
    await neuAnmeldenStehtDa(page);
  });

  test('GB21: Nach dem Anmelden beginnt das Zählen von vorn', async ({ page }) => {
    await oeffne(page);
    await w.neuePin('Mia', '5555');
    await spieleRunde(page);
    await neuAnmeldenStehtDa(page);
    await feld(page, 'login-pin').fill('5555');
    await knopf(page, 'Anmelden →').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    for (let i = 0; i < 2; i++) {
      await spieleRunde(page);
      await expect(page.locator('#screen-mp-leaderboard')).toBeVisible();
    }
    w.stelle(w.uhr() + 1000);
    await w.neuePin('Mia', '6666');
    await spieleRunde(page);
    await neuAnmeldenStehtDa(page);
  });

  test('G-16c: Kommt die Absage erst mit der Rangliste, zählt auch das', async ({ page }) => {
    await oeffne(page);
    w.stoerung = p => (p.includes('/leaderboard/') ? [401, {}] : undefined);
    await spieleRunde(page);
    await neuAnmeldenStehtDa(page);
    await rundeOhneAnmeldeseite(page);
  });
});

for (const width of [320, 390]) {
  test(`GB22: Hinweis zur vergessenen PIN (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    w.env.PHASE_B_AB = PHASE_B;
    const hinweis = page.getByText('PIN vergessen? Frag die Person, von der du den Gruppen-Code hast.', { exact: true });
    const passt = async () => {
      await expect(hinweis).toBeVisible();
      const [pin, text] = [await feld(page, 'login-pin').boundingBox(), await hinweis.boundingBox()];
      expect(text.y).toBeGreaterThanOrEqual(pin.y + pin.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    await knopf(page, 'Anmelden').click();
    await passt();
    await meldeAn(page, { code: 'EINS-0001', nick: 'Mia', pin: '0000' });
    await expect(feld(page, 'login-error')).toHaveText('Name oder PIN stimmt nicht.');
    await passt();
    await meldeAn(page, { pin: '1111' });
    await expect(page.locator('#screen-home')).toBeVisible();
    await spaeter(page, 91);
    await page.evaluate(() => mpCheckPendingChallenges());
    await zeige(page, 'mp-join');
    await neuAnmeldenStehtDa(page);
    await passt();
  });
}

test.describe('Wechsel der Anmeldung im falschen Moment', () => {
  test('Verlängert die Antwort auf ein Duell die Anmeldung, erscheint das Ergebnis trotzdem', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await beginneDuell(page, 'antwort');
    w.stelle(w.uhr() + 2 * TAG);
    await beendeDuell(page);
    await expect(ausgang(page)).toContainText('Gewonnen gegen Tom!');
    expect((await mp(page)).token).not.toBe(w.token.Mia);
  });

  test('Verlängert das Abschicken eines Duells die Anmeldung, erfährt das Kind, dass es ankam', async ({ page }) => {
    await oeffne(page);
    await beginneDuell(page, 'neu');
    w.stelle(w.uhr() + 2 * TAG);
    await beendeDuell(page);
    await expect(ausgang(page)).toContainText('Geschafft! Jetzt ist Tom dran.');
    expect((await mp(page)).token).not.toBe(w.token.Mia);
  });

  // Während der Runde kommt die Antwort auf eine Anfrage von vorher an und verlängert die Anmeldung.
  const verlaengere = async page => {
    await spaeter(page, 2);
    await page.evaluate(() => mpUploadProgress());
    expect((await mp(page)).token).not.toBe(w.token.Mia);
  };
  test('Verlängert sich die Anmeldung während eines Duells, zählt die Runde trotzdem', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await beginneDuell(page, 'antwort');
    await page.evaluate(() => clearInterval(game.timer)); // die Tage vergehen für den Server, nicht für die Runde
    await verlaengere(page);
    await beendeDuell(page);
    await expect.poll(duelle).toEqual([{ status: 'completed', von: 0, an: 1 }]);
  });
  test('Verlängert sich die Anmeldung während eines Duells und die App schließt, zählt der Zwischenstand', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await beginneDuell(page, 'antwort');
    w.stelle(w.uhr() + 2 * TAG);
    await page.evaluate(() => mpUploadProgress());
    expect((await mp(page)).token).not.toBe(w.token.Mia);
    await page.reload();
    await expect.poll(duelle).toEqual([{ status: 'completed', von: 0, an: 1 }]);
  });
  test('Ein zweites Fenster mit verlängerter Anmeldung überschreibt kein wartendes Duell', async ({ page }) => {
    await oeffne(page);
    const wartend = await page.evaluate(() => {
      const anderes = JSON.parse(JSON.stringify(state));
      anderes.mp.token += 'x'; // dort inzwischen verlängert
      anderes.mp.pendingUploads = [DuellLogic.wartendeAntwort({ id: 'd1', name: 'Tom', richtig: 3, punkte: 30, jetzt: 1 })];
      const melde = nickname => window.dispatchEvent(new StorageEvent('storage', { key: 'henry_einmaleins', newValue: JSON.stringify({ ...anderes, mp: { ...anderes.mp, nickname } }) }));
      melde('Tom'); const fremd = state.mp.pendingUploads.length;
      melde('Mia'); return [fremd, state.mp.pendingUploads.length];
    });
    expect(wartend).toEqual([0, 1]);
  });

  test('Verlängert die Abfrage der Duelle die Anmeldung, zeigt die App sie trotzdem', async ({ page }) => {
    await duell('Tom', 'Mia');
    w.stelle(w.uhr() + 2 * TAG);
    await oeffne(page);
    await expect(start(page)).toHaveText('Tom fordert dich heraus!');
    expect((await mp(page)).token).not.toBe(w.token.Mia);
  });

  for (const [was, vorbereiten] of [
    ['Verlängerung', () => w.stelle(w.uhr() + 2 * TAG)],
    ['Absage', () => w.neuePin('Mia', '5555')],
  ]) {
    test(`Eine späte ${was} für Mia ändert Toms Anmeldung nicht`, async ({ page }) => {
      await oeffne(page);
      await vorbereiten();
      let auf; const zu = new Promise(r => { auf = r; });
      await page.route(`${API}/api/challenges/stand`, async route => {
        if (route.request().headers()['x-player-token'] === w.token.Mia) await zu;
        return route.fallback();
      });
      await page.evaluate(() => { window.__fertig = mpCheckPendingChallenges().then(() => true); mpLogout(); });
      await zeige(page, 'mp-join');
      await meldeAn(page, { code: 'EINS-0001', nick: 'Tom', pin: '2222' });
      await expect(page.locator('#screen-home')).toBeVisible();
      auf();
      await page.evaluate(() => window.__fertig);
      const m = await mp(page);
      expect([m.nickname, m.token.split(':')[0], m.abgelaufen]).toEqual(['Tom', w.id.Tom, undefined]);
    });
  }

  test('Nach dem Wechsel sieht Tom Mias Duelle nicht', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await expect(start(page)).toHaveText('Tom fordert dich heraus!');
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => mpCheckPendingChallenges());
    w.stoerung = p => (p.includes('/challenges/') ? [500, {}] : undefined);
    await zeige(page, 'mp-join');
    await neuAnmeldenStehtDa(page);
    await meldeAn(page, { nick: 'Tom', pin: '2222' });
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(start(page)).toHaveText('Fordere jemanden heraus');
    await expect(page.locator('#mp-home-zahl')).toBeHidden();
  });

  test('Abgelaufen: Die Karte auf der Startseite führt zur Anmeldung, auch nach einem Neustart ohne Netz', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await expect(start(page)).toHaveText('Tom fordert dich heraus!');
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => mpCheckPendingChallenges());
    await page.locator('#mp-home-card').click();
    await neuAnmeldenStehtDa(page);
    for (const seite of ['mp-challenge-send', 'mp-gruppe', 'mp-vor']) {
      await zeige(page, 'home');
      await zeige(page, seite);
      await neuAnmeldenStehtDa(page);
    }
    w.stoerung = () => 'netz';
    await page.reload();
    await zeige(page, 'mp-join');
    await neuAnmeldenStehtDa(page);
  });

  test('Fehler des Servers stehen beim Beitreten und Anmelden auf Deutsch da', async ({ page }) => {
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    for (const status of [400, 500, 503]) {
      w.stoerung = p => (p.includes('/players/') ? [status, { error: 'Server is not set up correctly' }] : undefined);
      await tritt(page);
      await expect(feld(page, 'join-error')).toHaveText(NICHT);
      await meldeAn(page, { code: 'EINS-0001', nick: 'Mia', pin: '1111' });
      await expect(feld(page, 'login-error')).toHaveText(NICHT);
    }
  });
});

// Kein „Gerade gibt es kein Internet“, wenn nur die Anmeldung fehlt (G-16d).
test.describe('Duell mit abgelaufener Anmeldung', () => {
  const TEXT = { antwort: 'Geschafft!Melde dich noch einmal in deiner Gruppe an. Dein Ergebnis wartet hier.',
    neu: 'Geschafft!Melde dich noch einmal in deiner Gruppe an. Deine Herausforderung wartet hier.' };
  const FERTIG = { antwort: [{ status: 'completed', von: 0, an: 1 }], neu: [{ status: 'pending', von: 1, an: null }] };
  const VORHER = { antwort: [{ status: 'pending', von: 0, an: null }], neu: [] };
  const anmelden = page => page.locator('#screen-mp-duell').getByRole('button', { name: 'Anmelden', exact: true });
  const wartetDuell = async page => (await mp(page)).pendingUploads.filter(u => u.duell).length;
  // Endet auf der Seite „Duell“. Die Anmeldung endet auf dem Server, die App erfährt es erst beim Senden.
  async function spieleAbgelaufen(page, richtung, ende = 'neue PIN') {
    w.env.PHASE_B_AB = PHASE_B;
    if (richtung === 'antwort') await duell('Tom', 'Mia');
    await oeffne(page);
    await beginneDuell(page, richtung);
    const pin = ende === 'neue PIN' ? (await w.neuePin('Mia', '5555'), '5555') : (w.stelle(w.uhr() + 91 * TAG), '1111');
    await beendeDuell(page);
    await expect(ausgang(page)).toHaveText(TEXT[richtung]);
    expect(duelle()).toEqual(VORHER[richtung]);
    return pin;
  }

  for (const richtung of ['antwort', 'neu']) for (const ende of ['abgelaufen', 'neue PIN']) {
    test(`GB25: ${richtung === 'neu' ? 'eigene Herausforderung' : 'Antwort'}, ${ende}`, async ({ page }) => {
      const pin = await spieleAbgelaufen(page, richtung, ende);
      await expect(page.getByText('kein Internet')).toHaveCount(0);
      await anmelden(page).click();
      await neuAnmeldenStehtDa(page);
      await feld(page, 'login-pin').fill(pin);
      await knopf(page, 'Anmelden →').click();
      await expect.poll(duelle).toEqual(FERTIG[richtung]);
      await expect.poll(() => wartetDuell(page)).toBe(0);
      await page.evaluate(() => mpSyncPending());
      expect(duelle()).toEqual(FERTIG[richtung]);
    });
  }

  test('GB25: Die Anmeldung war schon vor dem Ende der Runde abgelaufen', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await beginneDuell(page, 'antwort');
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => mpUploadProgress());
    expect((await mp(page)).abgelaufen).toBe(true);
    await expect(page.locator('#screen-game')).toBeVisible();
    await beendeDuell(page);
    await expect(ausgang(page)).toHaveText(TEXT.antwort);
    await expect(anmelden(page)).toBeVisible();
  });

  test('GB25: Erst kein Netz, danach die Absage', async ({ page }) => {
    await duell('Tom', 'Mia');
    await oeffne(page);
    await beginneDuell(page, 'antwort');
    w.stoerung = () => 'netz';
    await beendeDuell(page);
    await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet.');
    await expect(anmelden(page)).toBeHidden();
    await w.neuePin('Mia', '5555');
    w.stoerung = null;
    await page.evaluate(() => mpSyncPending());
    await expect(ausgang(page)).toHaveText(TEXT.antwort);
    await expect(anmelden(page)).toBeVisible();
  });

  test('GB26: Neu laden, „← Zurück“ und falsche PIN: Das Duell wartet weiter', async ({ page }) => {
    await spieleAbgelaufen(page, 'antwort');
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(await wartetDuell(page)).toBe(1);
    await zeige(page, 'mp-join');
    await neuAnmeldenStehtDa(page);
    await page.locator('#screen-mp-join').getByRole('button', { name: '← Zurück' }).click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await zeige(page, 'mp-join');
    await meldeAn(page, { pin: '0000' });
    await expect(feld(page, 'login-error')).toHaveText('Name oder PIN stimmt nicht.');
    expect(await wartetDuell(page)).toBe(1);
    expect(duelle()).toEqual(VORHER.antwort);
    await feld(page, 'login-pin').fill('5555');
    await knopf(page, 'Anmelden →').click();
    await expect.poll(duelle).toEqual(FERTIG.antwort);
  });

  test('GB26: Ein anderes Kind meldet sich an: Rückfrage zählt das Duell mit, nichts geht unter seinem Namen raus', async ({ page }) => {
    await spieleAbgelaufen(page, 'neu');
    await anmelden(page).click();
    const wartend = (await mp(page)).pendingUploads.length;
    await meldeAn(page, { nick: 'Tom', pin: '2222' });
    await expect(dialog(page)).toContainText(wartend === 1 ? 'Hier wartet noch 1 Ergebnis von Mia.' : `Hier warten noch ${wartend} Ergebnisse von Mia.`);
    await knopf(page, 'Trotzdem anmelden').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await page.evaluate(() => mpSyncPending());
    expect(await wartetDuell(page)).toBe(0);
    expect(duelle()).toEqual([]);
  });

  for (const [width, height] of [[320, 568], [390, 760], [734, 343], [1100, 800]]) {
    test(`GB27: „Anmelden“ steht direkt unter der Karte (${width} × ${height})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await oeffne(page);
      for (const richtung of ['antwort', 'neu']) {
        await page.evaluate(r => oeffneDuellSeite({ id: 'x', richtung: r, name: 'Tom', ich: 9, art: 'anmelden' },
          ['Neuer Rekord: 9 richtig im Blitz!', '+90 XP', 'Neue Trophäe: Kombo!'].map(t => `<div class="du-lohn"><span>${t}</span></div>`).join('')), richtung);
        const [karte, k, lohn] = await Promise.all(['.du-blatt', '#duell-anmelden', '#duell-lohn'].map(o => page.locator('#screen-mp-duell ' + o).boundingBox()));
        expect(k.y).toBeGreaterThanOrEqual(karte.y + karte.height);
        expect(k.y - karte.y - karte.height).toBeLessThanOrEqual(24);
        expect(lohn.y).toBeGreaterThanOrEqual(k.y + k.height);
        expect(k.height).toBeGreaterThanOrEqual(44);
        if (height === 568) expect(k.y + k.height).toBeLessThanOrEqual(height);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    });
  }
});

test.describe('Prüfwert auf dem Gerät', () => {
  const HASH = h('1111');
  const speicher = page => page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  const stand = version => {
    const s = migrateState(defaultState());
    Object.assign(s, { name: 'Henry', xp: 1234, changelogSeenVersion: '999.0', _version: version });
    Object.assign(s.profil, { klasse: 3, schuljahr: 2026 });
    Object.assign(s.mp, { enabled: true, groupCode: 'EINS-0001', nickname: 'Mia', pinHash: HASH, token: w.token.Mia });
    return s;
  };
  async function starteMit(page, plaetze) {
    await verbinde(page);
    await page.clock.install({ time: START });
    await page.goto('/1x1-trainer/');
    await page.evaluate(p => { localStorage.clear(); Object.entries(p).forEach(([k, v]) => localStorage.setItem(k, v)); }, plaetze);
    await page.reload();
  }

  for (const version of [18, 19]) {
    test(`GB8: verschwindet aus dem Spielstand (Version ${version})`, async ({ page }) => {
      await starteMit(page, { henry_einmaleins: JSON.stringify(stand(version)) });
      await expect(page.locator('#screen-home')).toBeVisible();
      expect(await speicher(page)).not.toContain(HASH.slice(0, 8));
      const s = JSON.parse(await page.evaluate(() => localStorage.getItem('henry_einmaleins')));
      expect([s.xp, s.mp.token.split(':')[0], s.mp.nickname, s.reiheStats]).toEqual([1234, w.id.Mia, 'Mia', stand(version).reiheStats]);
      await page.evaluate(() => mpLogout());
      await zeige(page, 'mp-join');
      await meldeAn(page, { code: 'EINS-0001', nick: 'Mia', pin: '1111' });
      await expect(page.locator('#screen-home')).toBeVisible();
      await page.evaluate(() => mpLogout());
      await zeige(page, 'mp-join');
      await tritt(page);
      await expect(page.locator('#screen-home')).toBeVisible();
      expect((await mp(page)).nickname).toBe('Lia');
      expect(await speicher(page)).not.toContain(HASH.slice(0, 8));
    });
  }

  for (const [name, kaputt] of [
    ['unlesbar', t => '{' + t],
    ['mitten im Prüfwert abgeschnitten', t => t.slice(0, t.indexOf(HASH) + 20)],
    ['mit Leerzeichen und Maskierung', t => t.replace('"pinHash":"', '"pinHash" : "') + ' {\\"pinHash\\":\\"' + HASH + '\\"}'],
  ]) {
    test(`GB8: verschwindet aus einem defekten Spielstand und der Kopie (${name})`, async ({ page }) => {
      const text = kaputt(JSON.stringify(stand(19))), soll = text.replaceAll(HASH, '').replace(HASH.slice(0, 20), '');
      await starteMit(page, { henry_einmaleins: text, henry_einmaleins_defekt: text });
      await expect(page.locator('#screen-defekt')).toBeVisible();
      expect(await page.evaluate(() => [localStorage.getItem('henry_einmaleins'), localStorage.getItem('henry_einmaleins_defekt')])).toEqual([soll, soll]);
      page.on('dialog', d => d.accept());
      await page.locator('#screen-defekt').getByRole('button', { name: /neu anfangen/i }).click();
      await expect(page.locator('#screen-name')).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('henry_einmaleins_defekt'))).toBe(soll);
      expect(await speicher(page)).not.toContain(HASH.slice(0, 8));
    });
  }
});

test.describe('Admin-Seite', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  async function admin(page) {
    await verbinde(page);
    await page.goto('/1x1-trainer/admin.html');
    await adminAnmelden(page);
  }
  async function adminAnmelden(page) {
    await page.fill('#l-code', 'EINS-0001');
    await page.fill('#l-pin', '9001');
    await knopf(page, 'Anmelden →').click();
    await expect(page.locator('#dashboard')).toBeVisible();
  }
  const reihe = (page, name) => page.locator('#players-body tr', { hasText: name });

  test('GB9: neue PIN je Kind', async ({ page }) => {
    const boese = '<img src=x onerror=alert(1)>';
    w.db.prepare("INSERT INTO players (id, group_id, nickname, pin_hash, created_at) VALUES ('boese', 'g1', ?, 'x', 0)").run(boese);
    await admin(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await reihe(page, 'Tom').getByRole('button', { name: 'Neue PIN' }).click();
    const d = page.getByRole('dialog');
    await expect(d).toContainText('Tom');
    for (const pin of ['123', 'abcd', '12 4', '']) {
      await d.getByLabel('Neue PIN').fill(pin);
      await d.getByRole('button', { name: 'Speichern' }).click();
      await expect(d).toContainText('Die PIN hat 4 Ziffern.');
    }
    expect(w.zahl('/pin?')).toBe(0);
    await d.getByLabel('Neue PIN').fill('7777');
    await d.getByRole('button', { name: 'Speichern' }).click();
    await expect(d).toContainText('Tom hat jetzt eine neue PIN');
    await d.getByRole('button', { name: 'Schließen' }).click();
    await expect(d).toBeHidden();
    const an = pin => w.anfrage('POST', '/api/players/auth', { groupCode: 'EINS-0001', nickname: 'Tom', pinHash: h(pin) });
    expect([(await an('7777')).status, (await an('2222')).status]).toEqual([200, 401]);
    await reihe(page, '<img').getByRole('button', { name: 'Neue PIN' }).click();
    await expect(d).toContainText(boese.slice(0, 19));
    await expect(page.locator('#dashboard img, [role=dialog] img')).toHaveCount(0);
    await d.getByRole('button', { name: 'Abbrechen' }).click();
  });

  const FEHLER = 'Das hat nicht geklappt. Versuch es noch einmal.';
  // Der Server bearbeitet die Anfrage, die Antwort kommt nicht an.
  const ohneAntwort = page => page.route(`${API}/api/admin/**`, async route => {
    const r = route.request();
    if (r.method() !== 'POST') return route.fallback();
    await w.worker.fetch(new Request(r.url(), { method: 'POST', headers: r.headers(), body: r.postData() }), w.env);
    return route.abort();
  }, { times: 2 }); // zuerst die Vorab-Frage des Browsers (OPTIONS)
  const pinGilt = async (name, pin) => (await w.anfrage('POST', '/api/players/auth', { groupCode: 'EINS-0001', nickname: name, pinHash: h(pin) })).status === 200;

  test('GB23: neue PIN, Fehler vom Server und Antwort verloren', async ({ page }) => {
    await admin(page);
    await reihe(page, 'Tom').getByRole('button', { name: 'Neue PIN' }).click();
    const d = page.getByRole('dialog'), speichern = d.getByRole('button', { name: 'Speichern' });
    await d.getByLabel('Neue PIN').fill('7777');
    w.stoerung = p => (p.endsWith('/pin') ? [500, {}] : undefined);
    await speichern.click();
    await expect(d.getByRole('alert')).toHaveText(FEHLER);
    expect(await pinGilt('Tom', '2222')).toBe(true);
    w.stoerung = null;
    await ohneAntwort(page);
    await speichern.click();
    await expect(d.getByRole('alert')).toHaveText('Es kam keine Antwort. Vielleicht gilt die neue PIN schon. Speichere sie zur Sicherheit noch einmal.');
    expect(await pinGilt('Tom', '7777')).toBe(true);
    await page.unroute(`${API}/api/admin/**`);
    await speichern.click();
    await expect(d).toContainText('Tom hat jetzt eine neue PIN');
  });

  for (const [ausgang, tu] of [['scheitert', r => r.abort()], ['gelingt', r => r.fallback()]]) {
    test(`GB23: Eine späte Antwort zu Mia (${ausgang}) erscheint nicht bei Tom`, async ({ page }) => {
      await admin(page);
      let auf; const zu = new Promise(r => { auf = r; });
      let fertig = 0;
      await page.route(`${API}/api/admin/players/${w.id.Mia}/pin*`, async route => {
        if (route.request().method() === 'OPTIONS') return route.fallback();
        await zu; await tu(route); fertig++;
      });
      const d = page.getByRole('dialog');
      await reihe(page, 'Mia').getByRole('button', { name: 'Neue PIN' }).click();
      await d.getByLabel('Neue PIN').fill('5555');
      await d.getByRole('button', { name: 'Speichern' }).click();
      await d.getByRole('button', { name: 'Abbrechen' }).click();
      await reihe(page, 'Tom').getByRole('button', { name: 'Neue PIN' }).click();
      await expect(d.getByLabel('Neue PIN')).toHaveValue('');
      auf();
      await expect.poll(() => fertig).toBe(1);
      await page.waitForTimeout(300); // Frist, in der die Antwort in der Seite ankäme
      await expect(d).toContainText('Neue PIN für Tom');
      await expect(d.getByRole('alert')).toBeEmpty();
      await d.getByLabel('Neue PIN').fill('7777');
      await d.getByRole('button', { name: 'Speichern' }).click();
      await expect(d).toContainText('Tom hat jetzt eine neue PIN');
    });
  }

  test('GB23: Beitritt schließen, Fehler vom Server und Antwort verloren', async ({ page }) => {
    await admin(page);
    const schalter = page.getByLabel('Beitritt geschlossen');
    const texte = [];
    page.on('dialog', d => { texte.push(d.message()); d.accept(); });
    w.stoerung = p => (p.includes('/beitritt/') ? [500, {}] : undefined);
    await schalter.click();
    await expect.poll(() => texte).toEqual([FEHLER]);
    await expect(schalter).not.toBeChecked();
    w.stoerung = null;
    await ohneAntwort(page);
    await schalter.click();
    await expect.poll(() => texte.slice(1)).toEqual(['Es kam keine Antwort. Lade die Seite neu, dann siehst du den aktuellen Stand.']);
    await page.reload();
    await adminAnmelden(page);
    await expect(schalter).toBeChecked();
  });

  test('GB23: Eine späte Absage ändert den Schalter der nächsten Gruppe nicht', async ({ page }) => {
    await admin(page);
    const schalter = page.getByLabel('Beitritt geschlossen');
    const texte = [];
    page.on('dialog', d => { texte.push(d.message()); d.accept(); });
    let weiter; const warte = new Promise(r => { weiter = r; });
    await page.route(`${API}/api/admin/beitritt/**`, async route => {
      if (route.request().method() === 'OPTIONS') return route.fallback();
      await warte;
      return route.fulfill({ status: 500, headers: KOPF, contentType: 'application/json', body: '{}' });
    });
    await schalter.click();
    await knopf(page, 'Abmelden').click();
    w.db.prepare("UPDATE groups SET beitritt_zu = 0 WHERE id = 'g2'").run();
    await page.fill('#l-code', 'ZWEI-0002');
    await page.fill('#l-pin', '9002');
    await knopf(page, 'Anmelden →').click();
    await expect(page.locator('#invite-code')).toHaveText('ZWEI-0002');
    await expect(schalter).toBeEnabled();
    await page.evaluate(() => { document.querySelector('#dashboard input[type=checkbox]').checked = true; }); // so sähe eine Änderung aus
    const antwort = page.waitForResponse(x => x.url().includes('/beitritt/') && x.request().method() === 'POST');
    weiter();
    await (await antwort).finished();
    await page.evaluate(() => new Promise(r => setTimeout(r, 100)));
    expect(texte).toEqual([]);
    await expect(schalter).toBeChecked();
  });

  test('GB12: Gruppe anlegen zeigt den erzeugten Code', async ({ page }) => {
    await verbinde(page);
    await page.goto('/1x1-trainer/admin.html');
    await page.fill('#c-name', 'Klasse 3b');
    await page.fill('#c-anfang', 'igel');
    await page.fill('#c-pin', '9009');
    await page.fill('#c-master', 'master');
    await knopf(page, 'Gruppe anlegen →').click();
    const code = page.locator('#create-code');
    await expect(code).toHaveText(/^IGEL-[A-Z2-9]{6}$/);
    expect(await code.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(24);
    expect(w.db.prepare('SELECT name FROM groups WHERE code = ?').get(await code.textContent()).name).toBe('Klasse 3b');
    await page.fill('#c-name', 'Ohne Anfang');
    await page.fill('#c-pin', '9009');
    await knopf(page, 'Gruppe anlegen →').click();
    await expect(code).toHaveText(/^[A-Z2-9]{6}$/);
  });

  test('GB12: Beitritt schließen und öffnen', async ({ page }) => {
    await admin(page);
    const schalter = page.getByLabel('Beitritt geschlossen');
    await expect(schalter).not.toBeChecked();
    for (const zu of [true, false]) {
      await schalter.click();
      await expect.poll(() => w.db.prepare("SELECT beitritt_zu AS z FROM groups WHERE id = 'g1'").get().z).toBe(zu ? 1 : 0);
      await page.reload();
      await adminAnmelden(page);
      await expect(schalter).toBeChecked({ checked: zu });
    }
  });

  test('G-14: Die Rangliste kommt in Phase B mit der Admin-PIN', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    await page.clock.install({ time: START });
    await w.anfrage('POST', '/api/blitz-runden', runde(7, '2027-02-01').payload, { 'X-Player-Token': w.token.Tom });
    await admin(page);
    await page.locator('button.tab', { hasText: 'Rangliste' }).click();
    await page.selectOption('#lb-bereich-select', 'plus');
    await expect(page.locator('#leaderboard-body')).toContainText('Tom');
    w.stoerung = p => (p.includes('/leaderboard/') ? [500, {}] : undefined);
    await page.selectOption('#lb-bereich-select', 'minus');
    await expect(page.locator('#leaderboard-body')).toHaveText('Fehler beim Laden');
  });
});

test('GB15: neue App gegen den Server von 2.17', async ({ page }) => {
  w = await baue(STAND_2_17);
  await oeffne(page, null);
  await zeige(page, 'mp-join');
  await tritt(page);
  await expect(page.locator('#screen-home')).toBeVisible();
  w.id.Lia = w.db.prepare("SELECT id FROM players WHERE nickname = 'Lia'").get().id;
  await spieleRunde(page);
  await expect.poll(() => w.runden('Lia')).toEqual([['2027-02-01', 1]]);
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Lia');
  await page.evaluate(() => mpLogout());
  await zeige(page, 'mp-join');
  await spaeter(page, 100);
  await meldeAn(page, { code: 'EINS-0001', nick: 'Lia', pin: '1111' });
  await expect(page.locator('#screen-home')).toBeVisible();
});
