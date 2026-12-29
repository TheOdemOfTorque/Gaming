// Spiele einheitlich bedienen, erster Teil: Lumo-Menü, Ende der Stern-Zeit und „Hilfe“
// (SB8 bis SB10, Testfälle ZH15 bis ZH24). Quelltexte prüft tests/unit/hilfe-namen.test.js.
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { profilFuer, aktuellesSchuljahr, heuteDerSeite, zuSpiel } = require('./helfer/start');

async function lumoImTrainer(page, { b = 844, h = 390, tutorialGesehen = true, sekunden = 600 } = {}) {
  await page.clock.install(); // läuft in Echtzeit weiter
  await page.setViewportSize({ width: b, height: h });
  await page.goto('/1x1-trainer/');
  const heute = await heuteDerSeite(page);
  const base = migrateState(defaultState());
  await page.evaluate(s => localStorage.setItem('henry_einmaleins', JSON.stringify(s)), Object.assign({}, base, {
    name: 'TestKind', profil: profilFuer(5, aktuellesSchuljahr(heute)), streak: 5, stars: 0, gameSecondsLeft: sekunden,
    changelogSeenVersion: '9.9', jnr: Object.assign({}, base.jnr, { tutorialGesehen })
  }));
  await page.reload();
  await page.waitForLoadState('networkidle');
  await zuSpiel(page, 'jnr');
  const frame = page.frameLocator('#game-frame');
  await expect(frame.locator('#menu')).toBeVisible();
  await expect.poll(() => page.evaluate(() => lumoAktiv && lumoAktiv.meldet)).toBe(true);
  return frame;
}
const zeitUm = page => page.evaluate(() => { state.gameSecondsLeft = 1; });
const aufSpieleSeite = async page => {
  await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  await expect(page.locator('#screen-spiele')).toHaveClass(/active/);
};

for (const [b, h] of [[734, 343], [844, 390], [568, 320]]) {
  test(`ZH15, ZH16: Lumo-Menü im Trainer bei ${b} × ${h}: „Hilfe“ und „Tutorial“ nebeneinander, kein Knopf zum Trainer`, async ({ page }) => {
    const frame = await lumoImTrainer(page, { b, h });
    await expect(frame.locator('.menu-row button')).toHaveText(['Hilfe', 'Tutorial']);
    const maße = () => frame.locator('.menu-row button').evaluateAll(l => l.map(k => { const r = k.getBoundingClientRect(); return { o: r.top, u: r.bottom, l: r.left, r: r.right, h: r.height, fenster: innerHeight }; }));
    if (h < 343) await frame.locator('#btn-tutorial').scrollIntoViewIfNeeded(); // nur hier darf gerollt werden
    const [hilfe, tutorial] = await maße();
    expect(Math.abs(hilfe.o - tutorial.o)).toBeLessThanOrEqual(1);
    expect(hilfe.r).toBeLessThanOrEqual(tutorial.l);
    for (const k of [hilfe, tutorial]) {
      expect(k.h).toBeGreaterThanOrEqual(44);
      expect(k.o).toBeGreaterThanOrEqual(0);
      expect(k.u).toBeLessThanOrEqual(k.fenster);
    }
  });
}

test('ZH15: Lumo direkt geöffnet hat denselben Aufbau im Menü', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/jumpnrun/');
  await expect(page.locator('.menu-row button')).toHaveText(['Hilfe', 'Tutorial']);
});

const ORTE = {
  'im Menü': async () => {},
  'in der Reihenwahl': async frame => { await frame.locator('button[data-level="1-2"]').click(); await expect(frame.locator('#reihenwahl')).toBeVisible(); },
  'im Level': async frame => { await frame.locator('button[data-level="1-2"]').click(); await frame.locator('#rw-los').click(); await expect(frame.locator('#hud')).toBeVisible(); },
  'im Tutorial': async frame => { await frame.locator('#btn-tutorial').click(); await expect(frame.locator('#tut-box')).toBeVisible(); }
};
const WEGE = {
  'im Menü': (page, knopf) => knopf.click(),
  'in der Reihenwahl': page => page.keyboard.press('Enter'),
  'im Level': page => page.keyboard.press('Escape'),
  'im Tutorial': page => page.locator('#game-overlay-close').click()
};
for (const [ort, hin] of Object.entries(ORTE)) {
  test(`ZH17, ZH18: Stern-Zeit läuft ${ort} ab: ein Knopf „Zurück“ mit Fokus, danach die Seite „Spiele“`, async ({ page }) => {
    const frame = await lumoImTrainer(page);
    await hin(frame);
    await zeitUm(page);
    await expect(frame.locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei', { timeout: 6000 });
    const knopf = frame.locator('#msg-buttons button');
    await expect(knopf).toHaveText(['Zurück']);
    await expect(knopf).toBeFocused();
    await WEGE[ort](page, knopf);
    await aufSpieleSeite(page);
  });
}

test('ZH20: Die Meldung jnr:beenden aus dem Spielfenster schließt das Spiel, auch bei einem älteren Lumo', async ({ page }) => {
  await page.route('**/jumpnrun/index.html*', route => route.fulfill({ contentType: 'text/html',
    body: `<!DOCTYPE html><html><body><script>window.JNR={host:{}};parent.postMessage({type:'jnr:aktiv',aktiv:false,zeit:true},location.origin)</script>
      <div id="menu"><button onclick="parent.postMessage({type:'jnr:beenden'},location.origin)">Zurück zum Trainer</button></div></body></html>` }));
  const frame = await lumoImTrainer(page);
  await frame.getByRole('button', { name: 'Zurück zum Trainer' }).click();
  await aufSpieleSeite(page);
});

test('ZH21: „Hilfe“ in Lumo: gleicher Text im Menü und in der Pause, danach geht dasselbe Level weiter', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.addInitScript(() => localStorage.setItem('henry_jnr', JSON.stringify({ tutorialGesehen: true })));
  await page.goto('/jumpnrun/index.html?jnrDebug=1');
  const hilfe = page.getByRole('button', { name: 'Hilfe', exact: true });
  const ueberschrift = page.locator('#msg-title');
  await hilfe.click();
  await expect(ueberschrift).toHaveText('Hilfe');
  const text = await page.locator('#msg-body').innerText();
  expect(text).toContain('Laufen und Springen:');
  expect(text).toContain('Alle Leben weg?');
  await page.getByRole('button', { name: 'Verstanden' }).click();
  await page.locator('button[data-level="1-2"]').click();
  await page.locator('#rw-los').click();
  await page.locator('#btn-pause').click();
  await expect(ueberschrift).toHaveText('Pause');
  const stand = () => page.evaluate(() => { const { level, reihe, t } = window.__jnr.state(); return { level, reihe, t }; });
  const vorher = await stand();
  await hilfe.click();
  await expect(ueberschrift).toHaveText('Hilfe');
  expect(await page.locator('#msg-body').innerText()).toBe(text);
  await page.getByRole('button', { name: 'Verstanden' }).click();
  await expect(ueberschrift).toHaveText('Pause');
  expect(await stand()).toEqual(vorher);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('#msg')).toBeHidden();
  expect(await stand()).toMatchObject({ level: '1-2', reihe: vorher.reihe });
});

// Die Rechenbereiche prüft unterstufe.spec.js („Zweites Öffnen“).
test('ZH24: Über Übungen zum Mitmachen steht weiter „So geht’s“', async ({ page }) => {
  await page.goto('/knobel/index.html?debug=1&modus=ziel&stufe=1&seed=5');
  await page.getByRole('button', { name: 'Hilfe', exact: true }).click();
  await expect(page.locator('#zl-titel')).toHaveText('So geht’s');
});
