// Begrenzung falscher PIN-Versuche (Marco, 16.12.2026). Alle PINs sind 4-stellig und ließen sich
// sonst durch massenhaftes Raten finden. Regeln:
// - je Ziel und Adresse (Spieler, Gruppen-Admin): 5 falsche Versuche in 15 Minuten sperren 15 Minuten;
//   Master-PIN: 5 in einer Stunde sperren eine Stunde. Fremde Adressen sperren das Kind so nicht aus.
// - je Ziel über alle Adressen: 30 falsche Versuche in einer Stunde sperren eine Stunde (Schutz
//   gegen Raten von vielen Adressen);
// - je Adresse (IP): 20 falsche Versuche in 15 Minuten sperren 15 Minuten, für alle PINs;
// - jeder Versuch wird vor dem PIN-Vergleich gezählt, damit gleichzeitige Anfragen die Grenze
//   nicht umgehen; gesperrt heißt 429 mit Retry-After; ein Erfolg setzt die Zähler zurück.
const { neueUmgebung } = require('./helfer/worker-d1');

let db, env, anfrage, jetzt;
beforeEach(async () => {
  ({ db, env, anfrage } = neueUmgebung());
  env.MASTER_ADMIN_PIN_HASH = 'master-ok';
  jetzt = Date.UTC(2026, 11, 16, 9, 0, 0);
  jest.spyOn(Date, 'now').mockImplementation(() => jetzt);
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','admin-ok',0)").run();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g2','ANDR-0002','Andere','admin-ok',0)").run();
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
    expect(r.body.retryAfter).toBe(900); // volle 15 Minuten, die Uhr steht still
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

  test('Fehlversuche von einer fremden Adresse sperren das Kind zu Hause nicht aus', async () => {
    for (let i = 0; i < 5; i++) await login('falsch', 'Anna', ip(1));
    expect((await login('pin-ok', 'Anna', ip(1))).status).toBe(429);
    expect((await login('pin-ok', 'Anna', ip(2))).status).toBe(200);
  });

  test('30 Fehlversuche von vielen Adressen sperren das Kind eine Stunde', async () => {
    for (let a = 0; a < 10; a++) for (let i = 0; i < 3; i++) await login('falsch', 'Anna', ip(100 + a));
    expect((await login('pin-ok', 'Anna', ip(2))).status).toBe(429);
    minuten(60);
    expect((await login('pin-ok', 'Anna', ip(2))).status).toBe(200);
  });

  test('gleichzeitige Anfragen kommen nicht über die Grenze', async () => {
    const r = await Promise.all(Array.from({ length: 20 }, () => login('falsch')));
    expect(r.filter((x) => x.status === 401).length).toBe(5);
    expect(r.filter((x) => x.status === 429).length).toBe(15);
  });
});

describe('Admin-PIN', () => {
  test('nach 5 falschen Versuchen ist die Gruppe 15 Minuten gesperrt', async () => {
    for (let i = 0; i < 5; i++) expect((await admin('falsch')).status).toBe(403);
    expect((await admin('admin-ok')).status).toBe(429);
    minuten(15);
    expect((await admin('admin-ok')).status).toBe(200);
  });

  test('fremde Adresse sperrt den Admin zu Hause nicht aus', async () => {
    for (let i = 0; i < 5; i++) await admin('falsch', 'TEST-0001', ip(1));
    expect((await admin('admin-ok', 'TEST-0001', ip(2))).status).toBe(200);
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

  test('Master-PIN bleibt streng: 5 Fehlversuche von verschiedenen Adressen sperren eine Stunde', async () => {
    for (let i = 0; i < 5; i++) await gruppe('falsch', `NEUE-001${i}`, ip(40 + i));
    expect((await gruppe('master-ok', 'NEUE-0019', ip(2))).status).toBe(429);
  });
});

describe('Schlüssel lassen sich nicht über den Namen fälschen', () => {
  test('ein Name mit | und Adresse treibt nicht den Zähler eines anderen Kindes', async () => {
    // Ohne saubere Schlüssel landete spieler:…:Anna|ip:203.0.113.1 im Zähler „Anna an Adresse 1“.
    for (let i = 0; i < 5; i++) await login('falsch', 'Anna|ip:203.0.113.1', ip(66));
    expect((await login('pin-ok', 'Anna', ip(1))).status).toBe(200);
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

// Befund 5 der Hilfeseite (Marco, 16.12.2026): Zähler mit Internet-Adressen nicht ewig aufheben.
// Eine Zeile, deren längstes Fenster (1 Stunde) abgelaufen und die nicht gesperrt ist, wirkt
// nicht mehr und wird beim nächsten Versuch gelöscht.
// Bei IPv6 hat ein Anschluss meist ein ganzes /64-Netz. Mit immer neuen Adressen daraus käme man sonst um jede Sperre herum.
describe('IPv6: Das Netz zählt, nicht die einzelne Adresse', () => {
  const v6 = (n, netz = 2) => ({ 'CF-Connecting-IP': `2001:db8:1:${netz}::${n}` });
  test('Kind: Fehlversuche aus einem Netz sperren dieses Netz, ein anderes nicht', async () => {
    for (let i = 1; i <= 6; i++) expect((await login('falsch', 'Anna', v6(i))).status).toBe(i <= 5 ? 401 : 429);
    expect((await login('pin-ok', 'Anna', v6(9))).status).toBe(429);
    expect((await login('pin-ok', 'Anna', v6(9, 3))).status).toBe(200);
  });
  test('Gruppen-Admin: ebenso', async () => {
    for (let i = 1; i <= 5; i++) await admin('falsch', 'TEST-0001', v6(i));
    expect((await admin('admin-ok', 'TEST-0001', v6(9))).status).toBe(429);
    expect((await admin('admin-ok', 'TEST-0001', v6(9, 3))).status).toBe(200);
  });
  test('Codes raten über die Anmeldung: nach 20 Versuchen ist das Netz gesperrt', async () => {
    const rate = (n, netz) => anfrage('POST', '/api/players/auth', { groupCode: `RATE-${n}`, nickname: 'x', pinHash: 'x' }, v6(n, netz));
    for (let i = 1; i <= 20; i++) expect((await rate(i)).status).toBe(404);
    expect((await rate(21)).status).toBe(429);
    expect((await rate(22, 3)).status).toBe(404);
  });
});

describe('Was von außen kommt, landet nur gekürzt in der Tabelle', () => {
  test('sehr langer Code und Name', async () => {
    const r = await anfrage('POST', '/api/players/auth', { groupCode: 'C'.repeat(5000), nickname: 'n'.repeat(5000), pinHash: 'x' }, ip());
    expect(r.status).toBe(404);
    const zeilen = db.prepare('SELECT schluessel FROM fehlversuche').all().map(z => z.schluessel);
    expect(zeilen.length).toBe(3);
    for (const k of zeilen) expect(k.length).toBeLessThan(250);
  });
  test.each([['Code', { groupCode: 5 }], ['Code als Liste', { groupCode: ['TEST-0001'] }], ['PIN', { pinHash: 5 }], ['PIN als Objekt', { pinHash: {} }]])('%s ist kein Text: 400, ohne zu zählen', async (_, falsch) => {
    for (const pfad of ['auth', 'join']) {
      expect((await anfrage('POST', `/api/players/${pfad}`, { groupCode: 'TEST-0001', nickname: 'Neu', pinHash: 'x', ...falsch }, ip())).status).toBe(400);
    }
    expect(db.prepare('SELECT COUNT(*) AS n FROM fehlversuche').get().n).toBe(0);
  });
});

test('Ein unerwarteter Fehler verrät nichts über die Datenbank, das Protokoll nennt ihn', async () => {
  const protokoll = jest.spyOn(console, 'error').mockImplementation(() => {});
  db.exec('ALTER TABLE fehlversuche RENAME TO weg');
  const r = await login('pin-ok');
  expect([r.status, r.body]).toEqual([500, { error: 'Internal error' }]);
  expect(protokoll.mock.calls.join(' ')).toMatch(/fehlversuche/);
});

describe('Aufräumen alter Zähler', () => {
  const adressen = () => db.prepare('SELECT schluessel FROM fehlversuche').all()
    .map(z => z.schluessel).filter(k => k.includes('203.0.113.1'));

  test('nach mehr als einer Stunde sind die Zeilen mit der alten Adresse weg', async () => {
    await login('falsch');
    await login('pin-ok');
    expect(adressen().length).toBeGreaterThan(0);
    minuten(61);
    await login('falsch', 'Ben', ip(2));
    expect(adressen()).toEqual([]);
  });

  test('innerhalb der Stunde bleiben sie, die Zählung stimmt weiter', async () => {
    for (let i = 0; i < 4; i++) await login('falsch');
    minuten(10);
    await login('falsch', 'Ben', ip(2));
    expect(adressen().length).toBeGreaterThan(0);
    expect((await login('falsch')).status).toBe(401); // der fünfte: noch 401, danach gesperrt
    expect((await login('pin-ok')).status).toBe(429);
  });

  test('eine laufende Sperre wird nicht weggeräumt, auch wenn ihr Zählbeginn älter als das längste Fenster ist', async () => {
    for (let i = 0; i < 5; i++) await gruppe('falsch', 'NEU-0001');
    // Heute endet jede Sperre spätestens eine Stunde nach ihrem Beginn. Damit das Aufräumen eine laufende
    // Sperre trotzdem nie löscht, auch bei längeren Sperren, liegt der Zählbeginn hier zwei Stunden zurück.
    const gesperrt = db.prepare('UPDATE fehlversuche SET seit = seit - 7200 WHERE gesperrt_bis > 0').run();
    expect(gesperrt.changes).toBe(2); // gesperrt sind der Zähler der Master-PIN und der der Adresse
    minuten(59);
    await login('falsch', 'Ben', ip(2)); // löst das Aufräumen aus
    expect((await gruppe('master-ok', 'NEU-0002')).status).toBe(429);
  });
});
