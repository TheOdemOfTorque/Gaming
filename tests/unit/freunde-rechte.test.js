// Freundes-Code, Server: wer was darf. Spec „Freundes-Code Design“ (FC2, FC15 bis FC18), Testfälle FS1 bis FS8, FS41.
// Hier entstünde ein Datenleck. Echter Server-Code, Datenbank im Speicher, der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const { neueFreunde, kurz, h, uuid, TECHNIK } = require('./helfer/freunde');

const NEU = "const ADRESSEN = [\n  { methode: 'POST', pfad: '/api/neu', tu: async (r, env) => { await env.DB.prepare(\"INSERT INTO einstellungen VALUES ('neu', '1')\").run(); return json({}); } },";
const mod = {};
new Function('module', 'exports', fs.readFileSync(path.join(__dirname, '../../cloudflare/worker.js'), 'utf8')
  .replace('export default {', 'module.exports = {').replace('const ADRESSEN = [', NEU) + '\nmodule.exports.ADRESSEN = ADRESSEN;')(mod, {});
const { ADRESSEN } = mod.exports;

// Alles, was ein Kind ohne Gruppe darf. Eine neue Adresse gehört nur nach reiflicher Überlegung hierher.
const ERLAUBT = [
  'GET /api/freunde', 'POST /api/freunde/zustimmung', 'POST /api/freunde/eltern-code', 'POST /api/freunde/code', 'POST /api/freunde/einloesen',
  'POST /api/freunde/gesehen', 'POST /api/freunde/entfernen', 'POST /api/freunde/ausschalten', 'POST /api/players/join',
  'POST /api/challenges', 'GET /api/challenges/pending', 'GET /api/challenges/outgoing', 'GET /api/challenges/stand', 'POST /api/challenges/gesehen',
  'POST /api/challenges/d1/ablehnen', 'POST /api/challenges/d1/respond',
];
const BEISPIELE = ['/api/leaderboard/EINS-0001', '/api/challenges/d1/ablehnen', '/api/challenges/d1/respond', '/api/groups', '/api/super/gruppen', '/api/admin/group/EINS-0001'];
const aufrufe = () => ADRESSEN.flatMap(a => {
  const pfade = typeof a.pfad === 'string' ? [a.pfad] : BEISPIELE.filter(p => a.pfad.test(p));
  expect([String(a.pfad), pfade.length > 0]).toEqual([String(a.pfad), true]);
  return pfade.map(p => `${a.methode || 'GET'} ${p}`);
});
const INHALT = { groupCode: 'EINS-0001', nickname: 'Neu', pinHash: h('1111'), zustimmung: 'eltern-1', fassung: 'eltern-1', kennung: '0a1b2c3d-0000-4000-8000-000000000001',
  score: 1, correctCount: 1, ids: ['x'], id: 'x', code: 'AAAABBBB', elternCode: 'AAAABBBBCCCCDDDD', bereich: 'plus', datum: '2027-02-10', reiheStats: {}, gameMode: 'blitz', durationS: 1,
  challengeId: 'c', seed: 1, seedDate: '2027-02-10', challengedNickname: 'Tom' };

let u;
beforeEach(async () => { u = await neueFreunde(); });
afterEach(() => jest.restoreAllMocks());

test('FS1: Ein Kind ohne Gruppe darf nur, was auf der Liste steht', async () => {
  const alle = [...aufrufe(), 'GET /api/gibt-es-nicht', 'DELETE /api/players'];
  expect(alle).toEqual(expect.arrayContaining(['POST /api/neu', ...ERLAUBT]));
  const vorher = u.alles({ zaehler: true });
  for (const a of alle.filter(x => !ERLAUBT.includes(x))) {
    const [methode, pfad] = a.split(' ');
    const r = await u.ruf(methode, pfad, { wer: 'Ben', mit: mod.exports, body: methode === 'GET' ? undefined : INHALT });
    expect([a, ...kurz(r), r.neu]).toEqual([a, 403, 'keine_gruppe', null]);
  }
  expect(u.alles({ zaehler: true })).toEqual(vorher);
  for (const a of ERLAUBT) {
    const [methode, pfad] = a.split(' ');
    const r = await u.ruf(methode, pfad, { wer: 'Jan', mit: mod.exports, body: methode === 'GET' ? undefined : {} });
    expect([a, r.body.code]).not.toEqual([a, 'keine_gruppe']);
  }
});

test('FS2: Rangliste und Tages-Aufgabe: kein Name und keine Zahl aus einer Gruppe', async () => {
  await u.ruf('POST', '/api/blitz-runden', { wer: 'Tom', body: { bereich: 'plus', datum: '2027-02-10', score: 4711, correctCount: 47 } });
  const geheim = u.zeilen('SELECT code FROM groups WHERE id = ?', TECHNIK)[0].code;
  for (const code of ['', 'EINS-0001', geheim]) for (const pfad of [`/api/leaderboard/${code}?zeitraum=woche&bereich=plus`, `/api/leaderboard/${code}`, `/api/challenge/today?group=${code}`]) {
    const r = await u.ruf('GET', pfad, { wer: 'Ben' });
    expect([pfad, ...kurz(r)]).toEqual([pfad, 403, 'keine_gruppe']);
    expect(r.text).not.toMatch(/Tom|Mia|47/);
  }
});

test('FS3: Herausfordern geht genau in der echten Gruppe und unter Freunden', async () => {
  const kinder = ['Ben', 'Ida', 'Jan', 'Tom', 'Mia', 'Eva'], ueberName = [], ueberFreund = [];
  const technisch = Object.fromEntries(u.zeilen('SELECT id, nickname FROM players').map(z => [z.id, z.nickname]));
  for (const a of kinder) for (const b of kinder) {
    if (a === b) continue;
    for (const name of new Set([b, technisch[u.id[b]]])) {
      const vorher = u.anzahl('direct_challenges'), r = await u.fordere(a, { challengedNickname: name });
      if (r.status === 200) ueberName.push(`${a}-${b}`);
      else { expect([a, b, ...kurz(r)]).toEqual([a, b, 404, 'kind_fehlt']); expect(u.anzahl('direct_challenges')).toBe(vorher); }
    }
    const vorher = u.anzahl('direct_challenges'), r = await u.fordere(a, { freundschaft: u.fs(a, b) || uuid() });
    if (r.status === 200) ueberFreund.push(`${a}-${b}`);
    else { expect([a, b, ...kurz(r)]).toEqual([a, b, 404, 'freundschaft_fehlt']); expect(u.anzahl('direct_challenges')).toBe(vorher); }
  }
  expect(ueberName).toEqual(['Tom-Mia', 'Mia-Tom']);
  expect(ueberFreund.sort()).toEqual(['Ben-Ida', 'Ben-Tom', 'Ida-Ben', 'Tom-Ben']);
  for (const d of u.zeilen('SELECT group_id, challenger_id FROM direct_challenges')) {
    expect(d.group_id).toBe([u.id.Tom, u.id.Mia].includes(d.challenger_id) && d.group_id === 'g1' ? 'g1' : TECHNIK);
  }
});

test('FS4, FS36: Selbst gebaute Anfragen: gleich abgelehnt wie eine unbekannte Kennung, keine Zeile', async () => {
  const alt = u.fs('Ben', 'Tom'), schon = await u.fordere('Tom', { freundschaft: alt });
  expect(schon.status).toBe(200);
  await u.entfernen('Tom', alt);
  const unbekannt = await u.fordere('Jan', { freundschaft: uuid() });
  expect([...kurz(unbekannt)]).toEqual([404, 'freundschaft_fehlt']);
  const faelle = {
    fremd: ['Jan', { freundschaft: u.fs('Ben', 'Ida') }], 'fremd, Kind in Gruppe': ['Mia', { freundschaft: u.fs('Ben', 'Ida') }],
    'Kennung eines Kindes': ['Jan', { freundschaft: u.id.Ben }], geloescht: ['Tom', { freundschaft: alt }],
    'Wiederholung nach dem Löschen': ['Tom', { freundschaft: alt }, { id: schon.body.id }],
    'Name passt nicht': ['Ida', { freundschaft: u.fs('Ben', 'Ida'), challengedNickname: 'Tom' }],
    'kein Text': ['Ida', { freundschaft: 5 }], Liste: ['Ida', { freundschaft: [u.fs('Ben', 'Ida')] }], leer: ['Ida', { freundschaft: '' }],
  };
  for (const [name, [wer, ziel, mehr]] of Object.entries(faelle)) {
    const r = await u.fordere(wer, ziel, mehr);
    expect([name, r.status, r.body]).toEqual([name, 404, unbekannt.body]);
  }
  const zufall = u.zeilen('SELECT nickname FROM players WHERE id = ?', u.id.Ida)[0].nickname;
  for (const [wer, name] of [['Ben', zufall], ['Tom', zufall], ['Ben', 'Ben'], ['Jan', 'Ida']]) expect(kurz(await u.fordere(wer, { challengedNickname: name }))).toEqual([404, 'kind_fehlt']);
  expect((await u.fordere('Tom', { challengedNickname: 'Tom' })).status).toBe(400);
  expect(u.anzahl('direct_challenges')).toBe(0);
});

test('FS5, FS6, FS41: Über Freunde gibt es nur Spitzname, Datum und gemeinsame Duelle', async () => {
  // Jeder Wert kommt nur einmal vor, damit eine undichte Stelle auffällt.
  await u.befreunde('Jan', 'Ben');
  const id = async p => (await p).body.id;
  const bt = await id(u.fordere('Ben', { freundschaft: u.fs('Ben', 'Tom') }, { score: 1111, correctCount: 11 }));
  const bi = await id(u.fordere('Ben', { freundschaft: u.fs('Ben', 'Ida') }, { score: 2222, correctCount: 22 }));
  const bj = await id(u.fordere('Jan', { freundschaft: u.fs('Ben', 'Jan') }, { score: 3333, correctCount: 33 }));
  await u.spiele('Ben', bj, 34, 3434);
  await u.ruf('POST', '/api/sessions', { wer: 'Tom', body: { gameMode: 'blitz', durationS: 7777 } });
  await u.ruf('POST', '/api/progress', { wer: 'Tom', body: { reiheStats: { 8888: 1 } } });
  await u.ruf('POST', '/api/blitz-runden', { wer: 'Tom', body: { bereich: 'plus', datum: '2027-02-10', score: 9999, correctCount: 99 } });
  const technisch = Object.fromEntries(u.zeilen('SELECT id, nickname FROM players').map(z => [z.id, z.nickname]));
  const antworten = async (wer, eigenes, von) => {
    const r = [await u.ruf('GET', '/api/freunde', { wer }), await u.ruf('GET', '/api/challenges/stand', { wer }), await u.ruf('GET', '/api/challenges/pending', { wer }),
      await u.ruf('GET', '/api/challenges/outgoing', { wer }), await u.ruf('POST', '/api/freunde/code', { wer }), await u.einloesen(wer, await u.code('Ben')),
      await u.fordere(wer, { freundschaft: von }), await u.spiele(wer, eigenes), await u.spiele(wer, uuid()), await u.lehneAb(wer, eigenes), await u.fordere(wer, { freundschaft: uuid() })];
    return r.map(x => x.text).join('\n');
  };
  // Zahlen nur als eigener Wert: In einer zufälligen Kennung kann auch einmal „7777“ stehen.
  const steht = (text, x) => typeof x === 'number' ? new RegExp(`(?<![\\w-])${x}(?![\\w-])`).test(text) : text.includes(x);
  expect([steht('{"id":"64b28d8a-7777-4b04-8e35-77774f80b71c"}', 7777), steht('{"a":7777}', 7777), steht('{"7777":1}', 7777)]).toEqual([false, true, true]);
  const verboten = (text, liste) => expect(liste.filter(x => steht(text, x))).toEqual([]);
  const kennungen = wer => Object.entries(u.id).filter(([n]) => n !== wer).flatMap(([, i]) => [i, technisch[i]]).filter(x => !['Tom', 'Mia', 'Eva'].includes(x));
  const tom = await antworten('Tom', bt, u.fs('Ben', 'Tom'));
  expect(tom).toContain('Ben'); expect(tom).toContain('1111');
  verboten(tom, [...kennungen('Tom'), 'Ida', 'Jan', bi, bj, 2222, 3333, 3434]);
  const ida = await antworten('Ida', bi, u.fs('Ben', 'Ida'));
  expect(ida).toContain('2222');
  verboten(ida, [...kennungen('Ida'), 'Tom', 'Jan', bt, bj, 1111, 3333, 3434]);
  const ben = await antworten('Ben', uuid(), u.fs('Ben', 'Tom'));
  expect(ben).toContain('Tom');
  verboten(ben, [...kennungen('Ben'), 'EINS-0001', 'Gruppe g1', 'g1', 'Mia', 7777, 8888, 9999]);
  expect(Object.keys((await u.freunde('Tom'))[0]).sort()).toEqual(['id', 'neu', 'nickname', 'seit']);

  // Die eigene Kennung steht nur in der Antwort auf das eigene Anmelden, und eine beigelegte fremde ändert nichts.
  const an = await u.ruf('POST', '/api/freunde/anmelden', { body: { elternCode: u.eltern.Ben } });
  expect([an.status, an.body.id, an.body.nickname]).toEqual([200, u.id.Ben, 'Ben']);
  const beigelegt = { id: u.fs('Ben', 'Ida'), playerId: u.id.Ida, kennung: u.id.Ida, kind: u.id.Ida };
  expect((await u.ruf('POST', '/api/freunde/entfernen', { wer: 'Jan', body: beigelegt })).status).toBe(200);
  expect(u.fs('Ben', 'Ida')).toBeTruthy();
});

test('FS7: Die technische Gruppe ist überall unbekannt und lässt sich nicht löschen', async () => {
  const geheim = u.zeilen('SELECT code FROM groups WHERE id = ?', TECHNIK)[0].code, UNBEKANNT = 'GIBT-ES-NICHT';
  await u.freunde('Jan'); // Jan hat sich schon gemeldet, danach darf sich nichts mehr ändern
  const master = (await u.ruf('POST', '/api/super/anmelden', { body: { masterPinHash: h('master') } })).body.anmeldung;
  const wege = [
    c => u.ruf('POST', '/api/players/join', { body: { groupCode: c, nickname: 'Neu', pinHash: h('1'), zustimmung: 'eltern-1' } }),
    c => u.ruf('POST', '/api/players/join', { wer: 'Jan', body: { groupCode: c, nickname: 'Neu', pinHash: h('1'), zustimmung: 'eltern-1' } }),
    c => u.ruf('POST', '/api/players/auth', { body: { groupCode: c, nickname: 'Ben', pinHash: h('1') } }),
    c => u.ruf('GET', `/api/leaderboard/${c}`, { wer: 'Tom' }), c => u.ruf('GET', `/api/challenge/today?group=${c}`, { wer: 'Tom' }),
    ...['group', 'players', 'herausforderungen'].map(w => c => u.ruf('GET', `/api/admin/${w}/${c}`, { kopf: { 'X-Verwaltung': master } })),
    c => u.ruf('DELETE', `/api/admin/group/${c}`, { kopf: { 'X-Verwaltung': master } }),
    c => u.ruf('DELETE', `/api/admin/group/${c}`, { kopf: { 'X-Admin-Pin': h('master') } }),
    c => u.ruf('DELETE', `/api/admin/group/${c}`, { kopf: { 'X-Admin-Pin': '' } }),
    c => u.ruf('DELETE', `/api/admin/players/${u.id.Ben}?group=${c}`, { kopf: { 'X-Verwaltung': master } }),
  ];
  const vorher = u.alles();
  for (const [i, tu] of wege.entries()) {
    const [a, b] = [await tu(geheim), await tu(UNBEKANNT)];
    expect([i, a.status, a.text.split(geheim).join('C')]).toEqual([i, b.status, b.text.split(UNBEKANNT).join('C')]);
    expect(a.status).toBeGreaterThanOrEqual(400);
  }
  for (const pfad of ['/api/super/gruppen', '/api/admin/loeschungen']) {
    expect((await u.ruf('GET', pfad, { kopf: { 'X-Verwaltung': master } })).text).not.toMatch(new RegExp(`${geheim}|${TECHNIK}|Ben|Ida|Jan`));
  }
  expect(u.alles()).toEqual(vorher);
});

const FREUNDE = [['GET', '/api/freunde'], ['POST', '/api/freunde/code'], ['POST', '/api/freunde/einloesen'], ['POST', '/api/freunde/gesehen']];
test('FS8: Ohne Zustimmung zu Freunden geht nichts rund um Freunde, mit der zur Gruppe allein auch nicht', async () => {
  await u.beitreten('Lia', 'EINS-0001');
  const code = await u.code('Ben'), vorher = u.alles();
  for (const [m, p] of FREUNDE) expect([p, ...kurz(await u.ruf(m, p, { wer: 'Lia', body: m === 'GET' ? undefined : { code, ids: ['x'] } }))]).toEqual([p, 403, 'freunde_zustimmung_fehlt']);
  for (const fassung of ['eltern-1', '', null, 1, ['freunde-1']]) expect((await u.einschalten('Lia', fassung)).status).toBe(400);
  expect(kurz(await u.fordere('Lia', { freundschaft: u.fs('Ben', 'Ida') }))).toEqual([404, 'freundschaft_fehlt']);
  expect(u.alles()).toEqual(vorher);
});

test('FS8: „freunde-1“ reicht nicht für eine Gruppe, weder beim Beitritt noch für ein pausiertes Kind', async () => {
  const vorher = u.alles();
  for (const wer of [undefined, 'Ben']) {
    expect((await u.ruf('POST', '/api/players/join', { wer, body: { groupCode: 'EINS-0001', nickname: 'Neu', pinHash: h('1'), zustimmung: 'freunde-1' } })).status).toBe(403);
  }
  expect(u.alles()).toEqual(vorher);
  u.db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(u.id.Mia);
  expect((await u.ruf('POST', '/api/players/zustimmung', { wer: 'Mia', body: { fassung: 'freunde-1' } })).status).toBe(400);
  for (const [m, p] of [...FREUNDE, ['POST', '/api/freunde/zustimmung']]) {
    expect([p, ...kurz(await u.ruf(m, p, { wer: 'Mia', body: m === 'GET' ? undefined : { fassung: 'freunde-1' } }))]).toEqual([p, 503, 'zustimmung_fehlt']);
  }
});
