// Gemeinsames für die Tests der Verwaltung: drei Gruppen mit eindeutigen Namen, Anmelden, Uhr des Servers.
const fs = require('fs');
const path = require('path');
const { neueUmgebung } = require('./worker-d1');

const MASTER = 'aa'.repeat(32), PIN1 = '11'.repeat(32), PIN2 = '22'.repeat(32), PIN3 = '33'.repeat(32);
const START = Date.UTC(2026, 11, 29, 11, 0, 0); // 12 Uhr in Deutschland
const mit = anmeldung => ({ 'X-Verwaltung': anmeldung });
const ip = n => ({ 'CF-Connecting-IP': `203.0.113.${n}` });

// Gruppe 1 mit Tom und Mia, Gruppe 2 mit Eva, Gruppe 3 ohne Kinder
async function neueVerwaltung() {
  const u = neueUmgebung(), uhr = { ms: START };
  jest.spyOn(Date, 'now').mockImplementation(() => uhr.ms);
  u.env.MASTER_ADMIN_PIN_HASH = MASTER;
  [['g-eins', 'EINS-0001', 'Klasse Eins', PIN1], ['g-zwei', 'ZWEI-0002', 'Klasse Zwei', PIN2], ['g-drei', 'DREI-0003', 'Klasse Drei', PIN3]]
    .forEach(g => u.db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES (?, ?, ?, ?, 1700000000)').run(...g));
  const kind = {};
  for (const [name, code] of [['Tom', 'EINS-0001'], ['Mia', 'EINS-0001'], ['Eva', 'ZWEI-0002']]) {
    const r = await u.anfrage('POST', '/api/players/join', { groupCode: code, nickname: name, pinHash: 'kind-pin' });
    kind[name] = { token: r.body.token, id: u.db.prepare('SELECT id FROM players WHERE nickname = ?').get(name).id };
  }
  const alsMaster = async (hash = MASTER, von = {}) => u.anfrage('POST', '/api/super/anmelden', { masterPinHash: hash }, von);
  const alsAdmin = async (groupCode = 'EINS-0001', pinHash = PIN1, von = {}) =>
    u.anfrage('POST', '/api/admin/anmelden', { groupCode, pinHash }, von);
  const tabellen = u.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(t => t.name);
  // Alles außer den Zählern falscher Versuche
  const bestand = () => JSON.stringify(tabellen.filter(t => t !== 'fehlversuche').map(t => [t, u.db.prepare(`SELECT * FROM ${t}`).all()]));
  // Führt tu() aus und liefert die SQL-Befehle, die der Server dabei vorbereitet hat
  const befehle = async tu => {
    const echt = u.env.DB.prepare, liste = [];
    u.env.DB.prepare = sql => { liste.push(sql); return echt(sql); };
    try { await tu(); } finally { u.env.DB.prepare = echt; }
    return liste;
  };
  return { ...u, uhr, kind, alsMaster, alsAdmin, bestand, befehle };
}

// Die Adressen der Verwaltung, wie der Server sie kennt: [Methode, Anfang des Pfads, 'master' oder 'gruppe']
const QUELLE = fs.readFileSync(path.join(__dirname, '../../../cloudflare/worker.js'), 'utf8');
function adressen() {
  const mod = { exports: {} };
  new Function('module', 'exports', QUELLE.replace('export default {', 'module.exports = {') + '\nmodule.exports.VERWALTUNG = VERWALTUNG;')(mod, mod.exports);
  return mod.exports.VERWALTUNG.map(r => r.slice(0, 3));
}

module.exports = { neueVerwaltung, adressen, QUELLE, MASTER, PIN1, PIN2, PIN3, mit, ip };
