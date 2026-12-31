// Admin löscht eine ganze Gruppe oder einen Spieler (admin.html, „Gruppe löschen“ und „entfernen“).
// Fund 14.12.2026: DELETE /api/admin/group/:code rief handleDeleteGroup auf, die es nicht gab (500).
// Der Worker läuft gegen SQLite mit Fremdschlüsseln, wie D1 sie prüft.
const { neueUmgebung } = require('./helfer/worker-d1');

let u, token;
const ADMIN = { 'X-Admin-Pin': 'pin-hash' };
const zahl = (sql, ...a) => u.db.prepare(sql).get(...a).n;

beforeEach(async () => {
  u = neueUmgebung();
  u.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','pin-hash',0)").run();
  u.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g2','ANDR-0002','Andere','pin-hash',0)").run();
  token = {};
  for (const [name, code] of [['Anna', 'TEST-0001'], ['Ben', 'TEST-0001'], ['Dora', 'ANDR-0002']]) {
    token[name] = (await u.anfrage('POST', '/api/players/join', { groupCode: code, nickname: name, pinHash: 'x' })).body.token;
  }
  const spiel = (name) => ({ 'X-Player-Token': token[name] });
  for (const name of ['Anna', 'Ben', 'Dora']) {
    await u.anfrage('POST', '/api/blitz-runden', { bereich: 'plus', datum: '2026-12-08', correctCount: 5, score: 50 }, spiel(name));
    await u.anfrage('POST', '/api/sessions', { gameMode: 'blitz', durationS: 60, playedAt: 1 }, spiel(name));
    await u.anfrage('POST', '/api/progress', { reiheStats: { 2: 1 } }, spiel(name));
  }
  // Tages-Challenge mit Ergebnis (ältere App-Versionen) und eine Herausforderung Anna → Ben
  const t = await u.anfrage('GET', '/api/challenge/today?group=TEST-0001');
  expect(t.status).toBe(200);
  expect((await u.anfrage('POST', '/api/scores', { challengeId: t.body.challengeId, score: 100, correctCount: 10 }, spiel('Anna'))).status).toBe(200);
  const h = await u.anfrage('POST', '/api/challenges', { challengedNickname: 'Ben', seed: 1, seedDate: '2026-12-08', score: 80, correctCount: 8 }, spiel('Anna'));
  expect(h.status).toBe(200);
});

describe('Gruppe löschen', () => {
  test('löscht die Gruppe mit allen Spielern und Daten', async () => {
    const r = await u.anfrage('DELETE', '/api/admin/group/TEST-0001', null, ADMIN);
    expect(r.status).toBe(200);
    expect(zahl("SELECT COUNT(*) n FROM groups WHERE code='TEST-0001'")).toBe(0);
    expect(zahl("SELECT COUNT(*) n FROM players WHERE group_id='g1'")).toBe(0);
    expect(zahl("SELECT COUNT(*) n FROM blitz_runden WHERE group_id='g1'")).toBe(0);
    expect(zahl("SELECT COUNT(*) n FROM challenges WHERE group_id='g1'")).toBe(0);
    expect(zahl("SELECT COUNT(*) n FROM direct_challenges WHERE group_id='g1'")).toBe(0);
    expect(zahl('SELECT COUNT(*) n FROM scores')).toBe(0);
    // Doras Daten (andere Gruppe) bleiben
    expect(zahl('SELECT COUNT(*) n FROM session_events')).toBe(1);
    expect(zahl('SELECT COUNT(*) n FROM progress_snapshots')).toBe(1);
    expect(zahl("SELECT COUNT(*) n FROM blitz_runden WHERE group_id='g2'")).toBe(1);
  });

  test('Kleinschreibung im Code geht auch', async () => {
    expect((await u.anfrage('DELETE', '/api/admin/group/test-0001', null, ADMIN)).status).toBe(200);
  });

  test('falscher Admin-PIN: 403, nichts gelöscht', async () => {
    const r = await u.anfrage('DELETE', '/api/admin/group/TEST-0001', null, { 'X-Admin-Pin': 'falsch' });
    expect(r.status).toBe(403);
    expect(zahl("SELECT COUNT(*) n FROM players WHERE group_id='g1'")).toBe(2);
  });

  test('ohne Admin-PIN: 401; unbekannte Gruppe: 404', async () => {
    expect((await u.anfrage('DELETE', '/api/admin/group/TEST-0001')).status).toBe(401);
    expect((await u.anfrage('DELETE', '/api/admin/group/GIBT-ES-NICHT', null, ADMIN)).status).toBe(404);
  });
});

describe('Spieler entfernen', () => {
  test('Spieler mit Herausforderung lässt sich entfernen, die Herausforderung verschwindet mit', async () => {
    const annaId = u.db.prepare("SELECT id FROM players WHERE nickname='Anna'").get().id;
    const r = await u.anfrage('DELETE', `/api/admin/players/${annaId}?group=TEST-0001`, null, ADMIN);
    expect(r.status).toBe(200);
    expect(zahl('SELECT COUNT(*) n FROM players WHERE id = ?', annaId)).toBe(0);
    expect(zahl('SELECT COUNT(*) n FROM direct_challenges')).toBe(0);
    expect(zahl("SELECT COUNT(*) n FROM players WHERE nickname='Ben'")).toBe(1);
  });
});
