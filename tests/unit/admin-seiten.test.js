// Verwaltung unter eigenen Adressen: die fertigen Dateien und was im öffentlichen Repo steht
// (AB4, AB6, AB7, AB19 bis AB22). Spec: Admin-Seite Design, Abschnitt 3.0 und AD6 bis AD6b, AD18, AD23.
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { baue } = require('../../_verwaltung/baue');

const REPO = path.join(__dirname, '../..'), ZIEL = fs.mkdtempSync(path.join(os.tmpdir(), 'verwaltung-'));
const GRUPPE = path.join(ZIEL, 'gruppe'), BETREIBER = path.join(ZIEL, 'betreiber');
const GRUPPENSEITE = 'https://rechenheld-gruppe.marco-moebus.workers.dev/';
const lies = (...teile) => fs.readFileSync(path.join(...teile), 'utf8');
const liste = ordner => fs.readdirSync(ordner, { recursive: true }).map(String).filter(d => fs.statSync(path.join(ordner, d)).isFile()).sort();
beforeAll(() => baue(ZIEL));
afterAll(() => fs.rmSync(ZIEL, { recursive: true, force: true }));

// Alle Dateien, die im Repo stehen oder beim nächsten Commit dazukämen
const dateien = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1e8 })
  .split('\0').filter(d => d && fs.existsSync(path.join(REPO, d)) && fs.statSync(path.join(REPO, d)).isFile());
// Fundstellen nur als „Datei:Zeile“: Die Protokolle auf GitHub sind öffentlich, der Fund selbst darf dort nie stehen.
const stellen = (namen, trifft) => namen.flatMap(d => lies(REPO, d).split('\n').flatMap((z, i) => (trifft(z) ? [`${d}:${i + 1}`] : [])));
const fremdeAdresse = zeile => [...zeile.matchAll(/([\w-]+)\.[\w-]+\.workers\.dev/gi)].some(m => !['1x1-api', 'rechenheld-gruppe'].includes(m[1].toLowerCase()));

describe('Die Gruppenseite für Betreuende', () => {
  test('besteht genau aus diesen Dateien', () => expect(liste(GRUPPE)).toEqual(['_headers', 'favicon.svg', 'fonts/nunito.woff2', 'gruppe.js', 'index.html', 'kern.js', 'seite.css', 'seite.js']));
  test('verrät nichts über die Verwaltung', () => {
    for (const d of liste(GRUPPE).filter(x => !/woff2$/.test(x))) expect([d, /Alle Gruppen|super|_verwaltung|master|betreiber|uebersicht/i.test(lies(GRUPPE, d))]).toEqual([d, false]);
  });
  test('ist in der Verwaltung dieselbe, bis auf den Weg zurück', () => {
    for (const d of liste(GRUPPE).filter(x => x !== 'index.html')) expect([d, fs.readFileSync(path.join(GRUPPE, d)).equals(fs.readFileSync(path.join(BETREIBER, d)))]).toEqual([d, true]);
    const mehr = lies(BETREIBER, 'gruppe.html').split('\n').filter(z => !lies(GRUPPE, 'index.html').split('\n').includes(z));
    expect(mehr).toEqual([expect.stringMatching(/^<script src="\/betreiber\.js\?v=\w{12}" defer><\/script>$/)]);
  });
});

test('Die Verwaltung hat die Übersicht und die Kopie der Gruppenseite', () => {
  expect(liste(BETREIBER)).toEqual([...liste(GRUPPE), 'betreiber.js', 'gruppe.html', 'uebersicht.js'].sort());
});
test('Ein neuer Bau lässt keine alten Dateien liegen', () => {
  const ziel = path.join(ZIEL, 'zweimal');
  baue(ziel);
  fs.writeFileSync(path.join(ziel, 'gruppe/alt.js'), '');
  baue(ziel);
  expect(liste(path.join(ziel, 'gruppe'))).toEqual(liste(GRUPPE));
});

describe.each([['gruppe', 'index.html'], ['betreiber', 'index.html'], ['betreiber', 'gruppe.html']])('%s/%s', (ordner, seite) => {
  let html, eigene;
  beforeAll(() => {
    html = lies(ZIEL, ordner, seite);
    eigene = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(v => /\.(js|css)\b/.test(v));
  });
  test('Skripte und Stil tragen den Prüfwert ihres Inhalts', () => {
    expect(eigene.length).toBeGreaterThan(3);
    for (const v of eigene) {
      const [datei, wert] = v.split('?v=');
      expect([datei, wert]).toEqual([datei, crypto.createHash('sha256').update(lies(ZIEL, ordner, datei)).digest('hex').slice(0, 12)]);
    }
  });
  test('kein Skript, kein Ereignis und kein Stil im HTML, ohne Skript bleibt die Seite leer', () => {
    expect(html).not.toMatch(/\son\w+\s*=|javascript:|\sstyle\s*=|<style|\{\{/i);
    expect([...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1])).toEqual(eigene.filter(v => /\.js/.test(v)).map(() => ''));
    expect(/<body>([\s\S]*)<\/body>/.exec(html)[1].trim()).toBe('');
  });
  test('keine Suchmaschinen, kein Dark Reader', () => {
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('<meta name="darkreader-lock">');
  });
});

test.each(['gruppe', 'betreiber'])('%s: Die Kopfzeilen gelten für jeden Pfad', ordner => {
  const [muster, ...zeilen] = lies(ZIEL, ordner, '_headers').trim().split('\n');
  expect(muster).toBe('/*');
  const kopf = Object.fromEntries(zeilen.map(z => /^ {2}([\w-]+): (.+)$/.exec(z).slice(1)));
  expect(Object.fromEntries(kopf['Content-Security-Policy'].split('; ').map(t => t.split(/ (.*)/).slice(0, 2)))).toEqual({
    'default-src': "'none'", 'script-src': "'self'", 'style-src': "'self'", 'font-src': "'self'", 'img-src': "'self'",
    'connect-src': 'https://1x1-api.marco-moebus.workers.dev', 'base-uri': "'none'", 'form-action': "'none'", 'frame-ancestors': "'none'" });
  expect(kopf).toMatchObject({ 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
});
test('Namen kommen nie als HTML in die Seite, kein Service Worker', () => {
  for (const d of liste(BETREIBER).filter(x => /\.js$/.test(x))) expect(lies(BETREIBER, d)).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|serviceWorker/);
});

describe('Im öffentlichen Repo', () => {
  test('stehen nur die Adressen des Servers und der Gruppenseite', () => {
    const boese = 'andere-seite.marco-moebus.workers' + '.dev';
    for (const z of [boese, boese.toUpperCase(), `x https://${boese}/y`]) expect(fremdeAdresse(z)).toBe(true);
    expect(fremdeAdresse(`${GRUPPENSEITE} https://1x1-api.marco-moebus.workers.dev/api`)).toBe(false);
    expect(stellen(dateien, fremdeAdresse)).toEqual([]);
  });
  test('trägt die Verwaltung in wrangler nur einen Platzhalter als Namen', () => {
    const name = d => /^name = "(.*)"$/m.exec(lies(REPO, '_verwaltung', d))[1];
    // Ohne Fund in der Meldung, siehe oben
    expect([name('wrangler.gruppe.toml') === 'rechenheld-gruppe', name('wrangler.betreiber.toml') === 'name-beim-bereitstellen-angeben']).toEqual([true, true]);
  });
  test('liegen ihre Dateien nur in _verwaltung/, das GitHub Pages wegen des Unterstrichs nicht ausliefert', () => {
    expect(dateien.filter(d => /(^|\/)\.nojekyll$/.test(d))).toEqual([]);
    for (const d of dateien.filter(x => /(^|\/)_config\.ya?ml$/.test(x))) expect(lies(REPO, d)).not.toMatch(/_verwaltung/);
    const aussen = dateien.filter(d => /\.(js|html|css)$/.test(d) && !/^(_verwaltung|tests|cloudflare)\//.test(d));
    expect(aussen).toContain('1x1-trainer/admin.html');
    expect(stellen(aussen, z => /\/api\/super\/|super-admin/.test(z))).toEqual([]);
  });
  test('nennt die App die Seiten der Verwaltung nicht', () => {
    const app = dateien.filter(d => /^(1x1-trainer|knobel|jumpnrun|zahlenjagd)\/.*\.(js|html|css|json)$/.test(d));
    expect(app.length).toBeGreaterThan(20);
    expect(stellen(app, z => /Alle Gruppen|super-admin|_verwaltung/.test(z))).toEqual([]);
    expect(stellen(app.filter(d => d !== '1x1-trainer/admin.html'), z => /rechenheld-gruppe/.test(z))).toEqual([]);
    expect(lies(REPO, '1x1-trainer/sw.js')).not.toMatch(/admin/);
  });
});

test('Die alte Adresse admin.html zeigt nur den Hinweis mit einem Link zur Gruppenseite', () => {
  const html = lies(REPO, '1x1-trainer/admin.html');
  expect([...html.matchAll(/href="([^"]+)"/g)].map(m => m[1])).toEqual([GRUPPENSEITE]);
  expect(html).not.toMatch(/<script|<input|<form|1x1-api/i);
  const satz = t => html.match(new RegExp(`<${t}[^>]*>([^<]+)</${t}>`))[1];
  expect([satz('h1'), satz('p'), satz('a')]).toEqual(['Diese Seite ist umgezogen',
    'Betreust du eine Rechenheld-Gruppe? Dann melde dich ab jetzt auf der neuen Seite an. Dein Gruppen-Code und deine Admin-PIN bleiben gleich.', 'Zur Gruppenseite']);
  expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
});
