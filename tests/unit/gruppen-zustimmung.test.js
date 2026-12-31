// Gruppen schützen, Teil 3, Server: Zustimmung der Eltern, Pause ohne sie, Löschen nach 12 Monaten.
// Spec „Gruppen schützen Design“ (G-2, G-3, G-7, G-7l, G-21a bis G-21h), Testfälle ZU1 bis ZU20. Der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { neueUmgebung, ladeWorker, STAND_2_17 } = require('./helfer/worker-d1');

const TAG = 86400000, B = '2027-02-01T06:00:00Z', START = Date.parse(B);
const NEU_OEFFNEN = 'Bitte öffne Rechenheld neu, dann bekommst du die neue Version. Danach kannst du beitreten.';
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');
const FEHLT = 'zustimmung_fehlt';

let db, env, worker, jetzt, token, id;
async function ruf(methode, pfad, { wer, body, admin, verwaltung, mit = worker } = {}) {
  const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.1' };
  if (wer) headers['X-Player-Token'] = token[wer] || wer;
  if (admin) headers['X-Admin-Pin'] = h(admin);
  if (verwaltung) headers['X-Verwaltung'] = verwaltung;
  const res = await mit.fetch(new Request('https://api.test' + pfad, { method: methode, headers, body: body && JSON.stringify(body) }), env);
  return { status: res.status, body: await res.json(), neu: res.headers.get('X-Neue-Anmeldung') };
}
async function beitreten(wer, { zustimmung, code = 'EINS-0001', ...mehr } = {}) {
  const r = await ruf('POST', '/api/players/join', { body: { groupCode: code, nickname: wer, pinHash: h('1111'), zustimmung, ...mehr } });
  if (r.status === 200) { token[wer] = r.body.token; id[wer] = r.body.id; }
  return r;
}
const zustimmen = (wer, fassung = 'eltern-1') => ruf('POST', '/api/players/zustimmung', { wer, body: { fassung } });
const runde = (wer, o = {}) => ruf('POST', '/api/blitz-runden', { wer, body: { bereich: 'plus', datum: '2027-02-01', score: 100, correctCount: 10, ...o } });
const duell = (wer, gegen) => ruf('POST', '/api/challenges', { wer,
  body: { challengedNickname: gegen, seed: 1, seedDate: '2027-02-01', score: 100, correctCount: 10 } });
const spiele = (wer, nr) => ruf('POST', `/api/challenges/${nr}/respond`, { wer, body: { score: 50, correctCount: 5 } });
const stand = wer => ruf('GET', '/api/challenges/stand', { wer });
const anmelden = (wer, pin = '1111') => ruf('POST', '/api/players/auth', { body: { groupCode: 'EINS-0001', nickname: wer, pinHash: h(pin) } });
const loeschen = (wer, pin) => ruf('POST', '/api/players/loeschen', { wer, body: pin ? { pinHash: h(pin) } : {} });
const lauf = (mit = worker) => mit.scheduled({ cron: '43 2 * * *' }, env, {});
const kurz = r => [r.status, r.body.code];
const phase = ab => { env.PHASE_B_AB = ab; };
const kind = wer => db.prepare('SELECT * FROM players WHERE id = ?').get(id[wer]);
const n = tabelle => db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle}`).get().n;
const alles = () => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all()
  .map(({ name }) => [name, db.prepare(`SELECT * FROM ${name} ORDER BY 1`).all()]));
const ohneZaehler = () => { const a = alles(); delete a.fehlversuche; return a; };

beforeEach(async () => {
  jetzt = START - TAG;
  jest.spyOn(Date, 'now').mockImplementation(() => jetzt);
  ({ db, env, worker } = neueUmgebung());
  env.MASTER_ADMIN_PIN_HASH = h('master');
  for (const [g, code] of [['g1', 'EINS-0001'], ['g2', 'ZWEI-0002']]) {
    db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES (?, ?, ?, ?, 0)').run(g, code, 'Gruppe ' + g, h('9001'));
  }
  token = {}; id = {};
  // Mia ohne, Tom und Ben mit Zustimmung
  await beitreten('Mia'); await beitreten('Tom', { zustimmung: 'eltern-1' }); await beitreten('Ben', { zustimmung: 'eltern-1' });
});
afterEach(() => jest.restoreAllMocks());

describe('Zustimmung', () => {
  test('ZU1: Beitritt in Phase A geht mit und ohne, gespeichert wird nur eine gültige', async () => {
    expect([kind('Mia').zustimmung_at, kind('Mia').zustimmung_fassung]).toEqual([null, null]);
    expect([kind('Tom').zustimmung_at, kind('Tom').zustimmung_fassung]).toEqual([jetzt / 1000, 'eltern-1']);
    expect((await beitreten('Lia', { zustimmung: 'erfunden', zustimmung_at: 5 })).status).toBe(200);
    expect(kind('Lia').zustimmung_at).toBeNull();
    await beitreten('Eva', { zustimmung: 'eltern-1', zustimmung_at: 5, zustimmungAt: 5 });
    expect(kind('Eva').zustimmung_at).toBe(jetzt / 1000);
  });

  test('ZU1: In Phase B legt der Server ohne gültige Zustimmung nichts an', async () => {
    phase(B); jetzt = START;
    const vorher = ohneZaehler();
    for (const zustimmung of [undefined, null, '', 'erfunden', true, 1, ['eltern-1'], { a: 1 }]) {
      const r = await beitreten('Lia', { zustimmung });
      expect([r.status, r.body.error]).toEqual([403, NEU_OEFFNEN]);
    }
    expect(ohneZaehler()).toEqual(vorher);
    expect((await beitreten('Lia', { zustimmung: 'eltern-1' })).status).toBe(200);
  });

  test('ZU5: Der erste Zeitpunkt bleibt, andere Kinder sind unberührt, auch in Phase A', async () => {
    const tom = kind('Tom');
    expect((await zustimmen('Mia', 'erfunden')).status).toBe(400);
    expect((await zustimmen('Mia', undefined)).status).toBe(200);
    const erster = jetzt / 1000;
    jetzt += 3600000;
    expect((await zustimmen('Mia')).status).toBe(200);
    expect(kind('Mia').zustimmung_at).toBe(erster);
    expect(kind('Tom')).toEqual(tom);
    expect((await zustimmen('Mia:1:abc')).status).toBe(401);
  });

  test('ZU14: Nach 4 Monaten Pause geht es ohne PIN weiter, nur ein Aufruf bekommt eine neue Anmeldung', async () => {
    phase(B); jetzt = START + 120 * TAG;
    expect(kurz(await runde('Mia'))).toEqual([503, FEHLT]);
    // Zwei Zustimmungen gleichzeitig
    const beide = await Promise.all([zustimmen('Mia'), zustimmen('Mia')]);
    const [mit, ohne] = [beide.filter(r => r.neu), beide.filter(r => !r.neu)];
    expect([mit.length, ohne.length]).toEqual([1, 1]);
    expect(mit[0].status).toBe(200);
    expect(kurz(ohne[0])).toEqual([401, 'anmeldung_abgelaufen']);
    expect(kurz(await runde('Mia'))).toEqual([503, 'anmeldung_abgelaufen']);
    token.Mia = mit[0].neu;
    jetzt += 89 * TAG;
    expect((await runde('Mia')).status).toBe(200);
    jetzt += 2 * TAG;
    expect(kurz(await runde('Mia'))).toEqual([503, 'anmeldung_abgelaufen']);
  });

  test.each([
    ['zugestimmt', 'UPDATE players SET zustimmung_at = 1 WHERE id = ?', [401, 'anmeldung_abgelaufen']],
    ['gelöscht', 'DELETE FROM players WHERE id = ?', [404, 'kind_geloescht']],
  ])('ZU11, ZU14: Zwischen Lesen und Eintragen der Zustimmung wurde %s', async (was, sql, antwort) => {
    phase(B); jetzt = START + 120 * TAG;
    const echt = env.DB;
    env.DB = { batch: l => echt.batch(l), prepare: q => {
      const st = echt.prepare(q);
      if (q.startsWith('UPDATE players SET zustimmung_at')) {
        const { run } = st;
        st.run = () => { db.prepare(sql).run(id.Mia); return run.call(st); };
      }
      return st;
    } };
    const r = await zustimmen('Mia');
    env.DB = echt;
    expect([kurz(r), r.neu]).toEqual([antwort, null]);
  });

  test('ZU14: Eine zweite Zustimmung mit gültiger Anmeldung gelingt, bringt aber keine neue', async () => {
    phase(B); jetzt = START + 2 * TAG;
    expect((await zustimmen('Mia')).neu).toBeTruthy();
    const r = await zustimmen('Mia');
    expect([r.status, r.neu]).toEqual([200, null]);
  });

  test('ZU15: Eine andere Textfassung macht keine abgelaufene Anmeldung wieder gültig', async () => {
    db.prepare("UPDATE players SET zustimmung_fassung = 'uralt' WHERE id = ?").run(id.Tom);
    phase(B); jetzt = START;
    expect((await runde('Tom')).status).toBe(200);
    jetzt = START + 91 * TAG;
    expect(kurz(await stand('Tom'))).toEqual([401, 'anmeldung_abgelaufen']);
    expect(kurz(await zustimmen('Tom'))).toEqual([401, 'anmeldung_abgelaufen']);
  });
});

describe('Pause ohne Zustimmung', () => {
  // Adressen aus dem Server selbst, dazu ein Eintrag, bei dem jemand die Angabe vergessen hat
  const mitListe = () => {
    const quelle = fs.readFileSync(path.join(__dirname, '../../cloudflare/worker.js'), 'utf8');
    const geaendert = quelle.replace('const ADRESSEN = [', "const ADRESSEN = [\n  { methode: 'GET', pfad: '/api/vergessen', tu: async () => json({ geheim: 1 }) },");
    expect(geaendert).not.toBe(quelle);
    const mod = {};
    new Function('module', 'exports', geaendert.replace('export default {', 'module.exports = {') + '\nmodule.exports.ADRESSEN = ADRESSEN;')(mod, {});
    return mod.exports;
  };

  test('ZU2: Jede Adresse ist gesperrt, bis auf die ausdrücklich erlaubten, und nichts ändert sich', async () => {
    await runde('Mia'); await duell('Mia', 'Tom'); await duell('Tom', 'Mia');
    phase(B); jetzt = START;
    db.prepare("INSERT INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(START)); // sonst merkt sich der Server ihn jetzt
    const mit = mitListe(), vorher = ohneZaehler();
    const erlaubt = mit.ADRESSEN.filter(a => a.ohneZustimmung).map(a => String(a.pfad));
    expect(erlaubt.filter(p => !p.includes('admin'))).toEqual(['/api/freunde/kind', '/api/freunde/anmelden', '/api/freunde/entfernen', '/api/freunde/ausschalten',
      '/api/players/join', '/api/players/auth', '/api/players/zustimmung', '/api/players/loeschen', '/api/super/anmelden']);
    const gesperrt = mit.ADRESSEN.filter(a => !a.ohneZustimmung);
    expect(gesperrt.length).toBeGreaterThan(12);
    const nr = db.prepare('SELECT id FROM direct_challenges WHERE challenged_id = ?').get(id.Mia).id;
    for (const a of gesperrt) {
      const pfad = typeof a.pfad === 'string' ? a.pfad
        : [`/api/leaderboard/EINS-0001`, `/api/challenges/${nr}/ablehnen`, `/api/challenges/${nr}/respond`].find(p => a.pfad.test(p));
      expect(pfad).toBeTruthy();
      const r = await ruf(a.methode, pfad + (pfad.endsWith('today') ? '?group=EINS-0001' : ''), { wer: 'Mia', mit,
        body: a.methode === 'GET' ? undefined : { bereich: 'plus', datum: '2027-02-01', score: 1, correctCount: 1, reiheStats: {}, gameMode: 'blitz', durationS: 1, challengedNickname: 'Tom', seed: 1, seedDate: '2027-02-01', ids: [nr] } });
      expect([pfad, r.status, r.body.code, r.body.loeschtag]).toEqual([pfad, 503, FEHLT, '2028-02-01']);
    }
    expect(ohneZaehler()).toEqual(vorher);
    // Andere Kinder kommen durch.
    expect((await ruf('GET', '/api/vergessen', { wer: 'Tom', mit })).status).toBe(200);
    expect((await anmelden('Mia')).status).toBe(200);
    expect((await zustimmen('Mia')).status).toBe(200);
    expect((await runde('Mia')).status).toBe(200);
  });

  test('ZU3: Das pausierte Kind fehlt bei den anderen, danach ist alles wieder da und spielbar', async () => {
    phase(B); jetzt = START; phase('');
    await runde('Mia'); await runde('Tom');
    const vonMia = (await duell('Mia', 'Tom')).body.id, anMia = (await duell('Tom', 'Mia')).body.id;
    const sicht = async () => ({
      woche: (await ruf('GET', '/api/leaderboard/EINS-0001?zeitraum=woche&bereich=plus&date=2027-02-01', { wer: 'Tom' })).body.entries.map(e => e.nickname).sort(),
      auswahl: (await ruf('GET', '/api/players', { wer: 'Tom' })).body.players.map(p => p.nickname),
      eingehend: (await stand('Tom')).body.eingehend.map(d => d.id), ausgehend: (await stand('Tom')).body.ausgehend,
      alt: (await ruf('GET', '/api/challenges/pending', { wer: 'Tom' })).body.challenges.map(d => d.id),
    });
    const vorher = await sicht();
    expect(vorher).toMatchObject({ woche: ['Mia', 'Tom'], auswahl: ['Ben', 'Mia'], eingehend: [vonMia], alt: [vonMia] });
    phase(B);
    const pause = await sicht();
    expect(pause).toEqual({ woche: ['Tom'], auswahl: ['Ben'], eingehend: [], alt: [], ausgehend: vorher.ausgehend });
    await zustimmen('Mia');
    expect(await sicht()).toEqual(vorher);
    expect((await spiele('Tom', vonMia)).status).toBe(200);
    expect((await spiele('Mia', anMia)).status).toBe(200);
  });

  test('ZU3: auch in der alten Tages-Rangliste', async () => {
    for (const wer of ['Mia', 'Tom']) {
      const { body } = await ruf('GET', '/api/challenge/today?group=EINS-0001', { wer });
      await ruf('POST', '/api/scores', { wer, body: { challengeId: body.challengeId, score: 5, correctCount: 1 } });
    }
    const { tag } = db.prepare('SELECT date AS tag FROM challenges').get(); // echter Tag, der Server fragt new Date()
    const namen = async () => (await ruf('GET', `/api/leaderboard/EINS-0001?date=${tag}`, { wer: 'Tom' })).body.entries.map(e => e.nickname).sort();
    expect(await namen()).toEqual(['Mia', 'Tom']);
    phase(B); jetzt = START;
    expect(await namen()).toEqual(['Tom']);
  });

  // Ohne „kind_fehlt“: Den Code nähme die App als endgültig, Herausforderung und Ergebnis gingen verloren (G-7i).
  test('ZU4, ZB16: Direkte Aufrufe gegen das pausierte Kind enden mit 404 ohne Code, kein Hinweis auf eine Zustimmung', async () => {
    const vonMia = (await duell('Mia', 'Tom')).body.id;
    phase(B); jetzt = START;
    const vorher = ohneZaehler(), unbekannt = await duell('Tom', 'Niemand');
    expect(kurz(unbekannt)).toEqual([404, 'kind_fehlt']);
    for (const r of [await duell('Tom', 'Mia'), await spiele('Tom', vonMia), await ruf('POST', `/api/challenges/${vonMia}/ablehnen`, { wer: 'Tom' })]) {
      expect([r.status, r.body]).toEqual([404, { error: unbekannt.body.error }]);
    }
    expect(ohneZaehler()).toEqual(vorher);
  });

  test('ZU16: Es gilt immer der frühere Grund', async () => {
    phase(B); jetzt = START + 120 * TAG; // Toms Anmeldung ist abgelaufen, Mias wäre es
    for (const [pfad, tu, ende] of [['Blitz', runde, 503], ['Duelle', stand, 401]]) {
      const faelle = {
        'gefälscht vor allem': [() => tu(token.Mia.slice(0, -4) + 'AAA='), [401, undefined]],
        'ohne Zustimmung statt abgelaufen': [() => tu('Mia'), [503, FEHLT]],
        abgelaufen: [() => tu('Tom'), [ende, 'anmeldung_abgelaufen']],
      };
      for (const [name, [aufruf, erwartet]] of Object.entries(faelle)) expect([pfad, name, kurz(await aufruf())]).toEqual([pfad, name, erwartet]);
    }
    await ruf('POST', `/api/admin/players/${id.Mia}/pin?group=EINS-0001`, { admin: '9001', body: { pinHash: h('2222') } });
    expect(kurz(await runde('Mia'))).toEqual([503, 'anmeldung_abgelaufen']); // beendet geht vor Zustimmung
    expect(kurz(await stand('Mia'))).toEqual([401, 'anmeldung_abgelaufen']);
    expect(kurz(await zustimmen('Mia'))).toEqual([401, 'anmeldung_abgelaufen']);
    db.prepare('DELETE FROM players WHERE id IN (?, ?)').run(id.Mia, id.Tom);
    for (const wer of ['Mia', 'Tom']) for (const tu of [runde, stand, zustimmen]) expect(kurz(await tu(wer))).toEqual([404, 'kind_geloescht']);
  });

  test('ZU17: Löschen geht in der Pause auch mit alter Anmeldung, aber nur mit der PIN', async () => {
    phase(B); jetzt = START + 120 * TAG;
    expect((await loeschen('Mia')).status).toBe(400);
    expect((await loeschen('Mia', '9999')).status).toBe(403);
    expect(kind('Mia')).toBeTruthy();
    expect((await loeschen('Mia', '1111')).status).toBe(200);
    expect(kind('Mia')).toBeUndefined();
  });
});

// Beendete Duelle mit dem pausierten Kind (G-7l). alt: Ende vor so vielen Sekunden
describe('Beendete Duelle in der Pause', () => {
  const T14 = 14 * 86400, T30 = 30 * 86400;
  let nr;
  beforeEach(() => { nr = 0; phase(B); jetzt = START + 60 * TAG; });
  function beendet(von, an, alt, { gesehen = false, status = 'completed', name = `d${++nr}` } = {}) {
    const ende = jetzt / 1000 - alt, gespielt = status === 'completed';
    db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct,
      challenged_score, challenged_correct, status, created_at, responded_at, gesehen_at) VALUES (?, 'g1', ?, ?, 1, '2027-02-01', 100, 10, ?, ?, ?, ?, ?, ?)`)
      .run(name, id[von], id[an], gespielt ? 50 : null, gespielt ? 5 : null, status, ende - 60, ende, gesehen ? ende : null);
    return name;
  }
  const da = async (wer = 'Tom') => { const { body } = await stand(wer); return [body.ergebnisse, body.gespielt].map(l => l.map(d => d.id).sort()); };

  test.each(['completed', 'declined'])('ZU18: %s: Ungesehene bleiben höchstens 30 Tage, gesehene 14, und nichts verrät die Pause', async status => {
    const o = { status }, g = { status, gesehen: true };
    for (const wer of ['Mia', 'Ben']) {
      beendet('Tom', wer, T14 - 1, { ...g, name: wer + ' gesehen jung' }); beendet('Tom', wer, T14 + 1, { ...g, name: wer + ' gesehen alt' });
      beendet('Tom', wer, T14 + 1, { ...o, name: wer + ' neu 14' });
      beendet('Tom', wer, T30 - 1, { ...o, name: wer + ' neu jung' }); beendet('Tom', wer, T30 + 1, { ...o, name: wer + ' neu alt' });
    }
    const frei = wer => ['gesehen jung', 'neu 14', 'neu alt', 'neu jung'].map(x => `${wer} ${x}`);
    expect((await da())[0]).toEqual([...frei('Ben'), 'Mia gesehen jung', 'Mia neu 14', 'Mia neu jung']);
    const { body } = await stand('Tom');
    const felder = wer => Object.keys(body.ergebnisse.find(d => d.id === wer + ' neu jung')).sort();
    expect(felder('Mia')).toEqual(felder('Ben'));
    expect(body.ergebnisse.find(d => d.id === 'Mia neu jung').challenged_nickname).toBe('Mia');
    expect(JSON.stringify(body)).not.toMatch(/zustimmung|pause|Mia neu alt/i);
    phase('');
    expect((await da())[0]).toEqual([...frei('Ben'), ...frei('Mia')]);
  });

  test('ZU18: Hat Tom das Duell von Mia gespielt, bleibt es 14 Tage, wie bei Ben', async () => {
    for (const wer of ['Mia', 'Ben']) {
      beendet(wer, 'Tom', T14 - 1, { name: wer + ' jung' }); beendet(wer, 'Tom', T14 + 1, { name: wer + ' alt' });
    }
    expect((await da())[1]).toEqual(['Ben jung', 'Mia jung']);
  });

  test('ZU18: Die Adressen der alten Apps liefern keine beendeten Duelle', async () => {
    beendet('Tom', 'Mia', T30 + 1); beendet('Tom', 'Mia', 60); beendet('Mia', 'Tom', 60);
    for (const pfad of ['pending', 'outgoing']) expect((await ruf('GET', '/api/challenges/' + pfad, { wer: 'Tom' })).body).toEqual({ challenges: [] });
  });

  test('ZU19: Nach der Zustimmung ist ein altes ungesehenes Ergebnis wieder da, die Zeile war nie geändert', async () => {
    const alt = beendet('Tom', 'Mia', 40 * 86400), zeilen = () => alles().direct_challenges, vorher = zeilen();
    expect((await da())[0]).toEqual([]);
    await lauf();
    expect(zeilen()).toEqual(vorher);
    await zustimmen('Mia');
    expect((await da())[0]).toEqual([alt]);
    expect(zeilen()).toEqual(vorher);
  });

  test('ZU19: „Gesehen“ geht in der Pause ohne Fehler', async () => {
    const alt = beendet('Tom', 'Mia', 40 * 86400);
    expect((await ruf('POST', '/api/challenges/gesehen', { wer: 'Tom', body: { ids: [alt] } })).status).toBe(200);
    await zustimmen('Mia');
    expect((await da())[0]).toEqual([]);
  });

  test('ZU19: Ausgeblendete verbrauchen die Höchstzahl nicht', async () => {
    for (let i = 0; i < 25; i++) beendet('Tom', 'Mia', T30 + 100 + i);
    const ben = [1, 2, 3].map(i => beendet('Tom', 'Ben', T30 + 1000 + i, { name: 'Ben ' + i }));
    expect((await da())[0]).toEqual(ben);
  });

  test.each(['selbst', 'Admin', 'täglicher Lauf'])('ZU20: Gelöscht (%s): Duelle und Spitzname sind sofort weg', async wie => {
    beendet('Tom', 'Mia', 60); beendet('Mia', 'Tom', 60);
    expect((await da()).map(l => l.length)).toEqual([1, 1]);
    if (wie === 'selbst') expect((await loeschen('Mia', '1111')).status).toBe(200);
    if (wie === 'Admin') expect((await ruf('DELETE', `/api/admin/players/${id.Mia}?group=EINS-0001`, { admin: '9001' })).status).toBe(200);
    if (wie === 'täglicher Lauf') {
      await lauf();
      jetzt = Date.parse('2028-06-01T02:43:00Z');
      token.Tom = (await anmelden('Tom')).body.token;
      db.prepare('UPDATE direct_challenges SET created_at = ?, responded_at = ?').run(jetzt / 1000 - 120, jetzt / 1000 - 60);
      expect((await da()).map(l => l.length)).toEqual([1, 1]);
      await lauf();
      expect(kind('Mia')).toBeUndefined();
    }
    const { status, body } = await stand('Tom');
    expect([status, body.ergebnisse, body.gespielt]).toEqual([200, [], []]);
    expect(JSON.stringify(body)).not.toContain('Mia');
  });
});

describe('Kennung je Runde', () => {
  test('ZU6: Dieselbe Runde zählt einmal, auch gleichzeitig; ohne Kennung zählt jede', async () => {
    const antworten = [await runde('Tom', { kennung: 'k1' }), ...await Promise.all([runde('Tom', { kennung: 'k1' }), runde('Tom', { kennung: 'k1', correctCount: 99 })])];
    expect(antworten.map(r => r.status)).toEqual([200, 200, 200]);
    const zeilen = wer => db.prepare('SELECT kennung, correct_count AS n FROM blitz_runden WHERE player_id = ?').all(id[wer]);
    expect(zeilen('Tom')).toEqual([{ kennung: 'k1', n: 10 }]);
    await runde('Ben', { kennung: 'k1' });
    expect(zeilen('Ben')).toHaveLength(1);
    await runde('Ben'); await runde('Ben');
    expect(zeilen('Ben')).toHaveLength(3);
  });
  test('Eine unbrauchbare Kennung kostet keine Runde', async () => {
    for (const kennung of [5, {}, '', 'x'.repeat(65), null]) expect((await runde('Tom', { kennung })).status).toBe(200);
    expect(n('blitz_runden')).toBe(5);
  });
});

describe('Löschen nach 12 Monaten ohne Zustimmung', () => {
  const fuelle = async (datum = '2027-02-01') => {
    const { body } = await ruf('GET', '/api/challenge/today?group=EINS-0001');
    for (const wer of ['Mia', 'Ben']) {
      await runde(wer, { datum });
      await ruf('POST', '/api/scores', { wer, body: { challengeId: body.challengeId, score: 5, correctCount: 1 } });
      await ruf('POST', '/api/progress', { wer, body: { reiheStats: {} } });
      await ruf('POST', '/api/sessions', { wer, body: { gameMode: 'blitz', durationS: 60 } });
      await duell(wer, 'Tom'); await duell('Tom', wer);
    }
  };
  const loeschtag = async () => (await stand('Mia')).body.loeschtag;

  // Beginn von B, genannter Tag, letzter Lauf davor und erster Lauf danach
  test.each([
    ['2027-02-01T06:00:00Z', '2028-02-01', '2028-01-31T22:43:00Z', '2028-02-02T02:43:00Z'],
    ['2027-01-31T22:59:00Z', '2028-01-31', '2028-01-30T22:43:00Z', '2028-02-01T02:43:00Z'], // Winter, 23:59 Uhr
    ['2027-01-31T23:01:00Z', '2028-02-01', '2028-01-31T22:43:00Z', '2028-02-02T02:43:00Z'], // Winter, 0:01 Uhr
    ['2027-07-01T21:59:00Z', '2028-07-01', '2028-06-30T21:43:00Z', '2028-07-02T02:43:00Z'], // Sommer, 23:59 Uhr
    ['2027-07-01T22:01:00Z', '2028-07-02', '2028-07-01T21:43:00Z', '2028-07-03T02:43:00Z'], // Sommer, 0:01 Uhr
    ['2028-02-29T06:00:00Z', '2029-02-28', '2029-02-27T22:43:00Z', '2029-03-01T02:43:00Z'],
  ])('ZU7: Phase B ab %s: Löschtag %s', async (ab, tag, davor, danach) => {
    jetzt = Date.parse(ab) - 1000;
    await fuelle();
    for (let i = 0; i < 3; i++) await anmelden('Mia', '0000');
    phase(ab); jetzt = Date.parse(ab);
    await lauf();
    expect(await loeschtag()).toBe(tag);
    const gruppen = alles().groups;
    // Blitz-Runden und andere Daten laufen für sich ab, hier geht es um das Kind.
    jetzt = Date.parse(davor); await lauf();
    expect([!!kind('Mia'), await loeschtag()]).toEqual([true, tag]);
    await anmelden('Mia', '0000');
    jetzt = Date.parse(danach); await lauf();
    expect(JSON.stringify(alles())).not.toContain(id.Mia);
    expect(JSON.stringify(alles().fehlversuche)).not.toContain('"Mia\\"');
    expect([!!kind('Tom'), !!kind('Ben')]).toEqual([true, true]);
    expect(alles().groups).toEqual(gruppen);
    expect(kurz(await stand('Mia'))).toEqual([404, 'kind_geloescht']);
  });

  test('ZU7: Der Umfang ist derselbe wie beim eigenen Löschen, andere Kinder behalten ihre Daten', async () => {
    phase(B); jetzt = START; await lauf();
    // frische Daten kurz vor dem Löschtag, damit keine andere Frist greift
    jetzt = Date.parse('2028-02-01T01:00:00Z'); phase(''); await fuelle('2028-01-31'); phase(B);
    for (const name of ['Mia', 'Ben']) await anmelden(name, '0000');
    const benVorher = JSON.stringify(Object.entries(ohneZaehler()).map(([t, z]) => [t, z.filter(x => JSON.stringify(x).includes(id.Ben))]));
    await lauf();
    const nachher = ohneZaehler();
    expect(JSON.stringify(nachher)).not.toContain(id.Mia);
    expect(JSON.stringify(Object.entries(nachher).map(([t, z]) => [t, z.filter(x => JSON.stringify(x).includes(id.Ben))]))).toBe(benVorher);
    const zaehler = alles().fehlversuche.map(z => z.schluessel);
    expect(zaehler.filter(k => k.includes('"Mia"'))).toEqual([]);
    expect(zaehler.filter(k => k.includes('"Ben"'))).toHaveLength(2);
  });

  test('ZU8: Eine Rückkehr zu Phase A mit einem Lauf beginnt die 12 Monate neu', async () => {
    phase(B); jetzt = START; await lauf();
    jetzt += 200 * TAG; phase(''); await lauf();
    expect(await loeschtag()).toBeUndefined();
    jetzt += 300 * TAG; phase(B);
    expect(await loeschtag()).toBe('2029-06-15'); // vor dem ersten Lauf gilt heute
    await lauf(); await lauf();
    expect(kind('Mia')).toBeTruthy();
    jetzt += TAG;
    expect(await loeschtag()).toBe('2029-06-15');
  });
  test('ZU8: Ein Datum, das zwei Jahre zurückliegt, löscht am ersten Tag nichts', async () => {
    phase('2025-02-01T06:00:00Z'); jetzt = START;
    expect(await loeschtag()).toBe('2028-02-01');
    await lauf(); await lauf();
    expect(kind('Mia')).toBeTruthy();
    expect(await loeschtag()).toBe('2028-02-01');
  });
  test('ZU8: Phase A nur zwischen zwei Läufen verlängert nichts', async () => {
    phase(B); jetzt = START; await lauf();
    jetzt += 10 * TAG; phase(''); jetzt += 3600000; phase(B); await lauf();
    expect(await loeschtag()).toBe('2028-02-01');
  });

  test('ZU9: Unlesbare Zeitpunkte bedeuten Phase A', async () => {
    jetzt = Date.parse('2030-01-01T00:00:00Z');
    for (const ab of ['', 'Unsinn', '2027-02-31T06:00:00Z', '2027-02-01', '2027-02-01T06:00:00', '1801461600000', '2031-01-01T00:00:00Z', undefined]) {
      phase(ab); await lauf();
      expect([ab, !!kind('Mia'), (await stand('Mia')).status]).toEqual([ab, true, 200]);
    }
    phase(B);
    expect((await stand('Mia')).status).toBe(503);
  });

  test('ZU10: Eine alte Textfassung löscht niemanden', async () => {
    db.prepare("UPDATE players SET zustimmung_fassung = 'uralt'").run();
    db.prepare('UPDATE players SET zustimmung_at = 5 WHERE id = ?').run(id.Mia);
    phase(B); jetzt = START; await lauf();
    jetzt = START + 400 * TAG; await lauf();
    expect(n('players')).toBe(3);
  });

  test('ZU11: Zustimmung und Löschen gleichzeitig: alles da oder alles weg', async () => {
    let da = 0, weg = 0;
    for (let schritt = 0; schritt < 14; schritt++) {
      if (!kind('Mia')) { phase(''); await beitreten('Mia'); }
      db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(id.Mia);
      jetzt = START; phase(''); await runde('Mia'); phase(B);
      await lauf();
      jetzt = Date.parse('2028-02-02T02:43:00Z');
      db.prepare('UPDATE blitz_runden SET submitted_at = ?, datum = ?').run(jetzt / 1000, '2028-02-01');
      const runden = db.prepare('SELECT COUNT(*) AS n FROM blitz_runden WHERE player_id = ?').get(id.Mia).n;
      const echt = env.DB;
      let nr = 0;
      const vielleicht = async () => { if (nr++ === schritt) { env.DB = echt; await zustimmen('Mia'); } };
      const huelle = st => new Proxy(st, { get: (z, k) => {
        if (k === 'bind') return (...a) => { z.bind(...a); return huelle(z); };
        if (['run', 'first', 'all'].includes(k)) return async () => { await vielleicht(); return z[k](); };
        return z[k];
      } });
      env.DB = { prepare: sql => huelle(echt.prepare(sql)), batch: async l => { await vielleicht(); const r = await echt.batch(l); await vielleicht(); return r; } };
      await lauf();
      env.DB = echt;
      const zeilen = db.prepare('SELECT COUNT(*) AS n FROM blitz_runden WHERE player_id = ?').get(id.Mia).n;
      if (kind('Mia')) { da++; expect([kind('Mia').zustimmung_at !== null, zeilen]).toEqual([true, runden]); }
      else { weg++; expect(zeilen).toBe(0); expect(kurz(await stand('Mia'))).toEqual([404, 'kind_geloescht']); }
    }
    expect([da > 0, weg > 0]).toEqual([true, true]);
  });

  test('G-21d: Wird der Beginn von Phase B nach hinten verschoben, verschiebt sich der Löschtag gleich mit', async () => {
    phase(B); jetzt = START;
    await lauf();
    phase('2027-06-15T06:00:00Z'); jetzt = Date.parse('2027-06-15T07:00:00Z');
    expect((await stand('Mia')).body).toMatchObject({ code: FEHLT, loeschtag: '2028-06-15' });
  });

  test('ZU12: Die Admin-Seite nennt ab 30 Tagen vorher Tag und Zahl', async () => {
    const hinweis = async (code = 'EINS-0001') => (await ruf('GET', '/api/admin/group/' + code, { admin: '9001' })).body.loeschung;
    await beitreten('Lia');
    jetzt = START; phase(B); await lauf();
    jetzt = Date.parse('2028-01-01T12:00:00Z');
    expect(await hinweis()).toBeUndefined();
    jetzt = Date.parse('2028-01-02T12:00:00Z');
    expect(await hinweis()).toEqual({ tag: '2028-02-01', anzahl: 2 });
    expect(await hinweis('ZWEI-0002')).toBeUndefined();
    await zustimmen('Lia');
    expect(await hinweis()).toEqual({ tag: '2028-02-01', anzahl: 1 });
    phase('');
    expect(await hinweis()).toBeUndefined();
    phase(B); jetzt = Date.parse('2028-02-02T02:43:00Z');
    const vorher = n('players'); await lauf();
    expect(vorher - n('players')).toBe(1);
  });

  test('ZU12: Super-Admin sieht alle Gruppen, nur mit der Master-PIN', async () => {
    const frage = async (pfad = '/api/super/anmelden', body = { masterPinHash: h('master') }) =>
      ruf('GET', '/api/admin/loeschungen', { verwaltung: (await ruf('POST', pfad, { body })).body.anmeldung });
    expect((await ruf('GET', '/api/admin/loeschungen', { admin: '9001' })).status).toBe(401);
    expect((await frage('/api/admin/anmelden', { groupCode: 'EINS-0001', pinHash: h('9001') })).status).toBe(403);
    expect((await frage()).body).toEqual({ gruppen: [] });
    await beitreten('Eva', { code: 'ZWEI-0002' });
    jetzt = START; phase(B); await lauf();
    jetzt = Date.parse('2028-01-02T12:00:00Z');
    expect((await frage()).body).toEqual({ tag: '2028-02-01',
      gruppen: [{ code: 'EINS-0001', name: 'Gruppe g1', anzahl: 1 }, { code: 'ZWEI-0002', name: 'Gruppe g2', anzahl: 1 }] });
  });

  test('ZU13: Zurück zu Phase A und zum Server von 2.17 geht ohne Verlust', async () => {
    phase(B); jetzt = START;
    await zustimmen('Mia'); await runde('Mia', { kennung: 'a' }); await runde('Tom', { kennung: 'b' }); await lauf();
    const vorher = alles();
    phase('');
    const alt = ladeWorker(STAND_2_17);
    expect((await ruf('POST', '/api/blitz-runden', { wer: 'Mia', mit: alt, body: { bereich: 'plus', datum: '2027-02-01', score: 1, correctCount: 1, kennung: 'c' } })).status).toBe(200);
    const entries = (await ruf('GET', '/api/leaderboard/EINS-0001?zeitraum=woche&bereich=plus&date=2027-02-01', { mit: alt })).body.entries;
    expect(entries.map(e => e.nickname).sort()).toEqual(['Mia', 'Tom']);
    expect(alles().players).toEqual(vorher.players);
    expect(n('blitz_runden')).toBe(3);
  });
});

test('Migrationen und schema.sql ergeben dasselbe', () => {
  const { DatabaseSync } = require('node:sqlite');
  const lies = f => fs.readFileSync(path.join(__dirname, '../../cloudflare', f), 'utf8');
  const neu = new DatabaseSync(':memory:'), alt = new DatabaseSync(':memory:');
  neu.exec(lies('schema.sql'));
  alt.exec(fs.readFileSync(path.join(STAND_2_17, 'schema.sql'), 'utf8'));
  for (const f of fs.readdirSync(path.join(__dirname, '../../cloudflare/migrations')).filter(f => f >= '2026-12-27').sort()) alt.exec(lies('migrations/' + f));
  const spalten = d => ['players', 'blitz_runden'].map(t => d.prepare(`SELECT name, type FROM pragma_table_info('${t}') ORDER BY name`).all());
  const indizes = d => d.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name").all();
  expect(spalten(alt)).toEqual(spalten(neu));
  expect(indizes(alt)).toEqual(indizes(neu));
});
