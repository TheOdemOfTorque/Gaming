// Firefox auf iPhone und iPad dunkelt Webseiten auf Wunsch selbst ab („Dunkelmodus für Websites“), mit der Bibliothek
// Dark Reader. Das Tages-Thema wurde dabei fast schwarz (Marco, iPad, 27.12.2026). Die App hat eigene dunkle Themen;
// mit diesem Eintrag lässt Dark Reader die Seite in Ruhe: https://github.com/darkreader/darkreader
const fs = require('fs'), path = require('path');

test.each(['1x1-trainer', 'knobel', 'jumpnrun', 'zahlenjagd'])('%s sperrt die automatische Abdunklung im head', ordner => {
  const html = fs.readFileSync(path.join(__dirname, '../..', ordner, 'index.html'), 'utf8');
  expect(html.slice(0, html.indexOf('</head>'))).toMatch(/<meta name="darkreader-lock">/);
});
