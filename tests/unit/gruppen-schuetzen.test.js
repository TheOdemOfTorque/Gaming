// Gruppen schützen, Teil 1, Server: Rangliste nur mit Anmeldung, 90 Tage, PIN-Prüfwerte, „Neue PIN“, Gruppen-Codes.
// Spec „Gruppen schützen Design“, Testfälle GU1 bis GU30. Der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { neueUmgebung, ladeWorker, STAND_2_17 } = require('./helfer/worker-d1');

const TAG = 86400000, MIN = 60000, START = Date.UTC(2027, 1, 1, 6); // 1.2.2027, 6 Uhr UTC
const B = '2027-02-01T06:00:00Z';
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');
const ABGELAUFEN = 'anmeldung_abgelaufen';

let db, env, worker, jetzt, token, antworten, kinder;
async function ruf(methode, pfad, { wer, body, ip = '203.0.113.1', admin, mit = worker } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
  if (wer) headers['X-Player-Token'] = token[wer] || wer;
  if (admin) headers['X-Admin-Pin'] = h(admin);
  const res = await mit.fetch(new Request('https://api.test' + pfad, { method: methode, headers, body: body && JSON.stringify(body) }), env);
  const text = await res.text();
  if (mit === worker) antworten.push(text + JSON.stringify([...res.headers]));
  return { status: res.status, body: JSON.parse(text), neu: res.headers.get('X-Neue-Anmeldung'), headers: res.headers };
}
const beitreten = (name, pin = '1111', code = 'EINS-0001', o = {}) =>
  ruf('POST', '/api/players/join', { ...o, body: { groupCode: code, nickname: name, pinHash: h(pin), zustimmung: 'eltern-1' } });
const anmelden = (name, pin = '1111', code = 'EINS-0001', o = {}) =>
  ruf('POST', '/api/players/auth', { ...o, body: { groupCode: code, nickname: name, pinHash: h(pin) } });
const adminRuf = (pin = '9001', code = 'EINS-0001', o = {}) => ruf('GET', `/api/admin/group/${code}`, { ...o, admin: pin });
const liste = (o = {}, code = 'EINS-0001', frage = '?zeitraum=woche') => ruf('GET', `/api/leaderboard/${code}${frage}`, o);
const runde = (o = {}) => ruf('POST', '/api/blitz-runden', { ...o, body: { bereich: 'plus', datum: '2027-02-01', score: 100, correctCount: 10 } });
const stand = (o = {}) => ruf('GET', '/api/challenges/stand', o);
const neuePin = (wer, pin, o = {}) => ruf('POST', `/api/admin/players/${kinder[wer] || wer}/pin?group=${o.code || 'EINS-0001'}`,
  { admin: '9001', ...o, body: { pinHash: o.roh !== undefined ? o.roh : h(pin) } });
const umstellen = (o = {}) => ruf('POST', '/api/admin/pin-umstellung', { ...o, body: { masterPinHash: o.master === undefined ? h('master') : o.master } });
const leeren = (o = {}) => ruf('POST', '/api/admin/pin-altwerte-leeren', { ...o, body: { masterPinHash: o.master === undefined ? h('master') : o.master } });
const beitritt = (zu, o = {}) => ruf('POST', '/api/admin/beitritt/EINS-0001', { admin: '9001', ...o, body: { zu } });
const alles = () => JSON.stringify(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
  .map(({ name }) => [name, db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all()]));
const kind = wer => db.prepare('SELECT * FROM players WHERE id = ?').get(kinder[wer]);
// Die technische Gruppe hat keine PIN und wird nie umgestellt.
const offen = () => db.prepare("SELECT (SELECT COUNT(*) FROM players WHERE pin_wert IS NULL) + (SELECT COUNT(*) FROM groups WHERE pin_wert IS NULL AND id != 'reservierte-gruppe') AS n").get().n;
const alleUmstellen = async () => { let r; do { r = await umstellen(); expect(r.status).toBe(200); } while (r.body.fehlen); return r; };
const unterschreibe = (id, zeit, geheimnis = 'nur-test') => {
  const m = `${id}:${zeit}`;
  return `${m}:${crypto.createHmac('sha256', geheimnis).update(m).digest('base64')}`;
};
// Lässt vor dem ersten Datenbankbefehl, auf den das Muster passt, etwas anderes laufen
function vorBefehl(muster, tu) {
  const echt = env.DB;
  let fertig = false;
  const einmal = async sql => { if (!fertig && muster.test(sql)) { fertig = true; await tu(); } };
  const huelle = (st, sql) => new Proxy(st, { get: (z, k) => {
    if (k === '_sql') return sql;
    if (k === 'bind') return (...a) => { z.bind(...a); return huelle(z, sql); };
    if (['run', 'all', 'first'].includes(k)) return async () => { await einmal(sql); return z[k](); };
    return z[k];
  } });
  env.DB = {
    prepare: sql => huelle(echt.prepare(sql), sql),
    batch: async l => { for (const s of l) await einmal(s._sql || ''); return echt.batch(l); },
  };
  return () => { env.DB = echt; expect(fertig).toBe(true); };
}

async function richteEin(ordner) {
  ({ db, env, worker } = neueUmgebung(ordner));
  env.MASTER_ADMIN_PIN_HASH = h('master');
  for (const [id, code, pin] of [['g1', 'EINS-0001', '9001'], ['g2', 'ZWEI-0002', '9002']]) {
    db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES (?, ?, ?, ?, 0)').run(id, code, 'Gruppe ' + id, h(pin));
  }
  token = {}; kinder = {}; antworten = [];
  for (const [name, code, pin] of [['Tom', 'EINS-0001', '1111'], ['Mia', 'EINS-0001', '1111'], ['Ben', 'EINS-0001', '3333'], ['Eva', 'ZWEI-0002', '4444']]) {
    const r = await beitreten(name, pin, code);
    token[name] = r.body.token; kinder[name] = r.body.id;
  }
}
const phaseB = (ab = B) => { env.PHASE_B_AB = ab; };
beforeEach(async () => {
  jetzt = START;
  jest.spyOn(Date, 'now').mockImplementation(() => jetzt);
  await richteEin();
});
afterEach(() => jest.restoreAllMocks());

describe('Rangliste', () => {
  test('GU1: in Phase B nur für die eigene Gruppe', async () => {
    await runde({ wer: 'Tom' });
    phaseB();
    const abgelaufen = unterschreibe(kinder.Tom, START - 100 * TAG);
    for (const frage of ['?zeitraum=woche&bereich=plus&date=2027-02-01', '?date=2027-02-01']) {
      jetzt = START;
      const gut = await liste({ wer: 'Tom' }, 'EINS-0001', frage);
      expect(gut.status).toBe(200);
      if (frage.includes('woche')) expect(gut.body.entries.map(e => e.nickname)).toEqual(['Tom']);
      const schlecht = [
        [403, await liste({ wer: 'Tom' }, 'ZWEI-0002', frage)],
        [401, await liste({}, 'EINS-0001', frage)],
        [401, await liste({ wer: token.Tom.slice(0, -3) + 'AA=' }, 'EINS-0001', frage)],
      ];
      jetzt = START + 91 * TAG;
      schlecht.push([401, await liste({ wer: abgelaufen }, 'EINS-0001', frage)]);
      for (const [status, r] of schlecht) {
        expect(r.status).toBe(status);
        expect(Object.keys(r.body).filter(k => !['error', 'code'].includes(k))).toEqual([]);
        expect(JSON.stringify(r.body)).not.toMatch(/Tom|Mia|Ben|\d/);
      }
    }
  });

  test('GU2: die Antwort verrät nicht, ob es einen Code gibt', async () => {
    phaseB();
    for (const o of [{}, { wer: 'Tom' }]) {
      const [fremd, unbekannt] = [await liste(o, 'ZWEI-0002'), await liste(o, 'GIBT-ESNICHT')];
      expect(fremd.status).toBe(o.wer ? 403 : 401);
      expect(unbekannt.status).toBe(fremd.status);
      expect(unbekannt.body).toEqual(fremd.body);
    }
  });

  test('GU3: mit Admin-PIN, falsche zählen in die Sperre', async () => {
    phaseB();
    expect((await liste({ admin: '9001' })).status).toBe(200);
    for (const pin of ['9002', '0000', '0000', '0000', '0000']) expect((await liste({ admin: pin })).status).toBe(403);
    expect((await liste({ admin: '9001' })).status).toBe(429);
    expect((await adminRuf('9001')).status).toBe(429);
  });

  test('GU4: in Phase A ohne Anmeldung wie bei 2.17', async () => {
    await runde({ wer: 'Tom' });
    const alt = ladeWorker(STAND_2_17);
    for (const frage of ['?zeitraum=woche&bereich=plus&date=2027-02-01', '?date=2027-02-01']) {
      const neu = await liste({}, 'EINS-0001', frage), vorher = await liste({ mit: alt }, 'EINS-0001', frage);
      expect(neu.status).toBe(200);
      expect(neu.body).toEqual(vorher.body);
    }
  });
});

describe('Anmeldung', () => {
  test('GU5: gilt 90 Tage ab der letzten Nutzung', async () => {
    phaseB();
    jetzt = START + 89 * TAG;
    const r = await stand({ wer: 'Tom' });
    expect(r.status).toBe(200);
    expect(r.neu).toBeTruthy();
    expect(r.headers.get('Access-Control-Expose-Headers')).toContain('X-Neue-Anmeldung');
    jetzt = START + 178 * TAG;
    expect((await stand({ wer: r.neu })).status).toBe(200);
    for (const [nach, status] of [[90 * TAG - 1000, 200], [90 * TAG, 401], [91 * TAG, 401]]) {
      jetzt = START + nach;
      expect((await stand({ wer: 'Mia' })).status).toBe(status);
    }
    env.PHASE_B_AB = '';
    for (const nach of [90 * TAG - 1000, 90 * TAG, 91 * TAG, 178 * TAG]) {
      jetzt = START + nach;
      expect((await stand({ wer: 'Mia' })).status).toBe(200);
    }
  });

  test('GU5: verlängert höchstens einmal am Tag', async () => {
    jetzt = START + TAG - 1;
    expect((await stand({ wer: 'Tom' })).neu).toBeNull();
    jetzt = START + TAG;
    expect((await stand({ wer: 'Tom' })).neu).toBeTruthy();
  });

  test('GU6: Eine Verlängerung beendet die alte Anmeldung nicht', async () => {
    phaseB();
    jetzt = START + 60 * TAG;
    const { neu } = await stand({ wer: 'Tom' });
    jetzt = START + 89 * TAG;
    expect((await stand({ wer: 'Tom' })).status).toBe(200);
    jetzt = START + 91 * TAG;
    expect((await stand({ wer: 'Tom' })).status).toBe(401);
    expect((await stand({ wer: neu })).status).toBe(200);
  });

  test('GU7: Alte Anmeldungen zählen ab dem ersten Tag von Phase B', async () => {
    const alt = unterschreibe(kinder.Tom, START - 200 * TAG);
    phaseB();
    jetzt = START + 89 * TAG;
    expect((await stand({ wer: alt })).status).toBe(200);
    jetzt = START + 91 * TAG;
    expect((await stand({ wer: alt })).status).toBe(401);
    env.PHASE_B_AB = '';
    expect((await stand({ wer: alt })).status).toBe(200);
  });

  test('GU8: Zeitpunkt verändert, unlesbar oder in der Zukunft', async () => {
    const [id, zeit, unterschrift] = token.Tom.split(':');
    for (const b of ['', B]) {
      env.PHASE_B_AB = b;
      for (const [t, status] of [
        [`${id}:${+zeit + 1}:${unterschrift}`, 401],
        ...['', 'abc', '1e12', '-5', ' 1'].map(z => [unterschreibe(id, z), 401]),
        [unterschreibe(id, START + 4 * MIN), 200],
        [unterschreibe(id, START + 6 * MIN), 401],
      ]) expect([t, (await stand({ wer: t })).status]).toEqual([t, status]);
    }
  });

  test('GU29: Abgelaufen, beendet, gefälscht, gelöscht', async () => {
    phaseB();
    const alt = token.Mia;
    jetzt = START + 1000;
    await neuePin('Mia', '5555');
    token.Ben = (await anmelden('Ben', '3333')).body.token;
    db.prepare('DELETE FROM players WHERE id = ?').run(kinder.Ben);
    jetzt = START + 91 * TAG;
    const faelle = [['Tom', 401, 503, ABGELAUFEN], [alt, 401, 503, ABGELAUFEN],
      [unterschreibe(kinder.Tom, jetzt, 'anderes'), 401, 401, undefined], ['Ben', 404, 404, 'kind_geloescht']];
    for (const [wer, sonst, blitz, code] of faelle) {
      const a = await stand({ wer }), b = await runde({ wer });
      expect([a.status, b.status, a.body.code, b.body.code]).toEqual([sonst, blitz, code, code]);
    }
  });

  test.each(['', 'Unsinn', '2027-01-31', '2027-01-31T06:00:00', '2026-02-31T06:00:00Z', '1700000000000', '2027-01-15T25:00:00Z', '2027-02-01T06:00:01Z', undefined])(
    'Einstellung „%s“: Phase A', async wert => {
      env.PHASE_B_AB = wert;
      expect((await liste()).status).toBe(200);
    });
  test.each([B, '2027-02-01T07:00:00+01:00'])('Einstellung „%s“: Phase B', async wert => {
    env.PHASE_B_AB = wert;
    expect((await liste()).status).toBe(401);
  });
});

describe('PIN-Prüfwerte', () => {
  const alleKommenHinein = async () => {
    for (const [n, p, c] of [['Tom', '1111'], ['Mia', '1111'], ['Ben', '3333'], ['Eva', '4444', 'ZWEI-0002']]) {
      expect((await anmelden(n, p, c)).status).toBe(200);
      expect((await anmelden(n, '0000', c)).status).toBe(401);
      await anmelden(n, p, c); // setzt den Zähler zurück
    }
    expect((await adminRuf('9001')).status).toBe(200);
    expect((await adminRuf('9002', 'ZWEI-0002')).status).toBe(200);
    expect((await adminRuf('9002')).status).toBe(403);
    await adminRuf('9001');
    db.exec('DELETE FROM fehlversuche');
  };

  test('GU9: Umstellung, alle behalten ihre PIN', async () => {
    const r = await umstellen();
    expect(r.body).toEqual({ umgestellt: 6, fehlen: 0 });
    await alleKommenHinein();
    expect(kind('Tom').pin_wert).not.toBe(kind('Mia').pin_wert);
    expect(kind('Tom').pin_hash).toBe(h('1111'));
    expect(kind('Tom').pin_wert).not.toContain(h('1111'));
  });

  test('GU10: Umstellung in Portionen, unterbrochen und wiederholt', async () => {
    for (let i = 0; i < 40; i++) await beitreten('Kind' + i, '7777', 'ZWEI-0002');
    const erster = await umstellen();
    expect(erster.body.fehlen).toBe(offen());
    expect(offen()).toBeGreaterThan(0);
    expect(offen()).toBeLessThan(46);
    await alleKommenHinein();
    expect((await beitreten('Neu')).status).toBe(200);
    expect((await anmelden('Neu')).status).toBe(200);
    await alleUmstellen();
    expect(offen()).toBe(0);
    const vorher = db.prepare('SELECT * FROM players').all();
    expect((await umstellen()).body).toEqual({ umgestellt: 0, fehlen: 0 });
    expect(db.prepare('SELECT * FROM players').all()).toEqual(vorher);
    await alleKommenHinein();
  });

  test('GU10: Abbruch direkt nach dem Kontrollwert und nach der ersten Zeile', async () => {
    const zurueck = vorBefehl(/UPDATE players SET pin_wert/, () => { throw new Error('Abbruch'); });
    expect((await umstellen()).status).toBe(500);
    zurueck();
    expect(offen()).toBe(6);
    expect(db.prepare("SELECT COUNT(*) AS n FROM einstellungen WHERE name = 'pin_kontrolle'").get().n).toBe(1);
    await alleKommenHinein();
    await alleUmstellen();
    db.prepare('UPDATE players SET pin_wert = NULL WHERE id != ?').run(kinder.Tom);
    db.exec('UPDATE groups SET pin_wert = NULL');
    await alleKommenHinein();
    expect((await umstellen()).body).toEqual({ umgestellt: 5, fehlen: 0 });
    await alleKommenHinein();
  });

  const halb = async () => { await alleUmstellen(); db.prepare('UPDATE players SET pin_wert = NULL WHERE id = ?').run(kinder.Tom); };
  test.each([
    ['Geheimnis fehlt nach ganzer Umstellung', alleUmstellen, e => { delete e.PIN_SECRET; }],
    ['Geheimnis fehlt nach halber Umstellung', halb, e => { delete e.PIN_SECRET; }],
    ['Geheimnis ist ein anderes', halb, e => { e.PIN_SECRET = 'anderes'; }],
    ['Kontrollwert fehlt', halb, () => db.exec('DELETE FROM einstellungen')],
    ['Kontrollwert fehlt, nur eine Gruppe hat einen neuen Wert', async () => {
      await alleUmstellen();
      db.exec("UPDATE players SET pin_wert = NULL; UPDATE groups SET pin_wert = NULL WHERE id = 'g2'");
    }, () => db.exec('DELETE FROM einstellungen')],
    ['TOKEN_SECRET fehlt', halb, e => { delete e.TOKEN_SECRET; }],
    ['TOKEN_SECRET fehlt vor der Umstellung', async () => {}, e => { delete e.TOKEN_SECRET; }],
  ])('GU11: %s', async (_, vorher, stoere) => {
    await vorher();
    const gut = { ...env }, kontrolle = db.prepare('SELECT * FROM einstellungen').all();
    stoere(env);
    const bild = alles();
    const aufrufe = [() => anmelden('Tom'), () => anmelden('Tom', '0000'), () => anmelden('Mia'), () => beitreten('Lia'),
      () => neuePin('Mia', '5555'), () => adminRuf(), () => adminRuf('0000'), () => umstellen(), () => leeren(),
      () => ruf('POST', '/api/groups', { body: { name: 'N', adminPinHash: h('1'), masterPinHash: h('master') } })];
    for (const a of aufrufe) expect((await a()).status).toBeGreaterThanOrEqual(500);
    expect(alles()).toBe(bild);
    Object.assign(env, gut);
    if (!db.prepare('SELECT COUNT(*) AS n FROM einstellungen').get().n) {
      for (const k of kontrolle) db.prepare('INSERT INTO einstellungen VALUES (?, ?)').run(k.name, k.wert);
    }
    expect((await beitreten('Lia')).status).toBe(200);
  });

  test('GU11: Beginnt die Umstellung während einer Anmeldung, scheitert keine', async () => {
    for (const muster of [/FROM einstellungen/, /EXISTS \(SELECT 1 FROM players WHERE pin_wert/, /INTO fehlversuche/, /FROM players WHERE group_id/]) {
      await richteEin();
      const zurueck = vorBefehl(muster, () => umstellen());
      expect((await anmelden('Tom')).status).toBe(200);
      zurueck();
    }
  });

  test('GU11: ohne neues Geheimnis startet die Umstellung nicht', async () => {
    delete env.PIN_SECRET;
    const bild = alles();
    expect((await umstellen()).status).toBeGreaterThanOrEqual(500);
    expect(alles()).toBe(bild);
  });

  test('GU12: Keine Antwort enthält einen Prüfwert oder Zufallswert', async () => {
    await alleUmstellen();
    await alleKommenHinein();
    await neuePin('Mia', '5555'); await beitritt(true); await beitritt(false); await leeren();
    await liste({ admin: '9001' }); await stand({ wer: 'Tom' }); await ruf('GET', '/api/admin/players/EINS-0001', { admin: '9001' });
    const zeilen = [...db.prepare('SELECT pin_wert FROM players').all(), ...db.prepare("SELECT pin_wert FROM groups WHERE id != 'reservierte-gruppe'").all()];
    const geheim = [...zeilen.flatMap(z => z.pin_wert.split(':')), ...['1111', '3333', '4444', '5555', '9001', '9002'].map(h),
      ...db.prepare("SELECT wert FROM einstellungen WHERE name = 'pin_kontrolle'").all().map(z => z.wert)];
    for (const g of geheim) { expect(g.length).toBeGreaterThan(15); expect(antworten.join('\n')).not.toContain(g); }
  });

  test('GU13: Alte Prüfwerte leeren', async () => {
    const alt = ladeWorker(STAND_2_17);
    const daten = () => JSON.stringify(['players', 'groups', 'einstellungen'].map(t => db.prepare(`SELECT * FROM ${t}`).all()));
    let bild = daten();
    expect((await leeren()).status).toBe(409);
    expect(daten()).toBe(bild);
    await halb();
    bild = daten();
    const nochNicht = await leeren();
    expect([nochNicht.status, nochNicht.body.fehlen]).toEqual([409, 1]);
    expect(daten()).toBe(bild);
    await alleUmstellen();
    bild = daten();
    db.exec("CREATE TRIGGER kaputt BEFORE UPDATE ON groups BEGIN SELECT RAISE(ABORT, 'kaputt'); END");
    expect((await leeren()).status).toBe(500);
    db.exec('DROP TRIGGER kaputt');
    expect(daten()).toBe(bild);
    expect((await leeren()).status).toBe(200);
    const altwerte = () => [...db.prepare('SELECT pin_hash AS w FROM players').all(), ...db.prepare("SELECT admin_pin_hash AS w FROM groups WHERE id != 'reservierte-gruppe'").all()].map(z => z.w);
    expect(altwerte()).toEqual(['', '', '', '', '', '']);
    await alleKommenHinein();
    expect((await beitreten('Lia', '6666')).status).toBe(200);
    expect((await neuePin('Mia', '5555')).status).toBe(200);
    expect((await ruf('POST', '/api/groups', { body: { name: 'N', adminPinHash: h('9003'), masterPinHash: h('master') } })).status).toBe(200);
    expect(altwerte().every(w => w === '')).toBe(true);
    expect((await anmelden('Lia', '6666')).status).toBe(200);
    expect((await anmelden('Mia', '5555')).status).toBe(200);
    for (const mit of [worker, alt]) {
      for (const pinHash of ['', null, h('')]) {
        const r = await ruf('POST', '/api/players/auth', { mit, body: { groupCode: 'EINS-0001', nickname: 'Tom', pinHash } });
        expect([400, 401]).toContain(r.status);
      }
      const r = await mit.fetch(new Request('https://api.test/api/admin/group/EINS-0001', { headers: { 'X-Admin-Pin': '' } }), env);
      expect([401, 403]).toContain(r.status);
    }
    expect((await anmelden('Tom', '1111', 'EINS-0001', { mit: alt })).status).toBe(401);
  });

  test('GU13: Leeren nur mit Master-PIN', async () => {
    await alleUmstellen();
    const vorher = db.prepare('SELECT * FROM players').all();
    for (const master of [null, 'falsch', h('9001')]) expect((await leeren({ master })).status).toBe(403);
    expect(db.prepare('SELECT * FROM players').all()).toEqual(vorher);
  });

  test('GU25: Vor der ersten Umstellung wie heute, auch ohne neues Geheimnis', async () => {
    for (const geheimnis of ['nur-test-pin', undefined]) {
      if (geheimnis) env.PIN_SECRET = geheimnis; else delete env.PIN_SECRET;
      await alleKommenHinein();
      const r = await beitreten('Neu' + (geheimnis ? 1 : 2));
      expect(r.status).toBe(200);
      const z = db.prepare('SELECT * FROM players WHERE id = ?').get(r.body.id);
      expect([z.pin_hash, z.pin_wert]).toEqual([h('1111'), null]);
      expect((await neuePin('Mia', '5555')).status).toBe(200);
      expect((await anmelden('Mia', '5555')).status).toBe(200);
      expect((await anmelden('Mia', '1111')).status).toBe(401);
      await neuePin('Mia', '1111');
      expect(offen()).toBe(6 + (geheimnis ? 1 : 2));
    }
  });

  test('GU26: Hat die Zeile einen neuen Wert, gilt nur er', async () => {
    await alleUmstellen();
    db.prepare('UPDATE players SET pin_hash = ? WHERE id = ?').run(h('8888'), kinder.Tom);
    db.prepare("UPDATE groups SET admin_pin_hash = ? WHERE id = 'g1'").run(h('8888'));
    expect((await anmelden('Tom', '8888')).status).toBe(401);
    expect((await anmelden('Tom', '1111')).status).toBe(200);
    expect((await adminRuf('8888')).status).toBe(403);
    expect((await adminRuf('9001')).status).toBe(200);
  });

  test('GU23, GU27: Rückweg zum Server von 2.17 und wieder zurück', async () => {
    const alt = ladeWorker(STAND_2_17);
    await alleUmstellen();
    await beitreten('Lia', '6666');
    await neuePin('Mia', '5555');
    for (const [n, p, status] of [['Tom', '1111', 200], ['Lia', '6666', 200], ['Mia', '5555', 200], ['Mia', '1111', 401]]) {
      expect([n, (await anmelden(n, p, 'EINS-0001', { mit: alt })).status]).toEqual([n, status]);
    }
    const uwe = await beitreten('Uwe', '7777', 'EINS-0001', { mit: alt });
    expect(uwe.status).toBe(200);
    expect((await runde({ mit: alt, wer: uwe.body.token })).status).toBe(200);
    expect((await liste({ mit: alt })).status).toBe(200);
    expect((await adminRuf('9001', 'EINS-0001', { mit: alt })).status).toBe(200);
    expect((await anmelden('Uwe', '7777')).status).toBe(200);
    const vorher = db.prepare('SELECT * FROM players WHERE id != ? ORDER BY id').all(uwe.body.id);
    expect((await umstellen()).body).toEqual({ umgestellt: 1, fehlen: 0 });
    expect(db.prepare('SELECT * FROM players WHERE id != ? ORDER BY id').all(uwe.body.id)).toEqual(vorher);
    for (const [n, p] of [['Uwe', '7777'], ['Tom', '1111'], ['Lia', '6666'], ['Mia', '5555']]) expect((await anmelden(n, p)).status).toBe(200);
  });

  test('GU28: Umstellung nur mit Master-PIN, falsche Versuche zählen', async () => {
    for (const master of [null, 'falsch', h('9001'), 'x', 'y']) expect((await umstellen({ master })).status).toBe(403);
    expect((await umstellen()).status).toBe(429);
    expect(offen()).toBe(6);
    expect(db.prepare('SELECT COUNT(*) AS n FROM einstellungen').get().n).toBe(0);
    expect((await ruf('POST', '/api/groups', { body: { name: 'N', adminPinHash: 'a', masterPinHash: h('master') } })).status).toBe(429);
  });

  describe('GU30: „Neue PIN“ und Umstellung gleichzeitig', () => {
    const nurNeue = async () => {
      await alleUmstellen();
      const alt = ladeWorker(STAND_2_17);
      for (const mit of [worker, alt]) {
        expect((await anmelden('Mia', '5555', 'EINS-0001', { mit })).status).toBe(200);
        expect((await anmelden('Mia', '1111', 'EINS-0001', { mit })).status).toBe(401);
      }
    };
    test('nacheinander in beiden Reihenfolgen', async () => {
      await neuePin('Mia', '5555'); await umstellen(); await nurNeue();
      await richteEin();
      await umstellen(); await neuePin('Mia', '5555'); await nurNeue();
    });
    test('Neue PIN zwischen Lesen und Schreiben der Umstellung', async () => {
      const zurueck = vorBefehl(/UPDATE players SET pin_wert/, async () => { expect((await neuePin('Mia', '5555')).status).toBe(200); });
      expect((await umstellen()).status).toBe(200);
      zurueck();
      await nurNeue();
    });
    test('Umstellung zwischen Lesen und Schreiben der neuen PIN', async () => {
      const zurueck = vorBefehl(/UPDATE players SET pin_hash/, async () => { expect((await umstellen()).status).toBe(200); });
      expect((await neuePin('Mia', '5555')).status).toBe(200);
      zurueck();
      await nurNeue();
    });
  });
});

describe('Neue PIN', () => {
  test('GU14: beendet alle Anmeldungen dieses Kindes', async () => {
    const zweite = (await anmelden('Mia')).body.token, erste = token.Mia;
    await runde({ wer: 'Mia' });
    await ruf('POST', '/api/challenges', { wer: 'Tom', body: { challengedNickname: 'Mia', seed: 1, seedDate: '2027-02-01', score: 10, correctCount: 1 } });
    const daten = () => JSON.stringify([db.prepare('SELECT * FROM blitz_runden').all(), db.prepare('SELECT * FROM direct_challenges').all()]);
    const vorher = daten();
    // dieselbe Millisekunde: die Uhr im Test steht
    expect((await neuePin('Mia', '5555')).status).toBe(200);
    phaseB();
    for (const wer of [erste, zweite]) {
      expect([(await liste({ wer })).status, (await stand({ wer })).status]).toEqual([401, 401]);
      const r = await runde({ wer });
      expect([r.status, r.body.code]).toEqual([503, ABGELAUFEN]);
    }
    expect((await anmelden('Mia', '1111')).status).toBe(401);
    const neu = await anmelden('Mia', '5555');
    expect(neu.status).toBe(200);
    expect((await stand({ wer: neu.body.token })).status).toBe(200);
    expect((await stand({ wer: 'Tom' })).status).toBe(200);
    expect(daten()).toBe(vorher);
    await neuePin('Mia', '6666');
    expect((await stand({ wer: neu.body.token })).status).toBe(401);
  });

  test('GU14: Eine Anmeldung, die noch mit der alten PIN läuft, gilt danach nicht', async () => {
    const zurueck = vorBefehl(/DELETE FROM fehlversuche WHERE schluessel = \?/, async () => { zurueck(); jetzt += 5; await neuePin('Mia', '5555'); jetzt += 5; });
    const r = await anmelden('Mia', '1111');
    if (r.status === 200) expect((await stand({ wer: r.body.token })).status).toBe(401);
  });

  test('GU15: nur der Admin der Gruppe', async () => {
    const vorher = kind('Mia');
    const versuche = [
      await neuePin('Mia', '5555', { code: 'ZWEI-0002', admin: '9002' }), await neuePin('Mia', '5555', { admin: undefined }),
      await neuePin('Mia', '5555', { admin: '0000' }), await neuePin('Mia', '5555', { admin: undefined, wer: 'Tom' }),
    ];
    for (const roh of [null, '', '5555', 5555, h('1') + 'x', { a: 1 }]) versuche.push(await neuePin('Mia', '', { roh }));
    versuche.push(await ruf('POST', `/api/admin/players/${kinder.Mia}/pin?group=EINS-0001`, { admin: '9001', body: {} }));
    expect(versuche.map(r => r.status)).toEqual([404, 401, 403, 401, 400, 400, 400, 400, 400, 400, 400]);
    expect(kind('Mia')).toEqual(vorher);
  });

  test('GU16: hebt die Sperre dieses Kindes auf allen Geräten auf', async () => {
    kinder.A_b = (await beitreten('A_b')).body.id;
    kinder.AXb = (await beitreten('AXb')).body.id;
    const sperre = async (n, ips) => { for (const ip of ips) for (let i = 0; i < 5; i++) await anmelden(n, '0000', 'EINS-0001', { ip }); };
    await sperre('Mia', ['198.51.100.1', '198.51.100.2']);
    await sperre('A_b', ['198.51.100.3']); await sperre('AXb', ['198.51.100.4']);
    await neuePin('Mia', '5555'); await neuePin('A_b', '5555');
    for (const [n, ip, status, pin] of [['Mia', '198.51.100.1', 200], ['Mia', '198.51.100.2', 200], ['A_b', '198.51.100.3', 200], ['AXb', '198.51.100.4', 429, '1111']]) {
      expect([n, (await anmelden(n, pin || '5555', 'EINS-0001', { ip })).status]).toEqual([n, status]);
    }
    // Auch die Grenze über alle Adressen (30 falsche) und mit klein geschriebenem Code
    for (let a = 0; a < 10; a++) for (let i = 0; i < 3; i++) await anmelden('Mia', '0000', 'EINS-0001', { ip: `198.51.100.${100 + a}` });
    expect((await anmelden('Mia', '5555', 'EINS-0001', { ip: '198.51.100.8' })).status).toBe(429);
    await neuePin('Mia', '5555', { code: 'eins-0001' });
    expect((await anmelden('Mia', '5555', 'EINS-0001', { ip: '198.51.100.8' })).status).toBe(200);
    const ip = '198.51.100.9';
    for (let i = 0; i < 20; i++) await anmelden('Fremd' + i, '0000', 'EINS-0001', { ip });
    await neuePin('Mia', '6666');
    expect((await anmelden('Mia', '6666', 'EINS-0001', { ip })).status).toBe(429);
  });
});

describe('Gruppen-Codes', () => {
  let nr = 0;
  const falsch = (o = {}) => beitreten('X' + nr, '1111', 'FALSCH-' + nr++, o);
  const richtig = (o = {}) => beitreten('R' + nr++, '1111', 'EINS-0001', o);
  const status = l => l.map(r => r.status).sort();

  test('GU17: nach 40 falschen gesperrt, auch für den richtigen', async () => {
    for (let i = 0; i < 40; i++) expect((await falsch()).status).toBe(404);
    const f = await falsch(), r = await richtig();
    expect([f.status, r.status]).toEqual([429, 429]);
    expect(r.headers.get('Retry-After')).toBe('900');
    expect((await richtig({ ip: '203.0.113.2' })).status).toBe(200);
    expect((await anmelden('Tom')).status).toBe(200);
    expect((await stand({ wer: 'Tom' })).status).toBe(200);
    expect((await liste({ wer: 'Tom' })).status).toBe(200);
    expect((await ruf('GET', '/api/challenge/today?group=EINS-0001', { wer: 'Tom' })).status).toBe(200);
    // Angemeldet lässt sich nur die eigene Gruppe abrufen, sonst ginge das Raten so weiter.
    for (const code of ['ZWEI-0002', 'FALSCH']) {
      expect((await ruf('GET', `/api/challenge/today?group=${code}`, { wer: 'Tom' })).status).toBe(429);
      expect((await liste({ wer: 'Tom' }, code)).status).toBe(429);
    }
    expect((await ruf('GET', '/api/challenge/today?group=EINS-0001')).status).toBe(429);
    // Versuche während der Sperre verlängern sie nicht.
    jetzt += 14 * MIN;
    expect((await falsch()).headers.get('Retry-After')).toBe('60');
    jetzt += MIN;
    expect((await richtig()).status).toBe(200);
  });

  test('GU17: Falsche Codes verfallen nach 15 Minuten', async () => {
    for (const _ of [1, 2]) {
      for (let i = 0; i < 39; i++) expect((await falsch()).status).toBe(404);
      jetzt += 15 * MIN;
    }
    expect((await richtig()).status).toBe(200);
  });

  test('GU18: 30 Kinder vertippen sich je einmal', async () => {
    for (let i = 0; i < 30; i++) { expect((await falsch()).status).toBe(404); expect((await richtig()).status).toBe(200); }
  });

  test('GU19: richtige zählen nie', async () => {
    for (let i = 0; i < 39; i++) await falsch();
    for (let i = 0; i < 100; i++) expect((await richtig()).status).toBe(200);
    expect((await falsch()).status).toBe(404);
    expect((await richtig()).status).toBe(429);
  });

  test('GU19: 30 falsche, dann 30 richtige gleichzeitig', async () => {
    for (let i = 0; i < 30; i++) await falsch();
    expect(status(await Promise.all(Array.from({ length: 30 }, () => richtig())))).toEqual(Array(30).fill(200));
    expect((await richtig()).status).toBe(200);
  });

  test('GU19: 45 falsche gleichzeitig', async () => {
    const s = status(await Promise.all(Array.from({ length: 45 }, () => falsch())));
    expect(s).toEqual([...Array(40).fill(404), ...Array(5).fill(429)]);
  });

  test.each([['A', '', 404], ['B', B, 401]])('GU19: drei Wege, ein Zähler, Phase %s', async (_, ab, rangliste) => {
    env.PHASE_B_AB = ab;
    for (let i = 0; i < 13; i++) {
      expect((await falsch()).status).toBe(404);
      expect((await ruf('GET', '/api/challenge/today?group=FALSCH')).status).toBe(404);
      expect((await liste({}, 'FALSCH')).status).toBe(rangliste);
    }
    for (let i = 0; i < (ab ? 13 : 0); i++) await falsch();
    expect((await falsch()).status).toBe(404); // der 40. falsche
    expect((await richtig()).status).toBe(429);
  });

  test('GU19: IPv6 zählt nach den ersten 64 Bit', async () => {
    const netz = ['2001:db8:1:2::1', '2001:db8:1:2:ffff::9', '2001:0DB8:0001:0002:0:0:0:7'];
    for (let i = 0; i < 40; i++) await falsch({ ip: netz[i % 3] });
    expect((await richtig({ ip: '2001:db8:1:2:3:4:5:6' })).status).toBe(429);
    expect((await richtig({ ip: '2001:db8:1:3::1' })).status).toBe(200);
    expect((await richtig({ ip: '2001:db8::1:2' })).status).toBe(200);
  });

  test('GU19: Codes und PINs zählen getrennt', async () => {
    for (let i = 0; i < 20; i++) await anmelden('Fremd' + i, '0000');
    expect((await anmelden('Tom')).status).toBe(429);
    for (let i = 0; i < 39; i++) expect((await falsch()).status).toBe(404);
    expect((await richtig()).status).toBe(200);
  });

  const lege = (body = {}) => ruf('POST', '/api/groups', { body: { name: 'N', adminPinHash: h('9'), masterPinHash: h('master'), ...body } });
  test('GU20: Der Server erzeugt den Code', async () => {
    const codes = new Set(), zeichen = new Set();
    for (let i = 0; i < 2000; i++) {
      const { status: s, body } = await lege(i % 2 ? { anfang: 'igel' } : {});
      expect(s).toBe(200);
      const teil = body.code.split('-').pop();
      expect(body.code).toMatch(i % 2 ? /^IGEL-[A-Z2-9]{6,}$/ : /^[A-Z2-9]{6,}$/);
      expect(teil).not.toMatch(/[01OI]/);
      codes.add(body.code); [...teil].forEach(z => zeichen.add(z));
    }
    expect(codes.size).toBe(2000);
    expect([...zeichen].sort().join('')).toBe('23456789ABCDEFGHJKLMNPQRSTUVWXYZ');
    const alt = await lege({ groupCode: 'IGEL-3B' });
    expect(alt.body.code).toMatch(/^IGEL-[A-Z2-9]{6}$/);
    expect(alt.body.code).not.toBe('IGEL-3B');
    expect((await lege({ groupCode: 'IGEL-7KM4XP' })).body.code).not.toBe('IGEL-7KM4XP');
  });

  test.each([['Bären', 'BAEREN'], ['  Klasse 3b!', 'KLASSE3B'], ['<b>/?', 'B'], ['Regenbogenforelle', 'REGENBOGEN']])(
    'GU20: Anfang „%s“ wird zu %s', async (anfang, soll) => {
      expect((await lege({ anfang })).body.code).toMatch(new RegExp(`^${soll}-[A-Z2-9]{6}$`));
    });

  test('GU20: Beitreten mit dem neuen Code', async () => {
    const { code } = (await lege({ anfang: 'igel' })).body;
    expect((await beitreten('Lia', '1111', code.toLowerCase())).status).toBe(200);
    expect((await adminRuf('9', code)).status).toBe(200);
  });

  test('GU21: Alte Codes gelten weiter', async () => {
    db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g3', 'IGEL-3B', 'Igel', 'x', 0)").run();
    expect((await beitreten('Lia', '1111', 'IGEL-3B')).status).toBe(200);
    expect((await beitreten('Leo', '1111', 'igel-3b')).status).toBe(200);
    expect((await anmelden('Lia', '1111', 'igel-3b')).status).toBe(200);
  });

  test('GU22: Beitritt schließen und öffnen', async () => {
    const ohne = [await beitritt(true, { admin: undefined }), await beitritt(true, { admin: '9002' }), await beitritt(true, { admin: undefined, wer: 'Tom' }), await beitritt('ja')];
    expect(ohne.map(r => r.status)).toEqual([401, 403, 401, 400]);
    expect((await beitreten('Leo')).status).toBe(200);
    expect((await beitritt(true)).body).toEqual({ beitrittZu: true });
    expect((await adminRuf()).body.beitrittZu).toBe(true);
    expect((await beitreten('Uwe', '1111', 'ZWEI-0002')).status).toBe(200);
    const vorher = db.prepare('SELECT COUNT(*) AS n FROM players').get().n;
    const r = await beitreten('Lia');
    expect(r.status).toBe(403);
    expect(r.body).toEqual({ error: 'Diese Gruppe nimmt gerade niemanden auf. Frag die Person, von der du den Code hast.', code: 'beitritt_geschlossen' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM players').get().n).toBe(vorher);
    expect((await anmelden('Tom')).status).toBe(200);
    expect((await runde({ wer: 'Tom' })).status).toBe(200);
    await beitritt(false);
    expect((await adminRuf()).body.beitrittZu).toBe(false);
    expect((await beitreten('Lia')).status).toBe(200);
  });
});

test('GU24: umgestellte und neue Datenbank sind gleich, nichts geht verloren', async () => {
  const neu = db;
  const bau = d => JSON.stringify(d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
    .map(({ name }) => [name, d.prepare(`PRAGMA table_info(${name})`).all(), d.prepare(`PRAGMA index_list(${name})`).all().map(i => [i.name, i.unique, d.prepare(`PRAGMA index_info(${i.name})`).all()])
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))]));
  await richteEin(STAND_2_17);
  await runde({ wer: 'Tom' });
  const zeilen = () => ['groups', 'players', 'blitz_runden', 'challenges', 'scores'].map(t => db.prepare(`SELECT * FROM ${t} WHERE id != 'reservierte-gruppe' ORDER BY 1`).all());
  const vorher = zeilen();
  const ordner = path.join(__dirname, '../../cloudflare/migrations');
  for (const f of fs.readdirSync(ordner).filter(n => n >= '2026-12-27').sort()) db.exec(fs.readFileSync(path.join(ordner, f), 'utf8'));
  expect(bau(db)).toBe(bau(neu));
  zeilen().forEach((t, i) => { expect(t.length).toBe(vorher[i].length); t.forEach((z, j) => expect(z).toMatchObject({ ...vorher[i][j] })); });
  worker = ladeWorker();
  env.PIN_SECRET = 'nur-test-pin';
  expect((await umstellen()).body.fehlen).toBe(0);
  expect((await anmelden('Tom')).status).toBe(200);
});
