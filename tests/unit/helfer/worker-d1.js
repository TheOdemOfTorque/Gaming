// Lädt den Cloudflare-Worker (cloudflare/worker.js) für Jest und gibt ihm eine echte
// SQLite-Datenbank (node:sqlite) mit dem Schema aus cloudflare/schema.sql.
// Der echte Server wird nicht berührt. Fremdschlüssel sind an, wie in D1.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.join(__dirname, '../../../cloudflare');

function ladeWorker() {
  const src = fs.readFileSync(path.join(ROOT, 'worker.js'), 'utf8').replace('export default {', 'module.exports = {');
  const mod = { exports: {} };
  new Function('module', 'exports', src)(mod, mod.exports);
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
      _sync() { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: r.changes } }; },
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

function neueUmgebung() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8'));
  const env = { DB: d1(db), TOKEN_SECRET: 'nur-test' };
  const worker = ladeWorker();
  async function anfrage(methode, pfad, body, headers = {}) {
    const res = await worker.fetch(new Request(`https://api.test${pfad}`, {
      method: methode, headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }), env);
    return { status: res.status, body: await res.json() };
  }
  return { db, env, worker, anfrage };
}

module.exports = { neueUmgebung };
