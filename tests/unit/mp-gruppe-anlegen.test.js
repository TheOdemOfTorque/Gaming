// Neue Gruppen nur mit der Master-PIN (Marco, 15.12.2026). Die Admin-Seite schickt ihren Hash
// als masterPinHash mit; der Server vergleicht mit dem Geheimwert MASTER_ADMIN_PIN_HASH.
// Fehlt der Geheimwert, legt der Server keine Gruppe an (lieber zu als offen).
const { neueUmgebung } = require('./helfer/worker-d1');

let db, env, anfrage;
beforeEach(() => {
  ({ db, env, anfrage } = neueUmgebung());
  env.MASTER_ADMIN_PIN_HASH = 'hash-der-master-pin';
});
const anlegen = (masterPinHash, code = 'NEUE-0001') =>
  anfrage('POST', '/api/groups', { name: 'Klasse 3b', groupCode: code, adminPinHash: 'admin', masterPinHash });
const anzahl = () => db.prepare('SELECT COUNT(*) AS n FROM groups WHERE id != ?').get('reservierte-gruppe').n;

test('mit richtiger Master-PIN: Gruppe wird angelegt', async () => {
  const r = await anlegen('hash-der-master-pin');
  expect(r.status).toBe(200);
  expect(anzahl()).toBe(1);
});

test.each([
  ['ohne Master-PIN', undefined],
  ['falsche Master-PIN', 'falsch'],
  ['leere Master-PIN', ''],
])('%s: 403, keine Gruppe', async (_, hash) => {
  const r = await anlegen(hash);
  expect(r.status).toBe(403);
  expect(anzahl()).toBe(0);
});

test('Geheimwert fehlt auf dem Server: 403, keine Gruppe', async () => {
  delete env.MASTER_ADMIN_PIN_HASH;
  const r = await anlegen(undefined);
  expect(r.status).toBe(403);
  expect(anzahl()).toBe(0);
});

test('falsche Master-PIN verrät nicht, ob der Code schon vergeben ist', async () => {
  await anlegen('hash-der-master-pin', 'BELE-0001');
  const belegt = await anlegen('falsch', 'BELE-0001');
  const frei = await anlegen('falsch', 'FREI-0001');
  expect(belegt.status).toBe(403);
  // gleiche Antwort wie bei einem freien Code: Status und Text verraten nichts
  expect(belegt).toEqual(frei);
});
