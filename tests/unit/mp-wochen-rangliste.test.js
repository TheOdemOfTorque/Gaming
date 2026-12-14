// Blitz-Rangliste für eine Woche (Marco, 14.12.2026, Variante A):
// je Kind zählt die beste Tagesrunde von Montag bis Sonntag (UTC, wie die Tages-Challenges).
// Der Worker läuft hier gegen eine echte SQLite-Datenbank (node:sqlite) mit dem
// Schema aus cloudflare/schema.sql; der echte Server wird nicht berührt.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '../../cloudflare');

function ladeWorker() {
  const src = fs.readFileSync(path.join(ROOT, 'worker.js'), 'utf8').replace('export default {', 'module.exports = {');
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
  return mod.exports;
}

// Minimaler D1-Ersatz: prepare().bind().first()/all()/run()
function d1(db) {
  return {
    prepare(sql) {
      let args = [];
      const st = {
        bind(...a) { args = a; return st; },
        async first() { return db.prepare(sql).get(...args) ?? null; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
        async run() { db.prepare(sql).run(...args); return { success: true }; },
      };
      return st;
    },
  };
}

let db, env, worker;
beforeEach(() => {
  db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  env = { DB: d1(db), TOKEN_SECRET: 'nur-test' };
  worker = ladeWorker();
  db.prepare("INSERT INTO groups VALUES ('g1','TEST-0001','Test','x',0)").run();
  db.prepare("INSERT INTO groups VALUES ('g2','ANDR-0002','Andere','x',0)").run();
  for (const [id, g, name] of [['anna', 'g1', 'Anna'], ['ben', 'g1', 'Ben'], ['cem', 'g1', 'Cem'], ['dora', 'g2', 'Dora']]) {
    db.prepare('INSERT INTO players (id, group_id, nickname, pin_hash, created_at) VALUES (?,?,?,?,0)').run(id, g, name, 'x');
  }
});

let n = 0;
function runde(spieler, gruppe, datum, score, richtig, zeit) {
  const cid = `${gruppe}-${datum}`;
  db.prepare("INSERT OR IGNORE INTO challenges (id, group_id, date, seed, reihen_config) VALUES (?,?,?,1,'{}')").run(cid, gruppe, datum);
  db.prepare('INSERT INTO scores (id, player_id, challenge_id, score, correct_count, submitted_at, offline_played) VALUES (?,?,?,?,?,?,0)')
    .run(`s${++n}`, spieler, cid, score, richtig, zeit || n);
}

async function hole(q) {
  const res = await worker.fetch(new Request(`https://api.test/api/leaderboard/TEST-0001${q}`), env);
  return { status: res.status, body: await res.json() };
}

describe('Wochen-Rangliste (zeitraum=woche)', () => {
  test('beste Runde je Kind von Montag bis Sonntag, absteigend sortiert', async () => {
    // Woche Mo 07.12. bis So 13.12.2026
    runde('anna', 'g1', '2026-12-07', 80, 8);
    runde('anna', 'g1', '2026-12-09', 120, 12);
    runde('anna', 'g1', '2026-12-13', 100, 10);
    runde('ben', 'g1', '2026-12-10', 110, 11);
    const r = await hole('?zeitraum=woche&date=2026-12-10');
    expect(r.status).toBe(200);
    expect(r.body.von).toBe('2026-12-07');
    expect(r.body.bis).toBe('2026-12-13');
    expect(r.body.entries.map(e => [e.nickname, e.score, e.correct_count])).toEqual([['Anna', 120, 12], ['Ben', 110, 11]]);
  });

  test('Runden aus der Vorwoche und der nächsten Woche zählen nicht', async () => {
    runde('anna', 'g1', '2026-12-06', 200, 20); // Sonntag davor
    runde('anna', 'g1', '2026-12-14', 210, 21); // Montag danach
    runde('anna', 'g1', '2026-12-08', 50, 5);
    const r = await hole('?zeitraum=woche&date=2026-12-13');
    expect(r.body.entries.map(e => e.score)).toEqual([50]);
  });

  test('Sonntag und Montag als Stichtag liegen in der richtigen Woche', async () => {
    runde('anna', 'g1', '2026-12-14', 70, 7);
    expect((await hole('?zeitraum=woche&date=2026-12-14')).body.von).toBe('2026-12-14');
    expect((await hole('?zeitraum=woche&date=2026-12-20')).body.von).toBe('2026-12-14');
    expect((await hole('?zeitraum=woche&date=2026-12-20')).body.bis).toBe('2026-12-20');
  });

  test('jedes Kind steht nur einmal in der Liste, auch bei gleichen Bestwerten', async () => {
    runde('anna', 'g1', '2026-12-08', 90, 9, 100);
    runde('anna', 'g1', '2026-12-09', 90, 9, 200);
    const r = await hole('?zeitraum=woche&date=2026-12-09');
    expect(r.body.entries).toHaveLength(1);
  });

  test('andere Gruppen tauchen nicht auf', async () => {
    runde('dora', 'g2', '2026-12-08', 300, 30);
    runde('cem', 'g1', '2026-12-08', 60, 6);
    const r = await hole('?zeitraum=woche&date=2026-12-08');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Cem']);
  });

  test('ohne date gilt die aktuelle Woche', async () => {
    const heute = new Date().toISOString().slice(0, 10);
    runde('ben', 'g1', heute, 40, 4);
    const r = await hole('?zeitraum=woche');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Ben']);
    expect(r.body.von <= heute && heute <= r.body.bis).toBe(true);
  });

  test('ungültiges Datum: Fehler 400', async () => {
    expect((await hole('?zeitraum=woche&date=13.12.2026')).status).toBe(400);
  });
});

describe('Tages-Rangliste bleibt für ältere App-Versionen unverändert', () => {
  test('ohne zeitraum: nur der angefragte Tag, alle Runden des Tages', async () => {
    runde('anna', 'g1', '2026-12-08', 80, 8);
    runde('ben', 'g1', '2026-12-09', 110, 11);
    const r = await hole('?date=2026-12-08');
    expect(r.body.date).toBe('2026-12-08');
    expect(r.body.entries.map(e => e.nickname)).toEqual(['Anna']);
  });
});
