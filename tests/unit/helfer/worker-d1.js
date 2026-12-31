// Lädt den Cloudflare-Worker (cloudflare/worker.js) für Jest und gibt ihm eine echte
// SQLite-Datenbank (node:sqlite) mit dem Schema aus cloudflare/schema.sql.
// Der echte Server wird nicht berührt. Fremdschlüssel sind an, wie in D1.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '../../../cloudflare');

// Server von 2.17, für Tests zum Zusammenspiel der Versionen
const STAND_2_17 = path.join(__dirname, '../fixtures/server-2.17');
const STAND_2_19 = path.join(__dirname, '../fixtures/server-2.19');
// Erster Server-Schritt von 2.21 („Gruppen schützen“, ohne Freundes-Code), der Rückweg für den zweiten
const STAND_2_21_SCHRITT_1 = path.join(__dirname, '../fixtures/server-2.21-schritt-1');

// Uhr: eigene Date-Klasse, wenn ein Browser-Test nur die Zeit des Servers stellt
function ladeWorker(ordner = ROOT, Uhr = undefined) {
  const src = fs.readFileSync(path.join(ordner, 'worker.js'), 'utf8').replace('export default {', 'module.exports = {');
  const mod = { exports: {} };
  if (Uhr) new Function('module', 'exports', 'Date', src)(mod, mod.exports, Uhr);
  else new Function('module', 'exports', src)(mod, mod.exports);
  return mod.exports;
}

// Minimaler D1-Ersatz: prepare().bind().first()/all()/run() und batch() als Transaktion.
function d1(db) {
  const stmt = (sql) => {
    let args = [];
    const st = {
      bind(...a) { args = a; return st; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async run() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
      _sync() {
        if (/^\s*(SELECT|WITH)\b/i.test(sql)) return { success: true, results: db.prepare(sql).all(...args), meta: { changes: 0 } };
        const r = db.prepare(sql).run(...args); return { success: true, results: [], meta: { changes: r.changes } };
      },
    };
    return st;
  };
  return {
    prepare: stmt,
    async batch(stmts) {
      db.exec('BEGIN');
      try { const r = stmts.map(s => s._sync()); db.exec('COMMIT'); return r; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

// ordner: Schema und Worker aus einem anderen Stand (STAND_2_17)
function neueUmgebung(ordner = ROOT, Uhr = undefined) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(ordner, 'schema.sql'), 'utf8'));
  const env = { DB: d1(db), TOKEN_SECRET: 'nur-test', PIN_SECRET: 'nur-test-pin' };
  const worker = ladeWorker(ordner, Uhr);
  async function anfrage(methode, pfad, body, headers = {}) {
    const res = await worker.fetch(new Request(`https://api.test${pfad}`, {
      method: methode, headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }), env);
    return { status: res.status, body: await res.json(), headers: res.headers };
  }
  return { db, env, worker, anfrage };
}

// Zwei Anfragen verschränken: Bevor der erste passende Befehl ausgeführt wird, läuft tu() ganz durch.
// Liefert ein Objekt, in dem danach das Ergebnis von tu() steht.
function dazwischen(env, muster, tu) {
  const echt = env.DB.prepare, merke = { ergebnis: undefined };
  env.DB.prepare = sql => {
    const st = echt(sql);
    if (!muster.test(sql)) return st;
    env.DB.prepare = echt;
    for (const art of ['first', 'all', 'run']) {
      const fn = st[art];
      st[art] = async () => { merke.ergebnis = await tu(); return fn(); };
    }
    return st;
  };
  return merke;
}

module.exports = { neueUmgebung, ladeWorker, dazwischen, STAND_2_17, STAND_2_19, STAND_2_21_SCHRITT_1 };
