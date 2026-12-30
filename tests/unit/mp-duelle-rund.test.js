// Duelle rund machen, Server: ablehnen, Stand in einer Antwort, „gesehen“, Grenze für offene Duelle.
// Spec „Duelle rund machen Design“, Testfälle HU1 bis HU18. Der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const { neueUmgebung, ladeWorker, STAND_2_17 } = require('./helfer/worker-d1');

const TAG = 86400, JETZT = 1798329600; // 27.12.2026
const DATEIEN = ['2026-12-27-duelle-1-gesehen.sql', '2026-12-27-duelle-2-indizes.sql', '2026-12-27-duelle-3-altbestand.sql',
  '2026-12-27-gruppen-1-schutz.sql', '2026-12-27-gruppen-2-zustimmung.sql', '2026-12-30-freunde.sql']; // die letzten drei braucht der heutige Server
const spieleEin = (db, i) => db.exec(fs.readFileSync(path.join(__dirname, '../../cloudflare/migrations', DATEIEN[i - 1]), 'utf8'));

let db, env, worker, token;
const uhr = sek => jest.spyOn(Date, 'now').mockReturnValue(sek * 1000);
async function ruf(wer, methode, pfad, body) {
  const headers = { 'Content-Type': 'application/json', ...(wer ? { 'X-Player-Token': token[wer] } : {}) };
  const res = await worker.fetch(new Request('https://api.test' + pfad, { method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json() };
}
async function richteEin(ordner) {
  ({ db, env, worker } = neueUmgebung(ordner));
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g2','ANDR-0002','Andere','x',0)").run();
  token = {};
  for (const [name, code] of [['Tom', 'TEST-0001'], ['Mia', 'TEST-0001'], ['Ben', 'TEST-0001'], ['Eva', 'ANDR-0002'], ['Udo', 'ANDR-0002']]) {
    token[name] = (await ruf(null, 'POST', '/api/players/join', { groupCode: code, nickname: name, pinHash: 'PINWERT' })).body.token;
  }
}
beforeEach(async () => { uhr(JETZT); await richteEin(); });
afterEach(() => jest.restoreAllMocks());

const fordere = (von, an, richtig = 12, punkte = 180) =>
  ruf(von, 'POST', '/api/challenges', { challengedNickname: an, seed: 1, seedDate: '2026-12-27', score: punkte, correctCount: richtig, reihenConfig: { alleReihen: true, rechenart: 'mult' } });
const neu = async (...a) => (await fordere(...a)).body.id;
const spiele = (wer, id, richtig = 9, punkte = 130) => ruf(wer, 'POST', `/api/challenges/${id}/respond`, { score: punkte, correctCount: richtig });
const lehneAb = (wer, id) => ruf(wer, 'POST', `/api/challenges/${id}/ablehnen`);
const gesehen = (wer, body) => ruf(wer, 'POST', '/api/challenges/gesehen', body);
const stand = async wer => (await ruf(wer, 'GET', '/api/challenges/stand')).body;
const zeile = id => ({ ...db.prepare('SELECT * FROM direct_challenges WHERE id = ?').get(id) });
const setze = (id, felder) => Object.entries(felder).forEach(([k, v]) => db.prepare(`UPDATE direct_challenges SET ${k} = ? WHERE id = ?`).run(v, id));
const anzahl = () => db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n;
const BEENDET = { status: 404, body: { error: 'Challenge not found or already completed', code: 'duell_beendet' } };

describe('Ablehnen', () => {
  test('HU1: nur das herausgeforderte Kind kann ablehnen', async () => {
    const id = await neu('Tom', 'Mia');
    const vorher = zeile(id);
    for (const wer of ['Tom', 'Ben', 'Eva']) expect(await lehneAb(wer, id)).toEqual(BEENDET);
    expect(await lehneAb('Mia', 'gibt-es-nicht')).toEqual(BEENDET);
    expect((await lehneAb(null, id)).status).toBe(401);
    expect((await ruf(null, 'GET', '/api/challenges/stand')).status).toBe(401);
    expect((await gesehen(null, { ids: [id] })).status).toBe(401);
    expect(zeile(id)).toEqual(vorher);
    uhr(JETZT + 5);
    expect((await lehneAb('Mia', id)).status).toBe(200);
    expect(zeile(id)).toEqual({ ...vorher, status: 'declined', responded_at: JETZT + 5 });
  });

  test('HU2: Ein beendetes Duell bleibt, wie es ist', async () => {
    const gespielt = await neu('Tom', 'Mia'), abgelehnt = await neu('Tom', 'Mia');
    await spiele('Mia', gespielt); await lehneAb('Mia', abgelehnt);
    const vorher = [zeile(gespielt), zeile(abgelehnt)];
    uhr(JETZT + 60);
    expect(await lehneAb('Mia', gespielt)).toEqual(BEENDET);
    expect(await spiele('Mia', abgelehnt)).toEqual(BEENDET);
    expect(await lehneAb('Mia', abgelehnt)).toEqual(BEENDET);
    expect([zeile(gespielt), zeile(abgelehnt)]).toEqual(vorher);
  });

  // Vor dem Speichern der ersten Anfrage läuft die zweite ganz durch.
  test.each([['spielen', 'ablehnen'], ['ablehnen', 'spielen']])('HU3: %s und %s gleichzeitig: genau eines gewinnt', async (langsam, schnell) => {
    const tu = { spielen: id => spiele('Mia', id), ablehnen: id => lehneAb('Mia', id) };
    const id = await neu('Tom', 'Mia');
    const echt = env.DB.prepare;
    let andere = null;
    env.DB.prepare = sql => {
      const st = echt(sql);
      if (/UPDATE direct_challenges/.test(sql) && !andere) {
        andere = tu[schnell];
        const run = st.run;
        st.run = async () => { andere = await andere(id); return run(); };
      }
      return st;
    };
    expect(await tu[langsam](id)).toEqual(BEENDET);
    expect(andere.status).toBe(200);
    expect(zeile(id)).toMatchObject(schnell === 'ablehnen' ? { status: 'declined', challenged_score: null, challenged_correct: null } : { status: 'completed', challenged_score: 130, challenged_correct: 9 });
  });

  test('HU4: Ist das angemeldete Kind gelöscht, fehlt der Zusatz „duell_beendet“', async () => {
    const id = await neu('Tom', 'Mia');
    db.prepare("DELETE FROM direct_challenges").run();
    db.prepare("DELETE FROM players WHERE nickname = 'Mia'").run();
    for (const r of [await spiele('Mia', id), await lehneAb('Mia', id)]) {
      expect(r.status).toBe(404);
      expect(r.body.code).toBe('kind_geloescht');
    }
  });
});

describe('Ergebnisse in „stand“', () => {
  test.each([[12, 180, 9, 200, 'won', 'lost'], [9, 200, 12, 130, 'lost', 'won'], [12, 180, 12, 180, 'tied', 'tied'], [12, 180, 12, 170, 'won', 'lost'], [12, 170, 12, 180, 'lost', 'won']])(
    'HU5: Tom %i richtig und %i Punkte, Mia %i und %i: Tom %s, Mia %s', async (tr, tp, mr, mp, tom, mia) => {
      const id = await neu('Tom', 'Mia', tr, tp);
      expect((await spiele('Mia', id, mr, mp)).body.result).toBe(mia);
      expect((await stand('Tom')).ergebnisse).toEqual([{ id, challenged_nickname: 'Mia', status: 'completed', result: tom,
        myCorrect: tr, theirCorrect: mr, myScore: tp, theirScore: mp, responded_at: JETZT, neu: true }]);
    });

  test('HU5: abgelehnt: ohne Ausgang und ohne Zahlen des anderen Kindes', async () => {
    const id = await neu('Tom', 'Mia');
    await lehneAb('Mia', id);
    expect((await stand('Tom')).ergebnisse).toEqual([{ id, challenged_nickname: 'Mia', status: 'declined', myCorrect: 12, myScore: 180, responded_at: JETZT, neu: true }]);
  });

  test('HU6: Gesehene verschwinden nach 14 Tagen, ungesehene bleiben', async () => {
    const ids = {};
    for (const [name, alter, ges] of [['jungGesehen', 14 * TAG - 1, 1], ['jung', 14 * TAG - 1, null], ['altGesehen', 14 * TAG + 1, 1], ['alt', 14 * TAG + 1, null], ['genauGesehen', 14 * TAG, 1]]) {
      const id = await neu('Tom', 'Mia');
      await lehneAb('Mia', id);
      setze(id, { responded_at: JETZT - alter, gesehen_at: ges });
      ids[id] = name;
    }
    const e = (await stand('Tom')).ergebnisse;
    expect(Object.fromEntries(e.map(x => [ids[x.id], x.neu]))).toEqual({ jungGesehen: false, jung: true, alt: true });
  });

  test('HU7: höchstens 20, neueste zuerst', async () => {
    const ids = [];
    for (let i = 0; i < 25; i++) { const id = await neu('Tom', 'Mia'); uhr(JETZT + i); await lehneAb('Mia', id); ids.push(id); }
    expect((await stand('Tom')).ergebnisse.map(e => e.id)).toEqual(ids.slice(5).reverse());
  });

  test('HU15: Das herausgeforderte Kind hat das Ergebnis nicht unter „ergebnisse“ (ältere Apps zeigten es falsch herum an)', async () => {
    const id = await neu('Tom', 'Mia');
    await spiele('Mia', id);
    expect(await stand('Mia')).toMatchObject({ eingehend: [], ausgehend: [], ergebnisse: [] });
    expect((await stand('Tom')).ergebnisse).toHaveLength(1);
  });

  test('HU14: Stand zeigt nur eigene Duelle, keine Kennungen, PIN-Werte oder Gruppen-Codes', async () => {
    const offen = await neu('Tom', 'Mia'), rein = await neu('Ben', 'Tom'), fertig = await neu('Tom', 'Ben');
    await spiele('Ben', fertig);
    for (const [a, b] of [['Mia', 'Ben'], ['Ben', 'Mia'], ['Eva', 'Udo']]) { await neu(a, b); await spiele(b, await neu(a, b)); }
    const s = await stand('Tom');
    expect([s.eingehend, s.ausgehend, s.ergebnisse].map(l => l.map(x => x.id))).toEqual([[rein], [offen], [fertig]]);
    // Gleicher Aufbau wie die alten Antworten
    expect(s.eingehend).toEqual((await ruf('Tom', 'GET', '/api/challenges/pending')).body.challenges);
    expect(s.ausgehend).toEqual((await ruf('Tom', 'GET', '/api/challenges/outgoing')).body.challenges);
    const text = JSON.stringify(s);
    db.prepare('SELECT id FROM players').all().forEach(p => expect(text).not.toContain(p.id));
    ['PINWERT', 'TEST-0001', 'ANDR-0002', '"g1"'].forEach(x => expect(text).not.toContain(x));
  });
});

describe('gesehen', () => {
  test('HU8: wirkt nur auf eigene beendete, der erste Zeitpunkt bleibt', async () => {
    const meins = await neu('Tom', 'Mia'), offen = await neu('Tom', 'Mia'), fremd = await neu('Mia', 'Ben'), anMich = await neu('Ben', 'Tom');
    await spiele('Mia', meins); await spiele('Ben', fremd); await spiele('Tom', anMich);
    const ids = [meins, offen, fremd, 'gibt-es-nicht', anMich];
    uhr(JETZT + 10);
    expect((await gesehen('Tom', { ids })).status).toBe(200);
    expect([meins, offen, fremd, anMich].map(i => zeile(i).gesehen_at)).toEqual([JETZT + 10, null, null, null]);
    uhr(JETZT + 20);
    await gesehen('Tom', { ids });
    expect(zeile(meins).gesehen_at).toBe(JETZT + 10);
    expect((await stand('Tom')).ergebnisse.map(e => e.neu)).toEqual([false]);
  });

  test('HU9: ungültige Listen ergeben 400 und ändern nichts', async () => {
    const id = await neu('Tom', 'Mia');
    await lehneAb('Mia', id);
    const voll = Array.from({ length: 49 }, (_, i) => 'x' + i);
    for (const body of [undefined, {}, { ids: id }, { ids: { 0: id } }, { ids: [] }, { ids: [id, 5] }, { ids: [id, null] }, { ids: [id, ...voll, 'zu viel'] }, null]) {
      expect((await gesehen('Tom', body)).status).toBe(400);
    }
    expect(zeile(id).gesehen_at).toBeNull();
    expect((await gesehen('Tom', { ids: [id, ...voll] })).status).toBe(200);
    expect(zeile(id).gesehen_at).toBe(JETZT);
  });
});

describe('Grenze: drei offene Duelle gegen dasselbe Kind', () => {
  const drei = async () => [await neu('Tom', 'Mia'), await neu('Tom', 'Mia'), await neu('Tom', 'Mia')];

  test('HU11: Das vierte bekommt 409, andere Paare nicht; nach Spielen oder Ablehnen geht es wieder', async () => {
    const [a, b] = await drei();
    const vorher = anzahl();
    expect((await fordere('Tom', 'Mia')).status).toBe(409);
    expect(anzahl()).toBe(vorher);
    expect((await fordere('Tom', 'Ben')).status).toBe(200);
    expect((await fordere('Mia', 'Tom')).status).toBe(200);
    await spiele('Mia', a);
    expect((await fordere('Tom', 'Mia')).status).toBe(200);
    expect((await fordere('Tom', 'Mia')).status).toBe(409);
    await lehneAb('Mia', b);
    expect((await fordere('Tom', 'Mia')).status).toBe(200);
  });

  test.each([[7 * TAG, 200], [7 * TAG - 1, 409]])('HU12: ältestes offenes ist %i Sekunden alt: %i', async (alter, status) => {
    setze((await drei())[0], { created_at: JETZT - alter });
    expect((await fordere('Tom', 'Mia')).status).toBe(status);
  });

  test('HU13: zwei gleichzeitige Anfragen: nur eine wird angelegt', async () => {
    await neu('Tom', 'Mia'); await neu('Tom', 'Mia');
    // Direkt vor dem Anlegen läuft die zweite Anfrage ganz durch.
    const echt = env.DB.prepare;
    let zweite = null;
    env.DB.prepare = sql => {
      const st = echt(sql);
      if (/INSERT INTO direct_challenges/.test(sql) && !zweite) {
        zweite = true;
        const run = st.run;
        st.run = async () => { zweite = await fordere('Tom', 'Mia'); return run(); };
      }
      return st;
    };
    const erste = await fordere('Tom', 'Mia');
    expect([zweite.status, erste.status]).toEqual([200, 409]);
    expect(anzahl()).toBe(3);
  });
});

describe('Zusammenspiel mit 2.17', () => {
  test('HU10: Umstellung der Datenbank: Altes gilt als gesehen, danach Beendetes ist neu', async () => {
    await richteEin(STAND_2_17);
    const alt = await neu('Tom', 'Mia'), offen = await neu('Tom', 'Mia'), spaeter = await neu('Tom', 'Mia');
    await spiele('Mia', alt);
    [1, 2, 3].forEach(i => spieleEin(db, i));
    expect(zeile(alt).gesehen_at).not.toBeNull();
    expect(zeile(offen)).toMatchObject({ status: 'pending', gesehen_at: null });
    await spiele('Mia', spaeter); // noch mit dem Server von 2.17
    [4, 5, 6].forEach(i => spieleEin(db, i));
    worker = ladeWorker();
    expect(Object.fromEntries((await stand('Tom')).ergebnisse.map(e => [e.id, e.neu]))).toEqual({ [alt]: false, [spaeter]: true });
    setze(alt, { gesehen_at: 77 });
    spieleEin(db, 3);
    expect(zeile(alt).gesehen_at).toBe(77);
    expect(zeile(offen).gesehen_at).toBeNull();
    // Datei 1 darf kein zweites Mal laufen, Datei 2 schon
    expect(() => spieleEin(db, 1)).toThrow(/duplicate column/);
    spieleEin(db, 2);
  });

  test('HU10: Umgestellte und neu angelegte Datenbank haben dieselben Spalten und Indizes', () => {
    const aufbau = d => [d.prepare("SELECT name, type FROM pragma_table_info('direct_challenges')").all().map(x => x.name + ' ' + x.type).sort(),
      d.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'direct_challenges' AND sql IS NOT NULL ORDER BY name").all().map(x => x.sql.replace(/\s+/g, ' '))];
    const alt = neueUmgebung(STAND_2_17).db;
    [1, 2, 3].forEach(i => spieleEin(alt, i));
    expect(aufbau(alt)).toEqual(aufbau(db));
    expect(aufbau(alt)[1]).toHaveLength(2);
  });

  test('HU16: Der Server von 2.17 arbeitet mit der neuen Datenbank weiter', async () => {
    const abgelehnt = await neu('Tom', 'Mia');
    await lehneAb('Mia', abgelehnt);
    worker = ladeWorker(STAND_2_17);
    const a = await neu('Tom', 'Mia'), b = await neu('Tom', 'Mia');
    expect((await spiele('Mia', a)).body).toMatchObject({ result: 'lost', theirNickname: 'Tom' });
    expect((await ruf('Mia', 'GET', '/api/challenges/pending')).body.challenges.map(c => c.id)).toEqual([b]);
    expect((await ruf('Tom', 'GET', '/api/challenges/outgoing')).body.challenges.map(c => c.id)).toEqual([b]);
  });

  test('HU17: Aufrufe der App 2.17 bekommen vom neuen Server dieselben Antworten wie bisher', async () => {
    const ablauf = async () => {
      const angelegt = await fordere('Tom', 'Mia'), id = angelegt.body.id;
      const listen = [await ruf('Mia', 'GET', '/api/challenges/pending'), await ruf('Tom', 'GET', '/api/challenges/outgoing')];
      const gespielt = await spiele('Mia', id), nochmal = await spiele('Mia', id, 10, 150);
      delete nochmal.body.code;
      return JSON.parse(JSON.stringify([angelegt, ...listen, gespielt, nochmal]).replaceAll(id, 'ID'));
    };
    const neuer = await ablauf();
    const weg = await neu('Tom', 'Mia');
    await lehneAb('Mia', weg);
    expect((await ruf('Mia', 'GET', '/api/challenges/pending')).body.challenges).toEqual([]);
    expect((await ruf('Tom', 'GET', '/api/challenges/outgoing')).body.challenges).toEqual([]);
    await richteEin(STAND_2_17);
    expect(neuer).toEqual(await ablauf());
  });

  test('HU18: Der Browser merkt sich die Voranfrage zwei Stunden', async () => {
    const r = await worker.fetch(new Request('https://api.test/api/challenges/stand', { method: 'OPTIONS' }), env);
    expect(r.headers.get('Access-Control-Max-Age')).toBe('7200');
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(r.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type, X-Player-Token, X-Admin-Pin, X-Verwaltung');
  });
});
