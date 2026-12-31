// Klare Duelle, Server: eigene Kennung beim Anlegen, wiederholte Antworten, „gespielt“ in „stand“.
// Spec „Klare Duelle Design“, Abschnitt 4, Testfälle KS1 bis KS16. Der echte Server wird nicht berührt.
const { neueUmgebung, dazwischen, STAND_2_19 } = require('./helfer/worker-d1');

const TAG = 86400, JETZT = 1798329600; // 27.12.2026
const K = n => `0a1b2c3d-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ANLEGEN = /INSERT INTO direct_challenges/, SPEICHERN = /UPDATE direct_challenges/;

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

const fordere = (von, an, id, mehr = {}) => ruf(von, 'POST', '/api/challenges',
  { id, challengedNickname: an, seed: 7, seedDate: '2026-12-27', score: 180, correctCount: 12, reihenConfig: { alleReihen: true, rechenart: 'mult' }, ...mehr });
const spiele = (wer, id, richtig = 9, punkte = 130) => ruf(wer, 'POST', `/api/challenges/${id}/respond`, { score: punkte, correctCount: richtig });
const lehneAb = (wer, id) => ruf(wer, 'POST', `/api/challenges/${id}/ablehnen`);
const stand = async wer => (await ruf(wer, 'GET', '/api/challenges/stand')).body;
const zeile = id => ({ ...db.prepare('SELECT * FROM direct_challenges WHERE id = ?').get(id) });
const setze = (id, felder) => Object.entries(felder).forEach(([k, v]) => db.prepare(`UPDATE direct_challenges SET ${k} = ? WHERE id = ?`).run(v, id));
const anzahl = () => db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n;
const BEENDET = { status: 404, body: { error: 'Challenge not found or already completed', code: 'duell_beendet' } };
const ok = (id, status = 'pending') => ({ status: 200, body: { id, status } });

describe('Anlegen mit eigener Kennung', () => {
  test.each([['offen', null, 'pending'], ['gespielt', spiele, 'completed'], ['abgelehnt', lehneAb, 'declined']])(
    'KS1: Wiederholung, Duell ist %s', async (_, tu, status) => {
      expect(await fordere('Tom', 'Mia', K(1))).toEqual(ok(K(1)));
      uhr(JETZT + 60);
      if (tu) await tu('Mia', K(1));
      const vorher = zeile(K(1));
      uhr(JETZT + 3600);
      expect(await fordere('Tom', 'Mia', K(1))).toEqual(ok(K(1), status));
      expect(await fordere('Tom', 'Mia', K(1))).toEqual(ok(K(1), status));
      expect(anzahl()).toBe(1);
      expect(zeile(K(1))).toEqual(vorher);
      expect(vorher.created_at).toBe(JETZT);
    });

  test('KS2: zwei gleiche Anfragen verschränkt: beide Erfolg, eine Zeile', async () => {
    const andere = dazwischen(env, ANLEGEN, () => fordere('Tom', 'Mia', K(1)));
    expect(await fordere('Tom', 'Mia', K(1))).toEqual(ok(K(1)));
    expect(andere.ergebnis).toEqual(ok(K(1)));
    expect(anzahl()).toBe(1);
  });

  test('KS3: Die Wiederholung des dritten gelingt, eine neue Kennung bekommt 409', async () => {
    for (const n of [1, 2, 3]) await fordere('Tom', 'Mia', K(n));
    expect(await fordere('Tom', 'Mia', K(3))).toEqual(ok(K(3)));
    expect((await fordere('Tom', 'Mia', K(4))).status).toBe(409);
    expect((await fordere('Tom', 'Mia')).status).toBe(409);
    expect(anzahl()).toBe(3);
  });
  test('KS3: verschränkt bei zwei offenen: beide Erfolg, drei Zeilen', async () => {
    for (const n of [1, 2]) await fordere('Tom', 'Mia', K(n));
    const andere = dazwischen(env, ANLEGEN, () => fordere('Tom', 'Mia', K(3)));
    expect(await fordere('Tom', 'Mia', K(3))).toEqual(ok(K(3)));
    expect(andere.ergebnis).toEqual(ok(K(3)));
    expect(anzahl()).toBe(3);
  });

  test('KS4: Kennung schon vergeben: immer dasselbe 400, ohne Hinweis auf das vorhandene Duell', async () => {
    await fordere('Tom', 'Mia', K(1));
    await spiele('Mia', K(1));
    const vorher = zeile(K(1));
    const antworten = [
      await fordere('Tom', 'Ben', K(1)), await fordere('Tom', 'Mia', K(1), { seed: 8 }),
      await fordere('Tom', 'Mia', K(1), { score: 170 }), await fordere('Tom', 'Mia', K(1), { correctCount: 11 }),
      await fordere('Tom', 'Niemand', K(1)),
      await fordere('Ben', 'Mia', K(1)), await fordere('Mia', 'Tom', K(1)), await fordere('Eva', 'Mia', K(1)),
    ];
    // Ben legt an, nachdem Tom die Kennung nachgeschlagen hat
    const ben = dazwischen(env, ANLEGEN, () => fordere('Ben', 'Mia', K(2)));
    antworten.push(await fordere('Tom', 'Mia', K(2)));
    expect(ben.ergebnis).toEqual(ok(K(2)));
    expect(antworten[0].status).toBe(400);
    antworten.forEach(a => expect(a).toEqual(antworten[0]));
    expect(JSON.stringify(antworten[0])).not.toMatch(/Tom|Mia|Ben|completed|pending|180/);
    expect(zeile(K(1))).toEqual(vorher);
    expect(anzahl()).toBe(2);
  });
  test('KS4: anderer Umfang der Aufgaben gilt als Wiederholung', async () => {
    await fordere('Tom', 'Mia', K(1));
    const vorher = zeile(K(1));
    expect(await fordere('Tom', 'Mia', K(1), { reihenConfig: { alleReihen: false, reihen: [3], rechenart: 'div' } })).toEqual(ok(K(1)));
    expect(zeile(K(1))).toEqual(vorher);
  });

  test.each([['Großbuchstaben', K(1).toUpperCase()], ['35 Zeichen', K(1).slice(0, -1)], ['37 Zeichen', K(1) + '0'], ['ohne Striche', K(1).replace(/-/g, '')],
    ['Leerzeichen am Ende', K(1) + ' '], ['Zeilenumbruch am Ende', K(1) + '\n'], ['Zahl', 12345], ['leer', ''], ['null', null], ['Liste', [K(1)]]])(
    'KS5: Kennung ungültig (%s): 400, nichts angelegt', async (_, id) => {
      expect((await fordere('Tom', 'Mia', id)).status).toBe(400);
      expect(anzahl()).toBe(0);
    });
  test('KS5: ohne Kennung vergibt der Server eine', async () => {
    const { status, body } = await fordere('Tom', 'Mia');
    expect([status, body.status]).toEqual([200, 'pending']);
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(zeile(body.id).challenger_correct).toBe(12);
  });

  test('KS6: zuerst Anmeldung, dann Format, dann Kennung, danach Gegenüber und Grenze', async () => {
    expect((await fordere(null, 'Mia', 'falsch')).status).toBe(401);
    expect((await fordere('Tom', 'Niemand', 'falsch')).status).toBe(400);
    await fordere('Tom', 'Mia', K(1));
    setze(K(1), { created_at: JETZT - 8 * TAG });
    for (const n of [2, 3, 4]) await fordere('Tom', 'Mia', K(n));
    expect((await fordere('Tom', 'Mia', K(5))).status).toBe(409);
    expect(await fordere('Tom', 'Mia', K(1))).toEqual(ok(K(1)));
  });

  test('KS7: Gegenüber fehlt: 404 mit „kind_fehlt“, für alle Fälle gleich', async () => {
    db.prepare("DELETE FROM players WHERE nickname = 'Ben'").run();
    const antworten = [await fordere('Tom', 'Ben', K(1)), await fordere('Tom', 'Niemand', K(2)), await fordere('Tom', 'Eva', K(3)), await fordere('Tom', 'Ben')];
    antworten.forEach(a => expect(a).toEqual({ status: 404, body: { error: 'Player not found in group', code: 'kind_fehlt' } }));
    expect(anzahl()).toBe(0);
  });
});

describe('Antworten', () => {
  test.each([[9, 130], [0, 0], [12, 180], [12, 200]])('KS8, KS11: dieselben Zahlen (%i, %i) noch zweimal: dieselbe Antwort, Zeiten bleiben', async (richtig, punkte) => {
    await fordere('Tom', 'Mia', K(1));
    uhr(JETZT + 60);
    const erste = await spiele('Mia', K(1), richtig, punkte);
    expect(erste).toEqual({ status: 200, body: { result: richtig < 12 ? 'lost' : punkte > 180 ? 'won' : 'tied', myScore: punkte, theirScore: 180, myCorrect: richtig, theirCorrect: 12, theirNickname: 'Tom' } });
    uhr(JETZT + 120);
    expect(await spiele('Mia', K(1), richtig, punkte)).toEqual(erste);
    await ruf('Tom', 'POST', '/api/challenges/gesehen', { ids: [K(1)] });
    uhr(JETZT + 180);
    expect(await spiele('Mia', K(1), richtig, punkte)).toEqual(erste);
    expect(zeile(K(1))).toMatchObject({ responded_at: JETZT + 60, gesehen_at: JETZT + 120, challenged_correct: richtig, challenged_score: punkte });
  });

  test('KS9: andere Zahlen, abgelehntes Duell oder fremdes Kind: „duell_beendet“, nichts ändert sich', async () => {
    await fordere('Tom', 'Mia', K(1)); await spiele('Mia', K(1));
    await fordere('Tom', 'Mia', K(2)); await lehneAb('Mia', K(2));
    await fordere('Tom', 'Mia', K(3));
    const vorher = [1, 2, 3].map(n => zeile(K(n)));
    uhr(JETZT + 60);
    for (const [wer, n, richtig, punkte] of [['Mia', 1, 9, 131], ['Mia', 1, 8, 130], ['Mia', 1, 12, 200], ['Mia', 2, 9, 130],
      ['Ben', 1, 9, 130], ['Tom', 1, 9, 130], ['Eva', 1, 9, 130], ['Ben', 3, 9, 130], ['Tom', 3, 9, 130]]) {
      expect(await spiele(wer, K(n), richtig, punkte)).toEqual(BEENDET);
    }
    expect([1, 2, 3].map(n => zeile(K(n)))).toEqual(vorher);
  });

  test('KS10: zwei gleiche Antworten verschränkt: beide bekommen denselben Ausgang', async () => {
    await fordere('Tom', 'Mia', K(1));
    const andere = dazwischen(env, SPEICHERN, () => { uhr(JETZT + 10); return spiele('Mia', K(1)); });
    const erste = await spiele('Mia', K(1));
    expect(erste).toMatchObject({ status: 200, body: { result: 'lost', myCorrect: 9 } });
    expect(andere.ergebnis).toEqual(erste);
    expect(zeile(K(1)).responded_at).toBe(JETZT + 10);
  });
  test('KS10: zwei verschiedene Antworten verschränkt: eine zählt', async () => {
    await fordere('Tom', 'Mia', K(1));
    const andere = dazwischen(env, SPEICHERN, () => spiele('Mia', K(1), 13, 200));
    expect(await spiele('Mia', K(1))).toEqual(BEENDET);
    expect(andere.ergebnis.body.result).toBe('won');
    expect(zeile(K(1))).toMatchObject({ challenged_correct: 13, challenged_score: 200 });
  });
  test.each([['Ablehnen', () => lehneAb('Mia', K(1)), () => spiele('Mia', K(1)), 'declined'], ['Spielen', () => spiele('Mia', K(1)), () => lehneAb('Mia', K(1)), 'completed']])(
    'KS10: %s kommt dazwischen und gewinnt', async (_, schnell, langsam, status) => {
      await fordere('Tom', 'Mia', K(1));
      const andere = dazwischen(env, SPEICHERN, schnell);
      expect(await langsam()).toEqual(BEENDET);
      expect(andere.ergebnis.status).toBe(200);
      expect(zeile(K(1)).status).toBe(status);
    });
});

describe('„gespielt“ in „stand“', () => {
  test.each([[13, 180, 'won'], [9, 130, 'lost'], [12, 180, 'tied'], [12, 190, 'won'], [12, 170, 'lost']])('KS12: Mia mit %i richtigen und %i Punkten: %s', async (richtig, punkte, ausgang) => {
    await fordere('Tom', 'Mia', K(1));
    uhr(JETZT + 60);
    await spiele('Mia', K(1), richtig, punkte);
    expect((await stand('Mia')).gespielt).toEqual([{ id: K(1), challenger_nickname: 'Tom', result: ausgang,
      myCorrect: richtig, myScore: punkte, theirCorrect: 12, theirScore: 180, responded_at: JETZT + 60 }]);
    const [tom] = (await stand('Tom')).ergebnisse;
    expect(tom).toMatchObject({ result: { won: 'lost', lost: 'won', tied: 'tied' }[ausgang], myCorrect: 12, theirCorrect: richtig, theirScore: punkte });
  });

  test('KS13: 14 Tage, höchstens 20, neueste zuerst, nur gespielte Einladungen', async () => {
    const gespielt = async n => { await fordere('Tom', 'Mia', K(n)); await spiele('Mia', K(n)); };
    await gespielt(1); setze(K(1), { responded_at: JETZT - 14 * TAG + 3600 });
    await gespielt(2); setze(K(2), { responded_at: JETZT - 14 * TAG - 1 });
    await fordere('Tom', 'Mia', K(3)); await lehneAb('Mia', K(3));
    await fordere('Tom', 'Mia', K(4));
    await fordere('Mia', 'Ben', K(5)); await spiele('Ben', K(5));
    expect((await stand('Mia')).gespielt.map(d => d.id)).toEqual([K(1)]);
    for (let n = 10; n < 35; n++) { await gespielt(n); setze(K(n), { responded_at: JETZT - 100 + n }); }
    expect((await stand('Mia')).gespielt.map(d => d.id)).toEqual(Array.from({ length: 20 }, (_, i) => K(34 - i)));
  });

  test('KS14: nur eigene Duelle, keine Kennung eines Kindes', async () => {
    await fordere('Tom', 'Ben', K(1)); await spiele('Ben', K(1));
    await fordere('Tom', 'Mia', K(2)); await spiele('Mia', K(2));
    await fordere('Eva', 'Udo', K(3)); await spiele('Udo', K(3));
    const antwort = await stand('Mia');
    expect(antwort.gespielt.map(d => d.id)).toEqual([K(2)]);
    expect((await stand('Eva')).gespielt).toEqual([]);
    for (const { id } of db.prepare('SELECT id FROM players').all()) expect(JSON.stringify(antwort)).not.toContain(id);
  });

  test('KS15: Eine offene Einladung enthält die Punkte wie bisher', async () => {
    await fordere('Tom', 'Mia', K(1));
    const antwort = await stand('Mia');
    expect(antwort.gespielt).toEqual([]);
    expect(antwort.eingehend).toMatchObject([{ id: K(1), challenger_nickname: 'Tom', challenger_score: 180, challenger_correct: 12 }]);
  });
});

// Gewollt anders ist nur die Wiederholung mit denselben Zahlen (KS8): 2.19 antwortete „duell_beendet“. Deshalb hier andere Zahlen.
test('KS16: Aufrufe der App 2.19 bekommen dieselben Antworten wie vom Server 2.19, nur „gespielt“ und „kind_fehlt“ kommen dazu', async () => {
  const ablauf = async ordner => {
    uhr(JETZT);
    await richteEin(ordner);
    const nummern = {}, liste = [];
    // Vom Server vergebene Kennungen sind zufällig, für den Vergleich zählt nur ihre Reihenfolge.
    const merke = a => liste.push(JSON.parse(JSON.stringify(a).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, k => (nummern[k] = nummern[k] || 'Duell ' + (Object.keys(nummern).length + 1)))));
    const neu = async an => { const a = await fordere('Tom', an); merke(a); return a.body.id; };
    const a = await neu('Mia'), b = await neu('Mia');
    uhr(JETZT + 1); await neu('Mia'); await neu('Mia'); await neu('Niemand');
    merke(await stand('Mia'));
    merke(await spiele('Mia', a)); merke(await spiele('Mia', a, 10, 150)); merke(await lehneAb('Mia', b)); merke(await lehneAb('Mia', a));
    merke(await stand('Tom'));
    merke(await ruf('Tom', 'POST', '/api/challenges/gesehen', { ids: [a, b] }));
    merke(await stand('Tom')); merke(await stand('Mia'));
    merke(await ruf('Mia', 'GET', '/api/challenges/pending')); merke(await ruf('Tom', 'GET', '/api/challenges/outgoing'));
    return liste;
  };
  const alt = await ablauf(STAND_2_19), jetzt = await ablauf();
  expect(jetzt.some(x => x.gespielt && x.gespielt.length)).toBe(true);
  const ohneNeues = jetzt.map(x => { const y = { ...x }; delete y.gespielt; if (y.body && y.body.code === 'kind_fehlt') { y.body = { ...y.body }; delete y.body.code; } return y; });
  expect(ohneNeues).toEqual(alt);
});
