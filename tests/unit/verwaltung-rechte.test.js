// Admin-Seite, Teil 1: Rechte und Anmeldung (AS1 bis AS10).
// Spec: Admin-Seite Design, Abschnitt 4. Echter Server-Code, Datenbank im Speicher.
const { neueVerwaltung, adressen, QUELLE, MASTER, PIN1, PIN2, mit, ip } = require('./helfer/verwaltung');

const STUNDE = 3600000;
let v;
beforeEach(async () => { v = await neueVerwaltung(); });
afterEach(() => jest.restoreAllMocks());

const anmeldungMaster = async () => (await v.alsMaster()).body.anmeldung;
const anmeldungAdmin = async (code, pin) => (await v.alsAdmin(code, pin)).body.anmeldung;
const kinder = (h, code = 'EINS-0001') => v.anfrage('GET', `/api/admin/players/${code}`, null, h);
const uebersicht = h => v.anfrage('GET', '/api/super/gruppen', null, h);
const zahl = (sql, ...a) => v.db.prepare(sql).get(...a).n;
const versuche = () => zahl('SELECT COUNT(*) n FROM fehlversuche');

const umstellen = async () => expect((await v.anfrage('POST', '/api/admin/pin-umstellung', { masterPinHash: MASTER })).body.fehlen).toBe(0);
const leeren = async () => expect((await v.anfrage('POST', '/api/admin/pin-altwerte-leeren', { masterPinHash: MASTER })).status).toBe(200);

// Je Adresse eine Anfrage, die mit den richtigen Rechten gelingt. Neue Adressen im Server brauchen hier einen Eintrag.
const ANFRAGEN = {
  'GET /api/super/gruppen': () => ['/api/super/gruppen'],
  'POST /api/groups': () => ['/api/groups', { name: 'Neu', groupCode: 'NEU-0009', adminPinHash: 'x' }],
  'GET /api/admin/group/': () => ['/api/admin/group/EINS-0001'],
  'GET /api/admin/players/': () => ['/api/admin/players/EINS-0001'],
  'GET /api/admin/herausforderungen/': () => ['/api/admin/herausforderungen/EINS-0001'],
  'POST /api/admin/pin-umstellung': () => ['/api/admin/pin-umstellung', {}],
  // Leeren geht erst, wenn alle Prüfwerte umgestellt sind.
  'POST /api/admin/pin-altwerte-leeren': async () => { await umstellen(); return ['/api/admin/pin-altwerte-leeren', {}]; },
  'GET /api/admin/loeschungen': () => ['/api/admin/loeschungen'],
  'POST /api/admin/beitritt/': () => ['/api/admin/beitritt/EINS-0001', { zu: true }],
  'POST /api/admin/players/': () => [`/api/admin/players/${v.kind.Tom.id}/pin?group=EINS-0001`, { pinHash: PIN2 }],
  'DELETE /api/admin/scores/': () => ['/api/admin/scores/EINS-0001?date=2026-12-29'],
  'DELETE /api/admin/players/': () => [`/api/admin/players/${v.kind.Tom.id}?group=EINS-0001`],
  'DELETE /api/admin/group/': () => ['/api/admin/group/EINS-0001'],
};
const ADRESSEN = (() => { try { return adressen(); } catch { return []; } })();

describe('AS1: jede Adresse mit jeder Anmeldung', () => {
  test('die Liste kommt aus dem Server und ist vollständig', () => {
    expect(ADRESSEN.map(([m, p]) => `${m} ${p}`).sort()).toEqual(Object.keys(ANFRAGEN).sort());
    // Keine Adresse an der Liste vorbei. Die beiden Adressen zum Anmelden sind für alle offen.
    const genannt = [...QUELLE.matchAll(/['"`](\/api\/(?:super|admin)\/\w[\w/-]*)/g)].map(m => m[1]);
    const bekannt = [...ADRESSEN.map(a => a[1]), '/api/super/anmelden', '/api/admin/anmelden'];
    expect(genannt.filter(p => !bekannt.includes(p))).toEqual([]);
  });

  test.each(Object.keys(ANFRAGEN))('%s', async schluessel => {
    const [methode, anfang] = schluessel.split(' ');
    const wer = (ADRESSEN.find(a => a[0] === methode && a[1] === anfang) || [])[2];
    expect(['master', 'gruppe']).toContain(wer);
    const alt = await anmeldungMaster();
    v.uhr.ms += 9 * STUNDE;
    const master = await anmeldungMaster(), eins = await anmeldungAdmin(), zwei = await anmeldungAdmin('ZWEI-0002', PIN2);
    const [pfad, body] = await ANFRAGEN[schluessel](), vorher = v.bestand();
    const abgelehnt = {
      nichts: {}, 'Gruppe 2': mit(zwei), Tom: mit(v.kind.Tom.token), 'Tom als Kind': { 'X-Player-Token': v.kind.Tom.token },
      abgelaufen: mit(alt), verändert: mit(master.slice(0, -2) + (master.endsWith('AA') ? 'BB' : 'AA')), leer: mit(''),
      ...(wer === 'master' ? { 'Gruppe 1': mit(eins) } : {}),
    };
    for (const [name, kopf] of Object.entries(abgelehnt)) {
      const r = await v.anfrage(methode, pfad, body, kopf);
      expect([name, [401, 403].includes(r.status), Object.keys(r.body)]).toEqual([name, true, ['error']]);
      expect(v.bestand()).toBe(vorher);
    }
    for (const kopf of wer === 'master' ? [mit(master)] : [mit(eins), mit(master)]) {
      const u = v; v = await neueVerwaltung(); // je Erlaubnis ein frischer Bestand, weil Löschen darunter ist
      v.uhr.ms = u.uhr.ms;
      const neu = kopf['X-Verwaltung'] === master ? await anmeldungMaster() : await anmeldungAdmin();
      const [p, b] = await ANFRAGEN[schluessel]();
      expect((await v.anfrage(methode, p, b, mit(neu))).status).toBe(200);
      v = u;
    }
  });
});

test('AS2: Gruppe 1 kann Eva aus Gruppe 2 auf keinem Weg löschen, der eigene Code geht auch klein', async () => {
  const h = mit(await anmeldungAdmin()), eva = v.kind.Eva.id;
  for (const code of ['EINS-0001', 'ZWEI-0002', 'eins-0001', 'zwei-0002', '%20EINS-0001', 'ZWEI-0002&group=EINS-0001', 'EINS-0001&group=ZWEI-0002']) {
    for (const inhalt of [null, { group: 'ZWEI-0002', groupCode: 'ZWEI-0002' }]) {
      const r = await v.anfrage('DELETE', `/api/admin/players/${eva}?group=${code}`, inhalt, h);
      expect([code, [403, 404].includes(r.status)]).toEqual([code, true]);
    }
  }
  expect(zahl("SELECT COUNT(*) n FROM players WHERE nickname = 'Eva'")).toBe(1);
  expect((await kinder(h, 'eins-0001')).status).toBe(200);
});

test('AS3: Ohne gültige Anmeldung ist die Antwort immer gleich und kostet keine Abfrage', async () => {
  const echt = await anmeldungAdmin();
  for (const kopf of [mit('falsch'), mit(echt + 'x'), mit(v.kind.Tom.token)]) {
    const antworten = [];
    const sql = await v.befehle(async () => {
      for (const [m, p, b] of [
        ['GET', '/api/admin/players/EINS-0001'], ['GET', '/api/admin/players/GIBTS-NICHT'], ['GET', '/api/admin/herausforderungen/GIBTS-NICHT'],
        ['DELETE', `/api/admin/players/${v.kind.Tom.id}?group=EINS-0001`], ['DELETE', '/api/admin/players/niemand?group=EINS-0001'],
        ['DELETE', '/api/admin/scores/EINS-0001?date=kaputt'], ['GET', '/api/super/gruppen'], ['POST', '/api/groups', { kaputt: 1 }],
        ['POST', '/api/admin/pin-umstellung', {}], ['POST', '/api/admin/beitritt/GIBTS-NICHT', { zu: 1 }], ['POST', '/api/admin/players/niemand/pin?group=EINS-0001', {}],
      ]) { const r = await v.anfrage(m, p, b, kopf); antworten.push(JSON.stringify([r.status, r.body])); }
    });
    expect([...new Set(antworten)]).toHaveLength(1);
    expect(sql).toEqual([]);
  }
  // Gültig, aber für eine andere Gruppe: Ob es den Code gibt, verrät die Antwort nicht
  const [fremd, unbekannt] = [await kinder(mit(echt), 'ZWEI-0002'), await kinder(mit(echt), 'GIBTS-NICHT')];
  expect(fremd).toEqual(unbekannt);
  expect(fremd.status).toBe(403);
});

test('AS4: Nur Code und PIN zusammen melden an, jeder andere Fall sieht gleich aus und zählt', async () => {
  const gut = await v.alsAdmin('eins-0001');
  expect([gut.status, gut.body.code, gut.body.name]).toEqual([200, 'EINS-0001', 'Klasse Eins']);
  expect((await kinder(mit(gut.body.anmeldung))).status).toBe(200);
  const antworten = [];
  for (const inhalt of [
    { groupCode: 'EINS-0001', pinHash: PIN2 }, { groupCode: 'GIBTS-NICHT', pinHash: PIN1 }, {}, null, { groupCode: 'EINS-0001' }, { pinHash: PIN1 },
    { groupCode: 1, pinHash: PIN1 }, { groupCode: 'EINS-0001', pinHash: 1111 }, { groupCode: ['EINS-0001'], pinHash: [PIN1] },
  ]) {
    v.db.exec('DELETE FROM fehlversuche');
    const r = await v.anfrage('POST', '/api/admin/anmelden', inhalt);
    antworten.push(JSON.stringify([r.status, r.body]));
    expect(versuche()).toBe(3); // Ziel je Adresse, Ziel insgesamt, Adresse
  }
  expect([...new Set(antworten)]).toHaveLength(1);
  expect(JSON.parse(antworten[0])[0]).toBe(403);
});

test('AS4: Überlange Codes füllen die Tabelle der Versuche nicht', async () => {
  for (const code of ['A'.repeat(65), 'A'.repeat(200000)]) {
    v.db.exec('DELETE FROM fehlversuche');
    const r = await v.alsAdmin(code);
    expect([r.status, r.body]).toEqual([403, (await v.alsAdmin('GIBTS-NICHT')).body]);
    await kinder({ 'X-Admin-Pin': 'falsch' });
    expect(v.db.prepare('SELECT MAX(LENGTH(schluessel)) n FROM fehlversuche').get().n).toBeLessThan(200);
  }
});

test('AS7: Die Unterschrift eines Abdrucks taugt nicht als Unterschrift einer Anmeldung', async () => {
  const inhalt = Buffer.from(JSON.stringify({ art: 'master', bis: Date.now() + 1000, abdruck: 'x' })).toString('base64url');
  const zweck = (z, t) => require('crypto').createHmac('sha256', v.env.TOKEN_SECRET).update(`verwaltung|${z}|${t}`).digest('base64url');
  const abdruck = zweck('abdruck', MASTER).slice(0, 22);
  const gut = Buffer.from(JSON.stringify({ art: 'master', bis: Date.now() + 1000, abdruck })).toString('base64url');
  expect((await uebersicht(mit(`${gut}.${zweck('anmeldung', gut)}`))).status).toBe(200); // Gegenprobe
  for (const a of [`${gut}.${zweck('abdruck', gut)}`, `${inhalt}.${zweck('anmeldung', inhalt)}`]) expect((await uebersicht(mit(a))).status).toBe(401);
});

test('AS4: Fünf falsche Admin-PINs sperren diese Gruppe, auch über die alte Kopfzeile', async () => {
  for (let i = 0; i < 3; i++) await v.alsAdmin('EINS-0001', 'falsch');
  for (let i = 0; i < 2; i++) await kinder({ 'X-Admin-Pin': 'falsch' });
  const r = await v.alsAdmin();
  expect([r.status, r.body.retryAfter]).toEqual([429, 900]);
  expect((await v.alsAdmin('ZWEI-0002', PIN2)).status).toBe(200);
});

describe('AS5: fünf falsche Master-Passwörter sperren eine Stunde', () => {
  const anlegen = (hash, von) => v.anfrage('POST', '/api/groups', { name: 'N', groupCode: 'NEU-0009', adminPinHash: 'x', masterPinHash: hash }, von);
  test.each([['von einer Adresse', () => ip(1)], ['von fünf Adressen', i => ip(i + 1)]])('%s, über beide Wege gemischt', async (name, von) => {
    const laufend = mit(await anmeldungMaster());
    for (let i = 0; i < 5; i++) expect((await (i % 2 ? anlegen('falsch', von(i)) : v.alsMaster('falsch', von(i)))).status).toBe(403);
    const r = await v.alsMaster(MASTER, ip(9));
    expect([r.status, r.body.retryAfter]).toEqual([429, 3600]);
    expect((await anlegen(MASTER, ip(9))).status).toBe(429);
    expect((await v.alsAdmin()).status).toBe(200);
    expect((await uebersicht(laufend)).status).toBe(200);
    expect((await kinder(laufend)).status).toBe(200);
    v.uhr.ms += 59 * 60000;
    expect((await v.alsMaster(MASTER, ip(9))).status).toBe(429);
    v.uhr.ms += 60000;
    expect((await v.alsMaster(MASTER, ip(9))).status).toBe(200);
  });
});

test('AS6: Abfragen zählen nie als Versuch, auch nicht mit ungültiger Anmeldung', async () => {
  const gut = await anmeldungAdmin(), master = await anmeldungMaster();
  v.db.exec('DELETE FROM fehlversuche');
  for (const n of [10, 50]) for (const h of [mit(gut), mit(master)]) {
    const r = await Promise.all(Array.from({ length: n }, () => kinder(h)));
    expect(r.filter(x => x.status !== 200)).toEqual([]);
  }
  for (let i = 0; i < 10; i++) expect((await kinder(mit('falsch'))).status).toBe(401);
  v.uhr.ms += 9 * STUNDE;
  for (let i = 0; i < 10; i++) expect((await kinder(mit(gut))).status).toBe(401);
  expect(versuche()).toBe(0);
  expect((await v.alsAdmin()).status).toBe(200);
});

describe('AS7: Eine Anmeldung gilt 8 Stunden und lässt sich nicht verändern', () => {
  test('nach 7 Stunden 59 Minuten gültig, nach 8 Stunden nicht mehr', async () => {
    const paare = [[kinder, mit(await anmeldungAdmin())], [uebersicht, mit(await anmeldungMaster())]];
    v.uhr.ms += 8 * STUNDE - 60000;
    for (const [f, h] of paare) expect((await f(h)).status).toBe(200);
    v.uhr.ms += 60000;
    for (const [f, h] of paare) expect((await f(h)).status).toBe(401);
  });

  test('jeder Teil einzeln verändert, gekürzt, verlängert, leer', async () => {
    const eins = await anmeldungAdmin(), master = await anmeldungMaster();
    const teile = eins.split('.');
    expect(teile).toHaveLength(2);
    const lies = t => JSON.parse(Buffer.from(t.split('.')[0], 'base64url').toString());
    const neu = aenderung => `${Buffer.from(JSON.stringify({ ...lies(eins), ...aenderung })).toString('base64url')}.${teile[1]}`;
    expect(neu({})).toBe(eins); // die Gegenprobe baut die Anmeldung richtig nach
    const falsch = [
      ...Object.entries(lies(eins)).map(([k, w]) => neu({ [k]: typeof w === 'number' ? w + 1 : `${w}x` })),
      neu(lies(master)), neu({ art: 'master' }), neu({ gruppe: 'g-zwei' }), `${master.split('.')[0]}.${teile[1]}`,
      ...[...Array(eins.length).keys()].filter(i => i % 7 === 0).map(i => eins.slice(0, i) + (eins[i] === 'A' ? 'B' : 'A') + eins.slice(i + 1)),
      eins.slice(0, -1), eins.slice(1), `${eins}A`, `${eins}.${teile[1]}`, teile[0], `${teile[0]}.`, `.${teile[1]}`, '.', '',
    ];
    for (const a of falsch) {
      expect([a, (await kinder(mit(a))).status]).toEqual([a, 401]);
      expect([a, (await uebersicht(mit(a))).status]).toEqual([a, 401]);
    }
    expect((await kinder(mit(eins))).status).toBe(200);
  });
});

describe('AS8: Nach einem Wechsel ist die alte Anmeldung sofort ungültig', () => {
  test('neue Admin-PIN nur in Gruppe 1', async () => {
    const eins = mit(await anmeldungAdmin()), zwei = mit(await anmeldungAdmin('ZWEI-0002', PIN2)), master = mit(await anmeldungMaster());
    v.db.prepare("UPDATE groups SET admin_pin_hash = 'neu' WHERE id = 'g-eins'").run();
    expect((await kinder(eins)).status).toBe(401);
    expect((await kinder(zwei, 'ZWEI-0002')).status).toBe(200);
    expect((await kinder(master)).status).toBe(200);
  });

  test.each([['umgestellt', false], ['umgestellt und alte Werte geleert', true]])('Prüfwerte %s: neue Admin-PIN nur in Gruppe 1', async (name, geleert) => {
    const vorher = mit(await anmeldungAdmin());
    await umstellen();
    if (geleert) await leeren();
    expect((await kinder(vorher)).status).toBe(401); // einmal neu anmelden genügt
    const eins = mit(await anmeldungAdmin()), zwei = mit(await anmeldungAdmin('ZWEI-0002', PIN2)), master = mit(await anmeldungMaster());
    expect((await kinder(eins)).status).toBe(200);
    const fremd = v.db.prepare("SELECT pin_wert FROM groups WHERE id = 'g-drei'").get().pin_wert;
    v.db.prepare("UPDATE groups SET pin_wert = ? WHERE id = 'g-eins'").run(fremd);
    expect([(await kinder(eins)).status, (await kinder(zwei, 'ZWEI-0002')).status, (await kinder(master)).status]).toEqual([401, 200, 200]);
  });

  test('neues Master-Passwort', async () => {
    const eins = mit(await anmeldungAdmin()), master = mit(await anmeldungMaster());
    v.env.MASTER_ADMIN_PIN_HASH = 'bb'.repeat(32);
    expect([(await uebersicht(master)).status, (await kinder(master)).status, (await kinder(eins)).status]).toEqual([401, 401, 200]);
  });

  test('Gruppe gelöscht und mit demselben Code und derselben PIN neu angelegt', async () => {
    const eins = mit(await anmeldungAdmin()), master = mit(await anmeldungMaster());
    expect((await v.anfrage('DELETE', '/api/admin/group/EINS-0001', null, eins)).status).toBe(200);
    expect((await kinder(eins)).status).toBe(403);
    // Den Code würfelt der Server, derselbe entsteht so nie wieder. Trotzdem hängt die Anmeldung an der Kennung.
    v.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g-neu', 'EINS-0001', 'Neu', ?, 0)").run(PIN1);
    expect((await kinder(master)).status).toBe(200);
    expect((await kinder(eins)).status).toBe(403);
  });
});

test('AS9: Kinder und Verwaltung haben getrennte Anmeldungen', async () => {
  const verwaltung = [await anmeldungMaster(), await anmeldungAdmin()];
  for (const name of ['admin', 'master']) {
    const r = await v.anfrage('POST', '/api/players/join', { groupCode: 'EINS-0001', nickname: name, pinHash: 'p' });
    expect(r.status).toBe(200);
    for (const kopf of [mit(r.body.token), { 'X-Admin-Pin': r.body.token }]) {
      expect([401, 403]).toContain((await kinder(kopf)).status);
      expect([401, 403]).toContain((await uebersicht(kopf)).status);
    }
  }
  const vorher = v.bestand();
  for (const a of verwaltung) for (const [m, p, b] of [
    ['POST', '/api/scores', { challengeId: 'x', score: 1, correctCount: 1 }], ['POST', '/api/blitz-runden', { bereich: 'plus', datum: '2026-12-29', score: 1, correctCount: 1 }],
    ['POST', '/api/progress', { reiheStats: {} }], ['POST', '/api/sessions', { gameMode: 'blitz', durationS: 1 }], ['GET', '/api/players'],
    ['POST', '/api/challenges', { challengedNickname: 'Mia', seed: 1, score: 1, correctCount: 1 }], ['GET', '/api/challenges/pending'],
    ['GET', '/api/challenges/outgoing'], ['GET', '/api/challenges/stand'], ['POST', '/api/challenges/gesehen', { ids: ['x'] }],
    ['POST', '/api/challenges/x/respond', { score: 1, correctCount: 1 }], ['POST', '/api/challenges/x/ablehnen', {}],
  ]) for (const kopf of [{ 'X-Player-Token': a }, mit(a)]) {
    expect([p, (await v.anfrage(m, p, b, kopf)).status]).toEqual([p, 401]);
  }
  expect(v.bestand()).toBe(vorher);
});

describe('AS10: Kopfzeile, fehlender Geheimwert, nichts Geheimes in Antworten', () => {
  test('die Voranfrage erlaubt die neue Kopfzeile', async () => {
    const r = await v.worker.fetch(new Request('https://api.test/api/super/gruppen', { method: 'OPTIONS' }), v.env);
    expect(r.headers.get('Access-Control-Allow-Headers').split(', ')).toEqual(expect.arrayContaining(['X-Verwaltung', 'X-Admin-Pin', 'X-Player-Token']));
  });

  test.each([[undefined], ['']])('ohne Geheimwert (%p) gibt es keine Master-Anmeldung', async wert => {
    const alt = mit(await anmeldungMaster());
    v.env.MASTER_ADMIN_PIN_HASH = wert;
    for (const hash of ['', undefined, null, 'undefined', MASTER]) {
      v.db.exec('DELETE FROM fehlversuche');
      expect((await v.anfrage('POST', '/api/super/anmelden', { masterPinHash: hash })).status).toBe(403);
    }
    expect((await uebersicht(alt)).status).toBe(401);
  });

  test.each([[undefined], ['']])('ohne TOKEN_SECRET (%p) meldet der Server einen Fehler, statt mit leerem Schlüssel zu unterschreiben', async wert => {
    const alt = mit(await anmeldungMaster()), vorher = v.bestand();
    v.env.TOKEN_SECRET = wert;
    for (const r of [await v.alsMaster(), await v.alsAdmin(), await v.alsMaster('cc'.repeat(32)), await uebersicht(alt), await kinder(alt)]) expect([r.status, r.body.anmeldung]).toEqual([500, undefined]);
    expect(v.bestand()).toBe(vorher);
  });

  test('mit falschem PIN_SECRET scheitert auch alles mit einer Anmeldung von vorher und ändert nichts (G-17b)', async () => {
    await umstellen();
    const master = mit(await anmeldungMaster()), admin = mit((await v.alsAdmin()).body.anmeldung);
    v.db.exec('DELETE FROM fehlversuche');
    v.env.PIN_SECRET = 'ein anderes';
    const vorher = v.bestand();
    for (const r of [await v.alsMaster(), await v.alsMaster('cc'.repeat(32)), await uebersicht(master), await kinder(master), await kinder(admin),
      await v.anfrage('POST', '/api/admin/beitritt/EINS-0001', { zu: true }, master), await v.anfrage('DELETE', '/api/admin/group/EINS-0001', null, admin)]) expect(r.status).toBe(500);
    expect([v.bestand(), versuche()]).toEqual([vorher, 0]);
  });

  test('mit falschem PIN_SECRET zählt die Admin-Anmeldung nichts und lässt niemanden hinein', async () => {
    await umstellen();
    v.db.exec('DELETE FROM fehlversuche');
    v.env.PIN_SECRET = 'ein anderes';
    expect((await v.alsAdmin()).status).toBe(500);
    expect(versuche()).toBe(0);
  });

  test('weder Antworten noch Protokoll enthalten PIN, Passwort oder deren Prüfwerte', async () => {
    const protokoll = [];
    for (const art of ['log', 'info', 'warn', 'error', 'debug']) jest.spyOn(console, art).mockImplementation((...a) => protokoll.push(...a));
    const antworten = [await v.alsMaster(), await v.alsAdmin(), await v.alsMaster('cc'.repeat(32)), await v.alsAdmin('EINS-0001', 'cc'.repeat(32))];
    const h = mit(antworten[0].body.anmeldung);
    for (const [schluessel, a] of Object.entries(ANFRAGEN)) { const [p, b] = await a(); antworten.push(await v.anfrage(schluessel.split(' ')[0], p, b, h)); }
    const lesbar = antworten.filter(a => a.body.anmeldung).map(a => Buffer.from(a.body.anmeldung.split('.')[0], 'base64url').toString());
    const alles = JSON.stringify([antworten, protokoll, lesbar]);
    for (const geheim of [MASTER, PIN1, 'cc'.repeat(32), 'kind-pin', 'nur-test']) expect(alles).not.toContain(geheim);
  });
});

describe('Gruppen schützen mit der Anmeldung der Verwaltung', () => {
  test('Rangliste in Phase B: eigene Gruppe und Master, sonst niemand', async () => {
    v.env.PHASE_B_AB = '2026-12-01T06:00:00Z';
    const liste = (h, code = 'EINS-0001') => v.anfrage('GET', `/api/leaderboard/${code}?zeitraum=woche`, null, h);
    const eins = mit(await anmeldungAdmin());
    expect([(await liste({})).status, (await liste(eins)).status, (await liste(eins, 'ZWEI-0002')).status, (await liste(mit(await anmeldungMaster()))).status, (await liste(mit('falsch'))).status])
      .toEqual([401, 200, 403, 200, 401]);
  });

  test('Eine neue PIN gibt es nur unter /pin und nur für ein Kind der Gruppe', async () => {
    const eins = mit(await anmeldungAdmin()), vorher = v.bestand();
    for (const pfad of [v.kind.Tom.id, `${v.kind.Tom.id}/pin/x`, `${v.kind.Tom.id}/`, `${v.kind.Eva.id}/pin`, '/pin']) {
      expect([pfad, (await v.anfrage('POST', `/api/admin/players/${pfad}?group=EINS-0001`, { pinHash: PIN2 }, eins)).status]).toEqual([pfad, 404]);
    }
    expect(v.bestand()).toBe(vorher);
  });
});
