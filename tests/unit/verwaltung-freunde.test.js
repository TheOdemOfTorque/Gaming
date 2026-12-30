// Admin-Seite, Teil 3: Summen zu Freunden (AF1 bis AF4, AF6, AF7). Spec: Admin-Seite Design, Abschnitt 3.7, AD40 bis AD41a.
// Echter Server-Code, Datenbank im Speicher. Kinder und Freundschaften siehe helfer/freunde.js.
const fs = require('fs');
const path = require('path');
const { neueFreunde, h, TAG, TECHNIK } = require('./helfer/freunde');

let u;
beforeEach(async () => { u = await neueFreunde(); await u.befreunde('Tom', 'Mia'); await u.befreunde('Eva', 'Tom'); });
afterEach(() => jest.restoreAllMocks());

const anmelden = async (pfad, body) => ({ 'X-Verwaltung': (await u.ruf('POST', pfad, { body })).body.anmeldung });
const master = () => anmelden('/api/super/anmelden', { masterPinHash: h('master') });
const admin = (groupCode = 'EINS-0001') => anmelden('/api/admin/anmelden', { groupCode, pinHash: h('9001') });
const uebersicht = async () => { const r = await u.ruf('GET', '/api/super/gruppen', { kopf: await master() }); expect(r.status).toBe(200); return r.body; };
const freunde = async () => (await uebersicht()).freunde;
const amServer = () => ({
  kinder: u.anzahl('players', `group_id = '${TECHNIK}'`),
  freundschaften: u.anzahl('freundschaften'),
});
const duell = async (von, an) => {
  const r = await u.fordere(von, { freundschaft: u.fs(von, an) });
  expect(r.status).toBe(200);
  return u.db.prepare('SELECT id FROM direct_challenges ORDER BY rowid DESC').get().id;
};
const inGruppe = (von, an) => u.fordere(von, { challengedNickname: an });

describe('AF1: Die drei Summen', () => {
  test('stimmen mit der Datenbank überein, jede Freundschaft zählt einmal', async () => {
    expect(await freunde()).toEqual({ kinder: 3, freundschaften: 4, duelle7d: 0, ohneZustimmung: 0 });
    expect(amServer()).toEqual({ kinder: 3, freundschaften: 4 });
    const schritte = [
      ['Beitritt', () => u.ruf('POST', '/api/players/join', { wer: 'Jan', body: { groupCode: 'ZWEI-0002', nickname: 'Jan', pinHash: h('1111'), zustimmung: 'eltern-1', umzug: true } }), [2, 4]],
      ['Entfernen', () => u.entfernen('Tom', u.fs('Tom', 'Mia')), [2, 3]],
      ['Ausschalten', () => u.ausschalten('Ida'), [1, 2]],
      ['Gruppe löschen', async () => u.ruf('DELETE', '/api/admin/group/EINS-0001', { kopf: await admin() }), [1, 0]],
    ];
    for (const [was, tu, [kinder, freundschaften]] of schritte) {
      expect([was, (await tu()).status]).toEqual([was, 200]);
      expect([was, await freunde()]).toMatchObject([was, { kinder, freundschaften }]);
      expect(amServer()).toEqual({ kinder, freundschaften });
    }
  });

  test('niemand ohne Gruppe, keine Freundschaft: lauter Nullen', async () => {
    u.db.exec(`DELETE FROM freundschaften; DELETE FROM players WHERE group_id = '${TECHNIK}'`);
    expect(await freunde()).toEqual({ kinder: 0, freundschaften: 0, duelle7d: 0, ohneZustimmung: 0 });
  });

  test('Duelle: nur gespielte, nach dem deutschen Tag der Antwort, ohne die aus der Gruppe', async () => {
    const gespielt = await duell('Tom', 'Mia'), offen = await duell('Tom', 'Ben'), abgelehnt = await duell('Ida', 'Ben');
    await u.lehneAb('Ben', abgelehnt);
    expect((await freunde()).duelle7d).toBe(0);
    await u.spiele('Mia', gespielt);
    expect((await freunde()).duelle7d).toBe(1);

    await inGruppe('Tom', 'Mia');
    const { id } = u.db.prepare("SELECT id FROM direct_challenges WHERE group_id = 'g1'").get();
    await u.spiele('Mia', id);
    const da = await uebersicht();
    expect(da.freunde.duelle7d).toBe(1);
    expect(da.gruppen.find(g => g.code === 'EINS-0001')).toMatchObject({ duelle7d: 1, offeneDuelle: 0 });
    expect(offen).not.toBe(id);

    // Gespielt am 10.02. Der 16.02. ist der siebte Tag, am 17.02. zählt es nicht mehr.
    for (const [wann, n] of [['2027-02-16T22:59:59Z', 1], ['2027-02-16T23:00:00Z', 0]]) {
      u.ms = Date.parse(wann);
      expect([wann, (await freunde()).duelle7d]).toEqual([wann, n]);
    }
  });

  test('Die Zahlen je Gruppe sind dieselben wie ohne Freunde', async () => {
    await u.spiele('Mia', await duell('Tom', 'Mia'));
    await duell('Tom', 'Ben');
    const { gruppen } = await uebersicht();
    u.db.exec(`DELETE FROM direct_challenges; DELETE FROM freundschaften; DELETE FROM players WHERE group_id = '${TECHNIK}'`);
    expect((await uebersicht()).gruppen).toEqual(gruppen);
  });
});

describe('AF2: Betreuende erfahren nichts über Freunde', () => {
  const PFADE = ['group/EINS-0001', 'players/EINS-0001', 'herausforderungen/EINS-0001'];
  const antworten = async () => { const kopf = await admin(); return Promise.all(PFADE.map(async p => { const r = await u.ruf('GET', '/api/admin/' + p, { kopf }); return [p, r.status, r.text]; })); };

  test('Die Antworten sind Zeichen für Zeichen gleich, mit und ohne Freunde', async () => {
    await inGruppe('Tom', 'Mia');
    await u.spiele('Mia', await duell('Tom', 'Mia'));
    await duell('Tom', 'Ben');
    await u.code('Tom');
    const mit = await antworten(), kennungen = u.zeilen('SELECT id FROM freundschaften').map(z => z.id);
    for (const [pfad, status, text] of mit) {
      expect([pfad, status]).toEqual([pfad, 200]);
      for (const x of ['Ben', 'Ida', 'Jan', 'Eva', 'reund', ...kennungen]) expect(text).not.toContain(x);
    }
    u.db.exec(`DELETE FROM direct_challenges WHERE group_id = '${TECHNIK}'; DELETE FROM freundschaften; DELETE FROM freundes_codes;
      UPDATE players SET freunde_zustimmung_at = NULL, freunde_fassung = NULL; DELETE FROM players WHERE group_id = '${TECHNIK}'`);
    expect(await antworten()).toEqual(mit);
  });

  test('Auch neue PIN und Löschen antworten gleich', async () => {
    const tu = async () => {
      const kopf = await admin(), ohneId = r => [r.status, r.text.replaceAll(u.id.Mia, 'MIA')];
      const antwort = [ohneId(await u.ruf('POST', `/api/admin/players/${u.id.Mia}/pin?group=EINS-0001`, { kopf, body: { pinHash: h('5555') } })),
        ohneId(await u.ruf('POST', '/api/admin/beitritt/EINS-0001', { kopf, body: { zu: false } })),
        ohneId(await u.ruf('DELETE', '/api/admin/scores/EINS-0001?date=2027-02-10', { kopf })),
        ohneId(await u.ruf('DELETE', `/api/admin/players/${u.id.Mia}?group=EINS-0001`, { kopf })),
        ohneId(await u.ruf('DELETE', '/api/admin/group/ZWEI-0002', { kopf: await admin('ZWEI-0002') }))];
      return antwort;
    };
    const mit = await tu();
    expect(mit.map(r => r[0])).toEqual([200, 200, 200, 200, 200]);
    // Dieselben Kinder noch einmal, jetzt ohne Freunde
    await u.beitreten('Mia', 'EINS-0001');
    u.db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g2', 'ZWEI-0002', 'Gruppe g2', ?, 0)").run(h('9001'));
    await u.beitreten('Eva', 'ZWEI-0002');
    expect(await tu()).toEqual(mit);
  });

  test('Wer mit Freunden beitritt, sieht für die Betreuenden aus wie ein neues Kind', async () => {
    u.ms += 20 * TAG;
    const s = await u.ruf('POST', '/api/sessions', { wer: 'Jan', body: { gameMode: 'blitz', durationS: 60 } });
    const p = await u.ruf('POST', '/api/progress', { wer: 'Jan', body: { reiheStats: { 1: { totalCorrect: 1 } } } });
    expect([s.status, p.status]).toEqual([403, 403]); // Ohne Gruppe speichert der Server weder Spielzeit noch Lernstand.
    u.ms += 3 * TAG;
    const r = await u.ruf('POST', '/api/players/join', { wer: 'Jan', body: { groupCode: 'EINS-0001', nickname: 'Jan', pinHash: h('1111'), zustimmung: 'eltern-1', umzug: true } });
    expect([r.status, r.body.id]).toEqual([200, u.id.Jan]);
    await u.beitreten('Neu', 'EINS-0001');
    const lies = async pfad => (await u.ruf('GET', '/api/admin/' + pfad, { kopf: await admin() })).body.players;
    for (const pfad of ['players/EINS-0001', 'group/EINS-0001']) {
      const ohneName = name => async () => { const { id, nickname, ...rest } = (await lies(pfad)).find(p => p.nickname === name); expect(nickname).toBe(name); return rest; };
      expect([pfad, await ohneName('Jan')()]).toEqual([pfad, await ohneName('Neu')()]);
    }
  });

  test('Die Summen gibt es nur für den Betreiber', async () => {
    for (const [kopf, status] of [[await admin(), 403], [{ 'X-Player-Token': u.token.Tom }, 401], [{}, 401]]) {
      const r = await u.ruf('GET', '/api/super/gruppen', { kopf });
      expect(r.status).toBe(status);
      expect(r.text).not.toMatch(/freund|kinder/i);
    }
  });
});

describe('AF3: Kinder ohne Gruppe, denen die Zustimmung fehlt', () => {
  const ohne = (...namen) => namen.forEach(n => u.db.prepare('UPDATE players SET zustimmung_at = NULL WHERE id = ?').run(u.id[n]));

  test('zählen getrennt von denen in Gruppen, ohne Spitzname, Kennung und Code', async () => {
    ohne('Mia');
    expect((await freunde()).ohneZustimmung).toBe(0);
    for (const [name, n] of [['Ben', 1], ['Ida', 2]]) {
      ohne(name);
      const da = await uebersicht();
      expect(da.freunde.ohneZustimmung).toBe(n);
      expect(da.gruppen.map(g => g.ohneZustimmung).sort()).toEqual([0, 1]);
      const code = u.db.prepare('SELECT code FROM groups WHERE id = ?').get(TECHNIK).code;
      for (const x of ['Ben', 'Ida', u.id.Ben, u.id.Ida, code, TECHNIK]) expect(JSON.stringify(da)).not.toContain(x);
    }
  });

  test('Der Satz dazu steht nicht in den Dateien für Betreuende', () => {
    const lies = d => fs.readFileSync(path.join(__dirname, '../../_verwaltung/quellen', d), 'utf8');
    expect(lies('uebersicht.js')).toContain('ohne Gruppe fehlt die Zustimmung');
    for (const d of ['kern.js', 'seite.js', 'gruppe.js']) expect(lies(d)).not.toMatch(/ohne Gruppe/);
  });

  test('Der genannte Tag ist der, an dem der tägliche Lauf löscht', async () => {
    ohne('Ben');
    const { loeschtag } = await uebersicht();
    const morgens = Date.parse(`${loeschtag}T02:43:00Z`);
    // Die anderen bleiben dabei: Sie waren gerade noch da.
    u.db.prepare('UPDATE players SET zuletzt_at = ?').run(morgens / 1000 - 86400);
    u.ms = morgens - TAG; await u.lauf();
    expect(u.anzahl('players', `id = '${u.id.Ben}'`)).toBe(1);
    u.ms = morgens; await u.lauf();
    expect(u.anzahl('players', `id = '${u.id.Ben}'`)).toBe(0);
    expect((await freunde())).toMatchObject({ kinder: 2, ohneZustimmung: 0 });
  });
});

test('AF4: Im Reiter „Herausforderungen“ stehen nur die aus der Gruppe', async () => {
  await inGruppe('Tom', 'Mia');
  await u.spiele('Mia', u.db.prepare('SELECT id FROM direct_challenges').get().id);
  await inGruppe('Mia', 'Tom');
  await u.spiele('Mia', await duell('Tom', 'Mia'));
  await duell('Mia', 'Tom');
  const r = await u.ruf('GET', '/api/admin/herausforderungen/EINS-0001', { kopf: await admin() });
  expect(r.body.herausforderungen.map(d => [d.von, d.stand]).sort()).toEqual([['Mia', 'offen'], ['Tom', 'gespielt']]);
  expect((await uebersicht()).gruppen.find(g => g.code === 'EINS-0001')).toMatchObject({ duelle7d: 1, offeneDuelle: 1 });
});

test('AF6: Mit FREUNDE_AUS stimmen die Summen weiter', async () => {
  const vorher = await freunde();
  u.env.FREUNDE_AUS = 'ja';
  expect(await freunde()).toEqual(vorher);
});
