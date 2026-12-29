// Alle Spiele und die Verwaltung liegen unter derselben Adresse. Ein verändertes Skript von einem
// fremden Server könnte dort auf Spielstände und Anmeldungen zugreifen. Deshalb lädt jede Seite
// fremde Skripte und Stylesheets nur in fester Version und mit Prüfwert (integrity).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const WURZEL = path.join(__dirname, '../..');
const seiten = execFileSync('git', ['ls-files', '-z', '*.html'], { cwd: WURZEL, encoding: 'utf8' })
  .split('\0').filter(p => p && !p.startsWith('tests/') && !p.startsWith('docs/'));

const fremde = seiten.flatMap(seite => {
  const html = fs.readFileSync(path.join(WURZEL, seite), 'utf8');
  return (html.match(/<(?:script|link)\b[^>]*>/gi) || [])
    .filter(tag => /^<script/i.test(tag) || /\brel=["']?stylesheet/i.test(tag))
    .filter(tag => /\b(?:src|href)=["']?(?:https?:)?\/\//i.test(tag))
    .map(tag => [seite, tag]);
});

test('die Suche findet das fremde Skript von prime-empire', () => {
  expect(fremde.map(([seite]) => seite)).toContain('prime-empire/index.html');
});

test.each(fremde)('%s: fremde Datei nur mit fester Version und Prüfwert', (_seite, tag) => {
  expect(tag).toMatch(/\/\/[^"']+@\d+\.\d+\.\d+\//);
  expect(tag).toMatch(/\bintegrity="sha(?:384-[A-Za-z0-9+/]{64}|512-[A-Za-z0-9+/]{86}==)"/);
  expect(tag).toMatch(/\bcrossorigin="anonymous"/);
});
