// Antworten verraten nichts (AN16, AN17). Die Verteilung selbst prüft tests/unit/antworten-verraten-nichts.test.js,
// Duelle zwischen alter und neuer Fassung stehen in duell-aufgaben.spec.js.
const { test, expect } = require('./fixtures');
const { frischerStart, zuEinmaleins } = require('./helfer/start');
const { wieVersion219 } = require('./helfer/antworten-219');

test.use({ serviceWorkers: 'block' });
const BEREICHE = ['einmaleins', 'plus', 'minus', 'quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche'];

async function warteAufFrage(page) {
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered && !game.pausiert))).toBe(true);
}
async function antworte(page, richtig) {
  await warteAufFrage(page);
  const i = await page.evaluate(r => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex(c => c !== game.q.ans)), richtig);
  await page.locator('#choice-' + i).click();
}
async function starte(page, bereich, modus) {
  await page.evaluate(() => showScreen('home'));
  if (bereich === 'einmaleins') {
    await zuEinmaleins(page);
    await page.evaluate(m => startGame(m, m === 'training' ? [7] : null), modus);
  } else {
    await page.locator('#kachel-' + bereich).click();
    if (await page.locator('#erklaer-modal').isVisible()) await page.locator('#erklaer-ueberspringen').click();
    await page.locator('#screen-pm .mode-card.pm-' + (modus === 'turnier' ? 'marathon' : modus)).click();
    await page.locator('#pm-start').click();
  }
  await warteAufFrage(page);
}
const start = async page => {
  await frischerStart(page, { klasse: 5 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
};
const knoepfe = page => page.locator('#choices-grid button').allTextContents();

for (const bereich of ['einmaleins', 'plus', 'komma']) {
  test(`AN16: Marathon in ${bereich} mit 2.19 begonnen, mit der neuen Fassung fortgesetzt`, async ({ page }) => {
    const aktualisieren = await wieVersion219(page);
    await start(page);
    await starte(page, bereich, 'turnier');
    await antworte(page, true);
    await antworte(page, false);
    await warteAufFrage(page);
    const stand = () => page.evaluate(() => ({ display: game.q.display, choices: game.q.choices, leben: game.lives, richtig: game.correct }));
    const vorher = await stand(), anzeige = await knoepfe(page);
    const quelle = () => page.evaluate(() => baueEinmaleinsFrage.toString().includes('_antworten'));
    expect(await quelle()).toBe(false);
    await aktualisieren();
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    expect(await quelle()).toBe(true);
    expect(await stand()).toEqual(vorher);
    await page.locator('#weiter-btn').click();
    expect(await knoepfe(page)).toEqual(anzeige);
    await antworte(page, true);
    await warteAufFrage(page);
    expect(await stand()).toMatchObject({ leben: vorher.leben, richtig: vorher.richtig + 1 });
    expect(new Set(await knoepfe(page)).size).toBe(4);
  });
}

test('AN15: in allen Bereichen außer dem Einmaleins liegt die Lösung auf jedem Knopf in 23 bis 27 %', async ({ page }) => {
  await start(page);
  const schief = await page.evaluate(bereiche => bereiche.flatMap(b => {
    const plaetze = [0, 0, 0, 0];
    initSeededRNG(1515);
    game.mode = 'blitz'; game.bereich = b; game.pakete = logikFuer(b).PAKETE || logikFuer(b).PAKETE_JE_BEREICH[b];
    for (let i = 0; i < 20000; i++) { game.q = pmFrage(); plaetze[game.q.choices.indexOf(game.q.ans)] += 1 / 200; }
    resetRNG();
    return plaetze.some(p => p < 23 || p > 27) ? [`${b} ${plaetze.map(p => p.toFixed(1))}`] : [];
  }), BEREICHE.slice(1));
  expect(schief).toEqual([]);
});

for (const bereich of BEREICHE) {
  test(`AN17: ${bereich}: Training, Blitz und Marathon lassen sich richtig und falsch beantworten`, async ({ page }) => {
    test.setTimeout(60000);
    await start(page);
    for (const modus of ['training', 'blitz', 'turnier']) {
      await starte(page, bereich, modus);
      expect(new Set(await knoepfe(page)).size).toBe(4);
      await antworte(page, true);
      await antworte(page, false);
      const loesung = await page.evaluate(() => UnterstufeLogic.formatZahl(game.q.ans));
      await expect(page.locator('#question-text')).toHaveClass(/loesung/);
      await expect(page.locator('#question-text')).toContainText(loesung);
      await page.evaluate(() => { game.active = false; clearInterval(game.timer); });
    }
  });
}
