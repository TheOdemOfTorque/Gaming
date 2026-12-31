// Pausenschalter des Servers für den Umzug der Datenbank (Plan „Rechenheld Datenbank mit EU-Bindung“):
// Ist PAUSE gesetzt, antwortet jede Anfrage mit 503, und die Datenbank wird nicht berührt.
const fs = require('fs');
const path = require('path');
const { neueUmgebung } = require('./helfer/worker-d1');

const TEXT = 'Die Gruppen machen gerade Pause. Versuch es später nochmal.';
const URL_API = 'https://api.test';

function server(pause) {
  const u = neueUmgebung();
  let zugriffe = 0;
  const DB = u.env.DB;
  const env = { ...u.env, DB: new Proxy(DB, { get(ziel, name) { zugriffe++; return ziel[name]; } }) };
  if (pause !== undefined) env.PAUSE = pause;
  const ruf = (methode, pfad, body, headers = {}) => u.worker.fetch(new Request(URL_API + pfad, {
    method: methode, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body),
  }), env);
  const lauf = cron => u.worker.scheduled({ cron, scheduledTime: Date.now() }, env, {});
  return { ruf, lauf, zugriffe: () => zugriffe };
}

// Jeder Weg aus ADRESSEN und VERWALTUNG in worker.js; Platzhalter sind eingesetzt.
const WEGE = [
  ['POST', '/api/groups'], ['POST', '/api/players/join'], ['POST', '/api/players/auth'], ['POST', '/api/players/loeschen'], ['POST', '/api/players/zustimmung'], ['GET', '/api/challenge/today'],
  ['POST', '/api/scores'], ['POST', '/api/blitz-runden'], ['GET', '/api/leaderboard/TEST-0001?zeitraum=woche&bereich=plus'],
  ['POST', '/api/progress'], ['POST', '/api/sessions'], ['GET', '/api/players'], ['POST', '/api/challenges'],
  ['GET', '/api/challenges/pending'], ['GET', '/api/challenges/outgoing'], ['GET', '/api/challenges/stand'],
  ['POST', '/api/challenges/gesehen'], ['POST', '/api/challenges/c1/ablehnen'], ['POST', '/api/challenges/c1/respond'],
  ['GET', '/api/admin/group/TEST-0001'], ['DELETE', '/api/admin/group/TEST-0001'], ['GET', '/api/admin/players/TEST-0001'],
  ['DELETE', '/api/admin/players/p1?group=TEST-0001'], ['DELETE', '/api/admin/scores/TEST-0001?date=2026-12-28'], ['GET', '/api/gibtsnicht'],
  ['POST', '/api/super/anmelden'], ['POST', '/api/admin/anmelden'], ['GET', '/api/super/gruppen'], ['GET', '/api/admin/herausforderungen/TEST-0001'],
  ['POST', '/api/admin/pin-umstellung'], ['POST', '/api/admin/pin-altwerte-leeren'], ['POST', '/api/admin/beitritt/TEST-0001'],
  ['POST', '/api/admin/players/p1/pin?group=TEST-0001'], ['GET', '/api/admin/loeschungen'],
  ['GET', '/api/freunde'], ...['kind', 'anmelden', 'zustimmung', 'eltern-code', 'code', 'einloesen', 'gesehen', 'entfernen', 'ausschalten'].map(w => ['POST', '/api/freunde/' + w]),
];

test('die Liste oben kennt jeden Weg des Servers', () => {
  const mod = {};
  new Function('module', 'exports', fs.readFileSync(path.join(__dirname, '../../cloudflare/worker.js'), 'utf8')
    .replace('export default {', 'module.exports = {') + '\nmodule.exports.LISTEN = { ADRESSEN, VERWALTUNG };')(mod, {});
  const { ADRESSEN, VERWALTUNG } = mod.exports.LISTEN;
  const wege = WEGE.map(([m, w]) => [m, w.split('?')[0]]);
  expect(ADRESSEN.length + VERWALTUNG.length).toBeGreaterThan(30);
  expect(ADRESSEN.filter(a => !wege.some(([m, w]) => (!a.methode || a.methode === m) && (typeof a.pfad === 'string' ? a.pfad === w : a.pfad.test(w))))).toEqual([]);
  expect(VERWALTUNG.map(([m, anfang]) => [m, anfang]).filter(([m, anfang]) => !wege.some(([wm, w]) => wm === m && w.startsWith(anfang)))).toEqual([]);
});

test.each(WEGE)('Pause: %s %s bekommt 503 und rührt die Datenbank nicht an', async (methode, pfad) => {
  const s = server('1');
  const res = await s.ruf(methode, pfad, methode === 'POST' ? { groupCode: 'TEST-0001', nickname: 'Mia', pinHash: 'p' } : undefined,
    { 'X-Player-Token': 'a:1:b', 'X-Admin-Pin': '0000' });
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ error: TEXT, code: 'pause' });
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-Player-Token');
  expect(s.zugriffe()).toBe(0);
});

test('Pause: Die Vorabfrage des Browsers (OPTIONS) bleibt normal, sonst sähe die App kein 503', async () => {
  const res = await server('1').ruf('OPTIONS', '/api/blitz-runden');
  expect(res.status).toBe(200);
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
});

test.each([[undefined], [''], [0]])('ohne Pause (PAUSE = %p) arbeitet der Server normal', async (pause) => {
  const s = server(pause);
  const res = await s.ruf('POST', '/api/players/join', { groupCode: 'FEHLT-0001', nickname: 'Mia', pinHash: 'p' });
  expect(res.status).not.toBe(503);
  expect(s.zugriffe()).toBeGreaterThan(0);
});

test.each(['17 * * * *', '43 2 * * *'])('Pause: Der Zeitplan %s rührt die Datenbank nicht an', async cron => {
  const s = server('1');
  await s.lauf(cron);
  expect(s.zugriffe()).toBe(0);
  const ohne = server();
  await ohne.lauf(cron);
  expect(ohne.zugriffe()).toBeGreaterThan(0);
});
