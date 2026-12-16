// Begrenzung falscher PIN-Versuche (Marco, 16.12.2026). Alle PINs sind 4-stellig und ließen sich
// sonst durch massenhaftes Raten finden. Regeln:
// - je Ziel (Spieler, Gruppen-Admin): nach 5 falschen Versuchen in 15 Minuten 15 Minuten gesperrt;
// - Master-PIN (Gruppen anlegen): nach 5 falschen Versuchen in einer Stunde eine Stunde gesperrt;
// - je Adresse (IP): nach 20 falschen Versuchen in 15 Minuten 15 Minuten gesperrt, für alle PINs;
// - gesperrt heißt 429 mit Retry-After, auch mit richtiger PIN; ein Erfolg setzt das Ziel zurück.
const { neueUmgebung } = require('./helfer/worker-d1');

let db, env, anfrage, jetzt;
beforeEach(async () => {
  ({ db, env, anfrage } = neueUmgebung());
  env.MASTER_ADMIN_PIN_HASH = 'master-ok';
  jetzt = Date.UTC(2026, 11, 16, 9, 0, 0);
  jest.spyOn(Date, 'now').mockImplementation(() => jetzt);
  db.prepare("INSERT INTO groups VALUES ('g1','TEST-0001','Test','admin-ok',0)").run();
  db.prepare("INSERT INTO groups VALUES ('g2','ANDR-0002','Andere','admin-ok',0)").run();
  await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Anna', pinHash: 'pin-ok' });
  await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Ben', pinHash: 'pin-ok' });
});
afterEach(() => jest.restoreAllMocks());

const minuten = (m) => { jetzt += m * 60000; };
const ip = (n = 1) => ({ 'CF-Connecting-IP': `203.0.113.${n}` });
const login = (pinHash, nickname = 'Anna', von = ip()) =>
  anfrage('POST', '/api/players/auth', { groupCode: 'TEST-0001', nickname, pinHash }, von);
const admin = (pin, code = 'TEST-0001', von = ip()) =>
  anfrage('GET', `/api/admin/group/${code}`, null, { 'X-Admin-Pin': pin, ...von });
const gruppe = (master, code, von = ip()) =>
  anfrage('POST', '/api/groups', { name: 'G', groupCode: code, adminPinHash: 'a', masterPinHash: master }, von);

describe('Spieler-Anmeldung', () => {
  test('4 falsche Versuche: der richtige geht noch', async () => {
    for (let i = 0; i < 4; i++) expect((await login('falsch')).status).toBe(401);
    expect((await login('pin-ok')).status).toBe(200);
  });

  test('nach 5 falschen Versuchen gesperrt, auch mit richtiger PIN, mit Retry-After', async () => {
    for (let i = 0; i < 5; i++) await login('falsch');
    const r = await login('pin-ok');
    expect(r.status).toBe(429);
    expect(r.body.retryAfter).toBeGreaterThan(0);
  });

  test('nach 15 Minuten geht es wieder', async () => {
    for (let i = 0; i < 5; i++) await login('falsch');
    minuten(15);
    expect((await login('pin-ok')).status).toBe(200);
  });

  test('ein Erfolg setzt den Zähler zurück', async () => {
    for (let i = 0; i < 4; i++) await login('falsch');
    expect((await login('pin-ok')).status).toBe(200);
    for (let i = 0; i < 4; i++) await login('falsch');
    expect((await login('pin-ok')).status).toBe(200);
  });

  test('alte Fehlversuche verfallen nach 15 Minuten', async () => {
    for (let i = 0; i < 4; i++) await login('falsch');
    minuten(16);
    for (let i = 0; i < 4; i++) await login('falsch');
    expect((await login('pin-ok')).status).toBe(200);
  });

  test('die Sperre gilt nur für dieses Kind', async () => {
    for (let i = 0; i < 5; i++) await login('falsch', 'Anna', ip(1));
    expect((await login('pin-ok', 'Ben', ip(2))).status).toBe(200);
  });

  test('die Sperre gilt auch von einer anderen Adresse aus', async () => {
    for (let i = 0; i < 5; i++) await login('falsch', 'Anna', ip(1));
    expect((await login('pin-ok', 'Anna', ip(2))).status).toBe(429);
  });
});

describe('Admin-PIN', () => {
  test('nach 5 falschen Versuchen ist die Gruppe 15 Minuten gesperrt', async () => {
    for (let i = 0; i < 5; i++) expect((await admin('falsch')).status).toBe(403);
    expect((await admin('admin-ok')).status).toBe(429);
    minuten(15);
    expect((await admin('admin-ok')).status).toBe(200);
  });

  test('andere Gruppen sind nicht betroffen', async () => {
    for (let i = 0; i < 5; i++) await admin('falsch', 'TEST-0001', ip(1));
    expect((await admin('admin-ok', 'ANDR-0002', ip(2))).status).toBe(200);
  });
});

describe('Master-PIN', () => {
  test('nach 5 falschen Versuchen eine Stunde gesperrt', async () => {
    for (let i = 0; i < 5; i++) expect((await gruppe('falsch', `NEUE-000${i}`)).status).toBe(403);
    expect((await gruppe('master-ok', 'NEUE-0009')).status).toBe(429);
    minuten(59);
    expect((await gruppe('master-ok', 'NEUE-0009')).status).toBe(429);
    minuten(1);
    expect((await gruppe('master-ok', 'NEUE-0009')).status).toBe(200);
  });
});

describe('je Adresse', () => {
  test('20 falsche Versuche auf verschiedene Ziele sperren die Adresse für alle PINs', async () => {
    for (let k = 0; k < 5; k++) {
      await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: `Kind${k}`, pinHash: 'pin-ok' });
    }
    for (let k = 0; k < 5; k++) for (let i = 0; i < 4; i++) await login('falsch', `Kind${k}`, ip(7));
    expect((await login('pin-ok', 'Ben', ip(7))).status).toBe(429);
    expect((await admin('admin-ok', 'TEST-0001', ip(7))).status).toBe(429);
    expect((await login('pin-ok', 'Ben', ip(8))).status).toBe(200);
  });

  test('unbekannte Namen zählen auch als Fehlversuch', async () => {
    for (let i = 0; i < 20; i++) await login('falsch', `Gibtsnicht${i}`, ip(9));
    expect((await login('pin-ok', 'Ben', ip(9))).status).toBe(429);
  });
});
