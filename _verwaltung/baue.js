// Baut aus quellen/ zwei fertige Ordner für zwei getrennte Adressen bei Cloudflare:
//   fertig/gruppe/     Gruppenseite für Betreuende. Sie darf nichts über die Verwaltung verraten.
//   fertig/betreiber/  Verwaltung: Übersicht aller Gruppen und eine Kopie der Gruppenseite mit dem Weg zurück.
//                      Die Kopie ist nötig, weil die Anmeldung im sessionStorage nur für eine Adresse gilt.
// wrangler ruft das Skript vor jedem Bereitstellen selbst auf, die Tests bauen in einen eigenen Ordner.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const QUELLEN = path.join(__dirname, 'quellen'), APP = path.join(__dirname, '../1x1-trainer');
const SERVER = 'https://1x1-api.marco-moebus.workers.dev';
const KOPFZEILEN = {
  'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src ${SERVER}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};
const GRUPPE = ['kern.js', 'seite.js', 'gruppe.js'];
const ORDNER = {
  gruppe: { 'index.html': GRUPPE },
  betreiber: { 'index.html': ['kern.js', 'seite.js', 'uebersicht.js'], 'gruppe.html': ['kern.js', 'seite.js', 'betreiber.js', 'gruppe.js'] },
};

function baue(ziel) {
  for (const [name, seiten] of Object.entries(ORDNER)) {
    const ordner = path.join(ziel, name);
    fs.rmSync(ordner, { recursive: true, force: true });
    fs.mkdirSync(path.join(ordner, 'fonts'), { recursive: true });
    fs.writeFileSync(path.join(ordner, '_headers'), `/*\n${Object.entries(KOPFZEILEN).map(([k, v]) => `  ${k}: ${v}\n`).join('')}`);
    for (const datei of ['favicon.svg', 'fonts/nunito.woff2']) fs.copyFileSync(path.join(APP, datei), path.join(ordner, datei));
    for (const datei of new Set(['seite.css', ...Object.values(seiten).flat()])) fs.copyFileSync(path.join(QUELLEN, datei), path.join(ordner, datei));
    // Mit dem Prüfwert im Verweis lädt der Browser nie eine alte Datei zu einer neuen Seite.
    const verweis = datei => `/${datei}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(ordner, datei))).digest('hex').slice(0, 12)}`;
    const vorlage = fs.readFileSync(path.join(QUELLEN, 'seite.html'), 'utf8');
    for (const [seite, skripte] of Object.entries(seiten)) {
      fs.writeFileSync(path.join(ordner, seite), vorlage
        .replace('{{STIL}}', verweis('seite.css'))
        .replace('{{SKRIPTE}}', skripte.map(s => `<script src="${verweis(s)}" defer></script>`).join('\n')));
    }
  }
}
module.exports = { baue };
if (require.main === module) baue(path.join(__dirname, 'fertig'));
