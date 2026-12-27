// Punkte und Aufgabenzahl müssen ganze Zahlen sein (Sicherheitsprüfung 16.12.2026): Sonst landet
// Text wie '<img src=x onerror=…>' in der Datenbank und später im Duell-Ergebnis eines anderen Kindes.
const { neueUmgebung } = require('./helfer/worker-d1');
const { zahl } = require('../../1x1-trainer/logic.js');

let anfrage, tokenA, tokenB;
beforeEach(async () => {
  const u = neueUmgebung();
  anfrage = u.anfrage;
  u.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','admin',0)").run();
  tokenA = (await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Anna', pinHash: 'p' })).body.token;
  tokenB = (await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Ben', pinHash: 'p' })).body.token;
});
const als = (t) => ({ 'X-Player-Token': t });
const fordern = (score, correctCount) => anfrage('POST', '/api/challenges',
  { challengedNickname: 'Ben', seed: 1, seedDate: '2026-12-16', score, correctCount }, als(tokenA));

test.each([
  ['Text statt Zahl', '<img src=x onerror=alert(1)>', 5],
  ['Text bei Aufgaben', 100, '<b>'],
  ['Kommazahl', 10.5, 5],
  ['negativ', -1, 5],
  ['Zahl als Text', '100', 5],
])('Herausforderung mit %s: 400', async (_, score, correctCount) => {
  expect((await fordern(score, correctCount)).status).toBe(400);
});

test('gültige Herausforderung geht durch', async () => {
  expect((await fordern(120, 12)).status).toBe(200);
});

test('Antwort auf eine Herausforderung mit Text statt Zahl: 400', async () => {
  const id = (await fordern(120, 12)).body.id;
  const r = await anfrage('POST', `/api/challenges/${id}/respond`, { score: '<svg onload=x>', correctCount: 3 }, als(tokenB));
  expect(r.status).toBe(400);
});

test('zahl(): nur endliche Zahlen, sonst 0', () => {
  expect(zahl(42)).toBe(42);
  expect(zahl('<img src=x>')).toBe(0);
  expect(zahl(undefined)).toBe(0);
  expect(zahl('7')).toBe(7);
});
