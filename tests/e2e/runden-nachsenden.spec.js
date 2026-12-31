// Wartende Runden sicher nachsenden (Spec „Wartende Runden sicher nachsenden Design“, N1 bis N8;
// Fälle NB1 bis NB12 vom Test Engineer). Server: echter Code aus cloudflare/worker.js mit Datenbank im Speicher.
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { neueUmgebung } = require('../unit/helfer/worker-d1');
const API = 'https://1x1-api.marco-moebus.workers.dev';
test.use({ serviceWorkers: 'block' });

let server, token, gesendet, regel;
test.beforeEach(async () => {
  server = neueUmgebung(); gesendet = []; regel = null;
  server.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','admin',0)").run();
  token = (await server.anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Mia', pinHash: 'p' })).body.token;
});
const runde = (n) => ({ type: 'blitz-runden', createdAt: n,
  payload: { bereich: 'plus', datum: '2026-12-2' + n, score: n * 100, correctCount: n, offlinePlayed: true } });
const aufServer = () => server.db.prepare('SELECT correct_count c FROM blitz_runden ORDER BY rowid').all().map((r) => r.c);
const liste = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads.map((u) => u.payload.correctCount));
const nr = () => gesendet.map((g) => g.n);
const sichtbar = (page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
const ruhe = (page) => page.waitForTimeout(400);
// Nach der Ruhe ist auch der letzte Lauf zu Ende, egal wie langsam der Rechner ist.
const fertig = async (page) => { await ruhe(page); await expect.poll(() => page.evaluate(() => _sendelauf === null)).toBe(true); };

// regel(n, wievielte Anfrage) liefert: undefined = Server antwortet, 'abbruch', eine Zahl = Status, oder ein Promise davon.
async function start(page, runden) {
  await page.route(`${API}/**`, async (route) => {
    const r = route.request(), url = new URL(r.url());
    const h = { 'Access-Control-Allow-Origin': '*' };
    if (r.method() !== 'POST' || !url.pathname.endsWith('/blitz-runden')) return route.fulfill({ status: 200, headers: h, contentType: 'application/json', body: '{"challenges":[]}' });
    const body = r.postDataJSON(), n = body.correctCount;
    gesendet.push({ n, body, token: r.headers()['x-player-token'] });
    const w = regel ? await regel(n, gesendet.length) : undefined;
    if (w === 'abbruch') return route.abort('internetdisconnected');
    if (typeof w === 'number') return route.fulfill({ status: w, headers: h, contentType: 'application/json', body: '{}' });
    const a = await server.anfrage('POST', url.pathname, body, { 'X-Player-Token': r.headers()['x-player-token'] });
    await route.fulfill({ status: a.status, headers: h, contentType: 'application/json', body: JSON.stringify(a.body) });
  });
  const s = migrateState(defaultState());
  Object.assign(s, { name: 'Mia', changelogSeenVersion: '999.0' });
  Object.assign(s.profil, { klasse: 4, schuljahr: 2026 });
  Object.assign(s.mp, { enabled: true, groupCode: 'TEST-0001', nickname: 'Mia', pinHash: 'p', token, pendingUploads: [] });
  await page.goto('/1x1-trainer/');
  await page.evaluate((st) => localStorage.setItem('henry_einmaleins', JSON.stringify(st)), s);
  await page.reload();
  await page.evaluate((r) => { state.mp.pendingUploads = r; saveState(); }, runden);
}
function tor() { let auf; const zu = new Promise((r) => { auf = r; }); return { zu, auf }; }

test('NB1 (N1) zwei Läufe, Netz bricht nach der zweiten angenommenen Runde ab', async ({ page }) => {
  await start(page, [1, 2, 3, 4].map(runde));
  regel = (n) => (n >= 3 ? 'abbruch' : undefined);
  await sichtbar(page); await sichtbar(page);
  await fertig(page);
  expect(aufServer()).toEqual([1, 2]);
  expect(await liste(page)).toEqual([3, 4]);
  await page.evaluate(() => { state.mp.enabled = false; saveState(); }); // Neuladen ohne neuen Lauf
  await page.reload();
  expect(await liste(page)).toEqual([3, 4]);
});
test('NB2 (N2, N4) nach dem Abbruch gehen die übrigen Runden beim nächsten Lauf raus', async ({ page }) => {
  await start(page, [1, 2, 3, 4].map(runde));
  regel = (n) => (n >= 3 ? 'abbruch' : undefined);
  await sichtbar(page); await sichtbar(page); await fertig(page);
  regel = null;
  await sichtbar(page); await fertig(page);
  expect(aufServer()).toEqual([1, 2, 3, 4]);
  expect(await liste(page)).toEqual([]);
});
test('NB3 (N3) Rückkehr aus dem Hintergrund, während die erste Runde unterwegs ist', async ({ page }) => {
  await start(page, [1, 2, 3, 4].map(runde));
  const t = tor(); regel = (n, i) => (i === 1 ? t.zu : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await sichtbar(page); await sichtbar(page); await ruhe(page);
  t.auf(); await fertig(page);
  expect(nr()).toEqual([1, 2, 3, 4]);
  expect(aufServer()).toEqual([1, 2, 3, 4]);
  expect(await liste(page)).toEqual([]);
});
test('NB4 (N4) nach einem unerwarteten Fehler ist der nächste Lauf möglich', async ({ page }) => {
  await start(page, [1, 2].map(runde));
  await page.evaluate(() => { const alt = saveState; let einmal = true;
    window.saveState = function () { if (einmal) { einmal = false; throw new Error('Speicher voll'); } return alt.apply(this, arguments); }; });
  await sichtbar(page); await fertig(page);
  await sichtbar(page); await fertig(page);
  expect(aufServer()).toEqual([1, 2]);
  expect(await liste(page)).toEqual([]);
});
test('NB5 (N5) eine Runde kommt während des Laufs dazu', async ({ page }) => {
  await start(page, [1, 2].map(runde));
  const t = tor(); regel = (n, i) => (i === 1 ? t.zu : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await page.evaluate((r) => { state.mp.pendingUploads.push(r); saveState(); }, runde(3));
  t.auf(); await fertig(page);
  await sichtbar(page); await fertig(page);
  expect(aufServer()).toEqual([1, 2, 3]);
  expect(await liste(page)).toEqual([]);
});
test('NB6 (N6) Abmelden während des Laufs: danach geht nichts mehr raus', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await start(page, [1, 2, 3].map(runde));
  const t = tor(); regel = (n, i) => (i === 1 ? t.zu : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await page.evaluate(() => mpLogout());
  t.auf(); await fertig(page);
  expect(nr()).toEqual([1]);
});
for (const [id, zweites] of [['NB7', 'anderes Kind'], ['NB8', 'dasselbe Kind mit demselben Schlüssel']]) {
  test(`${id} (N6) neu angemeldet (${zweites}): der alte Lauf rührt die neue Liste nicht an`, async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await start(page, [1, 2, 3].map(runde));
    const t = tor(); regel = (n, i) => (i === 1 ? t.zu : undefined);
    await sichtbar(page);
    await expect.poll(() => gesendet.length).toBe(1);
    const neu = id === 'NB7' ? (await server.anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Ben', pinHash: 'p' })).body.token : token;
    await page.evaluate(() => mpLogout());
    await page.evaluate(([tk, r]) => { Object.assign(state.mp, { enabled: true, groupCode: 'TEST-0001', nickname: 'Neu', pinHash: 'p', token: tk, pendingUploads: r }); saveState(); }, [neu, [7, 8].map(runde)]);
    t.auf(); await fertig(page);
    expect(nr().filter((n) => n === 2 || n === 3)).toEqual([]);
    expect(await liste(page)).toEqual([7, 8]);
    await sichtbar(page); await fertig(page);
    expect(aufServer()).toEqual([1, 7, 8]);
    expect(await liste(page)).toEqual([]);
  });
}
for (const [status, bleibt] of [[200, false], [400, false], [404, false], [409, false], [429, true], [500, true], [503, true]]) {
  test(`NB9 (N7) Antwort ${status}: Eintrag ${bleibt ? 'bleibt' : 'geht raus'}, der nächste kommt dran`, async ({ page }) => {
    const r = [1, 2, 3].map(runde);
    await start(page, r);
    regel = (n) => (n === 1 ? status : undefined);
    await sichtbar(page); await fertig(page);
    // Dazu kommt nur die Kennung, an der der Server eine zweimal geschickte Runde erkennt (G-23)
    expect(gesendet.map((g) => g.body)).toEqual(r.map((x) => ({ ...x.payload, kennung: expect.any(String) })));
    expect(await liste(page)).toEqual(bleibt ? [1] : []);
  });
}
test('NB9 (N7, G-16) Antwort 401: Die Anmeldung gilt nicht mehr, alle Einträge warten', async ({ page }) => {
  await start(page, [1, 2, 3].map(runde));
  regel = () => 401;
  await sichtbar(page); await fertig(page);
  await sichtbar(page); await fertig(page);
  expect(nr()).toEqual([1]);
  expect(await liste(page)).toEqual([1, 2, 3]);
});
test('NB10 (N1, N3) zwei Runden mit gleichem Inhalt zählen einzeln', async ({ page }) => {
  await start(page, [runde(1), { ...runde(1), createdAt: 11 }, runde(2)]);
  regel = (n, i) => (i >= 2 ? 'abbruch' : undefined);
  await sichtbar(page); await fertig(page);
  expect(await liste(page)).toEqual([1, 2]);
  regel = null;
  await sichtbar(page); await sichtbar(page); await fertig(page);
  expect(aufServer()).toEqual([1, 1, 2]);
  expect(await liste(page)).toEqual([]);
});
test('NB11 (N4, N8) eine Anfrage ohne Antwort blockiert das Nachsenden nicht dauerhaft', async ({ page }) => {
  await page.clock.install();
  await start(page, [1, 2].map(runde));
  regel = (n, i) => (i === 1 ? new Promise(() => {}) : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await page.clock.runFor(31000); await fertig(page);
  await sichtbar(page); await fertig(page);
  expect(aufServer()).toEqual([1, 2]);
  expect(await liste(page)).toEqual([]);
});
test('NB12 (N8) Zeitlimit 20 Sekunden: Eine Antwort nach 15 Sekunden gilt, die Runde geht einmal raus', async ({ page }) => {
  await page.clock.install();
  await start(page, [1, 2].map(runde));
  const t = tor(); regel = (n, i) => (i === 1 ? t.zu : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await page.clock.runFor(15000);
  t.auf(); await fertig(page);
  expect(nr()).toEqual([1, 2]);
  expect(aufServer()).toEqual([1, 2]);
  expect(await liste(page)).toEqual([]);
});
test('N8: nach 20 Sekunden ohne Antwort bleibt der Eintrag, der Lauf sendet nichts weiter', async ({ page }) => {
  await page.clock.install();
  await start(page, [1, 2].map(runde));
  regel = (n, i) => (i === 1 ? new Promise(() => {}) : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await page.clock.runFor(21000); await fertig(page);
  expect(nr()).toEqual([1]);
  expect(await liste(page)).toEqual([1, 2]);
});
// Beim Start und am Ende einer Runde ersetzt die App state.mp durch eine Kopie. Das ist kein Abmelden.
test('N1: spielt das Kind während des Laufs, geht keine Runde doppelt raus', async ({ page }) => {
  await start(page, [1, 2, 3].map(runde));
  const t = tor(); regel = (n, i) => (i === 1 ? t.zu : undefined);
  await sichtbar(page);
  await expect.poll(() => gesendet.length).toBe(1);
  await page.evaluate(() => { state.mp = { ...state.mp }; saveState(); });
  t.auf(); await fertig(page);
  await sichtbar(page); await fertig(page);
  expect(nr()).toEqual([1, 2, 3]);
  expect(await liste(page)).toEqual([]);
});
// Einträge vom Typ scores schreibt die App nicht mehr, sie können aber noch aus einer alten Version warten.
test('N7: jeder Eintrag geht an die Adresse seines Typs', async ({ page }) => {
  const pfade = [];
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().startsWith(API)) pfade.push(new URL(r.url()).pathname); });
  await start(page, [{ type: 'scores', payload: { score: 5 }, createdAt: 1 }, runde(2)]);
  await sichtbar(page); await fertig(page);
  expect(pfade).toEqual(['/api/scores', '/api/blitz-runden']);
  expect(await liste(page)).toEqual([]);
});
