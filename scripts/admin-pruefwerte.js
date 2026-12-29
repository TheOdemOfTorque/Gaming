// Trägt in die Seiten der Verwaltung den Prüfwert jeder Skript- und Stildatei ein (admin-kern.js?v=…).
// So lädt der Browser nach einer Änderung nie eine alte Datei zu einer neuen Seite. Aufruf: node scripts/admin-pruefwerte.js
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ORDNER = path.join(__dirname, '../1x1-trainer');
const SEITEN = ['admin.html', 'super-admin.html'];
const pruefwert = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);

function eintragen() {
  for (const seite of SEITEN) {
    const pfad = path.join(ORDNER, seite);
    const html = fs.readFileSync(pfad, 'utf8').replace(/((?:src|href)=")([\w-]+\.(?:js|css))(?:\?v=\w*)?"/g,
      (_, vor, datei) => `${vor}${datei}?v=${pruefwert(fs.readFileSync(path.join(ORDNER, datei), 'utf8'))}"`);
    fs.writeFileSync(pfad, html);
  }
}
module.exports = { pruefwert, SEITEN };
if (require.main === module) eintragen();
