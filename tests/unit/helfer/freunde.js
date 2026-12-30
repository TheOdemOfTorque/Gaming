// Gemeinsamer Aufbau für die Server-Tests zum Freundes-Code: echter Server-Code, Datenbank im Speicher.
// Ben, Ida und Jan sind in keiner Gruppe. Tom und Mia sind in Gruppe 1, Eva in Gruppe 2.
// Befreundet sind am Anfang nur Ben mit Tom und Ben mit Ida.
const crypto = require('crypto');
const { neueUmgebung } = require('./worker-d1');

const TAG = 86400000, START = Date.parse('2027-02-10T12:00:00Z'), PHASE_B = '2027-02-01T06:00:00Z';
const TECHNIK = 'reservierte-gruppe';
const h = pin => crypto.createHash('sha256').update(pin).digest('hex');
const uuid = () => crypto.randomUUID();

async function neueFreunde({ befreundet = true } = {}) {
  const u = { ...neueUmgebung(), ms: START, token: {}, id: {}, eltern: {}, ip: '203.0.113.1', phasen: PHASE_B };
  jest.spyOn(Date, 'now').mockImplementation(() => u.ms);
  u.env.MASTER_ADMIN_PIN_HASH = h('master');
  u.env.PHASE_B_AB = PHASE_B;
  u.db.prepare("INSERT INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(Date.parse(PHASE_B)));
  for (const [g, code] of [['g1', 'EINS-0001'], ['g2', 'ZWEI-0002']]) {
    u.db.prepare('INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES (?, ?, ?, ?, 0)').run(g, code, 'Gruppe ' + g, h('9001'));
  }
  u.ruf = async (methode, pfad, { wer, body, kopf = {}, ip = u.ip, mit = u.worker, env = u.env } = {}) => {
    const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...kopf };
    if (wer) headers['X-Player-Token'] = u.token[wer] || wer;
    const res = await mit.fetch(new Request('https://api.test' + pfad, { method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, body: JSON.parse(text), text, neu: res.headers.get('X-Neue-Anmeldung'), kopf: Object.fromEntries(res.headers) };
  };
  const merke = (wer, r) => {
    if (r.status === 200) { u.token[wer] = r.body.token; u.id[wer] = r.body.id; if (r.body.elternCode) u.eltern[wer] = r.body.elternCode; }
    return r;
  };
  u.merke = merke;
  // Kind ohne Gruppe anlegen. wer: Name im Test, nickname: Spitzname
  u.anlegen = async (wer, { nickname = wer, kennung = uuid(), zustimmung = 'freunde-1', ...o } = {}) =>
    merke(wer, await u.ruf('POST', '/api/freunde/kind', { body: { nickname, kennung, zustimmung }, ...o }));
  u.beitreten = async (wer, groupCode, o = {}) =>
    merke(wer, await u.ruf('POST', '/api/players/join', { body: { groupCode, nickname: wer, pinHash: h('1111'), zustimmung: 'eltern-1', ...o } }));
  u.einschalten = (wer, fassung = 'freunde-1') => u.ruf('POST', '/api/freunde/zustimmung', { wer, body: { fassung } });
  u.code = async wer => (await u.ruf('POST', '/api/freunde/code', { wer })).body.code;
  u.einloesen = (wer, code, o = {}) => u.ruf('POST', '/api/freunde/einloesen', { wer, body: { code }, ...o });
  u.befreunde = async (a, b) => { const r = await u.einloesen(a, await u.code(b)); expect([a, b, r.status]).toEqual([a, b, 200]); return r.body.freund.id; };
  u.freunde = async wer => (await u.ruf('GET', '/api/freunde', { wer })).body.freunde;
  u.entfernen = (wer, freundschaft) => u.ruf('POST', '/api/freunde/entfernen', { wer, body: { id: freundschaft } });
  u.ausschalten = (wer, pin) => u.ruf('POST', '/api/freunde/ausschalten', { wer, body: pin ? { pinHash: h(pin) } : {} });
  // Kennung der Freundschaft zweier Kinder, aus der Datenbank
  u.fs = (a, b) => {
    const [x, y] = [u.id[a], u.id[b]].sort();
    return u.db.prepare('SELECT id FROM freundschaften WHERE a_id = ? AND b_id = ?').get(x, y)?.id;
  };
  u.fordere = (von, ziel, mehr = {}) => u.ruf('POST', '/api/challenges', { wer: von,
    body: { id: uuid(), ...ziel, seed: 7, seedDate: '2027-02-10', score: 180, correctCount: 12, reihenConfig: { alleReihen: true, rechenart: 'mult' }, ...mehr } });
  u.stand = async wer => (await u.ruf('GET', '/api/challenges/stand', { wer })).body;
  u.spiele = (wer, id, richtig = 9, punkte = 130) => u.ruf('POST', `/api/challenges/${id}/respond`, { wer, body: { score: punkte, correctCount: richtig } });
  u.lehneAb = (wer, id) => u.ruf('POST', `/api/challenges/${id}/ablehnen`, { wer, body: {} });
  u.lauf = (mit = u.worker) => mit.scheduled({ cron: '43 2 * * *' }, u.env, {});
  u.zeilen = (sql, ...werte) => u.db.prepare(sql).all(...werte).map(z => ({ ...z }));
  u.alles = ({ zaehler = false } = {}) => Object.fromEntries(u.zeilen("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .filter(t => zaehler || t.name !== 'fehlversuche').map(({ name }) => [name, u.zeilen(`SELECT * FROM ${name} ORDER BY 1`)]));
  u.anzahl = (tabelle, wo = '1') => u.db.prepare(`SELECT COUNT(*) AS n FROM ${tabelle} WHERE ${wo}`).get().n;

  await u.beitreten('Tom', 'EINS-0001'); await u.beitreten('Mia', 'EINS-0001'); await u.beitreten('Eva', 'ZWEI-0002');
  for (const wer of ['Tom', 'Mia', 'Eva']) expect((await u.einschalten(wer)).status).toBe(200);
  for (const wer of ['Ben', 'Ida', 'Jan']) expect((await u.anlegen(wer)).status).toBe(200);
  if (befreundet) { await u.befreunde('Tom', 'Ben'); await u.befreunde('Ida', 'Ben'); }
  u.ms += 1000; // Anmeldungen vom Aufbau sind älter als alles, was der Test tut
  return u;
}
const kurz = r => [r.status, r.body.code];

module.exports = { neueFreunde, kurz, h, uuid, TAG, START, PHASE_B, TECHNIK };
