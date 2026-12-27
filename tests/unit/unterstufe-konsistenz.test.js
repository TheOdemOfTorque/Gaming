// Klasse 5 und 6: Die Liste der Bereiche steht in logic.js, unterstufe-logic.js, profil-logic.js und
// index.html. Dieser Test hält sie gleich (Review-Befund zu Feature 1).
const fs = require('fs');
const path = require('path');
const { PM_BEREICHE } = require('../../1x1-trainer/logic.js');
const U = require('../../1x1-trainer/unterstufe-logic.js');
const P = require('../../1x1-trainer/profil-logic.js');

const html = fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8');

test('PM_BEREICHE = Plus, Minus und alle Bereiche aus unterstufe-logic.js', () => {
  expect(PM_BEREICHE).toEqual(['plus', 'minus', ...U.BEREICHE]);
});

describe.each(U.BEREICHE)('Bereich %s', (b) => {
  test('inhalteFuer liefert ihn (ohne Klasse sichtbar, voreingestellt ⊆ sichtbar ⊆ Pakete)', () => {
    const inh = P.inhalteFuer(null, new Date('2026-10-01T12:00:00'))[b];
    expect(inh.sichtbar).toEqual(U.PAKETE_JE_BEREICH[b]);
    inh.voreingestellt.forEach((p) => expect(inh.sichtbar).toContain(p));
    expect(inh.voreingestellt.length).toBeGreaterThan(0);
  });
  test('jedes Paket hat Titel und Beispiel für den Bereich', () => {
    U.PAKETE_JE_BEREICH[b].forEach((p) => {
      expect(U.PAKET_INFO[p].titel).toBeTruthy();
      expect(U.PAKET_INFO[p].beispiel[b]).toBeTruthy();
    });
  });
  test('Erklärung mit Beispielaufgabe', () => {
    const e = U.ERKLAERUNG[b];
    expect(e.satz).toBeTruthy();
    expect(e.beispiel.choices).toContain(e.beispiel.ans);
    expect(new Set(e.beispiel.choices.map(U.formatZahl)).size).toBe(4);
  });
  test('index.html: Kachel, Eintrag in PAKET_BEREICHE und Farben in beiden Themen', () => {
    expect(html).toContain(`id="kachel-${b}" onclick="oeffnePM('${b}')"`);
    expect(html).toMatch(new RegExp(`\\n  ${b}:\\s+\\{ name: '`));
    expect(html.match(new RegExp(`--${b}: #[0-9a-f]{6}; --${b}-grund: #[0-9a-f]{6}; --${b}-text: #[0-9a-f]{6};`, 'g'))).toHaveLength(2);
    expect(html).toContain(`.k-${b}, #screen-pm[data-bereich="${b}"], #screen-game[data-bereich="${b}"], #erklaer-modal[data-bereich="${b}"]`);
  });
  test('Kontrast Schrift auf Kachelfläche mindestens 4,5 : 1 (WCAG AA) in beiden Themen', () => {
    const lum = (hex) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const re = new RegExp(`--${b}-grund: (#[0-9a-f]{6}); --${b}-text: (#[0-9a-f]{6});`, 'g');
    let m, n = 0;
    while ((m = re.exec(html))) {
      const [l1, l2] = [lum(m[1]), lum(m[2])].sort((x, y) => y - x);
      expect((l1 + 0.05) / (l2 + 0.05)).toBeGreaterThanOrEqual(4.5);
      n++;
    }
    expect(n).toBe(2);
  });
});

// Kennt der Server einen Bereich nicht, lehnt er die Blitz-Runde ab und sie ist verloren.
test('Server und Verwaltungsseite kennen dieselben Bereiche wie die App', () => {
  const lies = (datei) => fs.readFileSync(path.join(__dirname, '../..', datei), 'utf8');
  const alle = ['einmaleins', ...PM_BEREICHE];
  const server = /const BLITZ_BEREICHE = \[([^\]]*)\]/.exec(lies('cloudflare/worker.js'))[1];
  expect([...server.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual(alle);
  const auswahl = /<select id="lb-bereich-select"[\s\S]*?<\/select>/.exec(lies('1x1-trainer/admin.html'))[0];
  expect([...auswahl.matchAll(/value="(\w+)"/g)].map((m) => m[1])).toEqual(alle);
});
