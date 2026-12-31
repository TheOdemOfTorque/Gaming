// Sperrt das Release (Spec „Gruppen schützen Design“, G-20): Auf der Datenschutzseite fehlen noch Angaben von Marco.
// Läuft mit `npm run test:release` und auf GitHub bei jedem Pull Request nach main, nicht mit den Unit-Tests.
const fs = require('fs');
const path = require('path');

test('Die Datenschutzseite hat keine offenen Stellen mehr', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8');
  const seite = /<div id="datenschutz-text"[\s\S]*?<button/.exec(html)[0];
  expect(seite).toContain('Wer verantwortlich ist');
  expect(seite.match(/\[OFFEN[^\]]*\]?/g) || []).toEqual([]);
});
