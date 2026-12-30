// Admin-Seite, Teil 1: Zahlen und Löschen auf dem Server (AS11 bis AS21).
// Spec: Admin-Seite Design, Abschnitte 3.2 bis 3.4 und 4. Echter Server-Code, Datenbank im Speicher.
const { neueUmgebung, STAND_2_19 } = require('./helfer/worker-d1');
const { neueVerwaltung, PIN1, PIN2, PIN3, mit } = require('./helfer/verwaltung');

const TAG = 86400, sek = iso => Date.parse(iso) / 1000;
let v, master;
beforeEach(async () => { v = await neueVerwaltung(); await neuAnmelden(); });
afterEach(() => jest.restoreAllMocks());

let nr = 0;
const setze = (tabelle, zeile) => {
  const felder = Object.keys(zeile);
  v.db.prepare(`INSERT INTO ${tabelle} (${felder}) VALUES (${felder.map(() => '?')})`).run(...Object.values(zeile));
};
const gruppeVon = name => v.db.prepare('SELECT group_id g FROM players WHERE id = ?').get(v.kind[name].id).g;
const runde = (name, um, datum, mehr = {}) => setze('blitz_runden', {
  id: `r${++nr}`, player_id: v.kind[name].id, group_id: gruppeVon(name), bereich: 'plus', datum, score: 100, correct_count: 10, submitted_at: um, offline_played: 0, ...mehr });
function tagesErgebnis(name, um, datum, offline = 0) {
  const g = gruppeVon(name);
  v.db.prepare('INSERT OR IGNORE INTO challenges VALUES (?, ?, ?, 1, ?)').run(`c-${g}-${datum}`, g, datum, '{}');
  setze('scores', { id: `s${++nr}`, player_id: v.kind[name].id, challenge_id: `c-${g}-${datum}`, score: 1, correct_count: 1, submitted_at: um, offline_played: offline });
}
const spielzeit = (name, um, art = 'training', dauer = 60) => setze('session_events', { id: `z${++nr}`, player_id: v.kind[name].id, game_mode: art, duration_s: dauer, played_at: um });
const lernstand = (name, um, stand = {}) => setze('progress_snapshots', { id: `l${++nr}`, player_id: v.kind[name].id, snapshotted_at: um, reihe_stats: JSON.stringify(stand) });
const duell = (von, an, mehr = {}) => setze('direct_challenges', {
  id: `duell-${++nr}`, group_id: gruppeVon(von), challenger_id: v.kind[von].id, challenged_id: v.kind[an].id, seed: 1, seed_date: '2026-12-29',
  challenger_score: 100, challenger_correct: 10, status: 'pending', created_at: jetzt(), ...mehr });
const gespielt = (r1, p1, r2, p2) => ({ status: 'completed', challenger_correct: r1, challenger_score: p1, challenged_correct: r2, challenged_score: p2, responded_at: jetzt() });

const jetzt = () => Math.floor(v.uhr.ms / 1000);
async function stelleUhr(iso) { v.uhr.ms = Date.parse(iso); await neuAnmelden(); }
async function neuAnmelden() { master = mit((await v.alsMaster()).body.anmeldung); }
const hole = async pfad => { const r = await v.anfrage('GET', pfad, null, master); expect(r.status).toBe(200); return r.body; };
const kinder = (code = 'EINS-0001') => hole(`/api/admin/players/${code}`);
const kind = async name => (await kinder(name === 'Eva' ? 'ZWEI-0002' : 'EINS-0001')).players.find(p => p.nickname === name);
const duelle = async (code = 'EINS-0001') => (await hole(`/api/admin/herausforderungen/${code}`)).herausforderungen;
const uebersicht = () => hole('/api/super/gruppen');
const gruppe = async code => (await uebersicht()).gruppen.find(g => g.code === code);
const zahl = (sql, ...a) => v.db.prepare(sql).get(...a).n;
const leere = () => ['blitz_runden', 'scores', 'session_events', 'progress_snapshots'].forEach(t => v.db.exec(`DELETE FROM ${t}`));

describe('AS11: Tage zählen nach deutscher Zeit', () => {
  test.each([
    ['Winter', '2026-12-29T11:00:00Z', '2026-12-28T23:00:00Z', '2026-12-29'],
    ['Sommer', '2026-07-15T10:00:00Z', '2026-07-14T22:00:00Z', '2026-07-15'],
    ['Tag mit 23 Stunden', '2027-03-28T10:00:00Z', '2027-03-27T23:00:00Z', '2027-03-28'],
    ['Tag nach 23 Stunden', '2027-03-29T10:00:00Z', '2027-03-28T22:00:00Z', '2027-03-29'],
    ['Tag mit 25 Stunden', '2027-10-31T11:00:00Z', '2027-10-30T22:00:00Z', '2027-10-31'],
    ['Tag nach 25 Stunden', '2027-11-01T11:00:00Z', '2027-10-31T23:00:00Z', '2027-11-01'],
  ])('%s: Mitternacht trennt die Tage', async (name, uhr, mitternacht, heute) => {
    await stelleUhr(uhr);
    spielzeit('Tom', sek(mitternacht));
    expect((await kinder()).heute).toBe(heute);
    expect(await kind('Tom')).toMatchObject({ zuletzt: heute, activeDays30d: 1, aktiv7d: true });
    expect((await gruppe('EINS-0001')).aktivJeTag).toEqual([0, 0, 0, 0, 0, 0, 1]);
    leere();
    spielzeit('Tom', sek(mitternacht) - 1);
    expect((await kind('Tom')).zuletzt < heute).toBe(true);
    expect((await gruppe('EINS-0001')).aktivJeTag).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });

  test('6 und 7, 29 und 30 Tage her', async () => {
    const tage = [];
    for (const n of [6, 7, 29, 30]) {
      leere();
      spielzeit('Tom', sek('2026-12-29T11:00:00Z') - n * TAG);
      const k = await kind('Tom');
      tage.push([n, k.aktiv7d, k.activeDays30d]);
    }
    expect(tage).toEqual([[6, true, 1], [7, false, 1], [29, false, 1], [30, false, 0]]);
  });

  test('ein Zeitpunkt in der Zukunft zählt als heute, jeder Tag nur einmal', async () => {
    spielzeit('Tom', jetzt() + 3 * TAG);
    runde('Tom', jetzt() + 40 * TAG, '2027-02-07');
    runde('Tom', jetzt(), '2027-01-05');
    tagesErgebnis('Tom', jetzt() + TAG, '2026-12-30');
    lernstand('Tom', jetzt() + TAG);
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-29', activeDays30d: 1, aktiv7d: true });
    expect((await gruppe('EINS-0001')).aktivJeTag).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  test.each([['Blitz-Runde', runde], ['Tages-Ergebnis', tagesErgebnis]])('%s um 0:30 Uhr zählt als heute, eine nachgesendete als gestern', async (name, trag) => {
    await stelleUhr('2026-12-29T10:00:00Z');
    const offline = o => (trag === runde ? { offline_played: o } : o);
    for (const o of [0, 1]) {
      leere();
      trag('Tom', sek('2026-12-28T23:30:00Z'), '2026-12-28', offline(o)); // 0:30 Uhr deutscher Zeit, Datum in Weltzeit
      expect((await kind('Tom')).zuletzt).toBe('2026-12-29');
      leere();
      trag('Tom', jetzt(), '2026-12-28', offline(o));
      expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-28', activeDays30d: 1 });
      expect((await gruppe('EINS-0001')).aktivJeTag).toEqual([0, 0, 0, 0, 0, 1, 0]);
    }
  });

  test('Uhr des Geräts geht vor: Es zählt der Eingang, das Kind bleibt nicht für immer „heute aktiv“', async () => {
    runde('Tom', jetzt(), '2099-01-01');
    tagesErgebnis('Tom', jetzt(), '2099-01-01');
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-29', activeDays30d: 1, aktiv7d: true });
    expect((await gruppe('EINS-0001')).runden7d).toBe(1);
    await stelleUhr('2027-01-02T11:00:00Z');
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-29', activeDays30d: 1, aktiv7d: true });
    await stelleUhr('2027-02-07T11:00:00Z');
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-29', activeDays30d: 0, aktiv7d: false });
    expect(await gruppe('EINS-0001')).toMatchObject({ zuletzt: '2026-12-29', runden7d: 0, aktiv7d: 0 });
  });

  test.each([['Blitz-Runde', '2026-12-30'], ['Blitz-Runde', '2027-01-03'], ['Tages-Ergebnis', '2026-12-30'], ['Tages-Ergebnis', '2027-01-03']])('AS22: %s mit Datum %s am 29.12. eingegangen, sieben Tage lang abgefragt: immer der Tag des Eingangs', async (was, datum) => {
    (was === 'Blitz-Runde' ? runde : tagesErgebnis)('Tom', jetzt(), datum);
    for (let n = 0; n <= 7; n++) {
      await stelleUhr(new Date(Date.parse('2026-12-29T11:00:00Z') + n * 86400000).toISOString());
      expect((await kind('Tom')).zuletzt).toBe('2026-12-29');
      expect(await gruppe('EINS-0001')).toMatchObject({ zuletzt: '2026-12-29', aktivJeTag: [6, 5, 4, 3, 2, 1, 0].map(x => (x === n ? 1 : 0)) });
    }
  });

  test('vor und nach deutscher Mitternacht am selben Tag in Weltzeit: zwei Tage', async () => {
    await stelleUhr('2026-12-29T10:00:00Z');
    runde('Tom', sek('2026-12-28T22:59:59Z'), '2026-12-28');
    runde('Tom', sek('2026-12-28T23:00:00Z'), '2026-12-28');
    expect((await kind('Tom')).activeDays30d).toBe(2);
    expect((await gruppe('EINS-0001')).aktivJeTag).toEqual([0, 0, 0, 0, 0, 1, 1]);
  });

  test('in derselben Stunde eingegangen: eine Runde von heute und zwei nachgesendete von verschiedenen Tagen', async () => {
    runde('Tom', jetzt(), '2026-12-29'); runde('Tom', jetzt(), '2026-12-27'); runde('Tom', jetzt(), '2026-12-25');
    expect((await gruppe('EINS-0001')).aktivJeTag).toEqual([0, 0, 1, 0, 1, 0, 1]);
    expect((await kind('Tom')).activeDays30d).toBe(3);
  });

  test('heute nachgesendet, aber älter als 30 Tage: zählt in keinem Fenster, nur bei „zuletzt aktiv“', async () => {
    runde('Tom', jetzt(), '2026-11-20');
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-11-20', activeDays30d: 0, aktiv7d: false });
    expect(await gruppe('EINS-0001')).toMatchObject({ aktivJeTag: [0, 0, 0, 0, 0, 0, 0], runden7d: 0 });
  });

  test('eine spät nachgesendete Runde macht „zuletzt aktiv“ nicht jünger, eine ältere nicht älter', async () => {
    runde('Tom', jetzt() - 2 * TAG, '2026-12-27');
    runde('Tom', jetzt(), '2026-12-20');
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-27', activeDays30d: 2 });
  });
});

describe('AS12: was als aktiv zählt', () => {
  test.each([['Blitz-Runde', () => runde('Tom', jetzt(), '2026-12-29'), true], ['Tages-Ergebnis', () => tagesErgebnis('Tom', jetzt(), '2026-12-29'), true],
    ['Spielzeit', () => spielzeit('Tom', jetzt()), true], ['Lernstand', () => lernstand('Tom', jetzt()), false]])('%s', async (name, trag, aktiv) => {
    trag();
    expect(await kind('Tom')).toMatchObject({ zuletzt: '2026-12-29', aktiv7d: aktiv, activeDays30d: aktiv ? 1 : 0 });
    expect(await kind('Mia')).toMatchObject({ zuletzt: null, aktiv7d: false, activeDays30d: 0 });
  });

  test('ohne Aktivität: kein Datum, dazu seit wann das Kind dabei ist', async () => {
    v.db.prepare('UPDATE players SET created_at = ? WHERE id = ?').run(sek('2026-09-30T22:30:00Z'), v.kind.Tom.id);
    expect(await kind('Tom')).toMatchObject({ zuletzt: null, dabeiSeit: '2026-10-01' });
  });

  test('Übungszeit der letzten 7 Tage je Spielart, neuester Lernstand', async () => {
    spielzeit('Tom', jetzt(), 'training', 100);
    spielzeit('Tom', sek('2026-12-22T23:00:00Z'), 'training', 20); // 23.12., 0 Uhr
    spielzeit('Tom', sek('2026-12-22T22:59:59Z'), 'training', 7000);
    spielzeit('Tom', jetzt(), 'blitz', 60);
    spielzeit('Mia', jetzt(), 'turnier', 5);
    lernstand('Tom', jetzt() - 5, { 2: { correct: 1 } });
    lernstand('Tom', jetzt(), { 2: { correct: 9 } });
    lernstand('Tom', jetzt() - 9, { 2: { correct: 3 } });
    const t = await kind('Tom');
    expect(t.sessions7d.sort((a, b) => (a.game_mode < b.game_mode ? -1 : 1))).toEqual([{ game_mode: 'blitz', total_s: 60, count: 1 }, { game_mode: 'training', total_s: 120, count: 2 }]);
    expect(t.reiheStats).toEqual({ 2: { correct: 9 } });
    expect(await kind('Mia')).toMatchObject({ reiheStats: null, sessions7d: [{ game_mode: 'turnier', total_s: 5, count: 1 }] });
  });
});

test('Übungszeit der letzten 7 Tage beginnt auch im Sommer um Mitternacht deutscher Zeit', async () => {
  await stelleUhr('2026-07-15T10:00:00Z');
  spielzeit('Tom', sek('2026-07-08T22:00:00Z'), 'training', 20); // 9.7., 0 Uhr
  spielzeit('Tom', sek('2026-07-08T21:59:59Z'), 'training', 7000);
  expect((await kind('Tom')).sessions7d).toEqual([{ game_mode: 'training', total_s: 20, count: 1 }]);
});

describe('Herausforderungen', () => {
  test('AS13: Aus der Angabe zu den Aufgaben kommen nur bekannte Felder mit gültigen Werten', async () => {
    const faelle = [
      ['{"alleReihen":false,"reihen":[3,7],"rechenart":"gemischt","grosses1x1":true,"reiheMax":20}', { alleReihen: false, reihen: [3, 7], rechenart: 'gemischt', grosses1x1: true, reiheMax: 20 }],
      ['{"alleReihen":true,"rechenart":"div","grosses1x1":false}', { alleReihen: true, rechenart: 'div', grosses1x1: false }],
      ['{"alleReihen":"<b>","reihen":[3,"<b>",0,21,2.5,null],"rechenart":"<img src=x>","grosses1x1":1,"reiheMax":"20","geheim":"x"}', { reihen: [3], rechenart: 'mult' }],
      ['{"reihen":"3","rechenart":{"a":1}}', { rechenart: 'mult' }],
      ...['null', '5', '"text"', '[1]', '', 'kaputt'].map(t => [t, { alleReihen: true, rechenart: 'mult' }]),
    ];
    faelle.forEach(([text], i) => duell('Tom', 'Mia', { created_at: jetzt() - i, reihen_config: text }));
    expect((await duelle()).map(d => d.aufgaben)).toEqual(faelle.map(f => f[1]));
  });

  test('AS13: Stand, Namen, Zahlen und Aufgaben, nur aus dieser Gruppe, ohne Kennungen', async () => {
    v.kind.Udo = { id: 'udo' };
    setze('players', { id: 'udo', group_id: 'g-zwei', nickname: 'Udo', pin_hash: 'x', created_at: 1 });
    duell('Tom', 'Mia', { created_at: jetzt() - 30, reihen_config: '{"reihen":[3,7],"rechenart":"gemischt"}' });
    duell('Mia', 'Tom', { created_at: jetzt() - 20, ...gespielt(12, 300, 9, 200), reihen_config: '{"alleReihen":true,"rechenart":"div"}' });
    duell('Tom', 'Mia', { created_at: jetzt() - 10, status: 'declined', responded_at: jetzt(), reihen_config: 'kaputt' });
    duell('Eva', 'Udo');
    const liste = await duelle(), grund = { alleReihen: true, rechenart: 'mult' };
    expect(liste).toEqual([
      { am: jetzt() - 10, von: 'Tom', an: 'Mia', stand: 'abgelehnt', offen: false, vonRichtig: 10, anRichtig: null, ausgang: null, nachPunkten: false, aufgaben: grund },
      { am: jetzt() - 20, von: 'Mia', an: 'Tom', stand: 'gespielt', offen: false, vonRichtig: 12, anRichtig: 9, ausgang: 'von', nachPunkten: false, aufgaben: { alleReihen: true, rechenart: 'div' } },
      { am: jetzt() - 30, von: 'Tom', an: 'Mia', stand: 'offen', offen: true, vonRichtig: 10, anRichtig: null, ausgang: null, nachPunkten: false, aufgaben: { reihen: [3, 7], rechenart: 'gemischt' } },
    ]);
    expect((await duelle('ZWEI-0002')).map(d => [d.von, d.an])).toEqual([['Eva', 'Udo']]);
    expect(await duelle('DREI-0003')).toEqual([]);
  });

  test('AS14: Der Ausgang ist derselbe, den Tom und Mia sehen', async () => {
    const faelle = [[12, 1, 9, 900], [9, 900, 12, 1], [29, 700, 29, 600], [29, 600, 29, 700], [29, 700, 29, 700], [0, 0, 0, 0]];
    faelle.forEach((f, i) => duell('Tom', 'Mia', { ...gespielt(...f), created_at: jetzt() - i }));
    const liste = await duelle();
    expect(liste.map(d => [d.ausgang, d.nachPunkten])).toEqual([['von', false], ['an', false], ['von', true], ['an', true], ['unentschieden', false], ['unentschieden', false]]);
    const stand = async name => (await v.anfrage('GET', '/api/challenges/stand', null, { 'X-Player-Token': v.kind[name].token })).body;
    const [tom, mia] = [(await stand('Tom')).ergebnisse, (await stand('Mia')).gespielt], wort = { won: 'von', lost: 'an', tied: 'unentschieden' };
    const umgekehrt = { won: 'an', lost: 'von', tied: 'unentschieden' };
    expect(tom).toHaveLength(6);
    expect(tom.map(d => wort[d.result])).toEqual(liste.map(d => d.ausgang));
    expect(mia.map(d => umgekehrt[d.result])).toEqual(liste.map(d => d.ausgang));
  });

  test('AS15: Offen sind höchstens 30 Tage alte Duelle, Übersicht und Liste nennen dieselbe Zahl', async () => {
    for (const s of [29 * TAG, 30 * TAG, 30 * TAG + 1, 31 * TAG]) {
      duell('Tom', 'Mia', { created_at: jetzt() - s });
      duell('Tom', 'Mia', { ...gespielt(1, 1, 2, 2), created_at: jetzt() - s, responded_at: jetzt() - s });
      duell('Tom', 'Mia', { status: 'declined', created_at: jetzt() - s, responded_at: jetzt() - s });
    }
    const liste = await duelle();
    expect(liste).toHaveLength(6);
    expect(liste.filter(d => d.offen)).toHaveLength(2);
    expect((await gruppe('EINS-0001')).offeneDuelle).toBe(2);
  });
});

describe('Löschen', () => {
  const loesche = (datum, code = 'EINS-0001') => v.anfrage('DELETE', `/api/admin/scores/${code}${datum == null ? '' : `?date=${datum}`}`, null, master);

  test('AS16: Ergebnisse eines Tages', async () => {
    for (const name of ['Tom', 'Mia', 'Eva']) for (const d of ['2026-12-28', '2026-12-29']) { runde(name, jetzt(), d); tagesErgebnis(name, jetzt(), d); }
    const vorher = v.bestand();
    for (const datum of [null, '', 'gestern', '2026-02-30', '28.12.2026', '2026-12-28%27%20OR%201=1']) expect([datum, (await loesche(datum)).status]).toEqual([datum, 400]);
    expect((await loesche('2027-01-05')).body).toEqual({ deleted: 0, date: '2027-01-05' });
    expect(v.bestand()).toBe(vorher);
    expect((await loesche('2026-12-28')).body).toEqual({ deleted: 4, date: '2026-12-28' });
    expect((await loesche('2026-12-28')).body.deleted).toBe(0);
    expect(v.db.prepare('SELECT group_id g, datum d, COUNT(*) n FROM blitz_runden GROUP BY 1, 2 ORDER BY 1, 2').all().map(z => [z.g, z.d, z.n]))
      .toEqual([['g-eins', '2026-12-29', 2], ['g-zwei', '2026-12-28', 1], ['g-zwei', '2026-12-29', 1]]);
    expect(zahl('SELECT COUNT(*) n FROM scores')).toBe(4);
  });

  function fuelle() {
    for (const name of ['Tom', 'Mia', 'Eva']) { runde(name, jetzt(), '2026-12-29'); tagesErgebnis(name, jetzt(), '2026-12-29'); spielzeit(name, jetzt()); lernstand(name, jetzt()); }
    duell('Tom', 'Mia'); duell('Mia', 'Tom');
  }
  const TABELLEN = { blitz_runden: 'player_id', scores: 'player_id', session_events: 'player_id', progress_snapshots: 'player_id', players: 'id' };
  const zeilen = name => JSON.stringify(Object.entries(TABELLEN).map(([t, f]) => v.db.prepare(`SELECT * FROM ${t} WHERE ${f} = ?`).all(v.kind[name].id)));

  test.each([
    ['Kind', () => `/api/admin/players/${v.kind.Tom.id}?group=EINS-0001`, ['Tom'], ['Mia', 'Eva']],
    ['Gruppe', () => '/api/admin/group/EINS-0001', ['Tom', 'Mia'], ['Eva']],
    ['Ergebnisse', () => '/api/admin/scores/EINS-0001?date=2026-12-29', [], ['Eva']],
  ])('AS17: %s löschen: ganz oder gar nicht', async (was, pfad, weg, bleibt) => {
    fuelle();
    const vorher = v.bestand(), rest = bleibt.map(zeilen), echt = v.env.DB.prepare;
    // Jeder Befehl, der etwas löscht, scheitert einmal
    const anzahl = (await v.befehle(async () => { const b = v.env.DB.batch; v.env.DB.batch = async () => { throw new Error('nur gezählt'); }; await v.anfrage('DELETE', pfad(), null, master); v.env.DB.batch = b; }))
      .filter(s => /^\s*DELETE/.test(s)).length;
    expect(anzahl).toBeGreaterThan(1);
    expect(v.bestand()).toBe(vorher); // nichts wird außerhalb des gemeinsamen Schritts gelöscht
    for (let i = 0; i < anzahl; i++) {
      let n = 0;
      v.env.DB.prepare = sql => echt(/^\s*DELETE/.test(sql) && n++ === i ? 'DELETE FROM gibt_es_nicht' : sql);
      const r = await v.anfrage('DELETE', pfad(), null, master);
      v.env.DB.prepare = echt;
      expect([i, r.status]).toEqual([i, 500]);
      expect(v.bestand()).toBe(vorher);
    }
    expect((await v.anfrage('DELETE', pfad(), null, master)).status).toBe(200);
    for (const name of weg) {
      expect(JSON.parse(zeilen(name)).flat()).toEqual([]);
      expect(zahl('SELECT COUNT(*) n FROM direct_challenges WHERE ? IN (challenger_id, challenged_id)', v.kind[name].id)).toBe(0);
    }
    expect(bleibt.map(zeilen)).toEqual(rest);
    if (was === 'Gruppe') expect(zahl("SELECT COUNT(*) n FROM groups WHERE id = 'g-eins'")).toBe(0);
  });
});

describe('Übersicht', () => {
  test('AS18: Zahlen passen zu den Seiten der Gruppen, keine Namen und Kennungen von Kindern', async () => {
    spielzeit('Tom', jetzt()); runde('Tom', jetzt() - TAG, '2026-12-28'); runde('Mia', jetzt() - TAG, '2026-12-28'); runde('Mia', jetzt() - 6 * TAG, '2026-12-23');
    runde('Mia', jetzt() - 8 * TAG, '2026-12-21'); lernstand('Eva', jetzt() - 3 * TAG);
    duell('Tom', 'Mia'); duell('Tom', 'Mia', gespielt(1, 1, 2, 2)); duell('Tom', 'Mia', { ...gespielt(1, 1, 2, 2), responded_at: jetzt() - 7 * TAG });
    const u = await uebersicht();
    expect(u).toEqual({ heute: '2026-12-29', gruppen: [
      { code: 'EINS-0001', name: 'Klasse Eins', kinder: 2, aktiv7d: 2, aktivJeTag: [1, 0, 0, 0, 0, 2, 1], zuletzt: '2026-12-29', runden7d: 3, duelle7d: 1, offeneDuelle: 1, ohneZustimmung: 2 },
      { code: 'ZWEI-0002', name: 'Klasse Zwei', kinder: 1, aktiv7d: 0, aktivJeTag: [0, 0, 0, 0, 0, 0, 0], zuletzt: '2026-12-26', runden7d: 0, duelle7d: 0, offeneDuelle: 0, ohneZustimmung: 1 },
      { code: 'DREI-0003', name: 'Klasse Drei', kinder: 0, aktiv7d: 0, aktivJeTag: [0, 0, 0, 0, 0, 0, 0], zuletzt: null, runden7d: 0, duelle7d: 0, offeneDuelle: 0, ohneZustimmung: 0 },
    ], freunde: { kinder: 0, freundschaften: 0, duelle7d: 0, ohneZustimmung: 0 } });
    for (const g of u.gruppen) {
      const k = await kinder(g.code);
      expect([k.players.length, k.players.filter(p => p.aktiv7d).length, k.players.map(p => p.zuletzt).sort().pop() ?? null, (await duelle(g.code)).filter(d => d.offen).length])
        .toEqual([g.kinder, g.aktiv7d, g.zuletzt, g.offeneDuelle]);
    }
    for (const [name, k] of Object.entries(v.kind)) { expect(JSON.stringify(u)).not.toContain(name); expect(JSON.stringify(u)).not.toContain(k.id); }
  });

  test('AS18: Runden und Duelle der letzten 7 Tage: jede Runde einzeln, ohne Tages-Ergebnisse, nur gespielte Duelle', async () => {
    for (let i = 0; i < 4; i++) runde('Tom', jetzt() - i, '2026-12-29');
    tagesErgebnis('Tom', jetzt(), '2026-12-29');
    duell('Tom', 'Mia', gespielt(1, 1, 2, 2));
    duell('Tom', 'Mia', { status: 'declined', responded_at: jetzt() });
    expect(await gruppe('EINS-0001')).toMatchObject({ runden7d: 4, duelle7d: 1 });
  });

  test('AS18: ohne jede Gruppe', async () => {
    v.db.exec('DELETE FROM players; DELETE FROM groups');
    expect((await uebersicht()).gruppen).toEqual([]);
  });

  test('AS19: Zahl der Abfragen hängt nicht von Kindern und Gruppen ab', async () => {
    const zaehle = async () => {
      const liste = {};
      for (const pfad of ['/api/admin/players/EINS-0001', '/api/admin/herausforderungen/EINS-0001', '/api/super/gruppen']) liste[pfad] = await v.befehle(() => hole(pfad));
      return liste;
    };
    v.db.prepare('DELETE FROM players WHERE id = ?').run(v.kind.Mia.id);
    spielzeit('Tom', jetzt()); lernstand('Tom', jetzt()); runde('Tom', jetzt(), '2026-12-29');
    const wenig = await zaehle();
    for (let i = 0; i < 59; i++) {
      const name = `Kind${i}`; v.kind[name] = { id: `k${i}` };
      setze('players', { id: `k${i}`, group_id: 'g-eins', nickname: name, pin_hash: 'x', created_at: 1 });
      spielzeit(name, jetzt()); lernstand(name, jetzt()); runde(name, jetzt(), '2026-12-29'); duell(name, 'Tom');
    }
    for (let i = 0; i < 47; i++) setze('groups', { id: `gg${i}`, code: `VIEL-${i}`, name: 'Viel', admin_pin_hash: 'x', created_at: 1 });
    expect([(await kinder()).players.length, (await uebersicht()).gruppen.length]).toEqual([60, 50]);
    const viel = await zaehle();
    for (const pfad of Object.keys(wenig)) expect([pfad, viel[pfad].length]).toEqual([pfad, wenig[pfad].length]);
    for (const sql of Object.values(viel).flat()) expect((sql.match(/\bUNION\b/g) || []).length).toBeLessThan(5);
  });
});

test.each(['BÄREN-3', 'IGEL 3B', 'A/B', 'A?B', '100%', 'A%2FB'])('Eine Gruppe mit dem Code „%s“ lässt sich ansehen und löschen', async code => {
  // Solche Codes gibt es noch von früher. Neue würfelt der Server.
  v.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g-neu', ?, 'Neu', ?, 0)").run(code, PIN3);
  const pfad = encodeURIComponent(code);
  expect((await v.anfrage('GET', `/api/admin/group/${pfad}`, null, master)).body).toMatchObject({ code, name: 'Neu' });
  expect((await v.anfrage('DELETE', `/api/admin/group/${pfad}`, null, master)).status).toBe(200);
  expect(zahl('SELECT COUNT(*) n FROM groups WHERE code = ?', code)).toBe(0);
});
test.each(['%', '%E4', '%C3%28', 'EINS-0001%'])('Kaputte Adresse „%s“: keine Gruppe statt Serverfehler', async ende => {
  const vorher = v.bestand();
  for (const m of ['GET', 'DELETE']) expect((await v.anfrage(m, `/api/admin/group/${ende}`, null, master)).status).toBe(404);
  expect(v.bestand()).toBe(vorher);
});

describe('AS20: Gruppe anlegen', () => {
  const anlegen = (inhalt, kopf = master) => v.anfrage('POST', '/api/groups', { name: 'Neu', anfang: 'NEU', adminPinHash: PIN3, ...inhalt }, kopf);
  test('nur mit Master-Anmeldung, jeder Code nur einmal', async () => {
    const admin = mit((await v.alsAdmin()).body.anmeldung), vorher = v.bestand();
    expect((await anlegen({}, admin)).status).toBe(403);
    for (const falsch of [{ name: undefined }, { name: '' }, { name: '  ' }, { name: 5 }, { adminPinHash: undefined }, { adminPinHash: ' ' }, { adminPinHash: 1 }]) {
      expect([falsch, (await anlegen(falsch)).status]).toEqual([falsch, 400]);
    }
    expect(v.bestand()).toBe(vorher);
    const zwei = await Promise.all([anlegen(), anlegen({ anfang: 'neu' })]);
    expect(zwei.map(r => r.status)).toEqual([200, 200]);
    for (const r of zwei) expect(r.body.code).toMatch(/^NEU-[A-HJ-NP-Z2-9]{6}$/);
    expect(zwei[0].body.code).not.toBe(zwei[1].body.code);
    expect((await v.alsAdmin(zwei[1].body.code, PIN3)).status).toBe(200);
  });
});

test('AS21: Die Seite aus 2.19 bekommt Antworten im gleichen Aufbau, auch bei falscher PIN und Sperre', async () => {
  const form = x => (Array.isArray(x) ? [x.length, x.length ? form(x[0]) : null] : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, form(x[k])])) : typeof x);
  const laeufe = [];
  for (const u of [neueUmgebung(STAND_2_19), neueUmgebung()]) {
    u.env.MASTER_ADMIN_PIN_HASH = 'm';
    const antworten = [], h = { 'X-Admin-Pin': PIN1 }, ruf = async (...a) => { const r = await u.anfrage(...a); antworten.push([a[0], a[1].replace(/players\/[0-9a-f-]{36}/, 'players/ID'), r.status, r.body]); return r; };
    await ruf('POST', '/api/groups', { name: 'Alt', groupCode: 'alt-0001', adminPinHash: PIN1, masterPinHash: 'm' });
    // Den Code würfelt seit „Gruppen schützen“ der Server. Hier heißt die Gruppe in beiden Läufen gleich.
    u.db.prepare("UPDATE groups SET code = 'ALT-0001' WHERE name = 'Alt'").run();
    await ruf('POST', '/api/groups', { name: 'Alt', groupCode: 'ALT-0002', adminPinHash: PIN1, masterPinHash: 'falsch' });
    const { token } = (await u.anfrage('POST', '/api/players/join', { groupCode: 'ALT-0001', nickname: 'Tom', pinHash: 'p' })).body, t = { 'X-Player-Token': token };
    await u.anfrage('POST', '/api/sessions', { gameMode: 'blitz', durationS: 60 }, t);
    await u.anfrage('POST', '/api/progress', { reiheStats: { 2: { correct: 1 } } }, t);
    await u.anfrage('POST', '/api/blitz-runden', { bereich: 'plus', datum: '2026-12-29', score: 1, correctCount: 1 }, t);
    const id = (await ruf('GET', '/api/admin/group/ALT-0001', null, h)).body.players[0].id;
    await ruf('GET', '/api/admin/players/ALT-0001', null, h);
    await ruf('GET', '/api/leaderboard/ALT-0001?zeitraum=woche&bereich=plus&date=2026-12-29');
    await ruf('DELETE', '/api/admin/scores/ALT-0001?date=2026-12-29', null, h);
    await ruf('DELETE', `/api/admin/players/${id}?group=ALT-0001`, null, h);
    await ruf('GET', '/api/admin/group/ALT-0001');
    await ruf('GET', '/api/admin/group/GIBTS-NICHT', null, h);
    for (let i = 0; i < 6; i++) await ruf('GET', '/api/admin/group/ALT-0001', null, { 'X-Admin-Pin': PIN2 });
    u.db.exec('DELETE FROM fehlversuche');
    await ruf('DELETE', '/api/admin/group/ALT-0001', null, h);
    laeufe.push(antworten);
  }
  const [alt, neu] = laeufe;
  expect(neu.map(a => a.slice(0, 3))).toEqual(alt.map(a => a.slice(0, 3)));
  neu.forEach((a, i) => expect(form(a[3])).toMatchObject(form(alt[i][3])));
  expect(neu.filter(a => a[2] >= 400).map(a => a[3])).toEqual(alt.filter(a => a[2] >= 400).map(a => a[3]));
});
