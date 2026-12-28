// Die Knobelwerkstatt behält beim Öffnen aus der App ihre eigene Empfehlung und den Ton
// (Spec „Empfohlene Stufe beim Knobeln Design“, E1 bis E6).
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const spiel = page => page.frameLocator('#game-frame');
const gewaehlt = (page, modus) => spiel(page).locator(`.lvl[data-modus="${modus}"][aria-pressed="true"]`);

// Stand wie nach 2.17: Die App hat sich je Rätsel die zuletzt gespielte Stufe gemerkt.
async function start(page, stufe, zuletztGespielt) {
  await frischerStart(page, { klasse: 5 });
  await page.evaluate(([stufe, zuletztGespielt]) => {
    const k = KnobelLogic.defaultKnobelState();
    Object.assign(k.stufe, stufe);
    localStorage.setItem('henry_knobel', JSON.stringify(k));
    localStorage.setItem('henry_knobel_ui', JSON.stringify({ tutorialGesehen: { plus: true, mauer: true, kaefige: true } }));
    Object.assign(state.knobel.stufe, zuletztGespielt);
    state.lastRoundDate = new Date().toDateString(); // Knobeln ist heute frei
    saveState();
  }, [stufe, zuletztGespielt]);
  await page.reload();
}
async function oeffne(page) {
  const init = page.evaluate(() => new Promise(fertig => {
    const frame = document.getElementById('game-frame');
    frame.addEventListener('load', function geladen() {
      // Nach dem Schließen lädt der Rahmen about:blank, manchmal erst jetzt. Die App überspringt das auch.
      if (frame.contentWindow.location.href === 'about:blank') return;
      frame.removeEventListener('load', geladen);
      frame.contentWindow.addEventListener('message', e => { if (e.data?.type === 'knobel:init') fertig(e.data); });
    });
  }));
  await page.locator('#kachel-knobeln').click();
  await expect(spiel(page).locator('#menu')).toBeVisible();
  return init;
}
async function schliesse(page) {
  await page.locator('#game-overlay-close').click();
  await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
}

test('Die erarbeitete Stufe bleibt gewählt, auch wenn zuletzt eine andere gespielt wurde', async ({ page }) => {
  await start(page, { plus: 2, mauer: 3, kaefige: 2 }, { plus: 5, mauer: 1, kaefige: 1 });
  const init = await oeffne(page);
  expect(Object.keys(init).sort()).toEqual(['inhalte', 'tagesXp', 'type']);
  for (const [modus, stufe] of [['plus', '2'], ['mauer', '3'], ['kaefige', '2']]) {
    await expect(gewaehlt(page, modus)).toHaveAttribute('data-stufe', stufe);
  }
});

test('Ton aus bleibt aus, wieder eingeschaltet bleibt er an', async ({ page }) => {
  await start(page, {}, {});
  const knopf = spiel(page).locator('#mute-menu');
  for (const soll of ['Ton aus', 'Ton an']) {
    await oeffne(page);
    await knopf.click();
    await schliesse(page);
    await oeffne(page);
    await expect(knopf).toHaveText(soll);
    await schliesse(page);
  }
});

test('Alle Daten zurücksetzen löscht auch den Stand der Knobelwerkstatt, Abbrechen nicht', async ({ page }) => {
  await start(page, { mauer: 4 }, {});
  const speicher = () => page.evaluate(() => ['henry_knobel', 'henry_knobel_ui'].map(k => localStorage.getItem(k)));
  const vorher = await speicher();
  page.once('dialog', d => d.dismiss());
  await page.evaluate(() => resetAll());
  expect(await speicher()).toEqual(vorher);
  page.once('dialog', d => d.accept());
  await page.evaluate(() => resetAll());
  expect(await speicher()).toEqual([null, null]);
});
