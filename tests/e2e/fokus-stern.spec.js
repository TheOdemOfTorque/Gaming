// Fokus nach „Stern einsetzen“ und nach dem Schließen eines Spiels (FK14 bis FK19, FW11 und FW12).
// Spec: Vault dev/gaming/specs/Fokus beim Seitenwechsel Design.md
const { test, expect } = require('./fixtures');
const { spiel, knopf, appStart, oeffneSpiel, zurueck, zuGenau } = require('./helfer/spiele');
test.use({ viewport: { width: 844, height: 390 } }); // hochkant verdeckt „Gerät drehen“ auf Handys das Menü von Lumo
const lumo = page => page.evaluate(() => document.getElementById('game-frame').contentWindow.__jnr.state());
const lage = page => page.evaluate(() => { const f = document.getElementById('game-frame'), d = f.contentDocument, n = e => e ? (e.id || String(e.className) || e.tagName) : null;
  return { oben: n(document.activeElement), spiel: !!(d && d.hasFocus()), imSpiel: n(d && d.activeElement) }; });
const STERN = '#star-expired-modal button:has-text("Stern einsetzen")';
async function bisDialog(page, ort) {
  await appStart(page, { stars: 3 });
  await page.evaluate(() => { GAME_SRC.jnr += '?jnrDebug=1'; });
  await oeffneSpiel(page, 'jnr');
  if (ort === 'im Level') {
    await spiel(page).locator('button[data-level="1-2"]').click();
    await spiel(page).locator('#rw-los').click();
    await expect.poll(async () => (await lumo(page)).mode).toBe('play');
    await expect.poll(async () => (await lumo(page)).onGround).toBe(true);
  }
  await page.evaluate(() => { state.gameSecondsLeft = 1; });
  await expect(page.locator('#star-expired-modal')).toBeVisible();
  await page.waitForTimeout(400);
}
const WEGE = {
  Enter: async page => { await page.locator(STERN).focus(); await page.keyboard.press('Enter'); },
  Leertaste: async page => { await page.locator(STERN).focus(); await page.keyboard.press('Space'); },
  Maus: page => page.locator(STERN).click()
};
for (const [weg, druecke] of Object.entries(WEGE)) {
  test(`FK14: im Level, ${weg}: die Pfeiltaste steuert Lumo sofort, der Druck selbst löst nichts aus`, async ({ page }) => {
    await bisDialog(page, 'im Level');
    await druecke(page);
    await expect(page.locator('#star-expired-modal')).toBeHidden();
    await expect.poll(async () => (await lumo(page)).mode).toBe('play');
    await page.waitForTimeout(200);
    const vor = await lumo(page), l = await lage(page);
    await page.keyboard.down('ArrowRight');
    // WebKit zeichnet im Container langsam, deshalb auf die Bewegung warten statt feste Zeit
    let nach = vor;
    for (let i = 0; i < 25 && nach.x <= vor.x + 5; i++) { await page.waitForTimeout(200); nach = await lumo(page); }
    await page.keyboard.up('ArrowRight');
    expect(vor.onGround, 'kein Sprung durch den Tastendruck').toBe(true);
    expect(l.spiel).toBe(true);
    expect(nach.x).toBeGreaterThan(vor.x + 5);
  });
  test(`FK15: im Menü, ${weg}: Fokus im Spiel, kein Level startet`, async ({ page }) => {
    await bisDialog(page, 'im Menü');
    await druecke(page);
    await expect(page.locator('#star-expired-modal')).toBeHidden();
    await page.waitForTimeout(300);
    const l = await lage(page);
    await expect(spiel(page).locator('#menu')).toBeVisible();
    expect(l.spiel).toBe(true);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.getElementById('game-frame').contentDocument.activeElement.tagName)).toBe('BUTTON');
  });
}
test('FK17: Space Invader: nach „Stern einsetzen“ mit Enter steuern die Pfeile sofort', async ({ page }) => {
  await appStart(page, { stars: 3 });
  await oeffneSpiel(page, 'invader');
  await page.evaluate(() => { invStartGame(); player.inv = 9999; state.gameSecondsLeft = 1; });
  await expect(page.locator('#star-expired-modal')).toBeVisible();
  await page.waitForTimeout(400);
  await WEGE.Enter(page);
  await expect.poll(() => page.evaluate(() => invState)).toBe('playing');
  const vor = await page.evaluate(() => player.x);
  await page.keyboard.down('ArrowRight'); await page.waitForTimeout(400); await page.keyboard.up('ArrowRight');
  const nach = await page.evaluate(() => player.x);
  expect(nach).toBeGreaterThan(vor + 5);
});
for (const id of ['jnr', 'invader']) for (const leer of [true, false]) test(`${leer ? 'FK18' : 'FK19'}: ${id} schließen, „Spielen“ ${leer ? 'gesperrt: Fokus auf der Überschrift' : 'frei: Fokus auf dem Knopf'}`, async ({ page }) => {
  await appStart(page, { stars: 0 });
  await oeffneSpiel(page, id);
  if (leer) {
    await page.evaluate(() => { state.gameSecondsLeft = 1; });
    await expect.poll(() => page.evaluate(() => state.gameSecondsLeft)).toBe(0);
    await page.waitForTimeout(600);
  }
  for (let i = 0; i < 3 && await knopf(page).isVisible(); i++) {
    // Ohne Stern schließt sich Space Invader nach 1,5 s selbst, auf langsamen Rechnern vor diesem focus()
    if (!await knopf(page).focus({ timeout: 2000 }).then(() => true, () => false)) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
  }
  await zuGenau(page, id);
  const b = page.locator(`.game-card[data-game="${id}"] button`);
  const aktiv = await page.evaluate(() => { const e = document.activeElement; return e.tagName + ' ' + e.textContent.trim().slice(0, 12); });
  expect(await b.isDisabled()).toBe(leer);
  await expect(leer ? page.locator('#screen-spiele h1') : b).toBeFocused();
});

// ── FK16: Enter bleibt auf „Stern einsetzen“ gedrückt ──
const ORTE = {
  Level: async page => { await spiel(page).locator('button[data-level="1-2"]').click(); await spiel(page).locator('#rw-los').click(); await expect.poll(async () => (await lumo(page)).onGround).toBe(true); },
  Menü: async () => {},
  'offene Hilfe': async page => { await spiel(page).locator('#btn-hilfe').click(); await expect(spiel(page).locator('#msg')).toBeVisible(); },
  Reihenwahl: async page => { await spiel(page).locator('button[data-level="1-2"]').click(); await expect(spiel(page).locator('#rw-los')).toBeVisible(); },
  Tutorial: async page => { await spiel(page).locator('#btn-tutorial').click(); await expect(spiel(page).locator('#tut-skip')).toBeVisible(); },
};
for (const [ort, gehe] of Object.entries(ORTE)) test(`FK16: ${ort}: gehaltenes Enter setzt einen Stern ein und löst im Spiel nichts aus`, async ({ page }) => {
  await appStart(page, { stars: 3 });
  await page.evaluate(() => { GAME_SRC.jnr += '?jnrDebug=1'; });
  await oeffneSpiel(page, 'jnr');
  await gehe(page);
  await page.evaluate(() => { state.gameSecondsLeft = 1; lumoAktiv = { ...lumoAktiv, zeit: true }; });
  await expect(page.locator('#star-expired-modal')).toBeVisible();
  await page.waitForTimeout(400);
  const bild = () => page.evaluate(() => {
    const d = document.getElementById('game-frame').contentDocument, da = id => { const e = d.getElementById(id); return !!e && e.getClientRects().length > 0; };
    return { menu: da('menu'), los: da('rw-los'), skip: da('tut-skip'), hilfe: da('msg') };
  });
  const vor = await bild(), modusVor = (await lumo(page)).mode;
  await page.locator(STERN).focus();
  for (let i = 0; i < 20; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(50); } // ab dem zweiten Mal e.repeat
  expect(await page.evaluate(() => state.stars)).toBe(2);
  const s = await lumo(page);
  if (ort === 'Level' || ort === 'Tutorial') expect([s.onGround, (await bild()).skip]).toEqual([true, ort === 'Tutorial']); // geht weiter
  else expect({ ...await bild(), modus: s.mode }).toEqual({ ...vor, modus: modusVor });
  await page.keyboard.up('Enter');
  await expect.poll(async () => (await lage(page)).spiel).toBe(true);
  expect(await page.evaluate(() => state.stars)).toBe(2);
});
for (const taste of ['Enter', 'NumpadEnter']) test(`FK16: „Aufhören“ mit gehaltenem ${taste} öffnet das Spiel nicht wieder`, async ({ page }) => {
  await bisDialog(page, 'im Menü');
  await page.locator('#star-expired-modal button', { hasText: 'Aufhören' }).focus();
  for (let i = 0; i < 12; i++) { await page.keyboard.down(taste); await page.waitForTimeout(50); }
  await page.keyboard.up(taste);
  await expect(page.locator('#screen-spiele')).toBeVisible();
  expect(await page.evaluate(() => [currentGame, state.stars])).toEqual([null, 3]);
});
