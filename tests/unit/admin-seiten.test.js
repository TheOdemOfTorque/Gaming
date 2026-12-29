// Verwaltung: die Dateien selbst (AB4, AB6, AB7, AB19). Spec: Admin-Seite Design, Abschnitt 4 „Schutz der Seiten“ und AD23.
const fs = require('fs');
const path = require('path');
const { pruefwert, SEITEN } = require('../../scripts/admin-pruefwerte.js');
const ORDNER = path.join(__dirname, '../../1x1-trainer');
const lies = datei => fs.readFileSync(path.join(ORDNER, datei), 'utf8');

test('es gibt genau zwei Seiten', () => expect(SEITEN).toEqual(['admin.html', 'super-admin.html']));

describe.each(['admin.html', 'super-admin.html'])('%s', seite => {
  const html = lies(seite);
  const verweise = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  const eigene = verweise.filter(v => /\.(js|css)\b/.test(v));

  test('Skripte und Stil tragen den Prüfwert ihres Inhalts, sonst „node scripts/admin-pruefwerte.js“ ausführen', () => {
    expect(eigene.length).toBeGreaterThan(2);
    for (const v of eigene) {
      const [datei, wert] = v.split('?v=');
      expect([datei, wert]).toEqual([datei, pruefwert(lies(datei))]);
    }
  });
  test('kein Skript, kein Ereignis und kein Stil im HTML, ohne Skript bleibt die Seite leer', () => {
    expect(html).not.toMatch(/\son\w+\s*=|javascript:|\sstyle\s*=|<style/i);
    expect([...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1])).toEqual(eigene.filter(v => /\.js/.test(v)).map(() => ''));
    expect(/<body>([\s\S]*)<\/body>/.exec(html)[1].replace(/<[^>]*>/g, '').trim()).toBe('');
  });
  test('Regel für Skripte und Verbindungen, keine Suchmaschinen, kein Dark Reader', () => {
    const csp = Object.fromEntries(/http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1].split(';').map(t => t.trim().split(/\s+/)).map(([n, ...w]) => [n, w.join(' ')]));
    expect(csp).toEqual({ 'default-src': "'none'", 'script-src': "'self'", 'style-src': "'self'", 'font-src': "'self'", 'img-src': "'self'",
      'connect-src': 'https://1x1-api.marco-moebus.workers.dev', 'base-uri': "'none'", 'form-action': "'none'" });
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.search(/<(script|link)\b/));
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('<meta name="darkreader-lock">');
  });
});

test('App und admin.html nennen die Seite für den Betreiber nicht', () => {
  for (const datei of ['index.html', 'admin.html', 'manifest.json', 'sw.js']) expect(lies(datei)).not.toMatch(/super-admin/);
  expect(lies('sw.js')).not.toMatch(/admin-|admin\.css|ignoreSearch/); // die App hebt Dateien der Verwaltung nicht auf
});
test('Namen kommen nie als HTML in die Seite', () => {
  for (const datei of fs.readdirSync(ORDNER).filter(d => /^admin-.*\.js$/.test(d))) expect(lies(datei)).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
});
