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
// vorher ist Ben noch angemeldet: Die App fragt, bevor ein anderes Kind seinen Platz einnimmt.
async function meldeInGruppeAn(page, name, pin) {
  await zeige(page, 'mp-join');
  await karte(page, 'Gruppe').click();
  await page.locator('#mp-tab-login').click();
  await feld(page, 'login-code').fill('EINS-0001');
  await feld(page, 'login-nick').fill(name);
  await feld(page, 'login-pin').fill(pin);
  await druecke(page, 'Anmelden →');
  await antworte(page, 'Trotzdem anmelden');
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

test.describe('FC35a: Ein anderes Kind nimmt den Platz ein', () => {
  const NOCH = 'Ohne den Eltern-Code kommt Ben danach nicht mehr an die Freunde. Habt ihr ihn aufgeschrieben?';
  const zeilen = page => page.locator('#sicherung-zeilen > div');
  async function meldeTomAn(page) {
    await zeige(page, 'mp-join');
    await karte(page, 'Gruppe').click();
    await page.locator('#mp-tab-login').click();
    await feld(page, 'login-code').fill('EINS-0001');
    await feld(page, 'login-nick').fill('Tom');
    await feld(page, 'login-pin').fill('2222');
    await druecke(page, 'Anmelden →');
  }

  test('ohne Wartendes: Die App fragt, „Zurück“ ändert nichts', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await meldeTomAn(page);
    await expect(page.locator('#sicherung-titel')).toHaveText('Hier ist noch Ben angemeldet.');
    await expect(zeilen(page)).toHaveText([NOCH]);
    await expect(dialog(page).getByRole('button', { name: 'Zurück' })).toBeFocused();
    const vorher = await mp(page);
    await antworte(page, 'Zurück');
    expect(await mp(page)).toEqual(vorher);
    expect(vorher.nickname).toBe('Ben');
    await druecke(page, 'Anmelden →');
    await antworte(page, 'Trotzdem anmelden');
    await expect.poll(async () => (await mp(page)).nickname).toBe('Tom');
  });

  test('mit Wartendem: beides in einer Rückfrage', async ({ page }) => {
    w.stoerung = (p, m) => (p === '/api/challenges' && m === 'POST' ? 'netz' : undefined);
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', benIda)] });
    await meldeTomAn(page);
    await expect(page.locator('#sicherung-titel')).toHaveText('Hier wartet noch 1 Ergebnis von Ben.');
    await expect(zeilen(page)).toHaveText(['Wenn sich jemand anderes anmeldet, ist es weg.', NOCH]);
    await antworte(page, 'Trotzdem anmelden');
    await expect.poll(async () => (await mp(page)).nickname).toBe('Tom');
    await expect(dialog(page)).toBeHidden();
  });

  test('Keine Rückfrage: dasselbe Kind, abgemeldet, schon in einer Gruppe, Kind in einer Gruppe', async ({ page }) => {
    for (const [wer, mehr] of [['Ben', { abgelaufen: true }], ['Ben', { inGruppe: true }], ['Mia', { abgelaufen: true }]]) {
      await oeffneAls(page, wer, { mehr });
      await page.evaluate(() => { showScreen('mp-beitritt'); mpShowTab('login'); });
      for (const [name, wert] of [['code', 'EINS-0001'], ['nick', 'Tom'], ['pin', '2222']]) await feld(page, `login-${name}`).fill(wert);
      await druecke(page, 'Anmelden →');
      await expect.poll(async () => (await mp(page)).nickname, `${wer} ${JSON.stringify(mehr)}`).toBe('Tom');
      await expect(dialog(page)).toBeHidden();
    }
    // Ben tritt selbst einer Gruppe bei: Er bleibt dasselbe Kind.
    await oeffneAls(page, 'Ben');
    await zeige(page, 'mp-join');
    await karte(page, 'Gruppe').click();
    await elternJa(page);
    for (const [name, wert] of [['code', 'EINS-0001'], ['nick', 'Benno'], ['pin', '4444']]) await feld(page, `join-${name}`).fill(wert);
    await druecke(page, 'Gruppe beitreten ✓');
    await expect.poll(async () => (await mp(page)).nickname).toBe('Benno');
    await expect(dialog(page)).toBeHidden();
  });

  test('Sicherung: Die Sätze stehen nur bei der Sicherung eines anderen Kindes', async ({ page }) => {
    const hole = async name => {
      await page.evaluate(name => {
        const p = { erstellt: new Date(), spielstand: { ...JSON.parse(JSON.stringify(state)), name }, inGruppe: false };
        SicherungLogic.pruefeSicherung = () => p;
        return sicherungGewaehlt({ files: [new File(['{}'], 'x.json')], value: '' });
      }, name);
      await expect(page.locator('#sicherung-titel')).toHaveText('Diesen Spielstand holen?');
    };
    await oeffneAls(page, 'Ben');
    await zeige(page, 'settings');
    await hole('Lotte');
    await expect(zeilen(page)).toHaveCount(5);
    await expect(zeilen(page).nth(3)).toHaveText('Hier ist noch Ben angemeldet.');
    await expect(zeilen(page).nth(4)).toHaveText(NOCH);
    await expect(dialog(page).getByRole('button', { name: 'Ersetzen' })).toBeVisible();
    await page.keyboard.press('Escape');
    await hole('Henry');
    await expect(zeilen(page)).toHaveCount(3);
    await expect(dialog(page)).not.toContainText(/Eltern-Code|Hier ist noch/);
    for (const [wer, mehr] of [['Ben', { abgelaufen: true }], ['Mia', {}]]) {
      await oeffneAls(page, wer, { mehr });
      await zeige(page, 'settings');
      await hole('Lotte');
      await expect(dialog(page)).not.toContainText(/Eltern-Code|Hier ist noch/);
    }
  });
});

test.describe('FC1b: Die Eltern lehnen die Gruppe ab, möchten aber Freunde', () => {
  const absatz = page => page.locator('#mp-eltern-nur-freunde');
  const TEXT = 'Ihr möchtet nur Freunde, ohne die Gruppe? Löscht zuerst die Daten in der Gruppe: Tippt auf Gruppe, „Gruppe verlassen“ und „Abmelden und alles löschen“. Danach könnt ihr unter „Freunde und Gruppe“ die Freunde einschalten.';
  const pausiere = wer => w.db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(w.id[wer]);

  test('Der beschriebene Weg führt aus der Pause wirklich zu den Freunden', async ({ page }) => {
    await oeffneAls(page, 'Tom', { freunde: false });
    pausiere('Tom');
    await zeige(page, 'mp-join');
    await expect(absatz(page)).toHaveText(TEXT);
    const [knopf, text] = [await page.locator('#mp-eltern-weiter').boundingBox(), await absatz(page).boundingBox()];
    expect(text.y).toBeGreaterThanOrEqual(knopf.y + knopf.height);
    await expect(page.locator('#mp-gruppe-karte')).toBeVisible();
    await page.locator('#mp-gruppe-karte').click();
    await druecke(page, 'Gruppe verlassen');
    await expect(page.locator('#verlassen-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#verlassen-dialog').getByRole('button', { name: 'Abmelden und alles löschen' }).click();
    await page.locator('#loeschen-pin').fill('2222');
    await expect(page.locator('#loeschen-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#loeschen-ja').click();
    await expect.poll(async () => (await mp(page)).nickname).toBeNull();
    await zuFreunde(page);
    await erlaube(page);
    await expect(titel(page)).toHaveText('Dein Spitzname');
  });

  test('Der Absatz fehlt vor einem Beitritt und wenn schon Freunde eingeschaltet sind', async ({ page }) => {
    await oeffneAls(page, null);
    await zeige(page, 'mp-join');
    await karte(page, 'Gruppe').click();
    await expect(page.locator('#mp-eltern')).toBeVisible();
    await expect(absatz(page)).toBeHidden();
    await oeffneAls(page, 'Mia');
    pausiere('Mia');
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-eltern-titel')).toHaveText('Neu: Deine Eltern müssen zustimmen');
    await expect(absatz(page)).toBeHidden();
  });
});
