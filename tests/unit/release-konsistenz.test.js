// Spec: "Eintippen-Modus Sofortfokus und Auto-Absenden Design", Abschnitt Release,
// dauerhafte Konsistenzregeln. Die Dateien werden als Text gelesen, feste Versionsnummern
// stehen hier bewusst nicht.
// Abgrenzung: changelog.test.js prüft compareVersion/changelogSince mit Beispieldaten,
// sw-cache-cleanup.test.js den ausgewerteten Cache-Namen aller Service Worker. Hier geht es um
// die echten Angaben im Trainer: APP_VERSION, CHANGELOG und Zeile 1 von sw.js.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const TRAINER = path.join(__dirname, '..', '..', '1x1-trainer');
const html = fs.readFileSync(path.join(TRAINER, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(TRAINER, 'sw.js'), 'utf8');

function appVersion() {
  const treffer = html.match(/^const APP_VERSION = '([^']+)';/m);
  return treffer ? treffer[1] : null;
}

// Liest das Array-Literal hinter `const CHANGELOG = ` und wertet es isoliert aus.
function changelog() {
  const start = html.search(/^const CHANGELOG = \[/m);
  if (start < 0) return null;
  const ende = html.indexOf('\n];', start);
  if (ende < 0) return null;
  const literal = html.slice(html.indexOf('[', start), ende + 2);
  return vm.runInNewContext('(' + literal + ')');
}

describe('Release-Konsistenz 1x1-Trainer', () => {
  test('APP_VERSION und CHANGELOG lassen sich aus index.html lesen', () => {
    expect(appVersion()).toMatch(/^\d+\.\d+(\.\d+)?$/);
    const log = changelog();
    expect(Array.isArray(log)).toBe(true);
    expect(log.length).toBeGreaterThan(0);
  });

  test('APP_VERSION ist gleich der Version des obersten CHANGELOG-Eintrags', () => {
    expect(changelog()[0].version).toBe(appVersion());
  });

  test('jeder CHANGELOG-Eintrag hat eine Version und höchstens 5 Zeilen', () => {
    const zuLang = changelog()
      .filter((e) => typeof e.version !== 'string' || !Array.isArray(e.entries)
        || e.entries.length > 5)
      .map((e) => `${e.version}: ${Array.isArray(e.entries) ? e.entries.length : 'keine'} Zeilen`);
    expect(zuLang).toEqual([]);
  });

  test('Zeile 1 von sw.js setzt CACHE auf 1x1-trainer-vNN', () => {
    const zeile1 = sw.split('\n')[0];
    expect(zeile1).toMatch(/^const CACHE = '1x1-trainer-v\d+';/);
  });
});
