// Rätsel der Knobelwerkstatt wie ein Kind lösen, eingebettet in der App oder direkt unter /knobel/.
// ort: page oder frameLocator('#game-frame'). Welches Rätsel läuft, steht in henry_knobel (gleiche Herkunft),
// die Lösung rechnet knobel-logic.js aus. Der Umweg über ?debug=1 entfällt.
const { expect } = require('@playwright/test');
const L = require('../../../knobel/knobel-logic.js');

const ARTEN = ['plus', 'mauer', 'kaefige', 'ziel'];
const stand = page => page.evaluate(() => JSON.parse(localStorage.getItem('henry_knobel')));

async function loeseBrett(ort, page, tipps) {
  for (let i = 0; i < tipps; i++) await ort.locator('#t-hint').click();
  if (await ort.locator('#solved').isVisible()) return; // ein Tipp kann das letzte Feld füllen
  // Der Speicher steht nach jeder Eingabe auf dem Stand des Bretts.
  const { modus, stufe, seed, eingabe } = (await stand(page)).laufend;
  const p = L.generatePuzzle(modus, stufe, seed);
  for (let r = 0; r < p.n; r++) {
    for (let c = 0; c < (L.istMauer(modus) ? p.n - r : p.n); c++) {
      if (L.istFest(modus, p, r, c) || eingabe[r][c] === p.loesung[r][c]) continue;
      await ort.locator(`#board [data-r="${r}"][data-c="${c}"]`).click();
      for (const ch of String(p.loesung[r][c])) await ort.locator(`#pad .key[data-k="${ch}"]`).click();
    }
  }
  await expect(ort.locator('#solved')).toBeVisible();
}

async function loeseZiel(ort, page, tipps) {
  for (let n = 0; n < 5 && await ort.locator('#zl-zahlen').isVisible(); n++) {
    if (n < tipps) await ort.locator('#zl-tipp').click(); // je Stand zählt ein Tipp einmal
    const { stufe, seed, schritte } = (await stand(page)).laufend;
    const t = L.zielTipp(L.generatePuzzle('ziel', stufe, seed), schritte);
    await ort.locator(`#zl-zahlen [data-platz="${t.i}"]`).click();
    await ort.locator(`#zl-zeichen [data-op="${t.op}"]`).click();
    await ort.locator(`#zl-zahlen [data-platz="${t.j}"]`).click();
    await page.waitForTimeout(370); // so lange nimmt die neue Karte keinen Tipp an (Schutz vor Doppeltipps)
  }
  await expect(ort.locator('#zl-fertig')).toBeVisible();
}

// Löst das laufende Rätsel, vorher mit so vielen Tipps (in der Zielzahl höchstens einer je Rechnung).
async function loeseRaetsel(ort, page, { tipps = 0 } = {}) {
  await ((await stand(page)).laufend.modus === 'ziel' ? loeseZiel : loeseBrett)(ort, page, tipps);
}

// Vom Menü aus eine Art in einer Stufe beginnen. Setzt gesehene Tutorials voraus (ohneTutorials).
async function starteRaetsel(ort, page, art, stufe) {
  await ort.locator(`.lvl[data-modus="${art}"][data-stufe="${stufe}"]`).click();
  await ort.locator(`#start-${art}`).click();
  await expect.poll(async () => (await stand(page))?.laufend?.modus).toBe(art);
}
const ohneTutorials = page => page.addInitScript(() => {
  if (!localStorage.getItem('henry_knobel_ui')) localStorage.setItem('henry_knobel_ui', JSON.stringify({ tutorialGesehen: { plus: true, mauer: true, kaefige: true, ziel: true } }));
});
const lobsatz = (ort, art) => ort.locator(art === 'ziel' ? '#zl-xp' : '#s-xp');
// In der App führt „← Zurück“ in der Leiste ins Menü, direkt unter /knobel/ der Knopf im Rätsel.
const zumMenue = (ort, art) => (ort.owner ? ort.owner().page().locator('#game-overlay-close') : ort.locator(art === 'ziel' ? '#zl-menue' : '#s-menu')).click();

module.exports = { ARTEN, stand, loeseRaetsel, starteRaetsel, ohneTutorials, lobsatz, zumMenue };
