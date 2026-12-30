// Vorgegebene Zahlen in den Rechenkäfigen (Marco, Gerätecheck 2.20): farblich abgesetzt, nicht als Aufgabe geschrieben.
// Spec „Vorgegebene Zahlen in Rechenkäfigen Design“, EK1 bis EK8.
const { test, expect } = require('./fixtures');
const { spiel, zweiBilder, start, oeffne, feld, taste } = require('./helfer/brett');
const L = require('../../knobel/knobel-logic.js');
test.use({ serviceWorkers: 'block' });

const vorgaben = p => p.kaefige.filter(k => k.op === '=').map(k => k.zellen[0]);
// Startzahl mit mindestens einem vorgegebenen Feld
const seedMit = (stufe, ab = 1) => { for (let s = ab; ; s++) if (vorgaben(L.generatePuzzle('kaefige', stufe, s)).length) return s; };
const zelle = (page, [r, c]) => spiel(page).locator(`#board [data-r="${r}"][data-c="${c}"]`);
const streifen = page => spiel(page).locator('#streifen');

// Kontrast der Zahl zum eigenen Grund; ein Schleier (box-shadow) würde die Rechnung verfälschen und ist deshalb verboten.
const ansicht = l => l.evaluate(e => {
  const s = getComputedStyle(e), zahlen = f => f.match(/[\d.]+/g).map(Number);
  const hell = f => { const [r, g, b] = zahlen(f).map(x => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const [a, b] = [hell(s.color), hell(s.backgroundColor)].sort((x, y) => y - x);
  return { rand: `${s.borderTopWidth} ${s.borderTopColor}`, grund: s.backgroundColor, schrift: s.color, schleier: s.boxShadow, kontrast: (a + 0.05) / (b + 0.05) };
});

for (const stufe of [1, 2, 3, 4, 5]) {
  test(`EK1, EK2, EK6: Vorgegebene Zahlen stehen ohne Schildchen auf eigenem Grund (Stufe ${stufe})`, async ({ page }) => {
    await start(page, 390, 844);
    const seed = seedMit(stufe), p = L.generatePuzzle('kaefige', stufe, seed);
    const frei = await oeffne(page, 'kaefige', stufe, seed);
    const grundFrei = (await ansicht(zelle(page, frei[0]))).grund;
    for (const z of vorgaben(p)) {
      const wert = p.loesung[z[0]][z[1]];
      await expect(zelle(page, z)).toHaveText(String(wert));
      await expect(zelle(page, z).locator('.chip')).toHaveCount(0);
      await expect(zelle(page, z)).toHaveAttribute('aria-label', `Zeile ${z[0] + 1}, Spalte ${z[1] + 1}, vorgegeben ${wert}`);
      const a = await ansicht(zelle(page, z));
      expect(a.grund).not.toBe(grundFrei);
      expect(a.schleier).toBe('none');
      expect(a.kontrast).toBeGreaterThanOrEqual(4.5);
    }
    await expect(spiel(page).locator('#board .chip')).toHaveCount(p.kaefige.length - vorgaben(p).length);
  });
}

const stand = page => page.evaluate(() => JSON.parse(localStorage.getItem('henry_knobel')).laufend);
const NUR_SATZ = 'Diese Zahl ist vorgegeben.';
// Wählt ein vorgegebenes Feld mit den Pfeiltasten: vom Nachbarfeld aus einen Schritt.
async function mitPfeil(page, z, frei) {
  const wege = [[0, 1, 'ArrowLeft'], [0, -1, 'ArrowRight'], [1, 0, 'ArrowUp'], [-1, 0, 'ArrowDown']];
  const [dr, dc, pfeil] = wege.find(([dr, dc]) => frei.some(f => f[0] === z[0] + dr && f[1] === z[1] + dc));
  await feld(page, [z[0] + dr, z[1] + dc]);
  await page.keyboard.press(pfeil);
}
for (const [wie, waehle] of [['Antippen', (page, z) => feld(page, z)], ['Pfeiltasten', mitPfeil]]) {
  test(`EK3: Ein vorgegebenes Feld lässt sich auswählen und nicht ändern (${wie})`, async ({ page }) => {
    await start(page, 390, 844);
    const seed = seedMit(3), p = L.generatePuzzle('kaefige', 3, seed), [z] = vorgaben(p), wert = p.loesung[z[0]][z[1]], andere = wert === 1 ? 2 : 1;
    const frei = await oeffne(page, 'kaefige', 3, seed);
    await spiel(page).locator('#t-notes').focus(); // die Tasten sollen im Spiel ankommen
    await feld(page, frei[0]); await taste(page, frei[0][2]);
    await expect.poll(async () => (await stand(page)).eingabe[frei[0][0]][frei[0][1]]).toBe(frei[0][2]);
    const vorher = await stand(page);
    await waehle(page, z, frei);
    await expect(zelle(page, z)).toHaveClass(/\bsel\b/);
    await expect(streifen(page)).toHaveText(NUR_SATZ);
    const a = await ansicht(zelle(page, z));
    expect(a.schleier).toBe('none');
    expect(a.kontrast).toBeGreaterThanOrEqual(4.5);
    await taste(page, andere);
    await page.keyboard.press(String(andere));
    await taste(page, 'del');
    await spiel(page).locator('#t-notes').click();
    await taste(page, andere);
    await spiel(page).locator('#t-notes').click();
    await expect(zelle(page, z)).toHaveText(String(wert));
    await expect(streifen(page)).toHaveText(NUR_SATZ);
    await page.evaluate(() => document.getElementById('game-frame').contentDocument.dispatchEvent(new Event('visibilitychange')));
    const nachher = await stand(page);
    expect([nachher.eingabe, nachher.notizen]).toEqual([vorher.eingabe, vorher.notizen]);
    await spiel(page).locator('#t-undo').click(); // nimmt die eigene Zahl zurück, nicht einen unsichtbaren Schritt
    await expect(zelle(page, frei[0])).not.toHaveText(new RegExp(`${frei[0][2]}$`));
    expect((await stand(page)).eingabe[frei[0][0]][frei[0][1]]).toBe(0);
    await expect(streifen(page).locator('.gl .gl')).toBeVisible(); // echte Käfige zeigen weiter ihre Rechnung
  });
}

for (const art of ['mauer', 'plus']) test(`EK9: Vorgegebene Steine nehmen mit Pfeiltasten nichts an (${art})`, async ({ page }) => {
  await start(page, 390, 844);
  const frei = await oeffne(page, art, 4, 7), p = L.generatePuzzle(art, 4, 7);
  await spiel(page).locator('#t-hint').focus();
  let z; for (const [r, c, w] of frei) for (const d of [-1, 1]) if (p.gegeben[r][c + d]) z = z || [[r, c, w], d, [r, c + d]];
  await feld(page, z[0]); await page.keyboard.press('1');
  const vorher = await stand(page), aussehen = await ansicht(zelle(page, z[2]));
  expect(vorher.eingabe[z[0][0]][z[0][1]]).toBe(1);
  await page.keyboard.press(z[1] < 0 ? 'ArrowLeft' : 'ArrowRight');
  await expect(zelle(page, z[2])).toHaveClass(/\bsel\b/);
  const text = await zelle(page, z[2]).textContent(), hinweis = await streifen(page).textContent();
  await page.keyboard.press('9'); await page.keyboard.press('Backspace');
  await page.evaluate(() => document.getElementById('game-frame').contentDocument.dispatchEvent(new Event('visibilitychange')));
  expect((await stand(page)).eingabe).toEqual(vorher.eingabe);
  await expect(zelle(page, z[2])).toHaveText(text);
  await expect(streifen(page)).toHaveText(hinweis);
  expect(hinweis).not.toContain('vorgegeben.');
  expect((await ansicht(zelle(page, z[2]))).grund).toBe(aussehen.grund);
  await spiel(page).locator('#t-undo').click(); // nimmt die eigene 1 zurück
  expect((await stand(page)).eingabe[z[0][0]][z[0][1]]).toBe(null);
});

test('EK7: Ein alter Stand mit unbemerktem Eintrag im vorgegebenen Feld läuft ganz normal zu Ende', async ({ page }) => {
  await start(page, 390, 844);
  const seed = seedMit(3), p = L.generatePuzzle('kaefige', 3, seed), [z] = vorgaben(p), wert = p.loesung[z[0]][z[1]];
  const eingabe = Array.from({ length: p.n }, () => Array(p.n).fill(0));
  eingabe[z[0]][z[1]] = wert === 1 ? 2 : 1;
  const frei = await oeffne(page, 'kaefige', 3, seed, { eingabe, notizen: { [`${z[0]},${z[1]}`]: 6 } });
  await expect(zelle(page, z)).toHaveText(String(wert));
  await feld(page, z);
  await expect(streifen(page)).toHaveText(NUR_SATZ);
  await spiel(page).locator('#t-check').click();
  await expect(spiel(page).locator('#board .kreuz')).toHaveCount(0);
  await expect(spiel(page).locator('#status')).toHaveText('Bis hier ist alles richtig.');
  for (const f of frei) { await feld(page, f); await taste(page, f[2]); }
  await expect(spiel(page).locator('#solved')).toBeVisible();
  await expect(zelle(page, z)).toHaveText(String(wert)); // EK1: auch gelöst ohne ✓
  await expect(spiel(page).locator('#board .chip .ok')).toHaveCount(p.kaefige.length - vorgaben(p).length);
  const a = await ansicht(zelle(page, z));
  expect(a.schleier).toBe('none');
  expect(a.kontrast).toBeGreaterThanOrEqual(4.5);
});

for (const [lage, dr, dc] of [['nebeneinander', 0, 1], ['untereinander', 1, 0]]) test(`EK2: Zwei vorgegebene Felder ${lage} sind durch eine Fuge getrennt`, async ({ page }) => {
  await start(page, 390, 844);
  const paarIn = p => { const v = vorgaben(p); for (const a of v) for (const b of v) if (b[0] === a[0] + dr && b[1] === a[1] + dc) return [a, b]; };
  let seed = 1; while (!paarIn(L.generatePuzzle('kaefige', 5, seed))) seed++;
  const [a, b] = paarIn(L.generatePuzzle('kaefige', 5, seed));
  await oeffne(page, 'kaefige', 5, seed);
  const [x, y] = [await zelle(page, a).boundingBox(), await zelle(page, b).boundingBox()];
  expect(dc ? y.x - x.x - x.width : y.y - x.y - x.height).toBeGreaterThanOrEqual(1.5);
});

test('EK2, EK4: Eine doppelte Zahl ist auch am vorgegebenen Feld zu erkennen und lesbar', async ({ page }) => {
  await start(page, 390, 844);
  const seed = seedMit(3), p = L.generatePuzzle('kaefige', 3, seed), [z] = vorgaben(p), wert = p.loesung[z[0]][z[1]];
  const frei = await oeffne(page, 'kaefige', 3, seed);
  const vorher = await ansicht(zelle(page, z));
  const partner = frei.find(f => f[0] === z[0]) || frei.find(f => f[1] === z[1]);
  await feld(page, partner);
  await taste(page, wert);
  await expect(zelle(page, z)).toHaveClass(/\bconf\b/);
  const doppelt = await ansicht(zelle(page, z)), andere = await ansicht(zelle(page, partner));
  expect(doppelt.schrift).not.toBe(vorher.schrift);
  expect(doppelt.schrift).toBe(andere.schrift);
  expect(doppelt.schleier).toBe('none');
  expect(doppelt.grund).not.toBe(vorher.grund);
  expect(doppelt.rand).toBe(`5px ${vorher.grund}`); // bleibt als vorgegebene Zahl zu erkennen
  expect(doppelt.kontrast).toBeGreaterThanOrEqual(4.5);
  await feld(page, z);
  // Der Auswahlrahmen liegt innen neben dem 5-px-Rand und verdeckt ihn nicht
  expect(await zelle(page, z).evaluate(e => { const s = getComputedStyle(e); return -parseFloat(s.outlineOffset) - parseFloat(s.outlineWidth); })).toBeGreaterThanOrEqual(5);
  await expect(streifen(page)).toHaveText(NUR_SATZ);
  await expect(streifen(page).locator('.fehler')).toHaveCount(0);
  await feld(page, partner);
  await taste(page, 'del');
  expect(await ansicht(zelle(page, z))).toEqual(vorher);
});

async function zumLetztenSchritt(page) {
  await page.locator('#hilfe-tutorial').click();
  await page.locator('#tut-weiter').click();
  await page.locator('#tut-weiter').click();
  await page.locator('#tut-beispiel .mini-brett .cell').first().click();
  for (const z of ['2', '3']) await page.locator('#tut-beispiel .mini-pad button', { hasText: z }).click();
  await page.locator('#tut-weiter').click();
  await page.locator('#tut-weiter').click();
  await expect(page.locator('#tut-text')).toContainText('Jetzt löst du den Rest ganz allein!');
}
test('EK5: Die Anleitung zeigt die vorgegebene Zahl so wie das Spiel', async ({ page }) => {
  await page.goto('/knobel/index.html?debug=1&modus=kaefige&stufe=3&seed=' + seedMit(3));
  const spielGrund = (await ansicht(page.locator('#board .fest').first())).grund;
  await page.evaluate(() => document.getElementById('hilfe-knopf').click());
  await zumLetztenSchritt(page);
  await expect(page.locator('#tut-text')).toHaveText('Eine Zahl in einem Feld ohne bunten Rand ist schon vorgegeben. Jetzt löst du den Rest ganz allein!');
  const beispiel = page.locator('#tut-beispiel .cell');
  await expect(beispiel).toHaveText('3');
  await expect(beispiel.locator('.chip')).toHaveCount(0);
  expect((await ansicht(beispiel)).grund).toBe(spielGrund);
});

test('Der Kasten mit der Rechnung behält seine Höhe, damit die Tasten nicht springen', async ({ page }) => {
  await start(page, 360, 640);
  const seed = seedMit(5), p = L.generatePuzzle('kaefige', 5, seed);
  const frei = await oeffne(page, 'kaefige', 5, seed);
  for (const h of [456, 640, 844]) {
    await page.setViewportSize({ width: 360, height: h }); await zweiBilder(page);
    const oben = async z => { await feld(page, z); return (await spiel(page).locator('#pad').boundingBox()).y; };
    expect(Math.abs(await oben(frei[0]) - await oben(vorgaben(p)[0])), `${h}`).toBeLessThan(0.5);
  }
});

test('Der letzte Satz der Anleitung passt bei 320 × 568 ganz auf den Bildschirm', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/knobel/index.html?debug=1&modus=kaefige&stufe=3&seed=1');
  await page.evaluate(() => document.getElementById('hilfe-knopf').click());
  await zumLetztenSchritt(page);
  for (const id of ['#tut-text', '#tut-beispiel .cell', '#tut-weiter']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
});

for (const [w, h] of [[320, 456], [360, 640], [390, 844]]) {
  test(`EK8: Die Zahl steht mittig im Feld und das Brett bleibt ganz sichtbar (${w} × ${h})`, async ({ page }) => {
    await start(page, w, h);
    const seed = seedMit(5);
    await oeffne(page, 'kaefige', 5, seed);
    await zweiBilder(page);
    const lage = await spiel(page).locator('#board').evaluate(b => {
      const a = document.getElementById('area');
      return { rollt: a.scrollHeight > a.clientHeight || a.scrollWidth > a.clientWidth,
        schief: [...b.querySelectorAll('.fest')].map(e => {
          const r = document.createRange(); r.selectNodeContents(e.lastChild);
          const t = r.getBoundingClientRect(), f = e.getBoundingClientRect();
          return Math.max(Math.abs(t.left + t.right - f.left - f.right), Math.abs(t.top + t.bottom - f.top - f.bottom)) / 2;
        }).filter(d => d > 3) };
    });
    expect(lage).toEqual({ rollt: false, schief: [] });
  });
}

test('VZ6, VZ7: Eine Ziffer auf dem vorgegebenen Feld lässt die ✕ stehen, der Tipp hilft wie bisher', async ({ page }) => {
  await start(page, 390, 844);
  const seed = seedMit(4), p = L.generatePuzzle('kaefige', 4, seed), [z] = vorgaben(p);
  const frei = await oeffne(page, 'kaefige', 4, seed);
  await feld(page, frei[0]); await taste(page, frei[0][2] === 1 ? 2 : 1);
  await spiel(page).locator('#t-check').click();
  const kreuze = spiel(page).locator('#board .kreuz');
  await expect(kreuze).toHaveCount(1);
  await feld(page, z);
  await taste(page, 1); await taste(page, 'del');
  await expect(kreuze).toHaveCount(1);
  await spiel(page).locator('#t-hint').click();
  await expect(zelle(page, frei[0])).toHaveClass(/\bhint\b/);
  await expect(kreuze).toHaveCount(0);
});

test('VZ8: Ohne Warnung vor doppelten Zahlen wird nichts markiert', async ({ page }) => {
  await start(page, 390, 844);
  await page.evaluate(() => localStorage.setItem('henry_knobel_ui', JSON.stringify({ dubletteWarnung: false, tutorialGesehen: { mauer: true, kaefige: true, plus: true, ziel: true } })));
  const seed = seedMit(3), p = L.generatePuzzle('kaefige', 3, seed), [z] = vorgaben(p);
  const frei = await oeffne(page, 'kaefige', 3, seed), vorher = await ansicht(zelle(page, z));
  await feld(page, frei.find(f => f[1] === z[1])); await taste(page, p.loesung[z[0]][z[1]]);
  expect(await ansicht(zelle(page, z))).toEqual(vorher);
});

for (const [w, h] of [[320, 456], [360, 640]]) {
  test(`VZ12: Auswählen und doppelte Zahl verändern das Brett nicht (${w} × ${h})`, async ({ page }) => {
    await start(page, w, h);
    const seed = seedMit(5), p = L.generatePuzzle('kaefige', 5, seed), [z] = vorgaben(p);
    const frei = await oeffne(page, 'kaefige', 5, seed);
    const masse = () => spiel(page).locator('#board').evaluate(b => [...b.children].map(e => { const q = e.getBoundingClientRect(); return [q.x, q.y, q.width, q.height].map(Math.round).join(); }));
    await feld(page, frei[0]);
    const vorher = await masse();
    await feld(page, frei.find(f => f[1] === z[1])); await taste(page, p.loesung[z[0]][z[1]]);
    await feld(page, z);
    await expect(zelle(page, z)).toHaveClass(/\bconf\b/);
    expect(await masse()).toEqual(vorher);
    expect(await spiel(page).locator('#area').evaluate(a => a.scrollHeight <= a.clientHeight)).toBe(true);
  });
}

test('EK5: Auch die Hilfe erklärt die vorgegebenen Zahlen, bei 320 × 568 ganz lesbar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/knobel/index.html?debug=1&modus=kaefige&stufe=3&seed=1');
  await page.evaluate(() => document.getElementById('hilfe-knopf').click());
  const regel = page.locator('#hilfe-regel');
  await expect(regel).toContainText('Eine Zahl in einem Feld ohne bunten Rand ist schon vorgegeben.');
  await regel.scrollIntoViewIfNeeded();
  await expect(regel).toBeInViewport({ ratio: 1 });
  await page.locator('#hilfe-schliessen').scrollIntoViewIfNeeded();
  await expect(page.locator('#hilfe-schliessen')).toBeInViewport({ ratio: 1 });
});
