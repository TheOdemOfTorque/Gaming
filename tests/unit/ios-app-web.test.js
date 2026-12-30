// Die iOS-App liefert die Spieldateien mit. Fehlt eine, bleibt ein Spiel auf dem iPhone leer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { kopiereWeb } = require('../../ios-app/kopiere-web');

const REPO = path.join(__dirname, '../..');
const SPIELE = ['1x1-trainer', 'knobel', 'jumpnrun', 'zahlenjagd'];
let ziel;

beforeEach(() => { ziel = fs.mkdtempSync(path.join(os.tmpdir(), 'ios-web-')); });
afterEach(() => { fs.rmSync(ziel, { recursive: true, force: true }); });

const alleDateien = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter(e => e.isFile()).map(e => path.relative(dir, path.join(e.parentPath, e.name)));

test.each(SPIELE)('%s: jede eingebundene Datei liegt in der App', spiel => {
  kopiereWeb(REPO, ziel);
  const html = fs.readFileSync(path.join(ziel, spiel, 'index.html'), 'utf8');
  const verweise = [
    ...[...html.matchAll(/<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(m => m[1]),
    ...[...html.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(m => m[1]),
    ...[...html.matchAll(/'(\.\.\/[\w-]+\/index\.html)'/g)].map(m => m[1]),
  ].filter(v => !/^(data:|#|https?:)/.test(v));
  expect(verweise.length).toBeGreaterThan(0);
  const fehlend = verweise.filter(v => !fs.existsSync(path.join(ziel, spiel, v.split(/[?#]/)[0])));
  expect(fehlend).toEqual([]);
});

test('die Startseite der App führt zum Trainer', () => {
  kopiereWeb(REPO, ziel);
  const start = fs.readFileSync(path.join(ziel, 'index.html'), 'utf8');
  const adresse = start.match(/location\.replace\('([^']+)'\)/)[1];
  expect(adresse).toBe('1x1-trainer/index.html');
  expect(fs.existsSync(path.join(ziel, adresse))).toBe(true);
});

test('Service Worker und der Hinweis für Betreuende kommen nicht in die App', () => {
  expect(alleDateien(path.join(REPO, '1x1-trainer')).filter(d => /admin/.test(d))).toEqual(['admin.html']);
  kopiereWeb(REPO, ziel);
  expect(alleDateien(ziel).filter(d => /(^|[\\/])sw\.js$|admin/.test(d))).toEqual([]);
});

test('Dateien aus einem früheren Bau verschwinden', () => {
  fs.mkdirSync(path.join(ziel, 'knobel'));
  fs.writeFileSync(path.join(ziel, 'knobel', 'alt.js'), '');
  kopiereWeb(REPO, ziel);
  expect(fs.existsSync(path.join(ziel, 'knobel', 'alt.js'))).toBe(false);
});

test('meldet die Version der Web-App', () => {
  const html = fs.readFileSync(path.join(REPO, '1x1-trainer/index.html'), 'utf8');
  expect(kopiereWeb(REPO, ziel)).toBe(html.match(/const APP_VERSION\s*=\s*['"]([\d.]+)['"]/)[1]);
});

// „Spielstand wiederherstellen“ öffnet das iOS-Menü, das auch die Kamera anbietet. Ohne diese Texte
// beendet iOS die App beim Zugriff.
test.each(['NSCameraUsageDescription', 'NSMicrophoneUsageDescription'])('Info.plist erklärt %s', schluessel => {
  const plist = fs.readFileSync(path.join(REPO, 'ios-app/ios/App/App/Info.plist'), 'utf8');
  expect(plist).toMatch(new RegExp(`<key>${schluessel}</key>\\s*<string>[^<]{10,}</string>`));
});
