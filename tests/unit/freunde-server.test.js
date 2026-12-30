// Freundes-Code, Server: einschalten, Eltern-Code, Freunde werden, Duelle, löschen, Gruppe, Rückweg, Schalter.
// Spec „Freundes-Code Design“, Testfälle FS9 bis FS40 (FS36 und FS41 in freunde-rechte.test.js). Der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { ladeWorker, dazwischen, STAND_2_21_SCHRITT_1 } = require('./helfer/worker-d1');
const { neueFreunde, kurz, h, uuid, TAG, START, TECHNIK } = require('./helfer/freunde');

const { blitzRundenCfg, duellRundenCfg, defaultSettings } = require('../../1x1-trainer/logic.js');

const CLOUDFLARE = path.join(__dirname, '../../cloudflare');
const ZEICHEN = '[A-HJ-NP-Z2-9]';
const FALSCH = [404, 'code_ungueltig'];
let u;
beforeEach(async () => { u = await neueFreunde(); });
afterEach(() => jest.restoreAllMocks());
const kind = wer => u.zeilen('SELECT * FROM players WHERE id = ?', u.id[wer])[0];
const anmelden = (elternCode, o) => u.ruf('POST', '/api/freunde/anmelden', { body: { elternCode }, ...o });
const namen = async wer => (await u.freunde(wer)).map(f => f.nickname).sort();
const duell = async (von, an, mehr) => (await u.fordere(von, { freundschaft: u.fs(von, an) }, mehr)).body.id;
const gruppenduell = async (von, an) => (await u.fordere(von, { challengedNickname: an })).body.id;

describe('Einschalten und Eltern-Code', () => {
  const erneuere = wer => u.ruf('POST', '/api/freunde/eltern-code', { wer });
  test('FS9: Zeitpunkt des Servers und Textfassung, die Zustimmung zur Gruppe bleibt', async () => {
    await u.beitreten('Lia', 'EINS-0001');
    const vorher = kind('Lia');
    u.ms += 5000;
    expect((await u.ruf('POST', '/api/freunde/zustimmung', { wer: 'Lia', body: { fassung: 'freunde-1', freunde_zustimmung_at: 5, zeit: 5 } })).status).toBe(200);
    const jetzt = Math.floor(u.ms / 1000);
    expect(kind('Lia')).toEqual({ ...vorher, freunde_zustimmung_at: jetzt, freunde_fassung: 'freunde-1' });
    u.ms += 5000; await u.einschalten('Lia');
    expect(kind('Lia').freunde_zustimmung_at).toBe(jetzt);
    await u.anlegen('Neu');
    expect(kind('Neu')).toMatchObject({ group_id: TECHNIK, anzeigename: 'Neu', zustimmung_at: jetzt + 5, zustimmung_fassung: 'freunde-1', freunde_zustimmung_at: jetzt + 5, freunde_fassung: 'freunde-1', pin_hash: '', zuletzt_at: null });
    const alle = u.alles();
    for (const zustimmung of [undefined, null, '', 'eltern-1', 'erfunden', true, ['freunde-1']]) {
      const r = await u.ruf('POST', '/api/freunde/kind', { body: { nickname: 'Neu', kennung: uuid(), zustimmung } });
      expect(r.status).toBe(400);
    }
    for (const kennung of [undefined, '', 'kurz', 5, 'x'.repeat(500)]) expect((await u.ruf('POST', '/api/freunde/kind', { body: { nickname: 'Neu', kennung, zustimmung: 'freunde-1' } })).status).toBe(400);
    expect(u.alles()).toEqual(alle);
  });

  test('FS10: Derselbe Spitzname ohne Gruppe darf mehrmals vorkommen, ungültige Namen wie in der Gruppe', async () => {
    const a = await u.anlegen('A', { nickname: 'Blitzfuchs' }), b = await u.anlegen('B', { nickname: 'Blitzfuchs' });
    await u.beitreten('Blitzfuchs', 'EINS-0001');
    expect([a.status, b.status, a.body.nickname, b.body.nickname]).toEqual([200, 200, 'Blitzfuchs', 'Blitzfuchs']);
    expect(Object.keys(a.body).sort()).toEqual(Object.keys(b.body).sort());
    expect(Object.keys(a.body).sort()).toEqual(['elternCode', 'id', 'nickname', 'token']);
    expect(kind('A').nickname).not.toMatch(/Blitz/);
    const vorher = u.alles();
    for (const nickname of ['<b>x</b>', 'a'.repeat(21), '', '   ', null, 7]) {
      const [x, y] = [await u.anlegen('X', { nickname }), await u.beitreten('X', 'EINS-0001', { nickname })];
      expect([nickname, x.status]).toEqual([nickname, y.status]);
      expect(x.status).toBe(400);
    }
    expect(u.alles()).toEqual(vorher);
    expect((await u.anlegen('C', { nickname: '  Käpt.   Jo ' })).body.nickname).toBe('Käpt. Jo');
  });

  test('FS11: Der erneuerte Eltern-Code beendet alles außer dem eigenen Gerät', async () => {
    const alt = u.eltern.Ben;
    expect(alt).toMatch(new RegExp(`^${ZEICHEN}{16}$`));
    u.token.GeraetB = (await anmelden(alt)).body.token;
    u.ms += 1000;
    expect((await u.ruf('GET', '/api/freunde', { wer: 'GeraetB' })).status).toBe(200);
    const r = await u.ruf('POST', '/api/freunde/eltern-code', { wer: 'Ben' }), neu = r.body.elternCode;
    expect(r.status).toBe(200);
    expect(neu).not.toBe(alt);
    u.ms += 1000;
    expect(kurz(await anmelden(alt))).toEqual([401, 'eltern_code_ungueltig']);
    expect(kurz(await u.ruf('GET', '/api/freunde', { wer: 'GeraetB' }))).toEqual([401, 'anmeldung_abgelaufen']);
    // Kam die Antwort nicht an, gilt auf dem eigenen Gerät noch die alte Anmeldung. Sonst wären die Freunde verloren.
    expect((await u.ruf('GET', '/api/freunde', { wer: 'Ben' })).status).toBe(200);
    const nochmal = await u.ruf('POST', '/api/freunde/eltern-code', { wer: 'Ben' });
    expect(nochmal.status).toBe(200);
    expect((await anmelden(neu)).status).toBe(401);
    const code = nochmal.body.elternCode, blocks = code.match(/.{4}/g);
    for (const s of [code, blocks.join('-'), blocks.join(' '), blocks.join(' - ').toLowerCase(), ` ${blocks.join('\u2013')}\n`]) {
      const an = await anmelden(s);
      expect([s, an.status, an.body.id, an.body.nickname]).toEqual([s, 200, u.id.Ben, 'Ben']);
    }
    u.token.B2 = (await anmelden(code)).body.token;
    expect((await u.ruf('GET', '/api/freunde', { wer: 'B2' })).body.freunde.map(f => f.nickname).sort()).toEqual(['Ida', 'Tom']);
    expect(kurz(await u.ruf('POST', '/api/freunde/eltern-code', { wer: 'Tom' }))).toEqual([403, 'nur_ohne_gruppe']);
    for (const elternCode of ['', undefined, 5, 'A'.repeat(16), code.slice(1), code + 'A']) expect((await anmelden(elternCode)).status).toBe(401);
  });

  test('FS11: Ist die neue Anmeldung benutzt, gilt die alte nicht mehr, auch nicht für eine verspätete Anfrage', async () => {
    const erste = await erneuere('Ben'); u.ms += 1000;
    expect((await u.ruf('GET', '/api/freunde', { wer: erste.body.token })).status).toBe(200); u.ms += 1000;
    expect(kurz(await erneuere('Ben'))).toEqual([401, 'anmeldung_abgelaufen']);
    expect((await u.ruf('GET', '/api/freunde', { wer: erste.body.token })).status).toBe(200);
    expect((await anmelden(erste.body.elternCode)).status).toBe(200);
  });
  test.each(['zwei Geräte', 'dasselbe Gerät'])('FS11: Gleichzeitig erneuert (%s): Nur eine Anfrage gelingt, ihr Code und ihre Anmeldung gelten', async wie => {
    u.token.B = wie === 'zwei Geräte' ? (await anmelden(u.eltern.Ben)).body.token : u.token.Ben; u.ms += 1000;
    const andere = dazwischen(u.env, /SET eltern_code_wert = /, () => erneuere('Ben'));
    expect((await erneuere('B')).status).toBe(409); u.ms += 1000;
    expect(andere.ergebnis.status).toBe(200);
    expect((await u.ruf('GET', '/api/freunde', { wer: andere.ergebnis.body.token })).status).toBe(200);
    expect((await anmelden(andere.ergebnis.body.elternCode)).status).toBe(200);
  });
  test('Mit falschem PIN_SECRET entsteht kein Code und keiner gilt als falsch', async () => {
    await u.ruf('POST', '/api/admin/pin-umstellung', { body: { masterPinHash: h('master') } });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const code = await u.code('Jan'), vorher = u.alles({ zaehler: true }), env = { ...u.env, PIN_SECRET: 'falsch' };
    for (const [pfad, wer, body] of [['eltern-code', 'Ben'], ['code', 'Ben'], ['einloesen', 'Tom', { code }], ['anmelden', undefined, { elternCode: u.eltern.Ben }],
      ['kind', undefined, { nickname: 'X', kennung: uuid(), zustimmung: 'freunde-1' }]]) {
      expect([pfad, (await u.ruf('POST', '/api/freunde/' + pfad, { wer, body, env })).status]).toEqual([pfad, 500]);
    }
    expect(u.alles({ zaehler: true })).toEqual(vorher);
  });

  test('FS12: Kein Code und keine Kennung vom Gerät steht lesbar in Datenbank oder Protokoll', async () => {
    const zeilen = [];
    for (const art of ['log', 'warn', 'error', 'info']) jest.spyOn(console, art).mockImplementation((...a) => zeilen.push(a.join(' ')));
    const kennung = uuid();
    const r = await u.anlegen('Neu', { kennung }), code = await u.code('Neu'), eltern = r.body.elternCode;
    await u.einloesen('Tom', code + 'X'); await u.einloesen('Tom', eltern); await anmelden(eltern.slice(0, 15) + 'A'); await anmelden(code);
    const echt = env => ({ ...env, DB: { prepare: env.DB.prepare, batch: async () => { throw new Error('gestellter Fehler'); } } });
    const kaputt = echt(u.env);
    await u.ruf('POST', '/api/freunde/einloesen', { wer: 'Tom', body: { code }, env: kaputt });
    await u.ruf('POST', '/api/freunde/anmelden', { body: { elternCode: eltern }, env: kaputt });
    expect(zeilen.length).toBeGreaterThan(0);
    const text = (JSON.stringify(u.alles({ zaehler: true })) + zeilen.join('\n')).toUpperCase().replace(/-/g, '');
    for (const geheim of [eltern, code, kennung]) expect(text).not.toContain(geheim.toUpperCase().replace(/-/g, ''));
    // Mit einem anderen Geheimnis passt der Prüfwert nicht.
    expect((await anmelden(eltern)).status).toBe(200);
    expect((await anmelden(eltern, { env: { ...u.env, PIN_SECRET: 'anderes' } })).status).not.toBe(200);
    expect((await u.ruf('POST', '/api/freunde/kind', { body: { nickname: 'X', kennung: uuid(), zustimmung: 'freunde-1' }, env: { ...u.env, PIN_SECRET: undefined } })).status).toBe(500);
  });

  test('FS13: Zweiter Versuch mit derselben Kennung: genau ein Kind, nur der letzte Eltern-Code gilt', async () => {
    const kennung = uuid(), n = u.anzahl('players');
    const a = await u.anlegen('Neu', { kennung });
    u.ms += 60000;
    const b = await u.anlegen('Neu', { kennung, nickname: 'Anders' });
    expect([b.status, b.body.id, b.body.nickname]).toEqual([200, a.body.id, 'Neu']);
    expect(kind('Neu')).toMatchObject({ anzeigename: 'Neu', created_at: Math.floor(u.ms / 1000) - 60, zustimmung_at: Math.floor(u.ms / 1000) - 60 });
    expect(u.anzahl('players')).toBe(n + 1);
    expect([(await anmelden(a.body.elternCode)).status, (await anmelden(b.body.elternCode)).status]).toEqual([401, 200]);
    expect((await u.anlegen('Neu2')).body.id).not.toBe(a.body.id);
  });
  test('FS13: verschränkt: genau ein Kind', async () => {
    const kennung = uuid(), n = u.anzahl('players');
    const andere = dazwischen(u.env, /INSERT INTO players/, () => u.anlegen('Neu', { kennung }));
    const r = await u.anlegen('Neu', { kennung });
    expect([r.status, andere.ergebnis.status, r.body.id === andere.ergebnis.body.id]).toEqual([200, 200, true]);
    expect(u.anzahl('players')).toBe(n + 1);
    expect((await anmelden(r.body.elternCode)).status).toBe(200);
  });

  test('FS37: Nach der ersten Meldung oder nach 24 Stunden gilt die Kennung nicht mehr', async () => {
    const [k1, k2] = [uuid(), uuid()];
    const a = await u.anlegen('A', { kennung: k1 }), b = await u.anlegen('B', { kennung: k2 });
    expect((await u.ruf('GET', '/api/freunde', { wer: 'A' })).status).toBe(200);
    const vorher = u.alles(), nachMeldung = await u.anlegen('X', { kennung: k1 });
    expect(u.alles()).toEqual(vorher);
    u.ms += TAG - 1000;
    expect((await u.anlegen('X', { kennung: k2 })).body.id).toBe(b.body.id);
    u.ms += 1000;
    const zuAlt = await u.anlegen('X', { kennung: k2 });
    expect(kurz(zuAlt)).toEqual([409, 'kennung_verbraucht']);
    expect(nachMeldung.text).toBe(zuAlt.text);
    expect(zuAlt.text).not.toContain(b.body.id);
    expect((await anmelden(a.body.elternCode)).status).toBe(200);
  });
  test('FS37: Auch die Anmeldung mit dem Eltern-Code zählt als Meldung', async () => {
    const kennung = uuid(), a = await u.anlegen('A', { kennung });
    await anmelden(a.body.elternCode);
    expect(kurz(await u.anlegen('X', { kennung }))).toEqual([409, 'kennung_verbraucht']);
  });
});

describe('Freunde werden', () => {
  test('FS14: In allen vier Fällen steht jedes Kind genau einmal beim anderen, mit dem richtigen Namen', async () => {
    u.ms += TAG;
    for (const [a, b] of [['Jan', 'Ida'], ['Mia', 'Jan'], ['Eva', 'Tom'], ['Tom', 'Mia']]) {
      const code = await u.code(b);
      expect(code).toMatch(new RegExp(`^${ZEICHEN}{8}$`));
      const r = await u.einloesen(a, ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `), seit = Math.floor(u.ms / 1000);
      expect(r.body).toEqual({ freund: { id: u.fs(a, b), nickname: b, seit, neu: false } });
      expect((await u.freunde(a)).filter(f => f.nickname === b)).toEqual([{ id: u.fs(a, b), nickname: b, seit, neu: false }]);
      expect((await u.freunde(b)).filter(f => f.nickname === a)).toEqual([{ id: u.fs(a, b), nickname: a, seit, neu: true }]);
    }
  });

  test('FS15: Ein Code gilt einmal und genau 24 Stunden, ein neuer macht den alten ungültig', async () => {
    u.ms = Date.parse('2027-03-27T12:00:00Z'); // in der Nacht beginnt die Sommerzeit
    for (const wer of ['Ben', 'Eva', 'Jan', 'Mia', 'Tom']) await u.freunde(wer);
    for (const wer of ['Eva', 'Mia']) u.merke(wer, await u.ruf('POST', '/api/players/auth', { body: { groupCode: wer === 'Eva' ? 'ZWEI-0002' : 'EINS-0001', nickname: wer, pinHash: h('1111') } }));
    const c1 = await u.ruf('POST', '/api/freunde/code', { wer: 'Jan' });
    expect(c1.body.gueltigBis).toBe(Math.floor(u.ms / 1000) + 86400);
    u.ms += TAG; expect(kurz(await u.einloesen('Eva', c1.body.code))).toEqual(FALSCH);
    u.ms -= 1000; expect((await u.einloesen('Eva', c1.body.code)).status).toBe(200);
    expect(kurz(await u.einloesen('Mia', c1.body.code))).toEqual(FALSCH);
    const alt = await u.code('Jan'), neu = await u.code('Jan');
    expect(kurz(await u.einloesen('Mia', alt))).toEqual(FALSCH);
    expect((await u.einloesen('Mia', neu)).status).toBe(200);
    const spaet = await u.code('Jan'); u.ms += TAG + 1000;
    expect(kurz(await u.einloesen('Ben', spaet))).toEqual(FALSCH);
  });

  test('FS16: Jeder ungültige Code bekommt dieselbe Antwort und zählt', async () => {
    await u.beitreten('Lia', 'EINS-0001'); await u.einschalten('Lia'); await u.anlegen('Weg'); await u.anlegen('Aus');
    const [benutzt, ersetzt, ausgeschaltet, geloescht] = [await u.code('Jan'), await u.code('Eva'), await u.code('Lia'), await u.code('Weg')];
    await u.einloesen('Mia', benutzt); await u.code('Eva');
    expect([(await u.ausschalten('Lia', '1111')).status, (await u.ausschalten('Weg')).status]).toEqual([200, 200]);
    const ohne = await u.code('Aus');
    u.db.prepare('UPDATE players SET freunde_zustimmung_at = NULL WHERE id = ?').run(u.id.Aus);
    const abgelaufen = 'ABGELAUF'; // siehe FS15, hier als Zeile mit altem Datum
    const alt = await u.code('Ida');
    u.db.prepare('UPDATE freundes_codes SET gueltig_bis = ? WHERE player_id = ?').run(Math.floor(u.ms / 1000), u.id.Ida);
    const antworten = [];
    for (const c of ['AAAABBBB', benutzt, ersetzt, ausgeschaltet, geloescht, ohne, alt, abgelaufen, '']) {
      const r = await u.einloesen('Tom', c);
      antworten.push(JSON.stringify([r.status, r.text, r.kopf]));
    }
    expect(new Set(antworten).size).toBe(1);
    expect(JSON.parse(antworten[0])[0]).toBe(404);
    expect((await u.einloesen('Tom', 'AAAACCCC')).status).toBe(404); // der zehnte
    expect((await u.einloesen('Tom', 'AAAACCCC')).status).toBe(429);
  });

  test('FS17: Zwei Kinder lösen denselben Code ein: genau eine Freundschaft', async () => {
    const code = await u.code('Jan');
    const andere = dazwischenBatch(/INSERT INTO freundschaften/, () => u.einloesen('Ida', code));
    const r = await u.einloesen('Tom', code);
    expect([kurz(r), andere.ergebnis.status]).toEqual([FALSCH, 200]);
    expect(await namen('Jan')).toEqual(['Ida']);
  });
  test('FS17: Dieselbe Anfrage zweimal, und beide lösen den Code des anderen ein', async () => {
    const code = await u.code('Jan');
    dazwischenBatch(/INSERT INTO freundschaften/, () => u.einloesen('Tom', code));
    expect((await u.einloesen('Tom', code)).status).not.toBe(200);
    expect(await namen('Jan')).toEqual(['Tom']);
    const [ben, eva] = [await u.code('Ben'), await u.code('Eva')];
    const andere = dazwischenBatch(/INSERT INTO freundschaften/, () => u.einloesen('Eva', ben));
    expect(kurz(await u.einloesen('Ben', eva))).toEqual([409, 'schon_befreundet']);
    expect(andere.ergebnis.status).toBe(200);
    expect(await namen('Eva')).toEqual(['Ben']);
    expect((await u.freunde('Ben')).filter(f => f.nickname === 'Eva')).toHaveLength(1);
  });

  // Füllt die Liste eines Kindes auf n Freunde
  const fuelle = (wer, n) => {
    for (let i = u.anzahl('freundschaften', `a_id = '${u.id[wer]}' OR b_id = '${u.id[wer]}'`); i < n; i++) {
      const id = `voll-${wer}-${i}`, [a, b] = [id, u.id[wer]].sort();
      u.db.prepare('INSERT INTO players (id, group_id, nickname, pin_hash, created_at, zustimmung_at, freunde_zustimmung_at) VALUES (?, ?, ?, ?, 0, 1, 1)').run(id, 'g2', id, '');
      u.db.prepare('INSERT INTO freundschaften (id, a_id, b_id, created_at) VALUES (?, ?, ?, 0)').run('f-' + id, a, b);
    }
  };
  test('Schaltet ein Kind Freunde aus, während sein Code entsteht, bleibt kein Code zurück', async () => {
    dazwischen(u.env, /INSERT INTO freundes_codes/, () => u.ausschalten('Tom', '1111'));
    expect(kurz(await u.ruf('POST', '/api/freunde/code', { wer: 'Tom' }))).toEqual([403, 'freunde_zustimmung_fehlt']);
    expect(u.anzahl('freundes_codes')).toBe(0);
  });
  test('Schaltet ein Kind Freunde aus, während jemand seinen Code einlöst, entsteht keine Freundschaft', async () => {
    const code = await u.code('Mia'), n = u.anzahl('freundschaften');
    dazwischenBatch(/INSERT INTO freundschaften/, () => u.ausschalten('Mia', '1111'));
    expect(kurz(await u.einloesen('Jan', code))).toEqual(FALSCH);
    expect(u.anzahl('freundschaften')).toBe(n);
  });
  test('Pausiert ein Kind, fehlt es bei Freunden, und sein Code gilt so lange nicht. Entfernen und Ausschalten gehen', async () => {
    const code = await u.code('Tom'), f = u.fs('Ben', 'Tom');
    const pause = an => u.db.prepare('UPDATE players SET zustimmung_at = ? WHERE id = ?').run(an ? null : 1, u.id.Tom);
    pause(true);
    expect(await namen('Ben')).toEqual(['Ida']);
    expect(kurz(await u.einloesen('Jan', code))).toEqual(FALSCH);
    expect(kurz(await u.ruf('GET', '/api/freunde', { wer: 'Tom' }))).toEqual([503, 'zustimmung_fehlt']);
    pause(false);
    expect((await namen('Ben')).sort()).toEqual(['Ida', 'Tom']);
    pause(true);
    expect([(await u.entfernen('Tom', f)).status, u.fs('Ben', 'Tom')]).toEqual([200, undefined]);
    expect((await u.ausschalten('Tom', '1111')).status).toBe(200);
  });

  test('FS18: Eigener Code, schon befreundet, volle Listen: eigene Kennung, der Code bleibt gültig', async () => {
    const jan = await u.code('Jan'), ben = await u.code('Ben');
    expect(kurz(await u.einloesen('Jan', jan))).toEqual([409, 'eigener_code']);
    expect(kurz(await u.einloesen('Tom', ben))).toEqual([409, 'schon_befreundet']);
    fuelle('Mia', 20);
    expect(kurz(await u.einloesen('Mia', jan))).toEqual([409, 'liste_voll']);
    fuelle('Ben', 20);
    expect(kurz(await u.einloesen('Eva', ben))).toEqual([409, 'liste_voll']);
    expect((await u.einloesen('Eva', jan)).status).toBe(200);
    u.db.prepare("DELETE FROM freundschaften WHERE id = 'f-voll-Ben-19'").run();
    expect((await u.einloesen('Eva', ben)).status).toBe(200);
    expect(await u.freunde('Ben')).toHaveLength(20);
  });
  test('FS18: Zwei Einlösungen gleichzeitig bei 19: nie mehr als 20', async () => {
    const [jan, eva] = [await u.code('Jan'), await u.code('Eva')];
    fuelle('Mia', 19);
    const andere = dazwischenBatch(/INSERT INTO freundschaften/, () => u.einloesen('Mia', eva));
    expect(kurz(await u.einloesen('Mia', jan))).toEqual([409, 'liste_voll']);
    expect(andere.ergebnis.status).toBe(200);
    expect(await u.freunde('Mia')).toHaveLength(20);
  });

  test('FS19: 10 falsche Codes je Kind, dann 15 Minuten Pause auch für einen richtigen', async () => {
    const jan = await u.code('Jan');
    for (let i = 0; i < 9; i++) expect((await u.einloesen('Mia', 'AAAABBBB')).status).toBe(404);
    expect((await u.einloesen('Mia', await u.code('Eva'))).status).toBe(200);
    expect((await u.einloesen('Mia', 'AAAABBBB')).status).toBe(404);
    const zu = await u.einloesen('Mia', jan);
    expect([zu.status, zu.body.retryAfter]).toEqual([429, 900]);
    for (let i = 0; i < 45; i++) await u.einloesen('Mia', 'AAAABBBB'); // Wer gesperrt ist, sperrt nicht noch den ganzen Anschluss.
    expect((await u.einloesen('Eva', 'AAAABBBB')).status).toBe(404);
    u.ms += 899000; expect((await u.einloesen('Mia', jan)).status).toBe(429);
    u.ms += 1000; expect((await u.einloesen('Mia', jan)).status).toBe(200);
  });
  test('FS19: 40 falsche je Internet-Adresse, IPv6 zählt je Netz, richtige zählen nicht', async () => {
    const jan = await u.code('Jan'), ip = i => `2001:db8:1:2::${i + 1}`;
    const kinder = ['Tom', 'Mia', 'Eva', 'Ben', 'Ida'];
    for (let i = 0; i < 40; i++) expect([i, (await u.einloesen(kinder[Math.floor(i / 9)], 'AAAABBBB', { ip: ip(i) })).status]).toEqual([i, 404]);
    expect((await u.einloesen('Ida', jan, { ip: ip(99) })).status).toBe(429);
    expect((await u.einloesen('Ida', jan, { ip: '2001:db8:1:3::1' })).status).toBe(200);
    for (let i = 0; i < 45; i++) expect(kurz(await u.einloesen('Ida', await u.code('Ben'), { ip: '198.51.100.7' }))).toEqual([409, 'schon_befreundet']);
    expect(u.zeilen("SELECT * FROM fehlversuche WHERE schluessel LIKE '%198.51.100.7%'")).toEqual([]);
  });

  test('FS20: 40 falsche Eltern-Codes je Adresse', async () => {
    const ip = '198.51.100.8';
    for (let i = 0; i < 40; i++) expect((await anmelden('A'.repeat(16), { ip })).status).toBe(401);
    expect((await anmelden(u.eltern.Ben, { ip })).status).toBe(429);
    expect((await anmelden(u.eltern.Ben)).status).toBe(200);
    u.ms += 900000; expect((await anmelden(u.eltern.Ben, { ip })).status).toBe(200);
  });
  test('FS20: 40 neue Kinder je Adresse in vollen 24 Stunden, auch wenn der Server zwischendurch aufräumt', async () => {
    const ip = '198.51.100.9', stuendlich = () => u.worker.scheduled({ cron: '17 * * * *' }, u.env, {});
    const kennung = uuid();
    await u.anlegen('K0', { ip, kennung }); await u.anlegen('K0', { ip, kennung }); // jeder Versuch zählt
    for (let i = 2; i < 40; i++) expect((await u.anlegen('K', { ip })).status).toBe(200);
    for (const min of [60, 120, 23 * 60 + 59]) {
      const start = u.ms; u.ms += min * 60000; await stuendlich();
      const r = await u.anlegen('Zuviel', { ip });
      expect([min, r.status, r.body.retryAfter]).toEqual([min, 429, 86400 - min * 60]);
      u.ms = start;
    }
    // Andere Zähler verschwinden weiter nach höchstens einer Stunde.
    await anmelden('A'.repeat(16)); await u.ruf('POST', '/api/players/auth', { body: { groupCode: 'EINS-0001', nickname: 'Tom', pinHash: h('0') } });
    u.ms += 3600000; await stuendlich();
    expect(u.zeilen('SELECT schluessel FROM fehlversuche').map(z => JSON.parse(z.schluessel)[0])).toEqual(expect.not.arrayContaining(['ip', 'ziel', 'paar', 'codes', 'eltern-codes']));
    u.ms += 23 * 3600000; expect((await u.anlegen('Wieder', { ip })).status).toBe(200);
    u.ms += TAG; await stuendlich(); expect(u.anzahl('fehlversuche')).toBe(0);
  });

  test('FS21: „neu“ nur für das Kind, dessen Code benutzt wurde, bis es gemeldet ist', async () => {
    const neu = async wer => (await u.freunde(wer)).filter(f => f.neu).map(f => f.nickname).sort();
    expect([await neu('Ben'), await neu('Ben'), await neu('Tom')]).toEqual([['Ida', 'Tom'], ['Ida', 'Tom'], []]);
    const gesehen = (wer, ids) => u.ruf('POST', '/api/freunde/gesehen', { wer, body: { ids } });
    expect((await gesehen('Tom', [u.fs('Ben', 'Tom')])).status).toBe(200);
    expect(await neu('Ben')).toEqual(['Ida', 'Tom']);
    await gesehen('Ben', [u.fs('Ben', 'Tom')]);
    u.token.B2 = (await anmelden(u.eltern.Ben)).body.token;
    expect([await neu('Ben'), await neu('B2')]).toEqual([['Ida'], ['Ida']]);
    for (const ids of [undefined, [], 'x', [1], Array(51).fill('x')]) expect((await gesehen('Ben', ids)).status).toBe(400);
  });

  test('FS22: Der Server sagt, bis wann der eigene Code gilt, und nennt ihn nie', async () => {
    const liste = () => u.ruf('GET', '/api/freunde', { wer: 'Jan' });
    expect((await liste()).body.codeGiltBis).toBeNull();
    const { code, gueltigBis } = (await u.ruf('POST', '/api/freunde/code', { wer: 'Jan' })).body;
    const r = await liste();
    expect(r.body.codeGiltBis).toBe(gueltigBis); expect(r.text).not.toContain(code);
    u.ms += TAG; expect((await liste()).body.codeGiltBis).toBeNull();
    await u.einloesen('Mia', await u.code('Jan'));
    expect((await liste()).body.codeGiltBis).toBeNull();
  });
});

describe('Duelle', () => {
  const FAELLE = [['beide ohne Gruppe', 'Ben', 'Ida'], ['eines in einer Gruppe', 'Ben', 'Tom'], ['verschiedene Gruppen', 'Eva', 'Tom'], ['dieselbe Gruppe', 'Tom', 'Mia']];
  test.each(FAELLE)('FS23: Ablauf wie in der Gruppe: %s', async (_, a, b) => {
    if (!u.fs(a, b)) await u.befreunde(a, b);
    const f = u.fs(a, b), id = uuid(), ok = status => ({ status: 200, body: { id, status } });
    const gleich = r => ({ status: r.status, body: r.body });
    // KS1, KS2, KS4: Wiederholung, verschränkt, fremde Kennung
    const andere = dazwischen(u.env, /INSERT INTO direct_challenges/, () => u.fordere(a, { freundschaft: f }, { id }));
    expect(gleich(await u.fordere(a, { freundschaft: f }, { id }))).toEqual(ok('pending'));
    expect(gleich(andere.ergebnis)).toEqual(ok('pending'));
    expect(u.anzahl('direct_challenges')).toBe(1);
    expect((await u.fordere(a, { freundschaft: f }, { id, score: 170 })).status).toBe(400);
    expect((await u.fordere(b, { freundschaft: f }, { id })).status).toBe(400);
    // „stand“ nennt Namen und Freundschaft
    const [ein] = (await u.stand(b)).eingehend, [aus] = (await u.stand(a)).ausgehend;
    expect(ein).toMatchObject({ id, challenger_nickname: a, freundschaft: f }); expect(aus).toMatchObject({ id, challenged_nickname: b, freundschaft: f });
    // Drei offene, das vierte nicht (KS3)
    for (let i = 0; i < 2; i++) expect((await u.fordere(a, { freundschaft: f })).status).toBe(200);
    expect((await u.fordere(a, { freundschaft: f })).status).toBe(409);
    // Spielen, wiederholen, ablehnen (KS8 bis KS13)
    const r = await u.spiele(b, id, 13, 200);
    expect(r.body).toMatchObject({ result: 'won', theirNickname: a, theirCorrect: 12 });
    expect((await u.spiele(b, id, 13, 200)).body).toEqual(r.body);
    expect(kurz(await u.spiele(b, id, 14, 210))).toEqual([404, 'duell_beendet']);
    expect(gleich(await u.fordere(a, { freundschaft: f }, { id }))).toEqual(ok('completed'));
    const offen = (await u.stand(b)).eingehend[0].id;
    expect((await u.lehneAb(b, offen)).status).toBe(200);
    const [sa, sb] = [await u.stand(a), await u.stand(b)];
    expect(sa.ergebnisse.find(d => d.id === id)).toMatchObject({ challenged_nickname: b, result: 'lost', freundschaft: f, neu: true });
    expect(sa.ergebnisse.find(d => d.id === offen)).toMatchObject({ status: 'declined', freundschaft: f });
    expect(sb.gespielt).toMatchObject([{ id, challenger_nickname: a, result: 'won', freundschaft: f }]);
    await u.ruf('POST', '/api/challenges/gesehen', { wer: a, body: { ids: [id] } });
    expect((await u.stand(a)).ergebnisse.find(d => d.id === id).neu).toBe(false);
  });

  test('FS23: Zwei Freunde mit gleichem Namen werden nicht verwechselt', async () => {
    await u.anlegen('F1', { nickname: 'Fuchs' }); await u.anlegen('F2', { nickname: 'Fuchs' });
    const [f1, f2] = [await u.befreunde('Ben', 'F1'), await u.befreunde('Ben', 'F2')];
    expect((await u.fordere('Ben', { freundschaft: f2, challengedNickname: 'Fuchs' })).status).toBe(200);
    expect([(await u.stand('F1')).eingehend.length, (await u.stand('F2')).eingehend.length]).toEqual([0, 1]);
    expect((await u.stand('Ben')).ausgehend.map(d => d.freundschaft)).toEqual([f2]);
    expect(f1).not.toBe(f2);
    const { id } = (await u.stand('F2')).eingehend[0];
    expect((await u.fordere('Ben', { freundschaft: f1 }, { id })).status).toBe(400); // dieselbe Kennung, anderer Fuchs
  });

  test('An Freunde geht kein freier Text, nur Zahlen, Datum und bekannte Angaben zu den Aufgaben', async () => {
    const f = u.fs('Ben', 'Ida');
    for (const mehr of [{ seedDate: 'Ruf mich an' }, { seedDate: '2027-02-31' }, { seed: 'Ruf mich an' }, { seed: 1.5 }]) {
      expect((await u.fordere('Ben', { freundschaft: f }, mehr)).status).toBe(400);
    }
    expect(u.anzahl('direct_challenges')).toBe(0);
    // Die Angaben kommen aus der App selbst und müssen vollständig ankommen, sonst rechnen beide verschiedene Aufgaben.
    const einmaleins = { reihen: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], rechenart: 'both' }, reiheMax = { ...defaultSettings().reiheMax, 3: 12, 17: 10 };
    for (const [blitz, einstellungen] of [[{ alleReihen: true, reihen: [], rechenart: 'mult' }, { grosses1x1: false }],
      [{ alleReihen: false, reihen: [3, 17], rechenart: 'div' }, { grosses1x1: true, reiheMax }]]) {
      u.db.exec('DELETE FROM direct_challenges');
      const echt = blitzRundenCfg(blitz, { ...defaultSettings(), ...einstellungen }, einmaleins);
      expect((await u.fordere('Ben', { freundschaft: f }, { reihenConfig: { ...echt, text: 'Treffen um 5', reiheMax: echt.reiheMax && { ...echt.reiheMax, 4: 'Treffen', x: 'Treffen' } } })).status).toBe(200);
      const an = (await u.stand('Ida')).eingehend[0].reihen_config, cfg = typeof an === 'string' ? JSON.parse(an) : an;
      expect(JSON.stringify(cfg)).not.toMatch(/Treffen/);
      expect(duellRundenCfg(cfg, defaultSettings())).toEqual(duellRundenCfg(echt, defaultSettings()));
    }
  });
  test('Auch ein einzelnes Wort oder eine beliebige Zahl kommt nicht beim Freund an', async () => {
    const f = u.fs('Ben', 'Ida'), wort = 'DU-BIST-DOOF';
    expect((await u.fordere('Ben', { freundschaft: f }, { reihenConfig: { alleReihen: true, rechenart: wort, bereich: wort, grosses1x1: true,
      reiheMax: { 3: 12, 4: 4915, 99: 20 } } })).status).toBe(200);
    const an = (await u.stand('Ida')).eingehend[0].reihen_config;
    expect(typeof an === 'string' ? JSON.parse(an) : an).toEqual({ alleReihen: true, rechenart: 'mult', grosses1x1: true, reiheMax: { 3: 12 } });
  });
  test('FC24b: Die Freundesliste sagt, ob das Kind in einer Gruppe ist, ohne Code und Namen', async () => {
    const liste = wer => u.ruf('GET', '/api/freunde', { wer });
    expect((await liste('Ben')).body.inGruppe).toBe(false);
    expect((await liste('Tom')).body.inGruppe).toBe(true);
    const umzug = await u.ruf('POST', '/api/players/join', { wer: 'Ben',
      body: { groupCode: 'ZWEI-0002', nickname: 'Benno', pinHash: h('2222'), zustimmung: 'eltern-1', umzug: true } });
    expect(umzug.status).toBe(200);
    const r = await liste('Ben'); // das zweite Gerät, noch mit der alten Anmeldung
    expect([r.status, r.body.inGruppe]).toEqual([200, true]);
    expect(r.text).not.toMatch(/ZWEI|Benno|Gruppe g2/);
  });
  test('FS24: Drei offene Duelle zählen über Gruppe und Freundschaft zusammen', async () => {
    await u.befreunde('Tom', 'Mia');
    await gruppenduell('Tom', 'Mia'); await gruppenduell('Tom', 'Mia'); await duell('Tom', 'Mia');
    expect((await u.fordere('Tom', { challengedNickname: 'Mia' })).status).toBe(409);
    expect((await u.fordere('Tom', { freundschaft: u.fs('Tom', 'Mia') })).status).toBe(409);
    expect((await u.stand('Mia')).eingehend.map(d => !!d.freundschaft).sort()).toEqual([false, false, true]);
  });

  const alleStaende = async (von, an, tu) => { const [a, b, c] = [await tu(von, an), await tu(von, an), await tu(von, an)]; await u.spiele(an, a); await u.lehneAb(an, b); return [a, b, c]; };
  test('FS25: Entfernen löscht Freundschaft und ihre Duelle, die aus der Gruppe bleiben Zeile für Zeile', async () => {
    await u.befreunde('Tom', 'Mia');
    for (const wer of ['Mia', 'Tom']) {
      await alleStaende('Tom', 'Mia', duell); await alleStaende('Mia', 'Tom', gruppenduell);
      const gruppe = u.zeilen("SELECT * FROM direct_challenges WHERE group_id = 'g1' ORDER BY id"), ben = u.fs('Ben', 'Tom');
      const benDuell = await duell('Ben', 'Tom');
      expect((await u.entfernen(wer, u.fs('Tom', 'Mia'))).status).toBe(200);
      expect(u.zeilen("SELECT * FROM direct_challenges WHERE group_id = 'g1' ORDER BY id")).toEqual(gruppe);
      expect(u.zeilen('SELECT id FROM direct_challenges WHERE group_id = ?', TECHNIK).map(z => z.id)).toEqual([benDuell]);
      expect([await namen('Mia'), await namen('Tom'), u.fs('Ben', 'Tom')]).toEqual([[], ['Ben'], ben]);
      u.db.exec('DELETE FROM direct_challenges');
      await u.befreunde('Mia', 'Tom');
      expect((await u.stand('Tom')).ergebnisse).toEqual([]);
    }
  });
  test('FS26: Ein fremdes Kind entfernt nichts, ein zweites Mal ist kein Fehler', async () => {
    await duell('Ben', 'Ida'); await duell('Ida', 'Ben');
    const f = u.fs('Ben', 'Ida'), vorher = u.alles();
    const jan = await u.entfernen('Jan', f), nie = await u.entfernen('Jan', uuid());
    expect([jan.status, jan.text]).toEqual([nie.status, nie.text]);
    expect([u.alles().freundschaften, u.alles().direct_challenges]).toEqual([vorher.freundschaften, vorher.direct_challenges]);
    expect([(await u.entfernen('Ben', f)).status, (await u.entfernen('Ben', f)).status, (await u.entfernen('Ida', f)).status]).toEqual([200, 200, 200]);
    for (const id of [undefined, 5, ['x']]) expect((await u.entfernen('Ben', id)).status).toBe(400);
  });
  test('FS27: Antwort auf ein Duell, das mit der Freundschaft verschwunden ist', async () => {
    const d1 = await duell('Ben', 'Ida'), f = u.fs('Ben', 'Ida');
    dazwischen(u.env, /UPDATE direct_challenges/, () => u.entfernen('Ben', f));
    expect(kurz(await u.spiele('Ida', d1))).toEqual([404, 'duell_beendet']);
    expect(kurz(await u.spiele('Ida', d1))).toEqual([404, 'duell_beendet']);
    expect(u.anzahl('direct_challenges')).toBe(0);
  });
  test('FS27: Herausfordern, während der Freund entfernt wird, lässt keine Zeile übrig', async () => {
    const f = u.fs('Ben', 'Ida');
    dazwischen(u.env, /INSERT INTO direct_challenges/, () => u.entfernen('Ida', f));
    expect(kurz(await u.fordere('Ben', { freundschaft: f }))).toEqual([404, 'freundschaft_fehlt']);
    expect(u.anzahl('direct_challenges')).toBe(0);
  });
});

describe('Löschen und Fristen', () => {
  const zu = wer => Object.entries(u.alles({ zaehler: true })).flatMap(([t, z]) => z.filter(x => JSON.stringify(x).includes(u.id[wer])).map(() => t));

  test('FS28: „Freunde ausschalten“ löscht in einer Gruppe nur, was zu Freunden gehört', async () => {
    await u.befreunde('Tom', 'Mia'); await u.code('Tom');
    for (const [a, b] of [['Tom', 'Ben'], ['Ben', 'Tom'], ['Tom', 'Mia']]) await duell(a, b);
    await gruppenduell('Tom', 'Mia'); await u.ruf('POST', '/api/sessions', { wer: 'Tom', body: { gameMode: 'blitz', durationS: 60 } });
    await u.einloesen('Tom', 'AAAABBBB');
    const vorher = u.alles();
    expect(kurz(await u.ausschalten('Tom', '0000'))).toEqual([403, 'pin_falsch']); expect((await u.ausschalten('Tom')).status).toBe(400);
    for (const pfad of ['freunde/ausschalten', 'players/loeschen', 'players/zustimmung']) {
      expect([pfad, (await u.ruf('POST', '/api/' + pfad, { wer: 'Tom', body: null })).status]).toEqual([pfad, 400]);
    }
    expect(u.alles()).toEqual(vorher);
    const r = await u.ausschalten('Tom', '1111');
    expect(r.body).toEqual({ geloescht: true });
    const nachher = u.alles(), ohne = ({ freunde_zustimmung_at, freunde_fassung, ...z }) => z;
    expect(nachher.players.map(ohne)).toEqual(vorher.players.map(ohne));
    expect(kind('Tom')).toMatchObject({ freunde_zustimmung_at: null, freunde_fassung: null });
    expect(nachher.direct_challenges).toEqual(vorher.direct_challenges.filter(d => d.group_id === 'g1'));
    expect(nachher.freundes_codes).toEqual([]);
    expect(nachher.freundschaften).toEqual(vorher.freundschaften.filter(f => ![f.a_id, f.b_id].includes(u.id.Tom)));
    expect(nachher.session_events).toEqual(vorher.session_events);
    expect((await u.ausschalten('Tom', '1111')).body).toEqual({ geloescht: true });
    expect((await u.ruf('GET', '/api/players', { wer: 'Tom' })).status).toBe(200);
  });
  test('FS28: Ohne Gruppe ist danach keine Zeile mehr da, der zweite Versuch meldet „gelöscht“', async () => {
    await u.code('Ben'); await duell('Ben', 'Ida'); await duell('Tom', 'Ben'); await u.einloesen('Ben', 'AAAABBBB');
    expect(new Set(zu('Ben'))).toEqual(new Set(['direct_challenges', 'fehlversuche', 'freundes_codes', 'freundschaften', 'players']));
    expect((await u.ausschalten('Ben')).body).toEqual({ geloescht: true });
    expect(zu('Ben')).toEqual([]);
    expect(kurz(await u.ausschalten('Ben'))).toEqual([404, 'kind_geloescht']);
    expect([await namen('Tom'), await namen('Ida')]).toEqual([[], []]);
  });
  test.each([['Tom', '1111'], ['Ben', undefined]])('FS28: Scheitert ein Löschbefehl, ist nichts gelöscht (%s)', async (wer, pin) => {
    await u.code(wer); await duell('Ben', 'Tom');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const vorher = u.alles(), echt = u.env.DB;
    let anzahl = 0, k = 0;
    for (; ; k++) {
      u.env.DB = { prepare: echt.prepare, batch: l => { anzahl = l.length; return echt.batch(l.map((s, i) => (i === k ? { _sync() { throw new Error('gestellter Fehler'); } } : s))); } };
      const r = await u.ausschalten(wer, pin);
      if (k >= anzahl) { expect(r.status).toBe(200); break; }
      expect([k, r.status]).toEqual([k, 500]);
      expect(u.alles()).toEqual(vorher);
    }
    expect(k).toBeGreaterThan(2);
  });

  test('FS29: Gruppe oder Kind löschen geht auch mit Freunden außerhalb', async () => {
    await duell('Ben', 'Tom'); const ergebnis = await duell('Tom', 'Ben'); await u.spiele('Ben', ergebnis); await duell('Ben', 'Ida');
    const kopf = { 'X-Admin-Pin': h('9001') }, ben = kind('Ben'), idaDuell = u.zeilen('SELECT * FROM direct_challenges WHERE challenged_id = ?', u.id.Ida);
    await u.befreunde('Mia', 'Jan'); await duell('Jan', 'Mia');
    expect((await u.ruf('DELETE', `/api/admin/players/${u.id.Mia}?group=EINS-0001`, { kopf })).status).toBe(200);
    expect([zu('Mia'), await namen('Jan')]).toEqual([[], []]);
    expect((await u.ruf('DELETE', '/api/admin/group/EINS-0001', { kopf })).status).toBe(200);
    expect(zu('Tom')).toEqual([]);
    expect(await namen('Ben')).toEqual(['Ida']);
    expect(kind('Ben')).toEqual({ ...ben, zuletzt_at: kind('Ben').zuletzt_at });
    expect(u.zeilen('SELECT * FROM direct_challenges')).toEqual(idaDuell);
    expect(kurz(await u.ruf('GET', '/api/freunde', { wer: 'Tom' }))).toEqual([404, 'kind_geloescht']);
  });

  const seit = (wer, tag) => u.db.prepare('UPDATE players SET zuletzt_at = ? WHERE id = ?').run(Date.parse(tag + 'T12:00:00Z') / 1000, u.id[wer]);
  test('FS30: Nach 12 Monaten ohne Nutzung ist ein Kind ohne Gruppe weg, der vorige Server löscht keines', async () => {
    await duell('Ben', 'Ida'); await duell('Ida', 'Ben');
    u.ms = Date.parse('2028-03-10T02:43:00Z');
    seit('Ben', '2027-03-11'); seit('Ida', '2027-03-09'); seit('Jan', '2027-03-09');
    u.db.prepare('UPDATE players SET anmeldung_ab = 0 WHERE id = ?').run(u.id.Jan);
    u.token.Jan = (await anmelden(u.eltern.Jan)).body.token;
    seit('Jan', '2027-03-09');
    expect((await u.stand('Jan')).eingehend).toEqual([]); // Jan spielt nur
    await u.lauf(ladeWorker(STAND_2_21_SCHRITT_1));
    expect(u.anzahl('players')).toBe(6);
    await u.lauf();
    expect(['Ben', 'Ida', 'Jan', 'Tom'].map(w => !!kind(w))).toEqual([true, false, true, true]);
    expect([zu('Ida'), u.anzahl('direct_challenges')]).toEqual([[], 0]);
  });

  test('FS31: Codes, Duelle, Anmeldung und höchstens ein Schreibvorgang am Tag', async () => {
    await u.code('Ben'); await duell('Tom', 'Ben');
    u.ms += TAG; await u.lauf();
    expect([u.anzahl('freundes_codes'), u.anzahl('direct_challenges')]).toEqual([0, 1]);
    const echt = u.env.DB.prepare; let geschrieben = 0;
    u.env.DB.prepare = sql => { if (/SET zuletzt_at/.test(sql)) geschrieben++; return echt(sql); };
    for (let i = 0; i < 50; i++) { u.ms += 60000; await u.stand('Ben'); }
    expect(geschrieben).toBe(1);
    expect(kind('Tom').zuletzt_at).toBeNull();
    u.env.DB.prepare = echt;
    const alt = u.token.Ben, start = u.ms;
    const ab = async (tage) => { u.ms = START + tage * TAG; return (await u.ruf('GET', '/api/freunde', { wer: alt })); };
    const nach91 = await ab(91);
    expect([nach91.status, !!nach91.neu]).toEqual([200, true]);
    expect((await ab(364)).status).toBe(200);
    expect(kurz(await ab(366))).toEqual([401, 'anmeldung_abgelaufen']);
    u.env.PHASE_B_AB = ''; expect((await ab(366)).status).toBe(401); // gilt auch vor Phase B
    u.ms = start + 366 * TAG; await u.lauf();
    expect(u.anzahl('direct_challenges')).toBe(0);
  });

  test('FS38: Nie gemeldete Kinder sind nach 30 Tagen weg, gemeldete erst nach 12 Monaten', async () => {
    await u.anlegen('Nie'); await u.anlegen('Einmal'); await u.freunde('Einmal');
    const nach = async tage => { u.ms = START + tage * TAG; await u.lauf(); return ['Nie', 'Einmal'].map(w => !!kind(w)); };
    expect([await nach(29), await nach(30), await nach(31), await nach(335), await nach(366)]).toEqual([[true, true], [false, true], [false, true], [false, true], [false, false]]);
    expect(!!kind('Tom')).toBe(true);
  });

  test('FC23a: Ein Kind ohne Gruppe ohne Zustimmung löscht der Lauf nach derselben Frist wie in Gruppen', async () => {
    u.db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(u.id.Jan);
    expect(kurz(await u.ruf('GET', '/api/freunde', { wer: 'Jan' }))).toEqual([503, 'zustimmung_fehlt']);
    const lauf = async tag => { u.ms = Date.parse(tag + 'T12:00:00Z'); for (const w of ['Ben', 'Ida', 'Jan']) seit(w, tag); await u.lauf(); return !!kind('Jan'); };
    expect([await lauf('2028-01-31'), await lauf('2028-02-01'), !!kind('Ben')]).toEqual([true, false, true]);
  });
});

describe('Beitritt zu einer Gruppe', () => {
  const tritt = (wer, o = {}) => u.ruf('POST', '/api/players/join', { wer, body: { groupCode: 'EINS-0001', nickname: 'Benno', pinHash: h('2222'), zustimmung: 'eltern-1', umzug: true, ...o } });
  const SCHON = [409, 'schon_beigetreten'];
  test('FS32: Antwort verloren: Ein Umzug legt nie ein zweites Kind an', async () => {
    await tritt('Ben'); u.ms += 1000;
    const vorher = u.alles();
    for (const o of [{ pinHash: h('0000') }, { nickname: 'Benno2' }, { nickname: 'Mia' }, { groupCode: 'ZWEI-0002' }]) expect(kurz(await tritt('Ben', o))).toEqual(SCHON);
    expect(kurz(await tritt(undefined))[0]).toBe(401);
    expect(u.alles()).toEqual(vorher);
    // Auch wenn die Gruppe inzwischen niemanden mehr aufnimmt
    u.db.exec("UPDATE groups SET beitritt_zu = 1 WHERE id = 'g1'");
    const r = await tritt('Ben');
    expect([r.status, r.body.id]).toEqual([200, u.id.Ben]);
    expect((await u.ruf('GET', '/api/players', { wer: r.body.token })).status).toBe(200);
  });
  test('FS32: Ohne Umzug entsteht wie bisher ein neues Kind, auch mit der Anmeldung eines anderen', async () => {
    const r = await tritt('Tom', { umzug: undefined, nickname: 'Schwester' });
    expect(r.status).toBe(200);
    expect(r.body.id).not.toBe(u.id.Tom);
  });
  test('FS32: Zweimal gleichzeitig: ein Umzug, beide Antworten passen', async () => {
    const andere = dazwischen(u.env, /UPDATE OR IGNORE players/, () => tritt('Ben'));
    const r = await tritt('Ben');
    expect([r.status, r.body.id, andere.ergebnis.status]).toEqual([200, u.id.Ben, 200]);
  });
  test('FS32: Ausschalten während des Umzugs und umgekehrt', async () => {
    dazwischen(u.env, /UPDATE OR IGNORE players/, () => u.ausschalten('Ben'));
    expect(kurz(await tritt('Ben'))).toEqual([404, 'kind_geloescht']);
    dazwischenBatch(/DELETE FROM players/, () => tritt('Jan', { nickname: 'Janus' }));
    expect((await u.ausschalten('Jan')).status).toBe(409);
    expect(kind('Jan')).toMatchObject({ group_id: 'g1', nickname: 'Janus' });
  });
  test('FS32: Nach dem Umzug gibt es keinen Eltern-Code mehr, und „Neue PIN“ beendet jede alte Anmeldung', async () => {
    await u.ruf('POST', '/api/freunde/eltern-code', { wer: 'Ben' }); u.ms += 1000;
    dazwischen(u.env, /SET eltern_code_wert = /, () => tritt('Ben'));
    expect((await u.ruf('POST', '/api/freunde/eltern-code', { wer: 'Ben' })).status).toBe(409);
    expect(kind('Ben')).toMatchObject({ group_id: 'g1', eltern_code_wert: null, anmeldung_ausser: null }); u.ms += 1000;
    await u.ruf('POST', `/api/admin/players/${u.id.Ben}/pin?group=EINS-0001`, { body: { pinHash: h('5555') }, kopf: { 'X-Admin-Pin': h('9001') } }); u.ms += 1000;
    expect(kurz(await u.ruf('GET', '/api/freunde', { wer: 'Ben' }))).toEqual([401, 'anmeldung_abgelaufen']);
  });
  test('FS32: Freunde und Duelle bleiben, der Eltern-Code gilt nicht mehr', async () => {
    const ein = await duell('Tom', 'Ben'), aus = await duell('Ben', 'Ida'), freunde = u.alles().freundschaften, duelle = u.alles().direct_challenges;
    for (const zustimmung of [undefined, 'freunde-1']) for (const phase of ['', u.phasen]) {
      u.env.PHASE_B_AB = phase; const vorher = u.alles();
      expect((await tritt('Ben', { zustimmung })).status).toBe(403);
      expect(u.alles()).toEqual(vorher);
    }
    const ohne = u.alles();
    expect((await tritt('Ben', { nickname: 'Mia' })).status).toBe(409); expect((await tritt('Ben', { nickname: '<b>' })).status).toBe(400);
    expect((await tritt('Ben', { groupCode: 'FALSCH' })).status).toBe(404);
    expect({ ...u.alles() }).toEqual(ohne);
    const n = u.anzahl('players'), technisch = kind('Ben').nickname, r = await tritt('Ben');
    expect([r.status, r.body.id, r.body.nickname, r.body.groupCode]).toEqual([200, u.id.Ben, 'Benno', 'EINS-0001']);
    expect(u.anzahl('players')).toBe(n);
    expect(kind('Ben')).toMatchObject({ group_id: 'g1', nickname: 'Benno', anzeigename: null, eltern_code_wert: null, zustimmung_fassung: 'eltern-1', freunde_fassung: 'freunde-1' });
    expect([u.alles().freundschaften, u.alles().direct_challenges]).toEqual([freunde, duelle]);
    expect((await u.freunde('Ida')).map(f => f.nickname)).toEqual(['Benno']);
    expect((await u.stand('Ida')).eingehend).toMatchObject([{ id: aus, challenger_nickname: 'Benno' }]);
    expect((await anmelden(u.eltern.Ben)).status).toBe(401);
    // Kam die Antwort nicht an, gelingt derselbe Aufruf noch einmal.
    const nochmal = await tritt('Ben');
    expect([nochmal.status, nochmal.body.id]).toEqual([200, u.id.Ben]);
    expect([(await tritt('Ben', { pinHash: h('0000') })).status, u.anzahl('players')]).toEqual([409, n]);
    u.token.Ben = r.body.token;
    expect((await u.spiele('Ben', ein)).status).toBe(200);
    expect((await u.ruf('GET', '/api/players', { wer: 'Ben' })).body.players.map(p => p.nickname)).toEqual(['Mia', 'Tom']);
    const an = nickname => u.ruf('POST', '/api/players/auth', { body: { groupCode: 'EINS-0001', nickname, pinHash: h('2222') } });
    expect([(await an('Benno')).status, (await an(technisch)).status]).toEqual([200, 401]);
    expect((await u.ruf('POST', '/api/players/loeschen', { wer: 'Ben', body: { pinHash: h('2222') } })).status).toBe(200);
    expect(await namen('Ida')).toEqual([]);
  });
  test('FS32: Mit umgestellten PIN-Werten, und ein abgemeldetes Gerät legt kein zweites Kind an', async () => {
    const um = await u.ruf('POST', '/api/admin/pin-umstellung', { body: { masterPinHash: h('master') } });
    expect(um.body).toEqual({ umgestellt: 5, fehlen: 0 }); // zwei Gruppen, drei Kinder in Gruppen
    expect((await u.ruf('POST', '/api/admin/pin-altwerte-leeren', { body: { masterPinHash: h('master') } })).body).toEqual({ geleert: true });
    await u.anlegen('Neu');
    expect((await u.ruf('POST', '/api/admin/pin-altwerte-leeren', { body: { masterPinHash: h('master') } })).body).toEqual({ geleert: true });
    expect((await tritt('Neu', { nickname: 'Neu' })).status).toBe(200);
    expect(kind('Neu')).toMatchObject({ pin_hash: '' }); expect(kind('Neu').pin_wert).toMatch(/:/);
    const alt = u.token.Ben;
    u.token.B2 = (await anmelden(u.eltern.Ben)).body.token; u.ms += 1000;
    await u.ruf('POST', '/api/freunde/eltern-code', { wer: 'B2' });
    const n = u.anzahl('players');
    expect(kurz(await tritt(alt))).toEqual([401, 'anmeldung_abgelaufen']);
    expect(u.anzahl('players')).toBe(n);
  });
  test('FS32: Scheitert der Befehl, bleibt Ben unverändert ohne Gruppe', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const echt = u.env.DB.prepare, vorher = u.alles();
    u.env.DB.prepare = sql => { if (/UPDATE.*players SET group_id/s.test(sql)) throw new Error('gestellter Fehler'); return echt(sql); };
    expect((await tritt('Ben')).status).toBe(500);
    u.env.DB.prepare = echt;
    expect(u.alles()).toEqual(vorher);
    expect((await tritt('Ben')).status).toBe(200);
  });
});

describe('Datenbank und Rückweg', () => {
  const migration = () => fs.readFileSync(path.join(CLOUDFLARE, 'migrations', '2026-12-30-freunde.sql'), 'utf8');
  test('FS33: Die Migration ändert keine vorhandene Zeile und ergibt das Schema, ein zweiter Lauf ändert nichts', async () => {
    const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON');
    db.exec(fs.readFileSync(path.join(STAND_2_21_SCHRITT_1, 'schema.sql'), 'utf8'));
    const alt = {};
    for (const [t, zeilen] of Object.entries(u.alles())) {
      const spalten = db.prepare(`PRAGMA table_info(${t})`).all().map(s => s.name);
      if (spalten.length) alt[t] = [spalten, zeilen.filter(z => ![z.id, z.group_id].includes(TECHNIK))];
    }
    for (const t of ['groups', 'players', 'einstellungen']) for (const z of alt[t][1]) db.prepare(`INSERT INTO ${t} (${alt[t][0]}) VALUES (${alt[t][0].map(() => '?')})`).run(...alt[t][0].map(s => z[s]));
    const lies = (d, t, s) => d.prepare(`SELECT ${s} FROM ${t} ${t === 'groups' ? `WHERE id != '${TECHNIK}'` : ''} ORDER BY 1`).all().map(z => ({ ...z }));
    const vorher = ['groups', 'players', 'einstellungen'].map(t => lies(db, t, alt[t][0].join()));
    db.exec(migration());
    const nachher = () => ['groups', 'players', 'einstellungen'].map(t => lies(db, t, alt[t][0].join()));
    expect(nachher()).toEqual(vorher);
    expect(() => db.exec(migration())).toThrow(/duplicate column/);
    expect(nachher()).toEqual(vorher);
    const technik = { ...db.prepare('SELECT * FROM groups WHERE id = ?').get(TECHNIK) };
    expect(technik).toMatchObject({ beitritt_zu: 1, admin_pin_hash: '', pin_wert: null });
    expect(technik.code).toMatch(/^[0-9A-F]{32}$/);
    // Dasselbe Ergebnis wie eine frische Datenbank
    const form = d => d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY 1").all().map(({ name }) => [name,
      d.prepare(`PRAGMA table_info(${name})`).all().map(({ name: s, type, notnull, dflt_value, pk }) => [s, type, notnull, dflt_value, pk]),
      d.prepare(`PRAGMA foreign_key_list(${name})`).all().map(f => [f.from, f.table, f.on_delete]).sort(),
      d.prepare(`PRAGMA index_list(${name})`).all().map(i => [i.unique, i.partial, d.prepare(`PRAGMA index_info(${i.name})`).all().map(s => s.name).join()]).sort()]);
    expect(form(db)).toEqual(form(u.db));
    expect(u.zeilen('SELECT code FROM groups WHERE id = ?', TECHNIK)[0].code).not.toBe(technik.code);
  });

  test('FS34: Neuer Server, voriger, wieder neuer: nichts verloren, dazwischen sieht kein Kind ohne Gruppe ein anderes', async () => {
    await duell('Ben', 'Ida'); await duell('Ben', 'Tom'); await gruppenduell('Tom', 'Mia');
    const vorher = u.alles(), alt = ladeWorker(STAND_2_21_SCHRITT_1);
    for (const p of ['/api/players', '/api/challenges/stand', '/api/challenges/pending', '/api/leaderboard/EINS-0001']) {
      for (const wer of ['Ben', 'Ida', 'Jan']) expect(kurz(await u.ruf('GET', p, { wer, mit: alt }))).toEqual([503, undefined]);
      expect((await u.ruf('GET', p, { wer: 'Tom', mit: alt })).status).toBe(200);
    }
    const master = (await u.ruf('POST', '/api/super/anmelden', { body: { masterPinHash: h('master') }, mit: alt })).body.anmeldung;
    expect((await u.ruf('GET', '/api/super/gruppen', { kopf: { 'X-Verwaltung': master }, mit: alt })).body.gruppen).toHaveLength(2);
    expect(u.alles()).toEqual(vorher);
    // Auch dort lässt sich ein Kind mit Freunden löschen.
    expect((await u.ruf('POST', '/api/players/loeschen', { wer: 'Mia', body: { pinHash: h('1111') }, mit: alt })).status).toBe(200);
    expect((await u.ruf('POST', '/api/players/loeschen', { wer: 'Tom', body: { pinHash: h('1111') }, mit: alt })).status).toBe(200);
    expect([await namen('Ben'), await namen('Ida'), (await u.stand('Ida')).eingehend.length]).toEqual([['Ida'], ['Ben'], 1]);
  });

  test('FS35: Ältere Apps: Das Duell eines Freundes steht mit Spitznamen da und lässt sich beantworten', async () => {
    const id = await duell('Ben', 'Tom'), g = await gruppenduell('Mia', 'Tom');
    const { challenges } = (await u.ruf('GET', '/api/challenges/pending', { wer: 'Tom' })).body;
    const [ben, mia] = [id, g].map(x => challenges.find(c => c.id === x));
    expect(ben.challenger_nickname).toBe('Ben');
    const { freundschaft, ...rest } = ben;
    expect(Object.keys(rest).sort()).toEqual(Object.keys(mia).sort());
    expect((await u.spiele('Tom', id)).body.theirNickname).toBe('Ben');
  });
});

describe('Schalter FREUNDE_AUS', () => {
  const wegeOhneGruppe = [['GET', '/api/freunde'], ['POST', '/api/freunde/code'], ['POST', '/api/freunde/einloesen'], ['POST', '/api/freunde/gesehen'], ['POST', '/api/freunde/zustimmung'],
    ['POST', '/api/freunde/eltern-code'], ['POST', '/api/players/join'], ['POST', '/api/challenges'], ['GET', '/api/challenges/stand'], ['GET', '/api/challenges/pending'], ['GET', '/api/challenges/outgoing'],
    ['POST', '/api/challenges/gesehen'], ['GET', '/api/players'], ['GET', '/api/leaderboard/EINS-0001'], ['POST', '/api/blitz-runden'], ['GET', '/api/gibt-es-nicht']];
  test('FS39: Kein Kind ohne Gruppe kommt durch, rund um Freunde auch kein anderes, nichts ändert sich', async () => {
    const id = await duell('Ben', 'Tom'), code = await u.code('Jan'), body = { code, ids: [id], fassung: 'freunde-1', freundschaft: u.fs('Ben', 'Tom'), seed: 1, seedDate: '2027-02-10', score: 1, correctCount: 1,
      groupCode: 'EINS-0001', nickname: 'Neu', pinHash: h('1'), zustimmung: 'eltern-1' };
    u.env.FREUNDE_AUS = '1';
    const vorher = u.alles({ zaehler: true }), aus = async (wer, m, p, b = body) => {
      const r = await u.ruf(m, p, { wer, body: m === 'GET' ? undefined : b });
      expect([wer, m, p, ...kurz(r)]).toEqual([wer, m, p, 503, undefined]);
    };
    for (const [m, p] of [...wegeOhneGruppe, ['POST', `/api/challenges/${id}/respond`], ['POST', `/api/challenges/${id}/ablehnen`]]) await aus('Ben', m, p);
    for (const [m, p] of [...wegeOhneGruppe.filter(([, p]) => /freunde|challenges$/.test(p)), ['POST', `/api/challenges/${id}/respond`], ['POST', `/api/challenges/${id}/ablehnen`]]) await aus('Tom', m, p);
    await aus(undefined, 'POST', '/api/freunde/kind', { nickname: 'Neu', kennung: uuid(), zustimmung: 'freunde-1' });
    await aus(undefined, 'POST', '/api/freunde/anmelden', { elternCode: u.eltern.Ben });
    expect(u.alles({ zaehler: true })).toEqual(vorher);
  });
  test('FS39: Gruppen laufen weiter, nur ohne Duelle von Freunden. Löschen geht', async () => {
    await u.befreunde('Tom', 'Mia');
    const g = await gruppenduell('Tom', 'Mia'), offen = await duell('Tom', 'Mia'), gespielt = await duell('Tom', 'Mia'); await u.spiele('Mia', gespielt);
    const ben = await duell('Tom', 'Ben'); await u.spiele('Ben', ben);
    const an = { mia: await u.stand('Mia'), tom: await u.stand('Tom') };
    u.env.FREUNDE_AUS = 'ja';
    const nurGruppe = s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.filter(d => !d.freundschaft)]));
    expect([await u.stand('Mia'), await u.stand('Tom')]).toEqual([nurGruppe(an.mia), nurGruppe(an.tom)]);
    expect((await u.ruf('GET', '/api/challenges/pending', { wer: 'Mia' })).body.challenges.map(d => d.id)).toEqual([g]);
    await u.ruf('POST', '/api/challenges/gesehen', { wer: 'Tom', body: { ids: [ben] } });
    expect(u.zeilen('SELECT gesehen_at FROM direct_challenges WHERE id = ?', ben)[0].gesehen_at).toBeNull();
    expect((await u.spiele('Mia', g)).status).toBe(200);
    expect((await u.fordere('Mia', { challengedNickname: 'Tom' })).status).toBe(200);
    expect((await u.ruf('POST', '/api/blitz-runden', { wer: 'Tom', body: { bereich: 'plus', datum: '2027-02-10', score: 1, correctCount: 1 } })).status).toBe(200);
    expect((await u.ruf('GET', '/api/leaderboard/EINS-0001?zeitraum=woche&bereich=plus&date=2027-02-10', { wer: 'Mia' })).body.entries).toHaveLength(1);
    expect((await u.entfernen('Mia', u.fs('Tom', 'Mia'))).status).toBe(200);
    expect(u.zeilen('SELECT id FROM direct_challenges WHERE id = ?', offen)).toEqual([]);
    expect((await u.entfernen('Ida', u.fs('Ben', 'Ida'))).status).toBe(200);
    expect([(await u.ausschalten('Tom', '1111')).status, (await u.ausschalten('Ben')).status]).toEqual([200, 200]);
    expect([!!kind('Ben'), u.anzahl('freundschaften')]).toEqual([false, 0]);
    u.ms += 400 * TAG; await u.lauf();
    expect([!!kind('Ida'), !!kind('Jan'), !!kind('Tom')]).toEqual([false, false, true]);
  });
  test('FS40: An und wieder aus verliert nichts', async () => {
    const eins = await u.code('Jan'); u.ms += 22 * 3600000;
    const zwei = await u.code('Eva'); await duell('Ben', 'Tom');
    u.db.prepare('UPDATE freundes_codes SET gueltig_bis = gueltig_bis + 86400 WHERE player_id = ?').run(u.id.Eva); // gilt noch eine Stunde über die Pause hinaus
    const vorher = u.alles();
    u.env.FREUNDE_AUS = '1'; await u.freunde('Tom'); u.ms += 23 * 3600000; u.env.FREUNDE_AUS = '';
    expect(u.alles()).toEqual(vorher);
    expect((await u.einloesen('Mia', zwei)).status).toBe(200);
    expect(kurz(await u.einloesen('Mia', eins))).toEqual(FALSCH);
    expect((await u.stand('Tom')).eingehend).toHaveLength(1);
  });
});

// Wie dazwischen(), aber für Befehle in einer Transaktion: Bevor sie beginnt, läuft tu() ganz durch.
function dazwischenBatch(muster, tu) {
  const echt = u.env.DB, merke = { ergebnis: undefined }, passt = new WeakSet();
  u.env.DB = {
    prepare: sql => { const st = echt.prepare(sql); if (muster.test(sql)) passt.add(st); return st; },
    batch: async l => { if (u.env.DB !== echt && l.some(s => passt.has(s))) { u.env.DB = echt; merke.ergebnis = await tu(); } return echt.batch(l); },
  };
  return merke;
}
