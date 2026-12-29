// Spiele einheitlich bedienen, SB8 bis SB10 (ZH15, ZH23, ZH25): „Hilfe“ heißt überall gleich, und
// „Zurück zum Trainer“ gibt es nicht mehr. Durchsucht werden die Seiten samt Skripten ohne Kommentare.
const fs = require('fs');
const path = require('path');
const wurzel = path.join(__dirname, '..', '..');

const ORDNER = ['1x1-trainer', 'knobel', 'jumpnrun', 'jumpnrun/core', 'zahlenjagd'];
const dateien = ORDNER.flatMap(o => fs.readdirSync(path.join(wurzel, o)).filter(d => /\.(html|js)$/.test(d)).map(d => `${o}/${d}`));
// Zeilenkommentare nur am Zeilenanfang oder nach Leerraum: „https://…“ bleibt stehen
const ohneKommentare = t => t.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const lies = d => ohneKommentare(fs.readFileSync(path.join(wurzel, d), 'utf8'));

test('die Suche sieht alle Spiele', () => {
  expect(dateien).toEqual(expect.arrayContaining(['1x1-trainer/index.html', 'knobel/index.html', 'jumpnrun/index.html', 'jumpnrun/core/host.js', 'zahlenjagd/index.html']));
});

test.each(dateien)('%s: kein „So spielst du“, kein „Zurück zum Trainer“', d => {
  expect(lies(d)).not.toMatch(/So spielst du|Zurück zum Trainer|btn-trainer/i);
});

test('jeder Knopf mit „?“ heißt für die Vorlesehilfe „Hilfe“ oder beginnt damit', () => {
  const knoepfe = dateien.flatMap(d => [...lies(d).matchAll(/<button\b([^>]*)>\s*\?\s*<\/button>/g)].map(m => [d, /aria-label="([^"]*)"/.exec(m[1])?.[1]]));
  expect(knoepfe.length).toBeGreaterThanOrEqual(6); // Rechenbereiche, Album, Knobeln zweimal, Zahlenjagd, Reihenwahl
  expect(knoepfe.filter(([, name]) => !/^Hilfe\b/.test(name || ''))).toEqual([]);
});
