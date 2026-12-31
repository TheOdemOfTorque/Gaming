// Gruppen schützen, technische Gruppe für den Freundes-Code (G-25, G-26), Testfälle VF1 bis VF15.
// Was Kinder ohne Gruppe dürfen, prüft freunde-rechte.test.js.
// Echter Server-Code, Datenbank im Speicher. Der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { neueUmgebung } = require('./helfer/worker-d1');

const TAG = 86400000, B = '2027-02-01T06:00:00Z', START = Date.parse(B);
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');
const QUELLE = fs.readFileSync(path.join(__dirname, '../../cloudflare/worker.js'), 'utf8');
// Dieselbe Quelle mit einer neuen Adresse, dazu die Liste der Adressen und die reservierte Kennung
const ZUSATZ = "const ADRESSEN = [\n  { methode: 'POST', pfad: '/api/neu', tu: async (r, env) => { await env.DB.prepare(\"INSERT INTO einstellungen VALUES ('neu', '1')\").run(); return json({}); }, ohneZustimmung: true },";
const mod = { exports: {} };
new Function('module', QUELLE.replace('export default {', 'module.exports = {').replace('const ADRESSEN = [', ZUSATZ)
  + "\nmodule.exports.ADRESSEN = ADRESSEN; module.exports.RESERVIERT = typeof RESERVIERTE_GRUPPE === 'undefined' ? 'fehlt' : RESERVIERTE_GRUPPE;")(mod);
const { ADRESSEN, RESERVIERT, ...worker } = mod.exports;
const GEHEIM = 'X9K2-GEHEIM', MASTER = h('master');

let db, env, jetzt, token, id, ip;
async function ruf(methode, pfad, { wer, body, kopf = {} } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...kopf };
  if (wer) headers['X-Player-Token'] = token[wer] || wer;
  const res = await worker.fetch(new Request('https://api.test' + pfad, { method: methode, headers, body: body && JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json(), neu: res.headers.get('X-Neue-Anmeldung') };
}
const unterschrift = msg => crypto.createHmac('sha256', env.TOKEN_SECRET).update(msg).digest('base64');
const tokenFuer = (kind, zeit) => `${kind}:${zeit}:${unterschrift(`${kind}:${zeit}`)}`;
const alles = () => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
  .map(({ name }) => [name, db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all().map(z => ({ ...z }))]));
const ohneZaehler = () => { const a = alles(); delete a.fehlversuche; return a; };
const zaehler = () => db.prepare('SELECT schluessel, anzahl FROM fehlversuche ORDER BY 1').all().map(z => [z.schluessel, z.anzahl]);
const phase = an => { env.PHASE_B_AB = an ? B : undefined; };
const duell = (nr, von, an, { gruppe = 'g1', status = 'pending', am = jetzt / 1000 } = {}) => db.prepare(
  `INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct,
     challenged_score, challenged_correct, status, created_at, responded_at) VALUES (?, ?, ?, ?, 1, '2027-02-01', 100, 10, ?, ?, ?, ?, ?)`
).run(nr, gruppe, id[von], id[an], status === 'completed' ? 50 : null, status === 'completed' ? 5 : null, status, am, status === 'pending' ? null : am);
const PHASEN = [['A', false], ['B', true]];

beforeEach(() => {
  jetzt = START + 3 * TAG; ip = '203.0.113.1'; token = {}; id = {};
  jest.spyOn(Date, 'now').mockImplementation(() => jetzt);
  ({ db, env } = neueUmgebung());
  env.MASTER_ADMIN_PIN_HASH = MASTER;
  const gruppe = db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at, beitritt_zu) VALUES (?, ?, ?, ?, 0, ?)');
  gruppe.run('g1', 'EINS-0001', 'Gruppe 1', h('9001'), 0);
  gruppe.run('g2', 'ZWEI-0002', 'Gruppe 2', h('9002'), 0);
  // Sie steht schon in schema.sql. Hier mit bekanntem Code und einer PIN, die trotzdem nie gelten darf.
  db.prepare("UPDATE groups SET code = ?, name = 'Technik', admin_pin_hash = ? WHERE id = ?").run(GEHEIM, h('9003'), RESERVIERT);
  for (const [wer, g] of [['Mia', 'g1'], ['Tom', 'g1'], ['Eva', 'g2'], ['Leo', 'g2'], ['Ida', RESERVIERT], ['Jan', RESERVIERT]]) {
    id[wer] = `k-${wer.toLowerCase()}`;
    db.prepare(`INSERT INTO players (id, group_id, nickname, pin_hash, created_at, zustimmung_at, zustimmung_fassung)
      VALUES (?, ?, ?, ?, 0, 1, 'eltern-1')`).run(id[wer], g, wer, h('1111'));
    token[wer] = tokenFuer(id[wer], jetzt - 2 * TAG); // alt genug zum Verlängern
  }
});
afterEach(() => jest.restoreAllMocks());

describe('G-25: Gruppe mit Duellen aus anderen Gruppen löschen', () => {
  const loesche = () => ruf('DELETE', '/api/admin/group/EINS-0001', { kopf: { 'X-Admin-Pin': h('9001') } });
  async function fuelle() {
    let nr = 0;
    for (const gruppe of ['g1', 'g2', RESERVIERT]) for (const status of ['pending', 'completed', 'declined']) {
      duell(`d${nr++}`, 'Mia', 'Eva', { gruppe, status }); duell(`d${nr++}`, 'Eva', 'Mia', { gruppe, status });
    }
    duell('bleibt', 'Eva', 'Leo', { gruppe: 'g2' });
    for (const [a, b] of [['Eva', 'Mia'], ['Eva', 'Leo']]) {
      db.prepare('INSERT INTO freundschaften (id, a_id, b_id, created_at) VALUES (?, ?, ?, 0)').run(a + b, id[a], id[b]);
      db.prepare('INSERT INTO freundes_codes (player_id, wert, gueltig_bis) VALUES (?, ?, ?)').run(id[b], 'wert-' + b, jetzt);
    }
    for (const [wer, code] of [['Mia', 'EINS-0001'], ['Eva', 'ZWEI-0002']]) {
      const { body } = await ruf('GET', `/api/challenge/today?group=${code}`, { wer });
      await ruf('POST', '/api/scores', { wer, body: { challengeId: body.challengeId, score: 5, correctCount: 1 } });
      await ruf('POST', '/api/blitz-runden', { wer, body: { bereich: 'plus', datum: '2027-02-04', score: 100, correctCount: 10 } });
      await ruf('POST', '/api/progress', { wer, body: { reiheStats: { 7: 1 } } });
      await ruf('POST', '/api/sessions', { wer, body: { gameMode: 'blitz', durationS: 60 } });
      for (const nickname of [wer, 'Unbekannt']) await ruf('POST', '/api/players/auth', { body: { groupCode: code, nickname, pinHash: h('0000') } });
      // Von einer anderen Adresse: Die richtige PIN beim Löschen leert nur den eigenen Zähler.
      await ruf('POST', '/api/admin/anmelden', { body: { groupCode: code, pinHash: h('0000') }, kopf: { 'CF-Connecting-IP': '203.0.113.9' } });
    }
    // Der Server nimmt für die Tages-Aufgabe einer Gruppe auch das Ergebnis eines fremden Kindes an.
    const { id: aufgabe } = db.prepare("SELECT id FROM challenges WHERE group_id = 'g1'").get();
    expect((await ruf('POST', '/api/scores', { wer: 'Leo', body: { challengeId: aufgabe, score: 5, correctCount: 1 } })).status).toBe(200);
  }
  const zuGruppe1 = z => ['g1', 'k-mia', 'k-tom', 'EINS-0001'].some(x => Object.values(z).some(w => String(w).includes(x)));

  test('VF1, VF2: Alles zu Gruppe 1 ist weg, der Rest steht Zeile für Zeile da', async () => {
    await fuelle();
    const vorher = alles(), tagesaufgaben = vorher.challenges.filter(zuGruppe1).map(c => c.id);
    expect(Object.entries(vorher).filter(([t, z]) => t !== 'einstellungen' && !z.some(zuGruppe1)).map(([t]) => t)).toEqual([]);
    expect((await loesche()).status).toBe(200);
    const nachher = alles();
    expect(Object.values(nachher).flat().filter(zuGruppe1)).toEqual([]);
    // Der Zähler je Internet-Adresse ändert sich mit jeder PIN.
    const rest = a => Object.entries(a).map(([t, z]) => [t, z.filter(x => !zuGruppe1(x) && !tagesaufgaben.includes(x.challenge_id)
      && !(t === 'fehlversuche' && x.schluessel.startsWith('["ip"')))]);
    expect(rest(nachher)).toEqual(rest(vorher));
    expect(nachher.direct_challenges.map(d => d.id)).toEqual(['bleibt']);
  });

  test('Zähler einer Gruppe, deren Code nur genauso anfängt, bleiben', async () => {
    db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g9', 'EINS-00010', 'Andere', ?, 0)").run(h('9001'));
    for (const code of ['EINS-0001', 'EINS-00010']) {
      await ruf('POST', '/api/players/auth', { body: { groupCode: code, nickname: 'Unbekannt', pinHash: h('0000') } });
      await ruf('POST', '/api/admin/anmelden', { body: { groupCode: code, pinHash: h('0000') }, kopf: { 'CF-Connecting-IP': '203.0.113.9' } });
    }
    const zu = code => zaehler().filter(([k]) => k.includes(`"${code}"`)), vorher = zu('EINS-00010');
    expect(vorher.length).toBeGreaterThanOrEqual(4);
    expect(zu('EINS-0001').length).toBe(vorher.length);
    expect((await loesche()).status).toBe(200);
    expect([zu('EINS-0001'), zu('EINS-00010')]).toEqual([[], vorher]);
  });

  test('VF3: Scheitert ein Löschbefehl, bleibt alles stehen, und der zweite Versuch gelingt', async () => {
    await fuelle();
    const vorher = ohneZaehler(), echt = env.DB;
    jest.spyOn(console, 'error').mockImplementation(() => {});
    let anzahl = 0;
    for (let k = 0; ; k++) {
      env.DB = { prepare: echt.prepare, batch: l => {
        anzahl = l.length;
        return echt.batch(l.map((s, i) => (i === k ? { _sync() { throw new Error('gestellter Fehler'); } } : s)));
      } };
      const r = await loesche();
      if (k >= anzahl) { expect(r.status).toBe(200); break; }
      expect([k, r.status]).toEqual([k, 500]);
      expect(ohneZaehler()).toEqual(vorher);
    }
    env.DB = echt;
    expect(anzahl).toBeGreaterThan(5);
  });

  test('VF4: Eva hatte das Duell offen: Es fehlt, spielen und ablehnen melden „beendet“', async () => {
    duell('d1', 'Mia', 'Eva', { gruppe: 'g2' }); duell('d2', 'Eva', 'Mia', { gruppe: 'g2', status: 'completed' });
    expect((await ruf('GET', '/api/challenges/stand', { wer: 'Eva' })).body.eingehend).toHaveLength(1);
    expect((await loesche()).status).toBe(200);
    expect((await ruf('GET', '/api/challenges/stand', { wer: 'Eva' })).body).toEqual({ eingehend: [], ausgehend: [], ergebnisse: [], gespielt: [] });
    for (const [weg, body] of [['respond', { score: 1, correctCount: 1 }], ['ablehnen', {}]]) {
      const r = await ruf('POST', `/api/challenges/d1/${weg}`, { wer: 'Eva', body });
      expect([r.status, r.body.code]).toEqual([404, 'duell_beendet']);
    }
    expect((await ruf('POST', '/api/challenges/gesehen', { wer: 'Eva', body: { ids: ['d2'] } })).status).toBe(200);
  });

  test.each(['Admin', 'selbst'])('VF5: Nur Mia löschen (%s), Eva bleibt', async wie => {
    duell('d1', 'Mia', 'Eva', { gruppe: 'g2' });
    const r = wie === 'Admin' ? await ruf('DELETE', '/api/admin/players/k-mia?group=EINS-0001', { kopf: { 'X-Admin-Pin': h('9001') } })
      : await ruf('POST', '/api/players/loeschen', { wer: 'Mia', body: { pinHash: h('1111') } });
    expect(r.status).toBe(200);
    expect(db.prepare('SELECT nickname FROM players WHERE group_id != ? ORDER BY 1').all(RESERVIERT).map(z => z.nickname)).toEqual(['Eva', 'Leo', 'Tom']);
  });
});

test('Eine neue PIN während der Zustimmung beendet die alte Anmeldung, es entsteht keine frische', async () => {
  db.exec("UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = 'k-mia'");
  const echt = env.DB;
  let gesetzt = 0;
  // Zwischen dem Lesen des Kindes und der Antwort der Datenbank setzt der Admin die PIN neu.
  env.DB = { batch: echt.batch, prepare: sql => {
    const st = echt.prepare(sql);
    if (gesetzt || !/SELECT id, group_id, anmeldung_ab/.test(sql)) return st;
    const first = st.first;
    st.first = async () => {
      const kind = await first(); gesetzt = 1; jetzt += 50;
      gesetzt = (await ruf('POST', '/api/admin/players/k-mia/pin?group=EINS-0001', { body: { pinHash: h('2222') }, kopf: { 'X-Admin-Pin': h('9001') } })).status;
      jetzt += 50;
      return kind;
    };
    return st;
  } };
  const r = await ruf('POST', '/api/players/zustimmung', { wer: 'Mia', body: { fassung: 'eltern-1' } });
  env.DB = echt;
  expect([gesetzt, r.status, !!r.neu]).toEqual([200, 200, true]);
  const danach = await ruf('GET', '/api/players', { wer: r.neu });
  expect([danach.status, danach.body.code]).toEqual([401, 'anmeldung_abgelaufen']);
});

test('Scheitert die Datenbank beim Prüfen der Anmeldung, geht die Anfrage nicht weiter', async () => {
  const echt = env.DB, vorher = ohneZaehler();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  env.DB = { batch: echt.batch, prepare: sql => {
    if (/SELECT id, group_id, anmeldung_ab/.test(sql)) throw new Error('gestellter Fehler');
    return echt.prepare(sql);
  } };
  const r = await ruf('POST', '/api/players/join', { wer: 'Ida', body: { groupCode: 'EINS-0001', nickname: 'Neu', pinHash: h('1'), zustimmung: 'eltern-1' } });
  env.DB = echt;
  expect(r.status).toBe(500);
  expect(ohneZaehler()).toEqual(vorher);
});

describe('G-26: Die reservierte Gruppe ist für alle unbekannt', () => {
  // Alle Aufrufe der Verwaltung für einen Code
  const AUFRUFE = [
    ['GET', c => `/api/admin/group/${c}`], ['GET', c => `/api/admin/players/${c}`], ['GET', c => `/api/admin/herausforderungen/${c}`],
    ['POST', c => `/api/admin/beitritt/${c}`, { zu: false }], ['POST', c => `/api/admin/players/k-ida/pin?group=${c}`, { pinHash: h('2222') }],
    ['DELETE', c => `/api/admin/group/${c}`], ['DELETE', c => `/api/admin/players/k-ida?group=${c}`],
    ['DELETE', c => `/api/admin/scores/${c}?date=2027-02-01`], ['GET', c => `/api/leaderboard/${c}`],
  ];
  // Antwort und Zähler, mit einem gemeinsamen Platzhalter für den Code, jedes Mal von vorn
  async function wirkung(code, tu) {
    db.exec('DELETE FROM fehlversuche');
    const r = await tu(code), glatt = x => JSON.parse(JSON.stringify(x).split(code).join('CODE'));
    return glatt([r.status, r.body, zaehler()]);
  }

  test('VF6: Verwaltung mit jeder PIN und mit der Master-Anmeldung', async () => {
    const master = (await ruf('POST', '/api/super/anmelden', { body: { masterPinHash: MASTER } })).body.anmeldung;
    const eins = (await ruf('POST', '/api/admin/anmelden', { body: { groupCode: 'EINS-0001', pinHash: h('9001') } })).body.anmeldung;
    expect([master, eins].every(Boolean)).toBe(true);
    const vorher = ohneZaehler();
    const koepfe = [...['0000', '9001', 'master', '9003'].map(p => ({ 'X-Admin-Pin': h(p) })), { 'X-Verwaltung': master }, { 'X-Verwaltung': eins }];
    for (const [methode, pfad, body] of AUFRUFE) for (const kopf of koepfe) {
      const tu = code => ruf(methode, pfad(code), { body, kopf });
      const r = await wirkung(GEHEIM, tu);
      expect([methode, pfad('CODE'), r]).toEqual([methode, pfad('CODE'), await wirkung('GIBT-ES-NICHT', tu)]);
      expect(r[0]).toBeGreaterThanOrEqual(400);
    }
    for (const pin of ['0000', '9003']) {
      const tu = groupCode => ruf('POST', '/api/admin/anmelden', { body: { groupCode, pinHash: h(pin) } });
      const r = await wirkung(GEHEIM, tu);
      expect(r).toEqual(await wirkung('GIBT-ES-NICHT', tu));
      expect(r[0]).toBe(403);
    }
    for (const [m, p, body] of [['DELETE', 'k-ida'], ['POST', 'k-ida/pin', { pinHash: h('2222') }]]) {
      const r = await ruf(m, `/api/admin/players/${p}?group=EINS-0001`, { body, kopf: { 'X-Verwaltung': master } });
      expect([r.status, r.body.error]).toEqual([404, 'Player not found']);
    }
    expect((await ruf('GET', '/api/super/gruppen', { kopf: { 'X-Verwaltung': master } })).body.gruppen.map(g => g.code).sort()).toEqual(['EINS-0001', 'ZWEI-0002']);
    expect(ohneZaehler()).toEqual(vorher);
  });

  test('VF7: Sie steht nicht in den anstehenden Löschungen', async () => {
    phase(true);
    db.prepare("INSERT INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(START));
    db.exec("UPDATE players SET zustimmung_at = NULL WHERE nickname IN ('Mia', 'Ida')");
    jetzt = Date.parse('2028-01-22T12:00:00Z');
    const r = await ruf('POST', '/api/super/anmelden', { body: { masterPinHash: MASTER } });
    const { body } = await ruf('GET', '/api/admin/loeschungen', { kopf: { 'X-Verwaltung': r.body.anmeldung } });
    expect(body.gruppen.map(g => [g.code, g.anzahl])).toEqual([['EINS-0001', 1]]);
  });

  describe.each(PHASEN)('Phase %s', (name, an) => {
    beforeEach(() => phase(an));

    test('VF8: beitreten, anmelden, Rangliste und Tages-Aufgabe', async () => {
      const vorher = ohneZaehler();
      const wege = {
        beitreten: groupCode => ruf('POST', '/api/players/join', { body: { groupCode, nickname: 'Neu', pinHash: h('1'), zustimmung: 'eltern-1' } }),
        anmelden: groupCode => ruf('POST', '/api/players/auth', { body: { groupCode, nickname: 'Ida', pinHash: h('1111') } }),
        rangliste: c => ruf('GET', `/api/leaderboard/${c}`), 'rangliste Woche': c => ruf('GET', `/api/leaderboard/${c}?zeitraum=woche`),
        'rangliste Tom': c => ruf('GET', `/api/leaderboard/${c}`, { wer: 'Tom' }),
        aufgabe: c => ruf('GET', `/api/challenge/today?group=${c}`), 'aufgabe Tom': c => ruf('GET', `/api/challenge/today?group=${c}`, { wer: 'Tom' }),
      };
      for (const zu of [1, 0]) {
        db.prepare('UPDATE groups SET beitritt_zu = ? WHERE id = ?').run(zu, RESERVIERT);
        for (const [weg, tu] of Object.entries(wege)) {
          const r = await wirkung(GEHEIM, tu);
          expect([weg, r]).toEqual([weg, await wirkung('GIBT-ES-NICHT', tu)]);
          expect(r[0]).toBeGreaterThanOrEqual(400);
        }
      }
      db.prepare('UPDATE groups SET beitritt_zu = 1 WHERE id = ?').run(RESERVIERT);
      expect(ohneZaehler()).toEqual(vorher);
      db.exec('DELETE FROM fehlversuche');
      const status = [];
      for (let i = 0; i < 41; i++) status.push((await wege.beitreten(GEHEIM)).status);
      expect([status.slice(0, 40).every(s => s === 404), status[40]]).toEqual([true, 429]);
    });

    test('VF9: Ida kommt nur an die ausdrücklich erlaubten Adressen, auch nicht an neue, nichts ändert sich', async () => {
      const pfade = ADRESSEN.flatMap(a => {
        if (typeof a.pfad === 'string') return [a.pfad];
        const beispiele = ['/api/leaderboard/' + GEHEIM, '/api/leaderboard/EINS-0001', '/api/challenges/d1/ablehnen', '/api/challenges/d1/respond',
          '/api/groups', '/api/super/gruppen', '/api/admin/group/EINS-0001'].filter(p => a.pfad.test(p));
        expect([String(a.pfad), beispiele.length > 0]).toEqual([String(a.pfad), true]);
        return beispiele;
      });
      expect(pfade).toContain('/api/neu');
      duell('d1', 'Tom', 'Ida', { gruppe: RESERVIERT });
      const vorher = alles();
      for (const pfad of pfade) {
        const methoden = [...new Set(ADRESSEN.filter(a => !a.ohneGruppe && (typeof a.pfad === 'string' ? a.pfad === pfad : a.pfad.test(pfad))).map(a => a.methode || 'GET'))];
        const varianten = pfad === '/api/challenge/today' ? [`?group=${GEHEIM}`, '?group=EINS-0001', ''] : [''];
        for (const methode of methoden) for (const v of varianten) {
          const r = await ruf(methode, pfad + v, { wer: 'Ida', body: methode === 'GET' ? undefined
            : { groupCode: 'EINS-0001', nickname: 'Neu', pinHash: h('1111'), zustimmung: 'eltern-1', fassung: 'eltern-1', score: 1, correctCount: 1, ids: ['d1'] } });
          expect([methode, pfad + v, r.status, r.body.code, r.neu]).toEqual([methode, pfad + v, 403, 'keine_gruppe', null]);
        }
      }
      expect(alles()).toEqual(vorher);
    });

    test('Für andere Kinder bleibt alles, auch die Verlängerung nur dort, wo es sie gab', async () => {
      const r = await ruf('GET', '/api/players', { wer: 'Tom' });
      expect([r.status, r.body.players.map(p => p.nickname), !!r.neu]).toEqual([200, ['Mia'], true]);
      const beitritt = await ruf('POST', '/api/players/join', { wer: 'Tom', body: { groupCode: 'EINS-0001', nickname: 'Neu', pinHash: h('1'), zustimmung: 'eltern-1' } });
      expect([beitritt.status, beitritt.neu]).toEqual([200, null]);
    });
  });

  test('VF10: Ohne Gruppe gilt die Anmeldung 365 Tage. Beendet 401, ohne Zustimmung 503, gefälscht 401, gelöscht 404', async () => {
    phase(true);
    const kurz = async () => { const r = await ruf('GET', '/api/challenges/stand', { wer: 'Ida' }); return [r.status, r.body.code, r.body.loeschtag]; };
    const heute = jetzt;
    jetzt += 200 * TAG; expect(await kurz()).toEqual([200, undefined, undefined]);
    jetzt += 164 * TAG; expect(await kurz()).toEqual([401, 'anmeldung_abgelaufen', undefined]); jetzt = heute;
    db.prepare("UPDATE players SET anmeldung_ab = ? WHERE id = 'k-ida'").run(jetzt); expect(await kurz()).toEqual([401, 'anmeldung_abgelaufen', undefined]);
    db.exec("UPDATE players SET anmeldung_ab = NULL, zustimmung_at = NULL WHERE id = 'k-ida'"); expect(await kurz()).toEqual([503, 'zustimmung_fehlt', expect.any(String)]);
    expect((await ruf('GET', '/api/challenges/stand', { wer: 'k-ida:1:falsch' })).status).toBe(401);
    db.exec("DELETE FROM players WHERE id = 'k-ida'");
    expect(await kurz()).toEqual([404, 'kind_geloescht', undefined]);
  });

  test('VF11: Niemand kann Ida herausfordern, sie steht in keiner Auswahl', async () => {
    const forder = challengedNickname => ruf('POST', '/api/challenges', { wer: 'Tom', body: { challengedNickname, seed: 1, seedDate: '2027-02-01', score: 1, correctCount: 1 } });
    const [ida, niemand] = [await forder('Ida'), await forder('Niemand')];
    expect([ida.status, ida.body]).toEqual([404, niemand.body]);
    for (const pfad of ['/api/players', '/api/leaderboard/EINS-0001?zeitraum=woche']) {
      expect(JSON.stringify((await ruf('GET', pfad, { wer: 'Tom' })).body)).not.toMatch(/Ida|Jan/);
    }
    for (const wer of ['Ida', 'Jan']) expect((await ruf('GET', '/api/players', { wer })).status).toBe(403);
  });

  test.each(PHASEN)('VF12: Ein bestehendes Duell von Ida kann Tom sehen, spielen und ablehnen (Phase %s)', async (name, an) => {
    phase(an);
    duell('d1', 'Ida', 'Tom', { gruppe: RESERVIERT }); duell('d2', 'Ida', 'Tom', { gruppe: RESERVIERT });
    expect((await ruf('GET', '/api/challenges/stand', { wer: 'Tom' })).body.eingehend.map(d => d.challenger_nickname)).toEqual(['Ida', 'Ida']);
    const r = await ruf('POST', '/api/challenges/d1/respond', { wer: 'Tom', body: { score: 200, correctCount: 11 } });
    expect([r.status, r.body.theirNickname]).toEqual([200, 'Ida']);
    expect((await ruf('POST', '/api/challenges/d2/ablehnen', { wer: 'Tom', body: {} })).status).toBe(200);
  });

  test('VF13: Der tägliche Lauf lässt Gruppe und Kinder mit Zustimmung stehen', async () => {
    phase(true);
    db.prepare("INSERT INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(START));
    db.prepare("INSERT INTO players (id, group_id, nickname, pin_hash, created_at) VALUES ('k-ohne', ?, 'Ohne', '', 0)").run(RESERVIERT);
    duell('alt', 'Ida', 'Tom', { gruppe: RESERVIERT });
    jetzt = START + 396 * TAG;
    db.prepare("UPDATE players SET zuletzt_at = ? WHERE nickname IN ('Ida', 'Jan')").run(jetzt / 1000 - 86400);
    await worker.scheduled({ cron: '43 2 * * *' }, env, {});
    expect(db.prepare('SELECT nickname FROM players WHERE group_id = ? ORDER BY 1').all(RESERVIERT).map(z => z.nickname)).toEqual(['Ida', 'Jan']);
    expect(db.prepare('SELECT COUNT(*) n FROM groups').get().n).toBe(3);
    expect(db.prepare('SELECT COUNT(*) n FROM direct_challenges').get().n).toBe(0);
  });

  test('VF14: PIN-Werte umstellen und leeren wird fertig, danach bleibt sie unbekannt', async () => {
    const umstellen = await ruf('POST', '/api/admin/pin-umstellung', { body: { masterPinHash: MASTER } });
    expect(umstellen.body).toEqual({ umgestellt: 6, fehlen: 0 }); // zwei Gruppen, vier Kinder
    expect((await ruf('POST', '/api/admin/pin-altwerte-leeren', { body: { masterPinHash: MASTER } })).body).toEqual({ geleert: true });
    expect((await ruf('GET', `/api/admin/group/${GEHEIM}`, { kopf: { 'X-Admin-Pin': h('9003') } })).status).toBe(404);
    const auth = await ruf('POST', '/api/players/auth', { body: { groupCode: GEHEIM, nickname: 'Ida', pinHash: h('1111') } });
    expect([auth.status, auth.body]).toEqual([404, { error: 'Group not found' }]);
  });

  test('VF15: Nur Schema und Migration legen die Gruppe an, der Server nie', () => {
    const ordner = path.join(__dirname, '../../cloudflare');
    const sql = [path.join(ordner, 'schema.sql'), ...fs.readdirSync(path.join(ordner, 'migrations')).map(d => path.join(ordner, 'migrations', d))];
    expect(RESERVIERT).not.toBe('fehlt');
    expect(sql.filter(d => fs.readFileSync(d, 'utf8').includes(RESERVIERT)).map(d => path.basename(d))).toEqual(['schema.sql', '2026-12-30-freunde.sql']);
    expect(QUELLE.match(/INSERT INTO groups/g)).toHaveLength(1);
  });
});
