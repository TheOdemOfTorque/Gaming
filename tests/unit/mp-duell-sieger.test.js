// Duell-Sieger nach richtigen Aufgaben, bei Gleichstand nach Punkten (Marco, 16.12.2026).
// Vorher entschied nur die Punktzahl; die Rangliste zählt aber seit 2.16 richtige Aufgaben.
const { neueUmgebung } = require('./helfer/worker-d1');

let anfrage, tokenA, tokenB;
beforeEach(async () => {
  const u = neueUmgebung();
  anfrage = u.anfrage;
  u.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','admin',0)").run();
  tokenA = (await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Anna', pinHash: 'p' })).body.token;
  tokenB = (await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Ben', pinHash: 'p' })).body.token;
});
const als = (t) => ({ 'X-Player-Token': t });

async function duell(anna, ben) {
  const id = (await anfrage('POST', '/api/challenges',
    { challengedNickname: 'Ben', seed: 1, seedDate: '2026-12-16', score: anna.score, correctCount: anna.correct }, als(tokenA))).body.id;
  return (await anfrage('POST', `/api/challenges/${id}/respond`, { score: ben.score, correctCount: ben.correct }, als(tokenB))).body;
}

test('mehr richtige Aufgaben gewinnt, auch mit weniger Punkten', async () => {
  // Anna: 20 fehlerfrei = 770 Punkte; Ben: 22 mit Fehlern = 350 Punkte
  expect((await duell({ correct: 20, score: 770 }, { correct: 22, score: 350 })).result).toBe('won');
});

test('weniger richtige Aufgaben verliert, auch mit mehr Punkten', async () => {
  expect((await duell({ correct: 22, score: 350 }, { correct: 20, score: 770 })).result).toBe('lost');
});

test('gleich viele Aufgaben: Punkte entscheiden', async () => {
  expect((await duell({ correct: 20, score: 400 }, { correct: 20, score: 500 })).result).toBe('won');
  expect((await duell({ correct: 20, score: 500 }, { correct: 20, score: 400 })).result).toBe('lost');
});

test('gleiche Aufgaben und gleiche Punkte: unentschieden', async () => {
  expect((await duell({ correct: 20, score: 500 }, { correct: 20, score: 500 })).result).toBe('tied');
});
