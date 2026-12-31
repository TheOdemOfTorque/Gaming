// Rückfrage vor dem Kauf eines Diamanten.
// Spec „Befunde der UI-Prüfung beheben Design“, UB6 bis UB9, Testfälle DK1 bis DK12.
const { test, expect } = require('./fixtures');
const { bildKontrastBereit } = require('./helfer/bild-kontrast');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

test.use({ serviceWorkers: 'block' });

const GROESSEN = [[320, 568], [390, 664], [568, 320], [734, 343]];
const kaufen = page => page.locator('#diamond-buy-btn');
const dialog = page => page.locator('#sicherung-dialog');
const ja = page => page.locator('#sicherung-ja');
const nein = page => page.locator('#sicherung-abbrechen');
const gespeichert = page => page.evaluate(() => localStorage.getItem('henry_einmaleins'));
const stand = page => page.evaluate(() => ({ xp: state.xp, diamonds: state.diamonds }));

async function einstellungen(page, felder) {
  await page.route('**/api/**', r => r.fulfill({ status: 501, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(felder => {
    const heute = new Date();
    localStorage.setItem('henry_einmaleins', JSON.stringify(Object.assign(defaultState(), { name: 'Mia',
      profil: { klasse: 4, schuljahr: heute.getMonth() >= 7 ? heute.getFullYear() : heute.getFullYear() - 1, zusatz: [] },
      lastPlayDate: heute.toDateString(), changelogSeenVersion: '999.0', state_version: STATE_VERSION }, felder)));
  }, felder);
  await neu(page);
}
async function neu(page) {
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  await page.evaluate(() => { saveState(); showScreen('settings'); });
}
// Nach dem Öffnen wirken die Knöpfe erst, wenn der Schutz gegen Doppeltipps vorbei ist
const bereit = page => expect(dialog(page)).not.toHaveClass(/frisch/);
async function frage(page) {
  await kaufen(page).click();
  await expect(dialog(page)).toHaveClass(/active/);
  await bereit(page);
}

test('DK1, DK4: der Dialog nennt Preis und neue Stufe, gespeichert ist noch nichts', async ({ page }) => {
  await einstellungen(page, { xp: 2200, diamonds: 0 });
  const vorher = await gespeichert(page);
  await frage(page);
  await expect(page.locator('#sicherung-titel')).toHaveText('Diamant kaufen?');
  await expect(page.locator('#sicherung-zeilen > div')).toHaveText([`Er kostet ${await page.evaluate(() => DIAMOND_PRICE)} XP.`, 'Du wirst dann wieder Lehrling.']);
  await expect(nein(page)).toHaveText('Abbrechen');
  await expect(ja(page)).toHaveText('Kaufen');
  expect(await gespeichert(page)).toBe(vorher);
});

test('DK2: bleibt die Stufe, steht nur der Preis da', async ({ page }) => {
  await einstellungen(page, { xp: 8500, diamonds: 0 });
  await frage(page);
  await expect(page.locator('#sicherung-zeilen > div')).toHaveText(['Er kostet 2000 XP.']);
});

for (const [art, druecke] of Object.entries({
  'einmal tippen': page => ja(page).click(),
  Doppeltipp: page => ja(page).dblclick(),
  'gehaltene Eingabetaste': async page => {
    await ja(page).focus();
    for (let i = 0; i < 15; i++) { await page.keyboard.down('Enter'); await page.waitForTimeout(80); }
    await page.keyboard.up('Enter');
    await page.keyboard.press('Escape'); // die Taste hat die Rückfrage danach wieder geöffnet und geschlossen
  },
})) test(`DK5: „Kaufen“, ${art}: genau ein Diamant`, async ({ page }) => {
  await einstellungen(page, { xp: 4500, diamonds: 0 });
  await frage(page);
  // Beim Halten der Taste ist die Meldung am Ende vielleicht schon wieder weg: vorher auf sie warten
  await Promise.all([page.getByText('💎 Diamant gekauft! Du hast jetzt 1.').waitFor(), druecke(page)]);
  expect(await stand(page)).toEqual({ xp: 2500, diamonds: 1 });
  await neu(page);
  expect(await stand(page)).toEqual({ xp: 2500, diamonds: 1 });
});

for (const [art, verlasse] of Object.entries({
  '„Abbrechen“': page => nein(page).click(),
  Escape: page => page.keyboard.press('Escape'),
  'Tipp daneben': page => dialog(page).click({ position: { x: 5, y: 5 } }),
  Neuladen: page => page.reload(),
})) test(`DK6: ${art} kauft nichts`, async ({ page }) => {
  await einstellungen(page, { xp: 4500, diamonds: 0 });
  const vorher = await gespeichert(page);
  await frage(page);
  await verlasse(page);
  await expect(dialog(page)).not.toHaveClass(/active/);
  expect(await gespeichert(page)).toBe(vorher);
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  await expect(dialog(page)).not.toHaveClass(/active/);
  expect(await stand(page)).toEqual({ xp: 4500, diamonds: 0 });
});

for (const erst of ['abgebrochen', 'gekauft']) test(`DK7: ${erst}, danach kauft „Runde beenden“ im Duell nichts`, async ({ page }) => {
  await einstellungen(page, { xp: 6500, diamonds: 0 });
  await frage(page);
  await (erst === 'gekauft' ? ja : nein)(page).click();
  const davor = (await stand(page)).diamonds;
  await page.evaluate(() => { state.mp.token = 't'; oeffneVorDuell({ richtung: 'neu', name: 'Tom' }); duellLos(); frageDuellEnde(); });
  await expect(page.locator('#sicherung-titel')).toHaveText('Runde beenden?');
  await expect(page.locator('#sicherung-zeilen')).toHaveText('Die Uhr läuft weiter. Wenn du beendest, bekommt Tom keine Herausforderung.');
  await expect(nein(page)).toHaveText('Weiterspielen');
  await expect(ja(page)).toHaveText('Beenden');
  await bereit(page);
  await ja(page).click();
  await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
  expect((await stand(page)).diamonds).toBe(davor);
});

for (const [art, oeffne] of Object.entries({ Tippen: page => kaufen(page).click(), Eingabetaste: async page => { await kaufen(page).focus(); await page.keyboard.press('Enter'); } }))
  test(`DK8: mit ${art} geöffnet, der Fokus liegt auf „Abbrechen“`, async ({ page }) => {
    await einstellungen(page, { xp: 4500, diamonds: 0 });
    await oeffne(page);
    await expect(dialog(page)).toHaveClass(/active/);
    await expect(nein(page)).toBeFocused();
  });

for (const [b, h] of GROESSEN) for (const pause of [100, 300]) test(`DK9: Doppeltipp bei ${b}×${h}, zweiter Tipp nach ${pause} ms`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await page.clock.install();
  await einstellungen(page, { xp: 4500, diamonds: 0 });
  await uhrAnhalten(page);
  await kaufen(page).scrollIntoViewIfNeeded();
  const r = await kaufen(page).boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  await page.mouse.click(x, y);
  await page.clock.runFor(pause);
  await page.mouse.click(x, y);
  for (const k of [ja(page), nein(page)]) await k.click(); // wo immer der Knopf der Seite lag
  await expect(dialog(page)).toHaveClass(/active/);
  expect(await stand(page)).toEqual({ xp: 4500, diamonds: 0 });
  await page.clock.runFor(600 - pause);
  await nein(page).click();
  await expect(dialog(page)).not.toHaveClass(/active/);
  await page.clock.runFor(400);
  await kaufen(page).click();
  await page.clock.runFor(600);
  await ja(page).click();
  expect(await stand(page)).toEqual({ xp: 2500, diamonds: 1 });
});

for (const [b, h] of GROESSEN) for (const [name, knopf] of [['Kaufen', ja], ['Abbrechen', nein]]) test(`Doppeltipp auf „${name}“ bei ${b}×${h} trifft nicht die Seite darunter`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await page.clock.install();
  await einstellungen(page, { xp: 6500, diamonds: 0 });
  await uhrAnhalten(page);
  await page.evaluate(() => { window.getroffen = []; document.getElementById('screen-settings').addEventListener('click', e => { const k = e.target.closest('button, input, label, select'); if (k) getroffen.push(k.textContent.trim().slice(0, 30)); }, true); });
  // Je nach Rollstand liegt etwas anderes unter den Knöpfen
  const ganz = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y <= ganz; y += 90) {
    await page.evaluate(y => { scrollTo(0, y); state.xp = 6500; state.diamonds = 0; updateDiamondShopUI(); buyDiamondFromShop(); scrollTo(0, y); }, y);
    await page.clock.runFor(600);
    // Das Blatt fährt in echter Zeit herein, auch wenn die Testuhr steht: erst messen, wenn es liegt
    await page.locator('#sicherung-dialog .modal-sheet').evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)));
    const r = await knopf(page).boundingBox(), x = r.x + r.width / 2, oben = r.y + r.height / 2;
    await page.mouse.click(x, oben);
    await expect(dialog(page), `Tipp bei ${y} hat den Knopf getroffen`).not.toHaveClass(/active/);
    await page.clock.runFor(200);
    await page.mouse.click(x, oben);
    await page.clock.runFor(400);
  }
  expect(await page.evaluate(() => getroffen)).toEqual([]);
  await page.evaluate(() => { state.xp = 6500; state.diamonds = 0; updateDiamondShopUI(); });
  await kaufen(page).click(); // danach reagiert die Seite wieder
  await expect(dialog(page)).toHaveClass(/active/);
});

test.describe('DK10: Fokus nach dem Schließen', () => {
  const faelle = [
    ['abgebrochen', { xp: 4500, diamonds: 0 }, nein, true],
    ['gekauft, noch einer möglich', { xp: 4500, diamonds: 0 }, ja, true],
    ['gekauft, XP reichen nicht mehr', { xp: 2500, diamonds: 0 }, ja, false],
    ['dritter Diamant', { xp: 9000, diamonds: 2 }, ja, false],
  ];
  for (const [art, felder, knopf, frei] of faelle) for (const vorher of [false, true]) test(`${art}${vorher ? ', vorher ein anderer Ablauf' : ''}`, async ({ page }) => {
    await einstellungen(page, felder);
    if (vorher) {
      await page.evaluate(() => { state.mp.token = 't'; oeffneVorDuell({ richtung: 'neu', name: 'Tom' }); duellLos(); frageDuellEnde(); });
      await bereit(page);
      await ja(page).click();
      await page.evaluate(() => showScreen('settings'));
    }
    await frage(page);
    await knopf(page).click();
    await expect(dialog(page)).not.toHaveClass(/active/);
    await expect(frei ? kaufen(page) : page.locator('#diamanten-titel')).toBeFocused();
    expect(await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return !!e.closest('#screen-settings.active') && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
  });
});

for (const [art, felder] of [['zu wenig XP', { xp: 1999, diamonds: 0 }], ['drei Diamanten', { xp: 9000, diamonds: 3 }]]) test(`DK11: ${art}: kein Dialog`, async ({ page }) => {
  await einstellungen(page, felder);
  const vorher = await gespeichert(page);
  await kaufen(page).click({ force: true });
  await kaufen(page).focus();
  await page.keyboard.press('Enter');
  await page.evaluate(() => buyDiamondFromShop());
  await expect(dialog(page)).not.toHaveClass(/active/);
  expect(await gespeichert(page)).toBe(vorher);
});

for (const thema of ['tag', 'nacht', 'dino', 'sterne']) for (const [b, h] of [[320, 568], [568, 320]]) test(`DK12: ${thema} bei ${b}×${h}: Knöpfe groß genug und lesbar`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await einstellungen(page, { xp: 5800, diamonds: 0 });
  await page.evaluate(t => { state.settings.hintergrund = t; saveState(); }, thema);
  await neu(page);
  await frage(page);
  await page.waitForTimeout(400); // das Blatt fährt herein
  for (const k of [nein(page), ja(page)]) {
    const r = await k.boundingBox();
    expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
    expect(r.x >= 0 && r.y >= 0 && r.x + r.width <= b && r.y + r.height <= h).toBe(true);
  }
  await bildKontrastBereit(page);
  const werte = await page.evaluate(() => ['#sicherung-titel', '#sicherung-zeilen > div', '#sicherung-zeilen > div + div', '#sicherung-abbrechen', '#sicherung-ja']
    .map(w => [w, window.__bildKontrast.messe(document.querySelector(w)).kontrast]));
  expect(werte.filter(([, k]) => !(k >= 4.5))).toEqual([]);
});

for (const [b, h] of [...GROESSEN, [1280, 720]]) test(`MB9: Meldung nach dem Kauf verdeckt im nächsten Dialog keinen Knopf, ${b}×${h}`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await einstellungen(page, { xp: 6500, diamonds: 0 });
  await frage(page);
  await ja(page).click();
  await kaufen(page).click();
  await page.locator('#sicherung-dialog .modal-sheet').evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)));
  await expect(page.locator('.meldung')).toBeVisible();
  const verdeckt = await page.evaluate(() => {
    const m = document.querySelector('.meldung').getBoundingClientRect();
    return [...document.querySelectorAll('#sicherung-dialog button')].filter(k => {
      const r = k.getBoundingClientRect();
      return r.left < m.right && m.left < r.right && r.top < m.bottom && m.top < r.bottom;
    }).map(k => k.textContent.trim());
  });
  expect(verdeckt).toEqual([]);
});
