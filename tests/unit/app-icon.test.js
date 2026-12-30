// App-Icons (Marco, 27.12.2026): „Heldengesicht“ für den Rechenhelden, „Zahlenmauer“ für die
// Knobelwerkstatt. Home-Bildschirm, Tab und Manifest zeigen dasselbe Bild, auch offline.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const APPS = [
  {
    ordner: '1x1-trainer', name: 'Rechenheld', quelle: 'app-icon.svg',
    grund: (html) => html.match(/data-thema="?tag"?\][^{]*\{[^}]*?--grund:\s*(#[0-9a-f]{6})/)[1], // Thema Tag
    // Prüfsummen der freigegebenen Bilder. Neues Bild von der Gestaltung: ansehen, dann hier anpassen.
    bilder: {
      'icon-180.png': '068a8b0653b177cb',
      'icon-192.png': 'd1d24dccd4f7945b',
      'icon-512.png': 'c76fe2743f2efe9c',
      'favicon-32.png': 'bde865dc9720a6ae',
      'favicon.svg': '56d6afa7ca3dec59',
    },
  },
  {
    ordner: 'knobel', name: 'Knobelwerkstatt', quelle: 'knobel-icon.svg',
    grund: (html) => html.match(/--nacht:\s*(#[0-9a-f]{6})/)[1],
    bilder: {
      'icon-180.png': '3350e3af7cce5675',
      'icon-192.png': 'd8575f3701b68bf1',
      'icon-512.png': '90192b576e3ccba7',
      'favicon-32.png': 'a61ddf61ff4fea19',
      'favicon.svg': '5832742bc9993221',
    },
  },
];

describe.each(APPS)('App-Icon $name', ({ ordner, quelle, grund, bilder }) => {
  const dir = path.join(__dirname, '../..', ordner);
  const lies = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
  const html = lies('index.html');
  const kopf = html.slice(0, html.indexOf('</head>'));
  const manifest = JSON.parse(lies('manifest.json'));

  // Größe und Farbtyp aus dem Kopf der PNG-Datei
  const png = (p) => {
    const b = fs.readFileSync(path.join(dir, p));
    expect(b.toString('latin1', 1, 4)).toBe('PNG');
    return { groesse: `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`, durchsichtig: b[25] === 4 || b[25] === 6 };
  };

  test.each(Object.entries(bilder))('%s ist das freigegebene Bild', (datei, summe) => {
    const b = fs.readFileSync(path.join(dir, datei));
    expect(crypto.createHash('sha256').update(b).digest('hex').slice(0, 16)).toBe(summe);
  });

  test('Home-Bildschirm auf iPhone und iPad: 180 × 180, vollflächig', () => {
    expect(kopf).toContain('<link rel="apple-touch-icon" href="icon-180.png">');
    expect(png('icon-180.png')).toEqual({ groesse: '180x180', durchsichtig: false });
  });

  test('Browser-Tab: SVG, dazu PNG als Ersatz', () => {
    const png32 = kopf.indexOf('<link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png">');
    const svg = kopf.indexOf('<link rel="icon" type="image/svg+xml" href="favicon.svg">');
    expect(png32).toBeGreaterThan(-1);
    expect(svg).toBeGreaterThan(png32); // bei gleicher Eignung gewinnt der letzte Eintrag
    expect(png('favicon-32.png').groesse).toBe('32x32');
  });

  test('Manifest ist verlinkt und nennt die Bilder mit echter Größe, vollflächig (maskable)', () => {
    expect(kopf).toContain('<link rel="manifest" href="manifest.json">');
    expect(manifest.icons.map((i) => i.src)).toEqual(['icon-192.png', 'icon-512.png']);
    for (const i of manifest.icons) {
      expect(png(i.src)).toEqual({ groesse: i.sizes, durchsichtig: false });
      expect(i).toMatchObject({ type: 'image/png', purpose: 'any maskable' });
    }
    expect(manifest.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512']);
  });

  test('Manifestfarben passen zum Hintergrund der App', () => {
    expect(manifest.background_color).toBe(grund(html));
    expect(manifest.theme_color).toBe(grund(html));
  });

  test('alle Icons liegen auch offline bereit', () => {
    const assets = [...lies('sw.js').match(/const ASSETS\s*=\s*\[([\s\S]*?)\]/)[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const p of Object.keys(bilder)) expect(assets).toContain('./' + p);
  });

  test('die Quelle liegt im Repo', () => {
    expect(fs.readFileSync(path.join(__dirname, '../../scripts', quelle), 'utf8')).toMatch(/^<svg [\s\S]*<\/svg>\s*$/);
  });
});

test('Rechenheld: der Stern des alten Logos ist aus dem Seitentitel weg', () => {
  expect(fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8')).toContain('<title>Rechenheld</title>');
});

test('Knobelwerkstatt: die Statusleiste hat die Farbe des Hintergrunds', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../knobel/index.html'), 'utf8');
  expect(html).toContain(`<meta name="theme-color" content="${html.match(/--nacht:\s*(#[0-9a-f]{6})/)[1]}">`);
});
