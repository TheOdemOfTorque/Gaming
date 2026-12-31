// Gruppen schützen, Teil 2, Server: Kind löscht sich selbst, Fristen laufen zeitgesteuert ab.
// Spec „Gruppen schützen Design“ (G-8 bis G-11, G-21), Testfälle LU1 bis LU12. Der echte Server wird nicht berührt.
const crypto = require('crypto');
const { neueUmgebung } = require('./helfer/worker-d1');

const TAG = 86400000, START = Date.UTC(2027, 1, 1, 6);
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');

let db, env, worker, jetzt, token, id;
async function ruf(methode, pfad, { wer, body, ip = '203.0.113.1', admin } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip };
  if (wer) headers['X-Player-Token'] = token[wer] || wer;
  if (admin) headers['X-Admin-Pin'] = h(admin);
  const res = await worker.fetch(new Request('https://api.test' + pfad, { method: methode, headers, body: body && JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json(), neu: res.headers.get('X-Neue-Anmeldung') };
}
async function beitreten(wer, nickname = wer, groupCode = 'EINS-0001', pin = '1111') {
  const r = await ruf('POST', '/api/players/join', { body: { groupCode, nickname, pinHash: h(pin), zustimmung: 'eltern-1' } });
  token[wer] = r.body.token; id[wer] = r.body.id;
}
const anmelden = (nickname, pin = '1111', o = {}) =>
  ruf('POST', '/api/players/auth', { ...o, body: { groupCode: 'EINS-0001', nickname, pinHash: h(pin) } });
const loeschen = (wer, pin = '1111', o = {}) =>
  ruf('POST', '/api/players/loeschen', { wer, ...o, body: pin === null ? {} : { pinHash: h(pin) } });
const runde = (wer, o = {}) => ruf('POST', '/api/blitz-runden', { wer, body: { bereich: 'plus', datum: '2027-02-01', score: 100, correctCount: 10, ...o } });
const duell = (wer, gegen) => ruf('POST', '/api/challenges', { wer,
  body: { challengedNickname: gegen, seed: 1, seedDate: '2027-02-01', score: 100, correctCount: 10 } });
const tabellen = () => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(t => t.name);
const alles = () => Object.fromEntries(tabellen().map(t => [t, db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()]));
const zaehler = () => db.prepare('SELECT schluessel FROM fehlversuche ORDER BY 1').all().map(z => z.schluessel);
const n = tabelle => db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle}`).get().n;

// Lässt vor dem ersten Befehl, auf den das Muster passt, etwas anderes laufen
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
// Lässt die passenden Löschbefehle scheitern, gleich ob einzeln oder in einer Transaktion
function stoere(passt) {
  const echt = env.DB;
  const kaputt = sql => { if (/^\s*DELETE/i.test(sql) && passt(sql)) throw new Error('gestellter Fehler'); };
  const huelle = (st, sql) => new Proxy(st, { get: (z, k) => {
    if (k === 'bind') return (...a) => { z.bind(...a); return huelle(z, sql); };
    if (k === 'run') return async () => { kaputt(sql); return z.run(); };
    if (k === '_sync') return () => { kaputt(sql); return z._sync(); };
    return z[k];
  } });
  env.DB = { prepare: sql => huelle(echt.prepare(sql), sql), batch: l => echt.batch(l) };
  return () => { env.DB = echt; };
}

beforeEach(async () => {
  jetzt = START;
  jest.spyOn(Date, 'now').mockImplementation(() => jetzt);
  ({ db, env, worker } = neueUmgebung());
  for (const [g, code, pin] of [['g1', 'EINS-0001', '9001'], ['g2', 'ZWEI-0002', '9002']]) {
    db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES (?, ?, ?, ?, 0)').run(g, code, 'Gruppe ' + g, h(pin));
  }
  token = {}; id = {};
  await beitreten('Mia'); await beitreten('Tom'); await beitreten('Ben');
});
afterEach(() => jest.restoreAllMocks());

// Zeilen in jeder Tabelle, die auf ein Kind zeigt
async function fuelle(wer, nickname, gegner, gegnerName) {
  const { body } = await ruf('GET', '/api/challenge/today?group=EINS-0001');
  await runde(wer);
  await ruf('POST', '/api/scores', { wer, body: { challengeId: body.challengeId, score: 5, correctCount: 1 } });
  await ruf('POST', '/api/progress', { wer, body: { reiheStats: { 7: 1 } } });
  await ruf('POST', '/api/sessions', { wer, body: { gameMode: 'blitz', durationS: 60 } });
  await duell(wer, gegnerName);
  await duell(gegner, nickname);
}
const falschVonZweiAdressen = async nickname => {
  for (const ip of ['203.0.113.7', '203.0.113.8']) await anmelden(nickname, '0000', { ip });
};

describe('Kind löscht sich selbst', () => {
  test('LU1: danach steht das Kind in keiner Tabelle mehr, die anderen sind unverändert', async () => {
    await fuelle('Mia', 'Mia', 'Tom', 'Tom');
    await fuelle('Ben', 'Ben', 'Tom', 'Tom');
    await falschVonZweiAdressen('Mia'); await falschVonZweiAdressen('Ben');
    // Freundschaften stehen sortiert: „!“ kommt vor jeder Kennung, „~“ danach.
    for (const k of ['!', '~']) db.prepare("INSERT INTO players (id, group_id, nickname, pin_hash, created_at) VALUES (?, 'g2', ?, '', 0)").run(k, k);
    for (const wer of ['Mia', 'Ben']) {
      for (const [a, b] of [['!', id[wer]], [id[wer], '~']]) db.prepare('INSERT INTO freundschaften (id, a_id, b_id, created_at) VALUES (?, ?, ?, 0)').run(a + b, a, b);
      db.prepare('INSERT INTO freundes_codes (player_id, wert, gueltig_bis) VALUES (?, ?, 1)').run(id[wer], 'wert-' + wer);
    }
    // Jede Tabelle mit einem Verweis auf players ist gefüllt, sonst prüfte der Test sie nicht.
    for (const t of tabellen()) {
      for (const f of db.prepare(`PRAGMA foreign_key_list(${t})`).all().filter(x => x.table === 'players')) {
        expect([t, f.from, db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${f.from} = ?`).get(id.Mia).n > 0]).toEqual([t, f.from, true]);
      }
    }
    const ohneMia = stand => JSON.stringify(Object.entries(stand).map(([t, zeilen]) =>
      [t, zeilen.filter(z => !JSON.stringify(z).includes(id.Mia) && !(t === 'fehlversuche' && z.schluessel.includes('"Mia"')))]));
    const vorher = alles();
    const r = await loeschen('Mia');
    expect([r.status, r.body]).toEqual([200, { geloescht: true }]);
    const nachher = alles();
    expect(JSON.stringify(nachher)).not.toContain(id.Mia);
    expect(zaehler().filter(k => k.includes('"Mia"'))).toEqual([]);
    delete vorher.fehlversuche; delete nachher.fehlversuche; // der Zähler je Adresse ändert sich mit jedem Versuch
    expect(ohneMia(nachher)).toBe(ohneMia(vorher));
    expect(zaehler().filter(k => k.includes('"Ben"'))).toHaveLength(3);
  });

  test('LU2: ähnliche Spitznamen behalten ihre Zähler', async () => {
    await beitreten('Mi_'); await beitreten('Mia2'); await beitreten('mia');
    await beitreten('Mi_2', 'Mi_', 'ZWEI-0002');
    for (const name of ['Mia', 'Mi_', 'Mia2', 'mia']) await falschVonZweiAdressen(name);
    await ruf('POST', '/api/players/auth', { ip: '203.0.113.7', body: { groupCode: 'ZWEI-0002', nickname: 'Mi_', pinHash: h('0000') } });
    const vorher = zaehler();
    expect((await loeschen('Mi_')).status).toBe(200);
    const eigene = k => k.includes('"EINS-0001","Mi_"');
    expect(vorher.filter(eigene)).toHaveLength(3);
    expect(zaehler().filter(k => !k.startsWith('["ip"'))).toEqual(vorher.filter(k => !eigene(k) && !k.startsWith('["ip"')));
  });

  test('LU3: scheitert ein Löschbefehl, ist nichts gelöscht, und der zweite Versuch gelingt', async () => {
    await fuelle('Mia', 'Mia', 'Tom', 'Tom');
    await anmelden('Mia');
    const vorher = alles();
    const tabellenMitKind = ['blitz_runden', 'session_events', 'progress_snapshots', 'scores', 'direct_challenges', 'fehlversuche', 'players'];
    for (const t of tabellenMitKind) {
      // Bei den Zählern nur der Befehl der Transaktion, nicht das Zurücksetzen nach richtiger PIN davor
      const aus = stoere(sql => new RegExp(`FROM ${t}\\b`).test(sql) && (t !== 'fehlversuche' || /substr/.test(sql)));
      const r = await loeschen('Mia');
      aus();
      expect([t, r.status]).toEqual([t, 500]);
      expect(alles()).toEqual(vorher);
    }
    expect((await loeschen('Mia')).status).toBe(200);
    expect(JSON.stringify(alles())).not.toContain(id.Mia);
  });

  test('LU4: ohne richtige PIN des eigenen Kontos bleibt alles stehen', async () => {
    await ruf('POST', '/api/admin/players/' + id.Tom + '/pin?group=EINS-0001', { admin: '9001', body: { pinHash: h('2222') } });
    token.Tom = (await anmelden('Tom', '2222')).body.token;
    const kinder = n('players');
    const falsch = await loeschen('Mia', '0000');
    expect([falsch.status, falsch.body.code]).toEqual([403, 'pin_falsch']);
    expect((await loeschen('Mia', null)).status).toBe(400);
    expect((await loeschen('Mia', '2222')).status).toBe(403);
    expect((await loeschen('Tom', '1111')).status).toBe(403);
    expect((await loeschen(undefined)).status).toBe(401);
    expect(n('players')).toBe(kinder);
  });

  test('LU4: falsche PINs zählen zusammen mit denen beim Anmelden', async () => {
    for (let i = 0; i < 3; i++) await anmelden('Mia', '0000');
    expect((await loeschen('Mia', null)).status).toBe(400); // zählt nicht
    for (let i = 0; i < 2; i++) expect((await loeschen('Mia', '0000')).status).toBe(403);
    expect((await loeschen('Mia')).status).toBe(429);
    expect((await anmelden('Mia')).status).toBe(429);
    expect(db.prepare('SELECT 1 FROM players WHERE id = ?').get(id.Mia)).toBeTruthy();
  });

  test('LU5: schon gelöscht, gefälscht, vom Admin gelöscht, abgelaufen', async () => {
    const weg = [404, 'kind_geloescht'], kurz = r => [r.status, r.body.code];
    expect((await loeschen('Mia')).status).toBe(200);
    expect(kurz(await loeschen('Mia'))).toEqual(weg);
    expect((await loeschen(token.Tom.slice(0, -4) + 'AAA=')).status).toBe(401);
    expect((await ruf('DELETE', `/api/admin/players/${id.Tom}?group=EINS-0001`, { admin: '9001' })).status).toBe(200);
    expect(kurz(await loeschen('Tom'))).toEqual(weg);
    env.PHASE_B_AB = '2027-02-01T06:00:00Z';
    jetzt += 100 * TAG;
    expect(kurz(await loeschen('Ben'))).toEqual([401, 'anmeldung_abgelaufen']);
    db.prepare('DELETE FROM players WHERE id = ?').run(id.Ben);
    expect(kurz(await loeschen('Ben'))).toEqual(weg);
  });

  test('LU6: kommt gleichzeitig etwas für das Kind an, bleibt nie eine Zeile übrig', async () => {
    const { body } = await ruf('GET', '/api/challenge/today?group=EINS-0001');
    const faelle = [
      [() => runde('Mia'), /INSERT INTO blitz_runden/, [404, 'kind_geloescht']],
      [() => ruf('POST', '/api/scores', { wer: 'Mia', body: { challengeId: body.challengeId, score: 1, correctCount: 1 } }), /INSERT INTO scores/, [404, 'kind_geloescht']],
      [() => ruf('POST', '/api/progress', { wer: 'Mia', body: { reiheStats: {} } }), /INSERT INTO progress/, [404, 'kind_geloescht']],
      [() => ruf('POST', '/api/sessions', { wer: 'Mia', body: { gameMode: 'blitz', durationS: 1 } }), /INSERT INTO session/, [404, 'kind_geloescht']],
      [() => duell('Mia', 'Tom'), /INSERT INTO direct_challenges/, [404, 'kind_geloescht']],
      [() => duell('Tom', 'Mia'), /INSERT INTO direct_challenges/, [404, undefined]],
    ];
    for (const [tu, muster, erwartet] of faelle) {
      if (!db.prepare('SELECT 1 FROM players WHERE id = ?').get(id.Mia)) await beitreten('Mia');
      const aus = vorBefehl(muster, async () => { expect((await loeschen('Mia')).status).toBe(200); });
      const r = await tu();
      aus();
      expect([String(muster), r.status, r.body.code]).toEqual([String(muster), ...erwartet]);
      expect(JSON.stringify(alles())).not.toContain(id.Mia);
    }
    // Umgekehrt: Die Runde ist schon da, wenn das Löschen drankommt.
    await beitreten('Mia');
    const aus = vorBefehl(/DELETE FROM blitz_runden/, async () => { await runde('Mia'); await duell('Tom', 'Mia'); await anmelden('Mia'); });
    expect((await loeschen('Mia')).status).toBe(200);
    aus();
    expect(JSON.stringify(alles())).not.toContain(id.Mia);
  });

  test('LU7: ein neues Kind mit demselben Spitznamen beginnt leer', async () => {
    await fuelle('Mia', 'Mia', 'Tom', 'Tom');
    const alt = token.Mia;
    await loeschen('Mia');
    await beitreten('Mia');
    expect((await ruf('GET', '/api/challenges/stand', { wer: 'Mia' })).body).toEqual({ eingehend: [], ausgehend: [], ergebnisse: [], gespielt: [] });
    const r = await ruf('GET', '/api/challenges/stand', { wer: alt });
    expect([r.status, r.body.code]).toEqual([404, 'kind_geloescht']);
    expect((await loeschen(alt)).body.code).toBe('kind_geloescht');
    expect(db.prepare('SELECT 1 FROM players WHERE id = ?').get(id.Mia)).toBeTruthy();
  });

  test('Nach dem Löschen gibt es keine verlängerte Anmeldung', async () => {
    jetzt += 2 * TAG;
    const r = await loeschen('Mia');
    expect([r.status, r.neu]).toEqual([200, null]);
  });

  test('Löscht der Admin ein Kind, sind auch dessen Zähler weg', async () => {
    await falschVonZweiAdressen('Mia'); await falschVonZweiAdressen('Tom');
    await ruf('DELETE', `/api/admin/players/${id.Mia}?group=EINS-0001`, { admin: '9001' });
    expect(zaehler().filter(k => k.includes('"Mia"'))).toEqual([]);
    expect(zaehler().filter(k => k.includes('"Tom"'))).toHaveLength(3);
  });
});

describe('Fristen, zeitgesteuert', () => {
  const TAEGLICH = '43 2 * * *', STUENDLICH = '17 * * * *';
  const lauf = (cron = TAEGLICH) => worker.scheduled({ cron, scheduledTime: jetzt }, env, {});
  const s = text => Math.floor(Date.parse(text) / 1000);
  let nr = 0;
  const blitz = (datum, eingang) => db.prepare(`INSERT INTO blitz_runden (id, player_id, group_id, bereich, datum, score, correct_count, submitted_at)
    VALUES (?, ?, 'g1', 'plus', ?, 1, 1, ?)`).run(`b${++nr} ${datum} ${eingang}`, id.Mia, datum, s(eingang));
  const zeit = (wer, ab) => db.prepare("INSERT INTO session_events VALUES (?, ?, 'blitz', 60, ?)").run(`z${++nr}`, id[wer], ab);
  const lern = (wer, kennung, ab) => db.prepare('INSERT INTO progress_snapshots VALUES (?, ?, ?, ?)').run(kennung, id[wer], ab, JSON.stringify({ k: kennung }));
  const duellZeile = (kennung, status, angelegt, beendet) => db.prepare(`INSERT INTO direct_challenges
    (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct, status, created_at, responded_at)
    VALUES (?, 'g1', ?, ?, 1, '2026-01-01', 1, 1, ?, ?, ?)`).run(kennung, id.Mia, id.Tom, status, s(angelegt), beendet ? s(beendet) : null);
  const ids = t => db.prepare(`SELECT id FROM ${t} ORDER BY id`).all().map(z => z.id);

  test('LU8: Spielzeiten bleiben 90 Tage, je Kind bleibt der neueste Lernstand', async () => {
    const t = Math.floor(jetzt / 1000);
    zeit('Mia', t - 91 * 86400); zeit('Mia', t - 89 * 86400); zeit('Tom', t);
    lern('Mia', 'a', t - 50); lern('Mia', 'c', t - 10); lern('Mia', 'b', t - 10); lern('Tom', 'tom', t - 400 * 86400);
    await lauf();
    expect(db.prepare('SELECT played_at AS p FROM session_events ORDER BY p').all().map(z => z.p)).toEqual([t - 89 * 86400, t]);
    // Zwei in derselben Sekunde: Der später eingetragene ist der neuere.
    expect(ids('progress_snapshots')).toEqual(['b', 'tom']);
  });

  // Vorletzter Tag der Frist: alles da. Tag des Ablaufs, nach deutscher Zeit: weg.
  test.each([
    ['2026-03-10', '2027-03-09T22:30:00Z', '2027-03-10T00:30:00Z'], // 23:30 Uhr und 1:30 Uhr deutscher Zeit
    ['2026-07-10', '2027-07-09T21:30:00Z', '2027-07-09T22:30:00Z'], // Sommerzeit: 23:30 Uhr und 0:30 Uhr
    ['2028-02-29', '2029-02-27T12:00:00Z', '2029-02-28T12:00:00Z'], // den 29. gibt es im Zielmonat nicht
    ['2027-02-28', '2028-02-27T12:00:00Z', '2028-02-28T12:00:00Z'],
    ['2027-03-01', '2028-02-29T12:00:00Z', '2028-03-01T12:00:00Z'],
    ['2026-12-31', '2027-12-30T12:00:00Z', '2027-12-31T12:00:00Z'],
  ])('LU8, LU9: 12 Monate ab dem %s', async (tag, davor, danach) => {
    const mittag = tag + 'T12:00:00Z', spaet = '2099-01-01', alt = '2020-01-01T12:00:00Z';
    blitz(tag, mittag); blitz(spaet, mittag);
    blitz(tag, new Date(Date.parse(mittag) + 30 * TAG).toISOString()); // kam erst Wochen später an
    duellZeile('gespielt', 'completed', alt, mittag);
    duellZeile('abgelehnt', 'declined', alt, mittag);
    duellZeile('offen', 'pending', mittag, null);
    db.prepare("INSERT INTO challenges VALUES ('c', 'g1', ?, 1, '{}')").run(tag);
    db.prepare("INSERT INTO scores VALUES ('s', ?, 'c', 1, 1, ?, 0)").run(id.Mia, s(mittag));
    const zahl = () => ['blitz_runden', 'direct_challenges', 'scores'].map(n);
    jetzt = Date.parse(davor); await lauf();
    expect(zahl()).toEqual([3, 3, 1]);
    jetzt = Date.parse(danach); await lauf();
    expect(zahl()).toEqual([0, 0, 0]);
    expect(n('players')).toBe(3);
  });

  test('LU9: abgelaufene Zähler verschwinden, gesperrte bleiben', async () => {
    await anmelden('Tom', '0000', { ip: '203.0.113.7' });
    for (let i = 0; i < 40; i++) await ruf('POST', '/api/players/join', { ip: '203.0.113.9', body: { groupCode: 'FALSCH', nickname: 'x', pinHash: h('1') } });
    db.prepare("INSERT INTO fehlversuche VALUES ('gesperrt', 0, ?, ?)").run(Math.floor(jetzt / 1000) - 7200, Math.floor(jetzt / 1000) + 7200);
    await lauf();
    expect(n('fehlversuche')).toBeGreaterThan(3);
    jetzt += 3600000;
    await lauf();
    expect(zaehler()).toEqual(['gesperrt']);
  });

  test('Stündlich verschwinden nur abgelaufene Zähler, die großen Tabellen liest nur der tägliche Lauf', async () => {
    blitz('2020-01-01', '2020-01-01T12:00:00Z');
    await anmelden('Tom', '0000');
    jetzt += 2 * 3600000;
    const befehle = [], echt = env.DB;
    env.DB = { ...echt, prepare: sql => { befehle.push(sql); return echt.prepare(sql); } };
    await lauf(STUENDLICH);
    env.DB = echt;
    expect(befehle).toHaveLength(1);
    expect([n('fehlversuche'), n('blitz_runden')]).toEqual([0, 1]);
    await lauf();
    expect(n('blitz_runden')).toBe(0);
  });

  test('LU10: Ein zweiter Lauf ändert nichts, ein Rückstand wird nachgeholt', async () => {
    for (const tag of ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05']) blitz(tag, tag + 'T12:00:00Z');
    await lauf();
    expect(n('blitz_runden')).toBe(4);
    const einmal = alles(); await lauf();
    expect(alles()).toEqual(einmal);
    jetzt += 3 * TAG; await lauf();
    expect(n('blitz_runden')).toBe(1);
  });

  test('LU10: Scheitert ein Teil, laufen die übrigen, und der Fehler wird gemeldet', async () => {
    const protokoll = jest.spyOn(console, 'error').mockImplementation(() => {});
    const fuelleAlt = () => {
      blitz('2025-01-01', '2025-01-01T12:00:00Z'); duellZeile('d' + ++nr, 'pending', '2025-01-01T12:00:00Z');
      zeit('Mia', 1); lern('Mia', 'l' + ++nr, 1); lern('Mia', 'l' + ++nr, 2);
      db.prepare("INSERT INTO fehlversuche VALUES (?, 1, 1, 0)").run('k' + ++nr);
      db.prepare("INSERT OR IGNORE INTO challenges VALUES ('c', 'g1', '2025-01-01', 1, '{}')").run();
      db.prepare("INSERT OR IGNORE INTO scores VALUES ('s', ?, 'c', 1, 1, 1, 0)").run(id.Mia);
    };
    const reste = () => ({ blitz_runden: n('blitz_runden'), direct_challenges: n('direct_challenges'), session_events: n('session_events'),
      progress_snapshots: n('progress_snapshots') - 1, fehlversuche: n('fehlversuche'), scores: n('scores') });
    fuelleAlt(); await lauf();
    const leer = reste();
    expect(Object.values(leer)).toEqual([0, 0, 0, 0, 0, 0]);
    for (const t of Object.keys(leer)) {
      fuelleAlt();
      const aus = stoere(sql => new RegExp(`FROM ${t}\\b`).test(sql));
      protokoll.mockClear();
      await expect(lauf()).rejects.toThrow('gestellter Fehler');
      aus();
      // Das Löschen der Kinder ohne Gruppe räumt selbst in fehlversuche auf und scheitert dann mit.
      expect(protokoll.mock.calls.filter(([m]) => !m.includes('Kinder ohne Gruppe'))).toHaveLength(1);
      const danach = reste();
      expect(danach[t]).toBeGreaterThan(0);
      expect({ ...danach, [t]: 0 }).toEqual(leer);
      await lauf();
      expect(reste()).toEqual(leer);
    }
  });

  test('LU11: Die Admin-Seite zeigt vor und nach dem Lauf dasselbe', async () => {
    const t = Math.floor(jetzt / 1000);
    for (const tage of [0, 3, 6.9, 8, 29, 31, 89, 91, 200]) zeit('Mia', t - tage * 86400);
    lern('Mia', 'b', t - 5); lern('Mia', 'c', t - 5); lern('Mia', 'a', t - 5); lern('Tom', 'x', t - 500 * 86400);
    const seite = async () => (await ruf('GET', '/api/admin/players/EINS-0001', { admin: '9001' })).body;
    const vorher = await seite();
    expect(vorher.players.find(p => p.nickname === 'Mia').reiheStats).toEqual({ k: 'a' });
    await lauf();
    expect(await seite()).toEqual(vorher);
  });

  test('LU12: „gesehen“ für ein gelöschtes Duell ist kein Fehler', async () => {
    duellZeile('weg', 'completed', '2025-01-01T12:00:00Z', '2025-01-02T12:00:00Z');
    await lauf();
    expect(n('direct_challenges')).toBe(0);
    expect((await ruf('POST', '/api/challenges/gesehen', { wer: 'Mia', body: { ids: ['weg'] } })).status).toBe(200);
  });

  test('loesch-vorschau.sql nennt vorab, wie viele Zeilen der Lauf löscht', async () => {
    // Die Abfrage läuft bei Marco und rechnet mit der echten Uhr der Datenbank, hier steht sie auf der Uhr des Tests.
    const sql = require('fs').readFileSync(require('path').join(__dirname, '../../cloudflare/loesch-vorschau.sql'), 'utf8')
      .replaceAll("'now'", `'${new Date(jetzt).toISOString().slice(0, 19)}'`);
    expect(sql).toMatch(/^SELECT/); // ein Kommentar am Anfang („--“) sähe für wrangler wie eine Option aus
    const t = Math.floor(jetzt / 1000);
    for (const tage of [1, 80, 100, 200]) zeit('Mia', t - tage * 86400);
    for (const nr of [1, 2, 3]) lern('Mia', 'k' + nr, t - nr);
    duellZeile('alt', 'pending', '2025-01-01T12:00:00Z', null); duellZeile('neu', 'pending', '2026-12-01T12:00:00Z', null);
    const v = db.prepare(sql).get();
    const tabelle = { spielzeiten: 'session_events', lernstaende: 'progress_snapshots', blitzrunden: 'blitz_runden', duelle: 'direct_challenges', tagesergebnisse: 'scores' };
    const vorher = Object.fromEntries(Object.entries(tabelle).map(([k, tab]) => [k, n(tab)]));
    await lauf();
    for (const [k, tab] of Object.entries(tabelle)) expect([k, v[k], v[k + '_alt']]).toEqual([k, vorher[k], vorher[k] - n(tab)]);
    expect([v.spielzeiten_alt, v.lernstaende_alt, v.duelle_alt].every(x => x > 0)).toBe(true);
  });

  test('Der Zeitplan steht in wrangler.toml', () => {
    const toml = require('fs').readFileSync(require('path').join(__dirname, '../../cloudflare/wrangler.toml'), 'utf8');
    expect(toml).toMatch(/^\[triggers\]\ncrons = \["17 \* \* \* \*", "43 2 \* \* \*"\]$/m);
  });
});
