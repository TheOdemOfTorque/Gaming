// Vertragstest App ↔ Server am Duell: Zwei Kinder spielen in zwei getrennten Browser-Kontexten, die
// Antworten kommen vom echten Server-Code (cloudflare/worker.js) mit einer SQLite-Datenbank im Speicher.
// Anders als in multiplayer.mocked.spec.js gibt es keine handgeschriebenen Antworten: Ändert nur eine
// Seite das Format, wird der Test rot. Der echte Server wird nie erreicht.
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { neueUmgebung } = require('../unit/helfer/worker-d1');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const TAG = '2026-12-28T15:00:00+01:00';
const ANZAHL = 40;

// Zwei Kinder mit je 40 Aufgaben: mehr als die üblichen 30 s.
test.setTimeout(90000);

let server;
test.beforeEach(() => {
  server = neueUmgebung();
  server.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','admin',0)").run();
});

// Ein Kind mit eigenem Browser-Kontext, das in der Gruppe angemeldet ist.
async function kind(browser, baseURL, name, { klasse = 4, settings = {}, blitz = {}, tag = TAG } = {}) {
  const context = await browser.newContext({ baseURL, serviceWorkers: 'block', timezoneId: 'Europe/Berlin', locale: 'de-DE' });
  const page = await context.newPage();
  const anfragen = [];
  await page.route(`${API}/**`, async (route) => {
    const r = route.request(), url = new URL(r.url());
    const kopf = r.headers()['x-player-token'] ? { 'X-Player-Token': r.headers()['x-player-token'] } : {};
    const a = await server.anfrage(r.method(), url.pathname + url.search, r.postDataJSON(), kopf);
    anfragen.push({ weg: `${r.method()} ${url.pathname}`, gesendet: r.postDataJSON(), status: a.status });
    await route.fulfill({ status: a.status, contentType: 'application/json', body: JSON.stringify(a.body),
      headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.clock.install({ time: new Date(tag) });
  const { body } = await server.anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: name, pinHash: 'p' });
  const s = migrateState(defaultState());
  Object.assign(s, { name, changelogSeenVersion: '999.0' });
  Object.assign(s.profil, { klasse, schuljahr: 2026 });
  Object.assign(s.settings, { inputMode: 'tap' }, settings);
  Object.assign(s.blitzConfig, { ueberspringen: 0, verdecken: 0 }, blitz);
  Object.assign(s.mp, { enabled: true, groupCode: 'TEST-0001', nickname: name, pinHash: 'p', token: body.token });
  await page.goto('/1x1-trainer/');
  await page.evaluate((st) => localStorage.setItem('henry_einmaleins', JSON.stringify(st)), s);
  await page.reload();
  return { page, context, anfragen };
}

// Beantwortet Aufgaben über die Antwortknöpfe und schreibt mit, was das Kind sieht.
// falschJede: jede n-te Antwort ist falsch. Die Rundenzeit steht still, damit 40 Aufgaben hineinpassen.
async function spiele(page, { falschJede = 0 } = {}) {
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  const folge = [];
  for (let i = 1; i <= ANZAHL; i++) {
    const f = await page.evaluate(() => {
      if (game.duell) game.uhr = DuellLogic.uhrStart(Date.now(), performance.now()); else game.timeLeft = 60;
      return { text: game.q.display, a: game.q.a, b: game.q.b, rechenart: game.q.rechenart, ans: game.q.ans,
        knoepfe: [...document.querySelectorAll('#choices-grid [id^="choice-"]')].map((k) => k.textContent) };
    });
    folge.push(f);
    const richtig = f.knoepfe.indexOf(String(f.ans));
    expect(richtig).toBeGreaterThanOrEqual(0);
    const wahl = falschJede && i % falschJede === 0 ? (richtig + 1) % 4 : richtig;
    await page.locator(`#choice-${wahl}`).click();
    // Nach einer falschen Antwort bleibt die Lösung länger stehen: die Uhr vorstellen, bis die nächste Aufgabe offen ist.
    await expect.poll(async () => {
      await page.clock.fastForward(500);
      return page.evaluate(() => (game.answered ? 'Rückmeldung' : game.qCount));
    }, { intervals: [0] }).toBe(i);
  }
  return folge;
}

async function rundeZuEnde(page) {
  await page.clock.fastForward(61000); // die Uhr eines Duells folgt der echten Zeit
  await page.clock.runFor(2000);
  await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
}

// Von der Seite vor dem Duell in die Runde. Neu geöffnete Seiten nehmen kurz keine Tipps an.
async function los(page) {
  await page.clock.runFor(400);
  await page.locator('#duell-los').click();
  await page.clock.runFor(400);
}

const sicht = (folge) => folge.map((f) => `${f.text} [${f.knoepfe.join(' ')}]`);

// Anna fordert Ben heraus und spielt, Ben nimmt an und spielt. Gibt beide Folgen zurück.
async function duell(browser, baseURL, a, b, { benSpielt = {} } = {}) {
  const anna = await kind(browser, baseURL, 'Anna', a);
  const ben = await kind(browser, baseURL, 'Ben', b);
  await anna.page.evaluate(() => showScreen('mp-challenge-send'));
  await anna.page.locator('#challenge-player-list button[data-nickname="Ben"]').click();
  await los(anna.page);
  const folgeAnna = await spiele(anna.page);
  await rundeZuEnde(anna.page);
  await expect.poll(() => anna.anfragen.filter((x) => x.weg === 'POST /api/challenges').map((x) => x.status)).toEqual([200]);
  await ben.page.evaluate(() => showScreen('mp-join'));
  await ben.page.locator('#duell-einladungen').getByRole('button', { name: 'Spielen' }).click();
  await los(ben.page);
  const folgeBen = await spiele(ben.page, benSpielt);
  return { anna, ben, folgeAnna, folgeBen, gesendet: anna.anfragen.find((x) => x.weg === 'POST /api/challenges').gesendet };
}

test('Duell mit zwei Reihen, Mal und Geteilt: beide rechnen dieselben 40 Aufgaben, der Server nennt den Sieger', async ({ browser, baseURL }) => {
  const d = await duell(browser, baseURL,
    { klasse: 4, blitz: { alleReihen: false, reihen: [7, 3], rechenart: 'gemischt' } }, { klasse: 4 }, { benSpielt: { falschJede: 3 } });
  expect(d.folgeAnna).toHaveLength(ANZAHL);
  expect(new Set(d.folgeAnna.map((f) => f.rechenart))).toEqual(new Set(['mult', 'div']));
  expect(sicht(d.folgeBen)).toEqual(sicht(d.folgeAnna));
  await rundeZuEnde(d.ben.page);
  await expect(d.ben.page.locator('#duell-ausgang')).toHaveText('💪 Anna war diesmal besser.');
  await expect(d.ben.page.locator('#duell-zahlen .du-z')).toHaveText(['27', '40']); // Ben, Anna
  expect(server.db.prepare('SELECT status FROM direct_challenges').all().map((z) => z.status)).toEqual(['completed']);
  await d.anna.context.close(); await d.ben.context.close();
});
