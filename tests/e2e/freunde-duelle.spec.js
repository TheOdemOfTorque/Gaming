// Freundes-Code, App: Duelle unter Freunden (Spec „Freundes-Code Design“, Testfälle FA8 bis FA11, FA19, FA22, FA30).
const { test, expect } = require('./fixtures');
const { w, zeige, einladungen, beendeDuell, spieleRunde } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls, seite, titel, druecke, zuFreunde, pfade, mp, uuid } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
let fs; // Freundschaften
test.beforeEach(async () => {
  await neueFreundeWelt();
  await w.kind('Ben'); await w.kind('Ida');
  await w.einschalten('Mia'); await w.einschalten('Tom');
  fs = { benIda: await w.befreunde('Ben', 'Ida'), miaTom: await w.befreunde('Mia', 'Tom'), miaIda: await w.befreunde('Mia', 'Ida') };
});

const fordere = async (von, ziel, richtig = 0) => {
  const r = await w.ruf('POST', 'challenges', von, { id: uuid(), ...ziel, seed: 5, seedDate: '2027-02-01', score: richtig * 13, correctCount: richtig, reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } });
  expect([von, r.status]).toEqual([von, 200]);
  return r.body.id;
};
const wen = page => page.locator('#challenge-player-list');
const einblendung = page => page.locator('#sicherung-meldung');
const posts = pfad => w.anfragen.filter(a => a.methode === 'POST' && new URL(a.url).pathname === '/api/' + pfad);
async function eineRichtig(page) {
  await page.locator('#duell-los').click();
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
}
async function ausDerListe(page, name) {
  await zuFreunde(page);
  await druecke(page, `${name} herausfordern`);
  await expect(page.locator('#screen-mp-vor')).toBeVisible();
}
const stand = page => page.waitForLoadState('networkidle');

test('FA10: Ben fordert Ida heraus, sie spielt, beide sehen den Ausgang', async ({ page, browser }) => {
  await oeffneAls(page, 'Ben');
  await ausDerListe(page, 'Ida');
  await druecke(page, '← Zurück');
  await expect(titel(page)).toHaveText('Freunde');
  await druecke(page, 'Ida herausfordern');
  await eineRichtig(page);
  await beendeDuell(page);
  await expect(page.locator('#duell-ausgang')).toContainText('Geschafft! Jetzt ist Ida dran.');
  const [a] = posts('challenges');
  expect(JSON.parse(a.body)).toMatchObject({ freundschaft: fs.benIda, correctCount: 1 });
  expect(JSON.parse(a.body)).not.toHaveProperty('challengedNickname');

  const zwei = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  await oeffneAls(zwei, 'Ida');
  await zeige(zwei, 'mp-join');
  await expect(einladungen(zwei)).toContainText('Ben fordert dich heraus!');
  await einladungen(zwei).getByRole('button', { name: 'Spielen', exact: true }).click();
  await eineRichtig(zwei);
  await beendeDuell(zwei);
  await expect(zwei.locator('#duell-ausgang .du-t')).toHaveText('🤝 Unentschieden mit Ben!');
  await zwei.locator('#duell-weiter').click(); // „Neues Duell gegen Ben“
  await eineRichtig(zwei);
  await beendeDuell(zwei);
  await expect(zwei.locator('#duell-ausgang')).toContainText('Jetzt ist Ben dran.');
  await zwei.context().close();

  await zeige(page, 'mp-join');
  await expect(page.locator('#duell-ergebnisse')).toContainText('Unentschieden mit Ida!');
  await expect(einladungen(page)).toContainText('Ida fordert dich heraus!');
});

test('FA10: Ben entfernt Ida mitten in ihrer Runde', async ({ page }) => {
  await fordere('Ben', { freundschaft: fs.benIda });
  await oeffneAls(page, 'Ida');
  await zeige(page, 'mp-join');
  await einladungen(page).getByRole('button', { name: 'Spielen', exact: true }).click();
  await eineRichtig(page);
  await w.ruf('POST', 'freunde/entfernen', 'Ben', { id: fs.benIda });
  await beendeDuell(page);
  await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Dieses Duell ist schon beendet.');
  await expect(page.locator('#duell-lohn')).toContainText('XP');
  await expect(page.locator('#duell-lohn')).toContainText('Neuer Rekord');
  await expect(page.locator('#duell-weiter')).toBeHidden();
  expect((await mp(page)).pendingUploads).toEqual([]);
});

test('FA9: Mit Gruppe und Freunden steht an jedem Eintrag die Herkunft', async ({ page }) => {
  await fordere('Tom', { challengedNickname: 'Mia' });
  await fordere('Ida', { freundschaft: fs.miaIda });
  await fordere('Mia', { freundschaft: fs.miaTom }, 3);
  await fordere('Mia', { challengedNickname: 'Tom' }, 4);
  for (const [ziel, wer] of [[{ challengedNickname: 'Mia' }, 'Tom'], [{ freundschaft: fs.miaIda }, 'Ida']]) {
    const id = await fordere(wer, ziel, 2);
    await w.ruf('POST', `challenges/${id}/respond`, 'Mia', { score: 13, correctCount: 1 });
  }
  await oeffneAls(page, 'Mia');
  await zeige(page, 'mp-join');
  const marken = id => page.locator(`#${id} .dl, #${id} button.dl`).evaluateAll(l => l.map(d => [d.querySelector('.marke')?.textContent, (d.querySelector('b').textContent.match(/Tom|Ida/) || [])[0]].join(' ')).sort());
  await expect.poll(() => marken('duell-einladungen')).toEqual(['Freund Ida', 'Gruppe Tom']);
  expect(await marken('duell-ergebnisse')).toEqual(['Freund Ida', 'Gruppe Tom']);
  expect(await marken('duell-wartend')).toEqual(['Freund Tom', 'Gruppe Tom']);
});

for (const [wer, freunde, was] of [['Ben', true, 'nur Freunde'], ['Tom', false, 'nur Gruppe']]) {
  test(`FA9: ${was}: keine Herkunft`, async ({ page }) => {
    if (wer === 'Ben') await fordere('Ida', { freundschaft: fs.benIda });
    else { await w.ruf('POST', 'freunde/ausschalten', 'Tom', { pinHash: 'x' }); await fordere('Mia', { challengedNickname: 'Tom' }); w.stoerung = p => (p === '/api/freunde' ? [403, { code: 'freunde_zustimmung_fehlt' }] : undefined); }
    await oeffneAls(page, wer, { freunde });
    await zeige(page, 'mp-join');
    await expect(einladungen(page)).toHaveCount(1);
    await expect(page.locator('.marke')).toHaveCount(0);
  });
}

test.describe('Auswahl: Wen herausfordern?', () => {
  test('beides: Freunde und Gruppe getrennt, die Grenze zählt zusammen', async ({ page }) => {
    await fordere('Mia', { challengedNickname: 'Tom' }); await fordere('Mia', { freundschaft: fs.miaTom });
    await oeffneAls(page, 'Mia');
    await zeige(page, 'mp-challenge-send');
    await expect(wen(page).getByRole('heading', { level: 2 })).toHaveText(['Freunde', 'Gruppe EINS-0001']);
    await expect(wen(page).locator('#wen-freunde button b')).toHaveText(['Ida', 'Tom']);
    await expect(wen(page).locator('#wen-gruppe [data-nickname="Tom"] .duell-hinweis')).toHaveText('hat noch nicht gespielt');
    await fordere('Mia', { challengedNickname: 'Tom' });
    await zeige(page, 'mp-join'); await zeige(page, 'mp-challenge-send');
    for (const l of ['freunde', 'gruppe']) {
      await expect(wen(page).locator(`#wen-${l} [data-nickname="Tom"]`)).toBeDisabled();
      await expect(wen(page).locator(`#wen-${l} [data-nickname="Tom"] .duell-hinweis`)).toHaveText('Warte, bis Tom gespielt hat');
    }
    await expect(wen(page).locator('#wen-freunde [data-nickname="Ida"]')).toBeEnabled();
    await zuFreunde(page);
    await expect(seite(page).getByRole('button', { name: 'Tom herausfordern' })).toBeDisabled();
    await expect(seite(page).locator('.fr', { hasText: 'Tom' })).toContainText('Warte, bis Tom gespielt hat');
  });

  test('nur Freunde: keine Anfrage nach der Gruppe, ohne Freunde ein Hinweis', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await zeige(page, 'mp-challenge-send');
    await expect(wen(page).getByRole('heading', { level: 2 })).toHaveText(['Freunde']);
    await wen(page).getByRole('button', { name: /Ida/ }).click();
    await expect(page.locator('#screen-mp-vor')).toBeVisible();
    await druecke(page, '← Zurück');
    await expect(titel(page)).toHaveText('Herausfordern');
    expect(pfade()).not.toContain('GET players');
    await w.ruf('POST', 'freunde/entfernen', 'Ben', { id: fs.benIda });
    await zeige(page, 'mp-join'); await zeige(page, 'mp-challenge-send');
    await expect(wen(page)).toContainText('Noch keine Freunde');
  });

  test('zwei Freunde mit gleichem Namen: gesperrt ist nur der richtige', async ({ page }) => {
    await w.kind('Ida2', 'Ida');
    const zweite = await w.befreunde('Ben', 'Ida2');
    for (let i = 0; i < 3; i++) await fordere('Ben', { freundschaft: zweite });
    await oeffneAls(page, 'Ben');
    await zeige(page, 'mp-challenge-send');
    await expect(wen(page).locator(`[data-freundschaft="${zweite}"]`)).toBeDisabled();
    await expect(wen(page).locator(`[data-freundschaft="${fs.benIda}"]`)).toBeEnabled();
  });
});

test('FA11: Ohne Gruppe geht nur das Duell raus', async ({ page }) => {
  await oeffneAls(page, 'Ben');
  await spieleRunde(page);
  for (const modus of ['training', 'turnier']) {
    await page.evaluate(m => { showScreen('home'); startGame(m, [2], 'einmaleins'); game.correct = 3; endGame('complete'); }, modus);
    await stand(page);
  }
  await page.evaluate(() => { state.blitzConfig.alleReihen = true; showScreen('home'); startGame('blitz', null, 'einmaleins', null, true); game.correct = 3; endGame('timeout'); });
  await page.clock.runFor(3000);
  await expect(page.locator('#screen-results')).toBeVisible();
  await ausDerListe(page, 'Ida');
  await eineRichtig(page);
  await beendeDuell(page);
  await expect(page.locator('#duell-ausgang')).toContainText('Jetzt ist Ida dran.');
  expect(w.anfragen.filter(a => a.methode === 'POST').map(a => new URL(a.url).pathname)).toEqual(['/api/challenges']);
  expect((await mp(page)).pendingUploads).toEqual([]);
});

const FEHLT = 'Mia ist nicht mehr in deiner Freundesliste.';
test('FA19: Das Duell wartet, die Freundschaft ist weg: eine Meldung nach der Runde, dann nichts mehr', async ({ page }) => {
  await oeffneAls(page, 'Tom');
  await ausDerListe(page, 'Mia');
  await eineRichtig(page);
  w.stoerung = () => 'netz';
  await beendeDuell(page);
  await expect(page.locator('#duell-ausgang')).toContainText('Gerade gibt es kein Internet.');
  await w.ruf('POST', 'freunde/entfernen', 'Mia', { id: fs.miaTom });
  await page.evaluate(() => { showScreen('home'); startGame('training', [2], 'einmaleins'); });
  w.stoerung = null;
  await page.evaluate(() => mpSyncPending());
  await expect.poll(async () => (await mp(page)).pendingUploads).toEqual([]);
  await page.clock.runFor(2000);
  await expect(einblendung(page)).toBeEmpty();
  await page.evaluate(() => { quitGame(true); showScreen('home'); });
  await page.clock.runFor(500);
  await expect(einblendung(page)).toHaveText('Nicht abgeschickt: ' + FEHLT);
  await page.reload();
  await stand(page);
  const vorher = posts('challenges').length;
  for (let i = 0; i < 3; i++) await page.evaluate(() => { showScreen('home'); return mpSyncPending(); });
  expect(posts('challenges')).toHaveLength(vorher);
  await expect(einblendung(page)).toBeEmpty();
});

test('FA30: Auf der Seite „Duell“ steht der Grund', async ({ page }) => {
  await oeffneAls(page, 'Tom');
  await ausDerListe(page, 'Mia');
  await eineRichtig(page);
  await w.ruf('POST', 'freunde/entfernen', 'Mia', { id: fs.miaTom });
  await beendeDuell(page);
  await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Nicht abgeschickt');
  await expect(page.locator('#duell-ausgang .du-s')).toHaveText(FEHLT);
  await expect(page.locator('#duell-weiter')).toBeHidden();
  await page.clock.runFor(3000);
  await expect(einblendung(page)).toBeEmpty();
});

test('FA22: Freunde sind am Server ausgeschaltet: nichts geht verloren, die Gruppe läuft weiter', async ({ page }) => {
  const an = await fordere('Tom', { freundschaft: fs.miaTom }, 2);
  await oeffneAls(page, 'Mia');
  w.env.FREUNDE_AUS = 'ja';
  await page.evaluate(([freund, idA, idG, freundId]) => {
    const e = { richtig: 1, punkte: 13, jetzt: Date.now() }, payload = { seed: 5, seedDate: '2027-02-01', score: 13, correctCount: 1, reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } };
    state.mp.pendingUploads = [DuellLogic.wartendeAntwort({ ...e, id: idA, name: 'Tom', freundschaft: freund }),
      DuellLogic.wartendesNeu({ ...e, id: freundId, name: 'Tom', freundschaft: freund, payload: { ...payload, freundschaft: freund } }),
      DuellLogic.wartendesNeu({ ...e, id: idG, name: 'Tom', payload: { ...payload, challengedNickname: 'Tom' } })];
    saveState();
  }, [fs.miaTom, an, uuid(), uuid()]);
  await page.reload();
  await expect.poll(async () => (await mp(page)).pendingUploads.length).toBe(2);
  await zuFreunde(page);
  await expect(seite(page)).toContainText('Das hat nicht geklappt. Versuch es später nochmal.');
  const m = await mp(page);
  expect([!!m.token, !!m.abgelaufen, !!m.freunde]).toEqual([true, false, true]);
  delete w.env.FREUNDE_AUS;
  await page.reload();
  await expect.poll(async () => (await mp(page)).pendingUploads).toEqual([]);
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(3);
});
