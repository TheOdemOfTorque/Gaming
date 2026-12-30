// Freundes-Code, App: Antworten, Fenster und Geräte, die sich überholen. Hier darf nichts beim falschen Kind landen
// und nichts verloren gehen (Spec „Freundes-Code Design“, FC4, FC13, FC21, FC25, FC33 bis FC36, Abschnitt 4).
const { test, expect } = require('./fixtures');
const { w, zeige, elternJa, feld, verbinde } = require('./helfer/gruppen');
const { pmBlitzStarten } = require('./helfer/runde-starten');
const { neueFreundeWelt, oeffneAls, seite, titel, druecke, karte, zuFreunde, erlaube, pfade, mp, wartendNeu, antworte } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
let benIda, miaIda;
test.beforeEach(async () => {
  await neueFreundeWelt();
  await w.kind('Ben'); await w.kind('Ida'); await w.einschalten('Mia');
  benIda = await w.befreunde('Ben', 'Ida'); miaIda = await w.befreunde('Mia', 'Ida');
});

const dialog = page => page.locator('#sicherung-dialog');
const kindVon = m => m.token.split(':')[0];
// Hält die Antwort auf diesen Aufruf zurück, bis los() kommt.
function halte(pfad, methode = 'POST') {
  let los;
  const halt = new Promise(r => { los = r; });
  w.stoerung = async (p, m) => { if (p === `/api/${pfad}` && m === methode) await halt; };
  return () => { w.stoerung = null; los(); };
}
async function meldeInGruppeAn(page, name, pin) {
  await zeige(page, 'mp-join');
  await karte(page, 'Gruppe').click();
  await page.locator('#mp-tab-login').click();
  await feld(page, 'login-code').fill('EINS-0001');
  await feld(page, 'login-nick').fill(name);
  await feld(page, 'login-pin').fill(pin);
  await druecke(page, 'Anmelden →');
  await expect(page.locator('#screen-home')).toBeVisible();
  await expect.poll(async () => (await mp(page)).nickname).toBe(name);
}
// Wartet, bis die zurückgehaltene Antwort in der App angekommen ist.
const antwortDa = page => page.waitForFunction(() => !_freundeLaeuft);

test.describe('Eine späte Antwort landet nie bei einem anderen Kind', () => {
  test('Eltern-Code', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await zuFreunde(page);
    await druecke(page, 'Für Eltern');
    const los = halte('freunde/eltern-code');
    await druecke(page, 'Neuen Eltern-Code holen');
    await antworte(page, 'Neuen Code holen');
    await meldeInGruppeAn(page, 'Tom', '2222');
    los();
    await antwortDa(page);
    expect(kindVon(await mp(page))).toBe(w.id.Tom);
    await zuFreunde(page);
    await expect(titel(page)).toHaveText('Freunde');
    await expect(page.locator('.zettel')).toHaveCount(0);
  });

  test('Freundes-Code', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await zuFreunde(page);
    const los = halte('freunde/code');
    await druecke(page, 'Mein Code');
    await meldeInGruppeAn(page, 'Mia', '1111');
    await expect.poll(async () => !!(await mp(page)).freunde).toBe(true);
    los();
    await antwortDa(page);
    expect((await mp(page)).freunde.code).toBeUndefined();
  });

  test('Ausschalten', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await zuFreunde(page);
    await druecke(page, 'Für Eltern');
    const los = halte('freunde/ausschalten');
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await meldeInGruppeAn(page, 'Tom', '2222');
    los();
    await antwortDa(page);
    expect(await mp(page)).toMatchObject({ nickname: 'Tom', groupCode: 'EINS-0001' });
  });
});

test('Ein Eltern-Code, den niemand gesehen hat, erscheint nicht beim nächsten Kind', async ({ page }) => {
  await oeffneAls(page, null);
  await zuFreunde(page);
  await erlaube(page);
  const los = halte('freunde/kind');
  await page.locator('#fx-nick').fill('Neu');
  await druecke(page, 'Weiter');
  await druecke(page, '← Zurück');
  await druecke(page, '← Zurück');
  los();
  await expect.poll(async () => (await mp(page)).nickname).toBe('Neu');
  await meldeInGruppeAn(page, 'Mia', '1111');
  await expect.poll(async () => !!(await mp(page)).freunde).toBe(true);
  await zuFreunde(page);
  await expect(titel(page)).toHaveText('Freunde');
  await druecke(page, 'Mein Code');
  await expect(page.locator('.zettel')).toHaveCount(0);
});

test('Nach dem Beitritt zeigt die App keinen Eltern-Code mehr, er gilt dann nicht', async ({ page }) => {
  await oeffneAls(page, 'Ben');
  await page.evaluate(c => { _elternCode = c; }, w.eltern.Ben);
  await zeige(page, 'mp-join');
  await karte(page, 'Gruppe').click();
  await elternJa(page);
  await feld(page, 'join-code').fill('EINS-0001');
  await feld(page, 'join-nick').fill('Benno');
  await feld(page, 'join-pin').fill('4444');
  await druecke(page, 'Gruppe beitreten ✓');
  await expect.poll(async () => (await mp(page)).nickname).toBe('Benno');
  await zuFreunde(page);
  await expect(titel(page)).toHaveText('Freunde');
});

test('Abgemeldet und neu beitreten: Die App fragt einmal, und zwar vor dem Senden', async ({ page }) => {
  await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', benIda)], mehr: { abgelaufen: true } });
  await zeige(page, 'mp-join');
  await karte(page, 'Gruppe').click();
  await elternJa(page);
  await feld(page, 'join-code').fill('EINS-0001');
  await feld(page, 'join-nick').fill('Benno');
  await feld(page, 'join-pin').fill('4444');
  await druecke(page, 'Gruppe beitreten ✓');
  await antworte(page, 'Zurück');
  expect(pfade()).not.toContain('POST players/join');
  await druecke(page, 'Gruppe beitreten ✓');
  await antworte(page, 'Trotzdem anmelden');
  await expect(page.locator('#screen-home')).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  expect(await mp(page)).toMatchObject({ nickname: 'Benno', groupCode: 'EINS-0001' });
});

test('Zwei Fenster: Ein neuer Eltern-Code in einem meldet das andere nicht ab', async ({ page, context }) => {
  await oeffneAls(page, 'Ben');
  const zwei = await context.newPage();
  await verbinde(zwei);
  await zwei.goto(page.url());
  await expect(zwei.locator('#screen-home')).toBeVisible();
  await zwei.waitForLoadState('networkidle');
  await page.bringToFront();
  await zuFreunde(page);
  await druecke(page, 'Für Eltern');
  await druecke(page, 'Neuen Eltern-Code holen');
  await antworte(page, 'Neuen Code holen');
  await expect(titel(page)).toHaveText('Für deine Eltern');
  await page.waitForLoadState('networkidle');
  const { token } = await mp(page);
  await page.close();
  await zuFreunde(zwei);
  await expect(seite(zwei)).toContainText('1 Freund');
  const danach = await mp(zwei);
  expect(danach.token).toBe(token);
  expect(danach.abgelaufen).toBeUndefined();
});

test('Zurück in der App: Ein neuer Freund wird gleich gemeldet', async ({ page }) => {
  await oeffneAls(page, 'Ben');
  await w.ruf('POST', 'freunde/einloesen', 'Mia', { code: await w.code('Ben') });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('#sicherung-titel')).toHaveText('Mia und du seid jetzt Freunde!');
});

test('Voriger Server: Eine wartende Herausforderung an einen Freund bleibt liegen und kommt später an', async ({ page }) => {
  await oeffneAls(page, 'Mia');
  w.stoerung = (p, m, b) => /freunde/.test(p) ? [404, { error: 'Not Found' }]
    : p === '/api/challenges' && m === 'POST' && !JSON.parse(b).challengedNickname ? [400, { error: 'challengedNickname, seed, seedDate, score, correctCount required' }] : undefined;
  await page.evaluate(d => { state.mp.pendingUploads = [d]; saveState(); return mpSyncPending(); }, wartendNeu('Ida', miaIda));
  expect(pfade()).toContain('POST challenges');
  await page.waitForLoadState('networkidle');
  expect((await mp(page)).pendingUploads).toHaveLength(1);
  await expect(page.locator('#sicherung-meldung')).not.toContainText('nicht geklappt');
  w.stoerung = null;
  await page.evaluate(() => mpSyncPending());
  await expect.poll(async () => (await mp(page)).pendingUploads.length).toBe(0);
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(1);
});

for (const [was, weg] of [['Eltern-Code', async page => {
  await druecke(page, 'Eltern-Code eingeben');
  const los = halte('freunde/anmelden');
  await seite(page).getByLabel('Eltern-Code vom Zettel').fill(w.eltern.Ida);
  await druecke(page, 'Anmelden');
  return los;
}], ['Gruppe', async page => {
  await karte(page, 'Gruppe').click();
  await page.locator('#mp-tab-login').click();
  const los = halte('players/auth');
  await feld(page, 'login-code').fill('EINS-0001');
  await feld(page, 'login-nick').fill('Tom');
  await feld(page, 'login-pin').fill('2222');
  await druecke(page, 'Anmelden →');
  return los;
}]]) {
  test(`Die Rückfrage zu einem anderen Kind legt sich nicht über eine Runde: ${was}`, async ({ page }) => {
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', benIda)], mehr: { abgelaufen: true } });
    await zeige(page, 'mp-join');
    const los = await weg(page);
    await zeige(page, 'home');
    await pmBlitzStarten(page, 'plus', { anhalten: false });
    await expect(page.locator('#screen-game')).toBeVisible();
    const antwort = page.waitForResponse(/freunde\/anmelden|players\/auth/);
    los();
    await (await antwort).finished();
    await page.waitForTimeout(300); // Zeit für eine Rückfrage, die nicht kommen darf
    await expect(dialog(page)).toBeHidden();
    expect(await mp(page)).toMatchObject({ nickname: 'Ben', pendingUploads: [{}] });
  });
}

test('Auf einem anderen Gerät ausgeschaltet: Wartende Duelle mit Freunden verschwinden ohne Meldung', async ({ page }) => {
  await oeffneAls(page, 'Mia');
  w.stoerung = p => (p === '/api/freunde' ? [403, { error: 'x', code: 'freunde_zustimmung_fehlt' }] : undefined);
  await page.evaluate(d => { state.mp.pendingUploads = d; saveState(); return holeFreunde(); }, [wartendNeu('Ida', miaIda), wartendNeu('Tom')]);
  expect((await mp(page)).pendingUploads.map(u => u.duell.name)).toEqual(['Tom']);
});

test('„Entfernen“ in der Meldung wirkt auch, wenn gerade etwas anderes unterwegs ist', async ({ page }) => {
  await oeffneAls(page, 'Ben');
  await w.ruf('POST', 'freunde/einloesen', 'Mia', { code: await w.code('Ben') });
  const los = halte('freunde/code');
  await page.evaluate(() => geheFreunde('freunde'));
  await expect(page.locator('#sicherung-titel')).toHaveText('Mia und du seid jetzt Freunde!');
  await page.evaluate(() => holeFreundesCode());
  await antworte(page, 'Entfernen');
  los();
  await expect.poll(async () => (await w.freunde('Ben')).map(f => f.nickname)).toEqual(['Ida']);
  await expect(seite(page)).toContainText('1 Freund');
});
