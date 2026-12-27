// Icon der Knobelwerkstatt „Zahlenmauer“ (Marco, 27.12.2026): Home-Bildschirm, Tab und Manifest
// zeigen dasselbe Bild, und die Dateien liegen auch offline bereit.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '../../knobel');
const lies = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
const html = lies('index.html');
const kopf = html.slice(0, html.indexOf('</head>'));
const manifest = JSON.parse(lies('manifest.json'));
const assets = [...lies('sw.js').match(/const ASSETS\s*=\s*\[([\s\S]*?)\]/)[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);

// Breite, Höhe und Farbtyp aus dem Kopf der PNG-Datei
function png(p) {
  const b = fs.readFileSync(path.join(dir, p));
  expect(b.toString('latin1', 1, 4)).toBe('PNG');
  return { breite: b.readUInt32BE(16), hoehe: b.readUInt32BE(20), durchsichtig: b[25] === 4 || b[25] === 6 };
}

describe('Icon der Knobelwerkstatt', () => {
  test('Home-Bildschirm auf iPhone und iPad: 180 × 180, vollflächig', () => {
    expect(kopf).toContain('<link rel="apple-touch-icon" href="icon-180.png">');
    expect(png('icon-180.png')).toEqual({ breite: 180, hoehe: 180, durchsichtig: false });
  });

  test('Browser-Tab: SVG, dazu PNG als Ersatz', () => {
    const png32 = kopf.indexOf('<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png">');
    const svg = kopf.indexOf('<link rel="icon" type="image/svg+xml" href="favicon.svg">');
    expect(png32).toBeGreaterThan(-1);
    expect(svg).toBeGreaterThan(png32); // bei gleicher Eignung gewinnt der letzte Eintrag
    expect(png('favicon-32.png')).toMatchObject({ breite: 32, hoehe: 32 });
    expect(lies('favicon.svg')).toMatch(/^<svg /);
  });

  test('Manifest: Bilder vollflächig (maskable), Farben wie der Hintergrund der Werkstatt', () => {
    expect(manifest.icons.map((i) => i.src)).toEqual(['icon-192.png', 'icon-512.png']);
    expect(png('icon-192.png')).toEqual({ breite: 192, hoehe: 192, durchsichtig: false });
    expect(png('icon-512.png')).toEqual({ breite: 512, hoehe: 512, durchsichtig: false });
    const nacht = html.match(/--nacht:\s*(#[0-9a-f]{6})/)[1];
    expect(manifest.background_color).toBe(nacht);
    expect(manifest.theme_color).toBe(nacht);
    expect(kopf).toContain(`<meta name="theme-color" content="${nacht}">`);
  });

  test('alle Icons liegen auch offline bereit', () => {
    for (const p of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'favicon.svg', 'favicon-32.png']) expect(assets).toContain('./' + p);
  });

  test('eigenes Bild, nicht das des Rechenhelden', () => {
    for (const p of ['icon-192.png', 'icon-512.png']) {
      expect(fs.readFileSync(path.join(dir, p)).equals(fs.readFileSync(path.join(dir, '../1x1-trainer', p)))).toBe(false);
    }
  });
});
