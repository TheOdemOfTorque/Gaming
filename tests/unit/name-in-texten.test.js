// Marcos Name steht nur auf der Datenschutzseite (UB28, WT7). Hier der ganze Quelltext von Trainer,
// Knobelwerkstatt und Lumo ohne Kommentare, also auch Meldungen, die erst im Skript entstehen.
const fs = require('fs');
const path = require('path');
const WURZEL = path.join(__dirname, '../..');

const dateien = ordner => fs.readdirSync(path.join(WURZEL, ordner), { withFileTypes: true }).flatMap(d =>
  d.isDirectory() ? dateien(`${ordner}/${d.name}`) : /\.(html|js|json|webmanifest)$/.test(d.name) ? [`${ordner}/${d.name}`] : []);

const ohneKommentare = s => s
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const funde = s => ohneKommentare(s).split('\n').filter(z => /marco/i.test(z.replace(/[\w-]+\.marco-moebus\.workers\.dev/g, '')));

test('die Suche findet einen Namen in einer Meldung, aber nicht in Kommentaren und Server-Adressen', () => {
  expect(funde("showToast('Marco sagt: gut');")).toHaveLength(1);
  expect(funde("a(); // Marco, 1.1.\n/* Marco */ <!-- Marco -->\nconst API = 'https://1x1-api.marco-moebus.workers.dev';")).toEqual([]);
});

test.each(['1x1-trainer', 'knobel', 'jumpnrun'].flatMap(dateien))('%s', datei => {
  const zeilen = funde(fs.readFileSync(path.join(WURZEL, datei), 'utf8'));
  if (datei !== '1x1-trainer/index.html') return expect(zeilen).toEqual([]);
  // Datenschutzseite: der Verantwortliche
  zeilen.forEach(z => expect(z).toMatch(/privates Projekt von Marco Moebus/));
  expect(zeilen).toHaveLength(1);
});
