// Spielernamen (Marco, 15.12.2026): höchstens 20 Zeichen und keine Zeichen, mit denen sich
// HTML oder Code in fremde Seiten schmuggeln lässt. Die App begrenzt das Eingabefeld schon auf
// 20 Zeichen; der Server prüft selbst, weil jeder die Schnittstelle direkt aufrufen kann.
const { neueUmgebung } = require('./helfer/worker-d1');

let db, anfrage;
beforeEach(() => {
  ({ db, anfrage } = neueUmgebung());
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
});
const beitreten = (nickname) => anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname, pinHash: 'x' });

test.each([
  ['normaler Name', 'Henry'],
  ['mit Leerzeichen und Umlaut', 'Jörg M.'],
  ['mit Emoji', 'Lina 🦄'],
  ['mit zusammengesetztem Emoji', 'Mia 🧑\u200D🚀'],
  ['Emoji mit Variantenwähler', 'Ben ❤\uFE0F'],
  ['genau 20 Zeichen', 'A'.repeat(20)],
  ['Bindestrich, Punkt, Unterstrich, Ziffer', 'Anna-Lena_2.'],
  ['Akzent als eigenes Zeichen hinter dem Buchstaben', 'Rene\u0301'],
])('%s: erlaubt', async (_, name) => {
  expect((await beitreten(name)).status).toBe(200);
});

test.each([
  ['21 Zeichen', 'A'.repeat(21)],
  ['HTML-Klammer', '<img src=x>'],
  ['Anführungszeichen', "Ben'); alert(1)//"],
  ['doppeltes Anführungszeichen', 'Ben" onclick="x'],
  ['Kaufmanns-Und', 'Tom &amp; Jerry'],
  ['Backtick', 'Ben`x`'],
  ['Steuerzeichen', 'Ben\u0000'],
  ['nur Leerzeichen', '   '],
  ['unsichtbares Leerzeichen (Null-Breite)', 'Hen\u200Bry'],
  ['Richtungszeichen', 'Henry\u202E'],
  ['Zeilentrenner', 'Hen\u2028ry'],
  ['Emoji-Verbinder zwischen Buchstaben', 'Hen\u200Dry'],
  ['Hangul-Füllzeichen (sieht leer aus)', 'Henry\u3164'],
  ['leere Braille-Zelle', 'Henry\u2800'],
  ['geschütztes Leerzeichen', 'Hen\u00A0ry'],
  ['Akzent ohne Buchstaben', '\u0301Henry'],
  ['Tabulator', 'Hen\try'],
  ['Variantenwähler hinter Buchstabe', 'Henry\uFE0F'],
  ['Grafem-Verbinder', 'Hen\u034Fry'],
  ['Variantenwähler aus dem Zusatzbereich', 'Henry\u{E0100}'],
  ['mehr als zwei Akzente auf einem Buchstaben', 'He\u0301\u0302\u0303\u0304nry'],
])('%s: 400', async (_, name) => {
  const r = await beitreten(name);
  expect(r.status).toBe(400);
  expect(db.prepare('SELECT COUNT(*) AS n FROM players').get().n).toBe(0);
});

test('Leerzeichen am Rand werden entfernt', async () => {
  const r = await beitreten('  Mia  ');
  expect(r.status).toBe(200);
  expect(r.body.nickname).toBe('Mia');
  expect(db.prepare('SELECT nickname FROM players').get().nickname).toBe('Mia');
});

test('mehrere Leerzeichen innen werden zu einem', async () => {
  expect((await beitreten('Lina   Marie')).body.nickname).toBe('Lina Marie');
});

test('gleicher Name in anderer Unicode-Schreibweise gilt als vergeben', async () => {
  expect((await beitreten('Jörg')).status).toBe(200);
  expect((await beitreten('Jo\u0308rg')).status).toBe(409); // o + Umlautpunkte statt ö
});

// Sperre nach zu vielen falschen PINs (16.12.2026): verständlicher Hinweis mit Wartezeit.
describe('sperrHinweis', () => {
  const { sperrHinweis } = require('../../1x1-trainer/logic.js');
  test('Minuten werden aufgerundet', () => {
    expect(sperrHinweis(61)).toBe('Zu oft die falsche PIN. Versuch es in 2 Minuten noch einmal.');
  });
  test('eine Minute in der Einzahl', () => {
    expect(sperrHinweis(30)).toBe('Zu oft die falsche PIN. Versuch es in 1 Minute noch einmal.');
  });
  test('ohne Zeitangabe', () => {
    expect(sperrHinweis(undefined)).toBe('Zu oft die falsche PIN. Versuch es später noch einmal.');
  });
});
