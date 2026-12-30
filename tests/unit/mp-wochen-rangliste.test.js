// Blitz-Rangliste je Bereich für eine Woche (Marco, 14.12.2026):
// - jede Blitz-Runde zählt, nicht nur die erste des Tages;
// - je Kind steht seine beste Runde der Woche (Montag bis Sonntag, UTC) in der Liste;
// - „beste“ heißt: die meisten richtigen Aufgaben, bei Gleichstand die meisten Punkte;
// - eine Liste je Bereich (Einmaleins, Plus, Minus, Klasse-5/6-Themen).
// Der Worker läuft hier gegen eine echte SQLite-Datenbank (node:sqlite) mit dem
// Schema aus cloudflare/schema.sql; der echte Server wird nicht berührt.
const { neueUmgebung } = require('./helfer/worker-d1');

let db, env, worker, token;
async function anfrage(methode, pfad, body, tok) {
  const headers = { 'Content-Type': 'application/json' };
  if (tok) headers['X-Player-Token'] = tok;
  const res = await worker.fetch(new Request(`https://api.test${pfad}`, {
    method: methode, headers, body: body ? JSON.stringify(body) : undefined,
  }), env);
  return { status: res.status, body: await res.json() };
}

beforeEach(async () => {
  ({ db, env, worker } = neueUmgebung());
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g2','ANDR-0002','Andere','x',0)").run();
  token = {};
  for (const [name, code] of [['Anna', 'TEST-0001'], ['Ben', 'TEST-0001'], ['Cem', 'TEST-0001'], ['Dora', 'ANDR-0002']]) {
    const r = await anfrage('POST', '/api/players/join', { groupCode: code, nickname: name, pinHash: 'x' });
    token[name] = r.body.token;
  }
});

// Einmaleins-Runden kommen nur mit dem ganzen 1×1 in die Rangliste (Marco, 15.12.2026):
// die App meldet dann umfang 'klein' (Reihen 1 bis 10) oder 'gross' (bis 20).
const runde = (name, bereich, datum, richtig, punkte = richtig * 10, umfang = bereich === 'einmaleins' ? 'klein' : undefined) =>
  anfrage('POST', '/api/blitz-runden', { bereich, datum, correctCount: richtig, score: punkte, offlinePlayed: false, umfang }, token[name]);
const liste = (q) => anfrage('GET', `/api/leaderboard/TEST-0001?zeitraum=woche${q}`);

describe('POST /api/blitz-runden', () => {
  test('jede Runde wird gespeichert, auch mehrere am selben Tag', async () => {
    expect((await runde('Anna', 'einmaleins', '2026-12-08', 8)).status).toBe(200);
    expect((await runde('Anna', 'einmaleins', '2026-12-08', 12)).status).toBe(200);
    expect((await runde('Anna', 'einmaleins', '2026-12-08', 9)).status).toBe(200);
    const zeilen = db.prepare(`SELECT r.correct_count AS n FROM blitz_runden r JOIN players p ON p.id = r.player_id
      WHERE p.nickname = 'Anna' AND r.datum = '2026-12-08' ORDER BY r.submitted_at, r.rowid`).all();
    expect(zeilen.map(z => z.n)).toEqual([8, 12, 9]);
    const r = await liste('&bereich=einmaleins&date=2026-12-08');
    expect(r.body.entries.map(e => [e.nickname, e.correct_count])).toEqual([['Anna', 12]]);
  });

  // Der Server muss den Bereich vor der App kennen, sonst gehen deren Runden mit 400 verloren.
  test('Bruchrechnen wird schon angenommen, unbekannte Bereiche weiter nicht', async () => {
    expect((await runde('Anna', 'bruchrechnen', '2026-12-08', 6)).status).toBe(200);
    expect((await runde('Anna', 'quatsch', '2026-12-08', 6)).status).toBe(400);
    const r = await liste('&bereich=bruchrechnen&date=2026-12-08');
    expect(r.body.entries.map(e => [e.nickname, e.correct_count])).toEqual([['Anna', 6]]);
  });

  test('ohne Anmeldung: 401', async () => {
    const r = await anfrage('POST', '/api/blitz-runden', { bereich: 'plus', datum: '2026-12-08', correctCount: 5, score: 50 });
    expect(r.status).toBe(401);
  });

  test.each([
    ['unbekannter Bereich', { bereich: 'turnier', datum: '2026-12-08', correctCount: 5, score: 50 }],
    ['Datum falsch geschrieben', { bereich: 'plus', datum: '8.12.2026', correctCount: 5, score: 50 }],
    ['zu viele Aufgaben', { bereich: 'plus', datum: '2026-12-08', correctCount: 500, score: 50 }],
    ['negative Punkte', { bereich: 'plus', datum: '2026-12-08', correctCount: 5, score: -1 }],
    ['Aufgaben fehlen', { bereich: 'plus', datum: '2026-12-08', score: 50 }],
  ])('%s: 400', async (_, body) => {
    const r = await anfrage('POST', '/api/blitz-runden', body, token.Anna);
    expect(r.status).toBe(400);
  });
});

describe('Wochen-Rangliste je Bereich', () => {
  test('beste Runde je Kind von Montag bis Sonntag, nach richtigen Aufgaben sortiert', async () => {
    // Woche Mo 07.12. bis So 13.12.2026
    await runde('Anna', 'einmaleins', '2026-12-07', 8);
    await runde('Anna', 'einmaleins', '2026-12-09', 12);
    await runde('Anna', 'einmaleins', '2026-12-13', 10);
    await runde('Ben', 'einmaleins', '2026-12-10', 14, 90);
    const r = await liste('&bereich=einmaleins&date=2026-12-10');
    expect(r.status).toBe(200);
    expect(r.body.von).toBe('2026-12-07');
    expect(r.body.bis).toBe('2026-12-13');
    expect(r.body.bereich).toBe('einmaleins');
    expect(r.body.entries.map(e => [e.nickname, e.correct_count])).toEqual([['Ben', 14], ['Anna', 12]]);
  });

  test('gleich viele richtige Aufgaben: die Punkte entscheiden, je Kind die bessere Runde', async () => {
    await runde('Anna', 'plus', '2026-12-08', 10, 100);
    await runde('Anna', 'plus', '2026-12-09', 10, 140);
    await runde('Ben', 'plus', '2026-12-08', 10, 120);
    const r = await liste('&bereich=plus&date=2026-12-08');
    expect(r.body.entries.map(e => [e.nickname, e.score])).toEqual([['Anna', 140], ['Ben', 120]]);
  });

  test('jeder Bereich hat seine eigene Liste', async () => {
    await runde('Anna', 'plus', '2026-12-08', 20);
    await runde('Ben', 'minus', '2026-12-08', 15);
    await runde('Cem', 'quadrat', '2026-12-08', 9);
    expect((await liste('&bereich=plus&date=2026-12-08')).body.entries.map(e => e.nickname)).toEqual(['Anna']);
    expect((await liste('&bereich=minus&date=2026-12-08')).body.entries.map(e => e.nickname)).toEqual(['Ben']);
    expect((await liste('&bereich=quadrat&date=2026-12-08')).body.entries.map(e => e.nickname)).toEqual(['Cem']);
    expect((await liste('&bereich=einmaleins&date=2026-12-08')).body.entries).toEqual([]);
  });

  test('ohne bereich: Einmaleins', async () => {
    await runde('Anna', 'einmaleins', '2026-12-08', 7);
    await runde('Ben', 'plus', '2026-12-08', 30);
    const r = await liste('&date=2026-12-08');
    expect(r.body.bereich).toBe('einmaleins');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Anna']);
  });

  test('Runden aus der Vorwoche und der nächsten Woche zählen nicht', async () => {
    await runde('Anna', 'einmaleins', '2026-12-06', 20); // Sonntag davor
    await runde('Anna', 'einmaleins', '2026-12-14', 21); // Montag danach
    await runde('Anna', 'einmaleins', '2026-12-08', 5);
    const r = await liste('&date=2026-12-13');
    expect(r.body.entries.map(e => e.correct_count)).toEqual([5]);
  });

  test('Sonntag und Montag als Stichtag liegen in der richtigen Woche', async () => {
    expect((await liste('&date=2026-12-14')).body.von).toBe('2026-12-14');
    expect((await liste('&date=2026-12-20')).body.von).toBe('2026-12-14');
    expect((await liste('&date=2026-12-20')).body.bis).toBe('2026-12-20');
  });

  test('andere Gruppen tauchen nicht auf', async () => {
    await runde('Dora', 'einmaleins', '2026-12-08', 30);
    await runde('Cem', 'einmaleins', '2026-12-08', 6);
    const r = await liste('&date=2026-12-08');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Cem']);
  });

  test('Einmaleins: Runden älterer App-Versionen (Tages-Challenge) zählen nicht, weil ihr Reihen-Umfang unbekannt ist', async () => {
    const annaId = db.prepare("SELECT id FROM players WHERE nickname = 'Anna'").get().id;
    db.prepare("INSERT INTO challenges (id, group_id, date, seed, reihen_config) VALUES ('c1','g1','2026-12-08',1,'{}')").run();
    db.prepare("INSERT INTO scores (id, player_id, challenge_id, score, correct_count, submitted_at, offline_played) VALUES ('s1',?,'c1',150,15,1,0)").run(annaId);
    await runde('Anna', 'einmaleins', '2026-12-09', 11);
    await runde('Ben', 'einmaleins', '2026-12-09', 13);
    const r = await liste('&date=2026-12-09');
    expect(r.body.entries.map(e => [e.nickname, e.correct_count])).toEqual([['Ben', 13], ['Anna', 11]]);
  });

  test('ohne date gilt die aktuelle Woche', async () => {
    // Feste Uhr: Mittwoch, 16.12.2026; nur Date wird ersetzt, damit die Datenbank-Aufrufe normal laufen.
    jest.useFakeTimers({
      now: new Date('2026-12-16T10:00:00Z'),
      doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
        'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
        'setTimeout', 'clearTimeout'],
    });
    try {
      // Die Anmeldungen von oben sind für diese Uhr aus der Zukunft.
      for (const name of ['Anna', 'Ben']) {
        token[name] = (await anfrage('POST', '/api/players/auth', { groupCode: 'TEST-0001', nickname: name, pinHash: 'x' })).body.token;
      }
      await runde('Ben', 'einmaleins', '2026-12-16', 4);
      await runde('Anna', 'einmaleins', '2026-12-13', 9); // Sonntag der Vorwoche: zählt nicht
      const r = await liste('');
      expect(r.body.entries.map(e => e.nickname)).toEqual(['Ben']);
      expect(r.body.von).toBe('2026-12-14');
      expect(r.body.bis).toBe('2026-12-20');
    } finally {
      jest.useRealTimers();
    }
  });

  test('ungültiges Datum oder unbekannter Bereich: 400', async () => {
    expect((await liste('&date=13.12.2026')).status).toBe(400);
    expect((await liste('&bereich=turnier')).status).toBe(400);
  });
});

describe('Einmaleins nur mit dem ganzen 1×1 (Marco, 15.12.2026)', () => {
  test.each([
    ['ohne umfang', undefined],
    ['unbekannter umfang', 'mittel'],
  ])('Einmaleins-Runde %s: 400', async (_, umfang) => {
    const r = await anfrage('POST', '/api/blitz-runden',
      { bereich: 'einmaleins', datum: '2026-12-08', correctCount: 5, score: 50, umfang }, token.Anna);
    expect(r.status).toBe(400);
  });

  test('die Liste zeigt je Eintrag, ob kleines oder großes 1×1 erlaubt war', async () => {
    await runde('Anna', 'einmaleins', '2026-12-08', 14, 140, 'gross');
    await runde('Ben', 'einmaleins', '2026-12-08', 12, 120, 'klein');
    const r = await liste('&bereich=einmaleins&date=2026-12-08');
    expect(r.body.entries.map(e => [e.nickname, e.umfang])).toEqual([['Anna', 'gross'], ['Ben', 'klein']]);
  });

  test('Runden ohne umfang aus der Zeit davor tauchen in der Einmaleins-Liste nicht auf', async () => {
    const annaId = db.prepare("SELECT id FROM players WHERE nickname = 'Anna'").get().id;
    db.prepare("INSERT INTO blitz_runden (id, player_id, group_id, bereich, datum, score, correct_count, submitted_at) VALUES ('alt',?,'g1','einmaleins','2026-12-08',300,30,1)").run(annaId);
    await runde('Ben', 'einmaleins', '2026-12-08', 12);
    const r = await liste('&bereich=einmaleins&date=2026-12-08');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Ben']);
  });

  test('andere Bereiche brauchen keinen umfang', async () => {
    expect((await runde('Anna', 'plus', '2026-12-08', 9)).status).toBe(200);
    const r = await liste('&bereich=plus&date=2026-12-08');
    expect(r.body.entries.map(e => [e.nickname, e.umfang])).toEqual([['Anna', null]]);
  });
});

describe('Tages-Rangliste bleibt für ältere App-Versionen unverändert', () => {
  test('ohne zeitraum: nur der angefragte Tag aus der Tages-Challenge', async () => {
    const annaId = db.prepare("SELECT id FROM players WHERE nickname = 'Anna'").get().id;
    db.prepare("INSERT INTO challenges (id, group_id, date, seed, reihen_config) VALUES ('c1','g1','2026-12-08',1,'{}')").run();
    db.prepare("INSERT INTO scores (id, player_id, challenge_id, score, correct_count, submitted_at, offline_played) VALUES ('s1',?,'c1',80,8,1,0)").run(annaId);
    const r = await anfrage('GET', '/api/leaderboard/TEST-0001?date=2026-12-08');
    expect(r.body.date).toBe('2026-12-08');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Anna']);
  });
});

describe('Admin-Löschen nimmt die Blitz-Runden mit', () => {
  const admin = (methode, pfad) => worker.fetch(new Request(`https://api.test${pfad}`, {
    method: methode, headers: { 'X-Admin-Pin': 'x' } }), env);
  const id = (name) => db.prepare('SELECT id FROM players WHERE nickname = ?').get(name).id;
  const anzahl = (name) => db.prepare('SELECT COUNT(*) n FROM blitz_runden WHERE player_id = ?').get(id(name)).n;

  test('Spieler löschen entfernt auch seine Blitz-Runden', async () => {
    await runde('Anna', 'plus', '2026-12-08', 5);
    const annaId = id('Anna');
    const res = await admin('DELETE', `/api/admin/players/${annaId}?group=TEST-0001`);
    expect(res.status).toBe(200);
    expect(db.prepare('SELECT COUNT(*) n FROM blitz_runden WHERE player_id = ?').get(annaId).n).toBe(0);
  });

  test('Spieler einer anderen Gruppe lässt sich nicht löschen', async () => {
    await runde('Dora', 'plus', '2026-12-08', 5);
    const res = await admin('DELETE', `/api/admin/players/${id('Dora')}?group=TEST-0001`);
    expect(res.status).toBe(404);
    expect(anzahl('Dora')).toBe(1);
  });

  test('Ergebnisse eines Tages löschen entfernt auch die Blitz-Runden dieses Tages der Gruppe', async () => {
    await runde('Anna', 'plus', '2026-12-08', 5);
    await runde('Anna', 'plus', '2026-12-09', 6);
    await runde('Dora', 'plus', '2026-12-08', 7);
    const res = await admin('DELETE', '/api/admin/scores/TEST-0001?date=2026-12-08');
    expect(res.status).toBe(200);
    expect(anzahl('Anna')).toBe(1);
    expect(anzahl('Dora')).toBe(1);
  });
});

// Die App und die Verwaltung schicken den Code mit encodeURIComponent.
test.each(['GRÜNE', 'KLASSE 3B', 'A&B', '3/4#A', '100%'])('Rangliste einer Gruppe mit dem Code „%s“', async code => {
  db.prepare("UPDATE groups SET code = ? WHERE id = 'g1'").run(code);
  await runde('Anna', 'plus', '2026-12-08', 9);
  for (const c of [code, code.toLowerCase()]) {
    const r = await anfrage('GET', `/api/leaderboard/${encodeURIComponent(c)}?zeitraum=woche&bereich=plus&date=2026-12-08`);
    expect([r.status, r.body.entries?.map(e => e.nickname)]).toEqual([200, ['Anna']]);
  }
});
