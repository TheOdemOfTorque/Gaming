// Jede Funktion, die der Worker aufruft, muss es auch geben.
// Anlass (14.12.2026): Die Route „Gruppe löschen“ rief seit Mai 2026 handleDeleteGroup auf,
// die nie committet wurde. Der Fehler fiel erst beim Aufruf auf (500), weil kein Test die
// Route je aufrief. Dieser Test findet solche Lücken ohne Aufruf.
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../../cloudflare/worker.js'), 'utf8');

test('alle aufgerufenen handle…-Funktionen sind definiert', () => {
  const aufgerufen = new Set([...src.matchAll(/\b(handle[A-Z]\w*)\s*\(/g)].map(m => m[1]));
  const definiert = new Set([...src.matchAll(/(?:async\s+)?function\s+(handle[A-Z]\w*)\s*\(/g)].map(m => m[1]));
  const fehlend = [...aufgerufen].filter(n => !definiert.has(n));
  expect(fehlend).toEqual([]);
});
