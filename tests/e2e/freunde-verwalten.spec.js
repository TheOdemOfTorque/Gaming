// Freundes-Code, App: ausschalten, Beitritt zur Gruppe, sichern und zurücksetzen, Datenschutz
// (Spec „Freundes-Code Design“, Testfälle FA12 bis FA17, FA31 bis FA33).
const { test, expect } = require('./fixtures');
const { w, zeige, elternJa, feld, wartet, runde, h, KOPF, API } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls, seite, titel, druecke, karte, zuFreunde, pfade, mp, wartendNeu, antworte } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
let fs;
test.beforeEach(async () => {
  await neueFreundeWelt();
  await w.kind('Ben'); await w.kind('Ida');
  await w.einschalten('Mia');
  fs = { benIda: await w.befreunde('Ben', 'Ida'), miaIda: await w.befreunde('Mia', 'Ida') };
});

const s = page => page.locator('#screen-mp-join');
const dialog = page => page.locator('#sicherung-dialog');
const meldung = page => page.locator('#sicherung-meldung');
const schonDabei = page => page.locator('.screen.active .schon-dabei');
const SCHON = 'Du bist schon in einer Gruppe. Melde dich hier mit Gruppen-Code, Spitzname und PIN an.';
const SCHON_PIN = 'Es ist die PIN, die du beim Beitreten eingegeben hast.';
const VERGESSEN = 'PIN vergessen? Frag die Person, von der du den Gruppen-Code hast.';
const UMZUG = 'Deine Freunde bleiben. Sie sehen dann deinen Spitznamen aus der Gruppe. Auf einem neuen Gerät meldest du dich danach mit Gruppen-Code, Spitzname und PIN an. Der Eltern-Code gilt nicht mehr.';
const ERWACHSEN = 'Hol dafür einen Erwachsenen dazu.';
const freundschaften = () => w.db.prepare('SELECT COUNT(*) AS n FROM freundschaften').get().n;
const tritt = async (wer, name = 'Benno') => {
  const r = await w.ruf('POST', 'players/join', wer, { groupCode: 'EINS-0001', nickname: name, pinHash: h('4444'), zustimmung: 'eltern-1', umzug: true });
  expect(r.status).toBe(200);
  return r.body.token;
};
async function zumAusschalten(page) {
  await zuFreunde(page);
  await druecke(page, 'Für Eltern');
  await expect(titel(page)).toHaveText('Für Eltern');
}
async function fuelleBeitritt(page, name = 'Benno', pin = '4444') {
  await feld(page, 'join-code').fill('eins-0001');
  await feld(page, 'join-nick').fill(name);
  await feld(page, 'join-pin').fill(pin);
  await druecke(page, 'Gruppe beitreten ✓');
}
async function meldeAn(page, name = 'Benno', pin = '4444') {
  await feld(page, 'login-code').fill('EINS-0001');
  await feld(page, 'login-nick').fill(name);
  await feld(page, 'login-pin').fill(pin);
  await druecke(page, 'Anmelden →');
}
async function anmeldeReiter(page) {
  await expect(page.locator('#mp-panel-login')).toBeVisible();
  for (const f of ['code', 'nick', 'pin']) await expect(feld(page, 'login-' + f)).toHaveValue('');
  await expect(page.locator('#mp-panel-login')).toContainText(VERGESSEN);
}

test.describe('FA12: Freunde ausschalten', () => {
  test('ohne Gruppe: zwei Rückfragen, danach ist das Kind auf dem Server weg, der Lernstand bleibt', async ({ page }) => {
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', fs.benIda)] });
    w.stoerung = p => (p === '/api/challenges' ? 'netz' : undefined);
    await page.evaluate(() => { state.xp = 321; saveState(); });
    await zumAusschalten(page);
    await expect(seite(page)).toContainText(ERWACHSEN);
    await expect(seite(page)).toContainText('Gelöscht werden Spitzname, Freunde und Duelle auf dem Server. Der Lernstand auf diesem Gerät bleibt.');
    await expect(seite(page).getByLabel('PIN der Gruppe')).toHaveCount(0);
    await druecke(page, 'Freunde ausschalten');
    await expect(page.locator('#sicherung-titel')).toHaveText('Wirklich ausschalten?');
    await expect(page.locator('#sicherung-zeilen')).toHaveText('Alle Freunde und eure Duelle sind dann gelöscht. Das lässt sich nicht zurückholen.');
    await expect(dialog(page).getByRole('button', { name: 'Zurück' })).toHaveClass(/btn-primary/);
    await antworte(page, 'Zurück');
    expect(pfade()).not.toContain('POST freunde/ausschalten');
    expect(w.kinder()).toContain('Ben');
    w.stoerung = () => 'netz';
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await expect(seite(page).getByRole('alert').last()).toHaveText('Dafür brauchst du Internet.');
    expect(w.kinder()).toContain('Ben');
    expect((await mp(page)).token).toBeTruthy();
    w.stoerung = p => (p === '/api/challenges' ? 'netz' : undefined);
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await expect(meldung(page)).toHaveText('Freunde sind ausgeschaltet. Auf dem Server ist alles dazu gelöscht.');
    await expect(titel(page)).toHaveText('Freunde und Gruppe');
    await expect(page.locator('#mp-geloescht')).toBeHidden();
    await expect(karte(page, 'Freunde')).toContainText('Mit einem Code, auch ohne Gruppe');
    expect(w.kinder()).toEqual(['Ida']);
    expect(await wartet(page)).toEqual([]);
    expect(await page.evaluate(() => state.xp)).toBe(321);
  });

  test('ohne Gruppe: Die Antwort geht verloren, der zweite Versuch meldet „gelöscht“', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await zumAusschalten(page);
    let einmal = true;
    w.stoerung = async (p, methode) => {
      if (p !== '/api/freunde/ausschalten' || methode !== 'POST' || !einmal) return undefined;
      einmal = false;
      await w.ruf('POST', 'freunde/ausschalten', 'Ben', {});
      return 'netz';
    };
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await expect(seite(page).getByRole('alert').last()).toHaveText('Dafür brauchst du Internet.');
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await expect(meldung(page)).toHaveText('Freunde sind ausgeschaltet. Auf dem Server ist alles dazu gelöscht.');
    await expect(page.locator('#mp-geloescht')).toBeHidden();
    expect((await mp(page)).nickname).toBeNull();
  });

  test('in einer Gruppe: mit PIN, die Gruppe und Wartendes daraus bleiben', async ({ page }) => {
    await oeffneAls(page, 'Mia', { wartend: [wartendNeu('Ida', fs.miaIda), wartendNeu('Tom', null, 6), runde(1)] });
    await page.evaluate(() => { Object.defineProperty(navigator, 'onLine', { value: false, configurable: true }); });
    await page.evaluate(w => { state.mp.pendingUploads = w; saveState(); }, [wartendNeu('Ida', fs.miaIda), wartendNeu('Tom', null, 6), runde(1)]);
    await page.evaluate(() => { const alt = mpSyncPending; mpSyncPending = async () => {}; window._sync = alt; Object.defineProperty(navigator, 'onLine', { value: true, configurable: true }); });
    w.db.prepare('DELETE FROM direct_challenges').run();
    await zumAusschalten(page);
    await expect(seite(page)).toContainText('Gelöscht werden alle Freunde und eure Duelle. In der Gruppe ändert sich nichts.');
    await expect(seite(page)).not.toContainText('Eltern-Code');
    const pin = seite(page).getByLabel('PIN der Gruppe'), fehler = seite(page).getByRole('alert').last();
    await druecke(page, 'Freunde ausschalten');
    await expect(fehler).toHaveText('Die PIN hat 4 Ziffern.');
    await expect(dialog(page)).toBeHidden();
    await pin.fill('9999');
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await expect(fehler).toHaveText('Die PIN stimmt nicht. Es ist noch nichts gelöscht.');
    expect((await mp(page)).pendingUploads).toHaveLength(3);
    await pin.fill('1111');
    await druecke(page, 'Freunde ausschalten');
    await antworte(page, 'Ja, ausschalten');
    await expect(meldung(page)).toHaveText('Freunde sind ausgeschaltet. Auf dem Server ist alles dazu gelöscht.');
    await expect(titel(page)).toHaveText('Freunde und Gruppe');
    await expect(page.locator('#mp-gruppe-karte')).toContainText('EINS-0001');
    await expect(karte(page, 'Freunde')).toContainText('Mit einem Code, auch ohne Gruppe');
    expect((await mp(page)).pendingUploads.map(u => u.duell?.name || 'Blitz')).toEqual(['Tom', 'Blitz']);
    expect(freundschaften()).toBe(1);
    await page.evaluate(() => window._sync());
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(1);
  });
});

test('FA13: Die betreuende Person löscht das Kind: Es liest, dass Gruppe und Freunde weg sind', async ({ page }) => {
  await oeffneAls(page, 'Mia');
  expect((await w.anfrage('DELETE', `/api/admin/players/${w.id.Mia}?group=EINS-0001`, undefined, { 'X-Admin-Pin': h('9001') })).status).toBe(200);
  await zeige(page, 'mp-join');
  await expect(page.locator('#mp-geloescht')).toHaveText('Deine Daten in der Gruppe und deine Freunde sind gelöscht. Dein Spielstand auf diesem Gerät ist noch da. Mit deinen Eltern kannst du neu beitreten.');
});

test.describe('FA14: Beitritt aus „ohne Gruppe“', () => {
  test('Freunde und Wartendes bleiben, nach „Nur abmelden“ und Anmelden sind sie wieder da', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await zeige(page, 'mp-join');
    await karte(page, 'Gruppe').click();
    await elternJa(page);
    await expect(page.locator('#mp-umzug')).toHaveText(UMZUG);
    await fuelleBeitritt(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(await mp(page)).toMatchObject({ groupCode: 'EINS-0001', nickname: 'Benno', kind: w.id.Ben });
    await zuFreunde(page);
    await expect(seite(page).locator('.fr-name')).toContainText('Ida');
    expect((await w.freunde('Ida')).map(f => f.nickname).sort()).toEqual(['Benno', 'Mia']);
    await zeige(page, 'mp-gruppe');
    await druecke(page, 'Gruppe verlassen');
    await expect(page.locator('#verlassen-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#verlassen-abmelden').click();
    await expect(page.locator('#mp-form-panel')).toBeVisible();
    await page.locator('#mp-tab-login').click();
    await meldeAn(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    await zuFreunde(page);
    await expect(seite(page).locator('.fr-name')).toContainText('Ida');
  });

  test('Wer keine Freunde eingeschaltet hat, sieht keinen Hinweis', async ({ page }) => {
    await oeffneAls(page, null);
    await zeige(page, 'mp-join');
    await karte(page, 'Gruppe').click();
    await elternJa(page);
    await expect(feld(page, 'join-code')).toBeVisible();
    await expect(page.locator('#mp-umzug')).toBeHidden();
    await fuelleBeitritt(page, 'Neu');
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(JSON.parse(w.anfragen.find(a => a.url.endsWith('players/join')).body)).not.toHaveProperty('umzug');
  });

  test('„Alles löschen“ in der Gruppe nennt auch die Freunde', async ({ page }) => {
    for (const [freunde, text] of [[true, 'Weg sind dann: Spitzname, Ergebnisse, Duelle, Lernstand und Spielzeiten auf dem Server und deine Freunde. Das lässt sich nicht rückgängig machen.'],
      [false, 'Weg sind dann: Spitzname, Ergebnisse, Duelle, Lernstand und Spielzeiten auf dem Server. Das lässt sich nicht rückgängig machen.']]) {
      await page.unrouteAll();
      await oeffneAls(page, freunde ? 'Mia' : 'Tom', { freunde });
      await zeige(page, 'mp-gruppe');
      await druecke(page, 'Gruppe verlassen');
      await expect(page.locator('#verlassen-dialog')).not.toHaveClass(/frisch/);
      await page.locator('#verlassen-loeschen').click();
      await expect(page.locator('#loeschen-dialog .verlassen-text').first()).toHaveText(text);
    }
  });
});

test.describe('FA15: „Freunde“ ohne brauchbare Antwort', () => {
  for (const [was, antwort, text] of [['ohne Netz', 'netz', 'Dafür brauchst du Internet.'], ['voriger Server, 404', [404, { error: 'Not found' }], 'Das hat nicht geklappt. Versuch es später nochmal.'],
    ['ausgeschaltet, 503', [503, { error: 'aus' }], 'Das hat nicht geklappt. Versuch es später nochmal.']]) {
    test(was, async ({ page }) => {
      await oeffneAls(page, 'Ben');
      w.stoerung = () => antwort;
      await page.evaluate(() => { _freunde = null; });
      await zuFreunde(page);
      await expect(seite(page).getByRole('status')).toHaveText(text);
      expect(await mp(page)).toMatchObject({ nickname: 'Ben', token: w.token.Ben });
      expect((await mp(page)).abgelaufen).toBeUndefined();
    });
  }
  test('Server ohne Antwort: Hinweis nach höchstens 20 Sekunden', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await page.route(`${API}/api/freunde`, () => {});
    await page.evaluate(() => { _freunde = null; });
    await zuFreunde(page);
    await page.clock.runFor(20000);
    await expect(seite(page).getByRole('status')).toHaveText('Dafür brauchst du Internet.');
  });
});

test('FA16: Die Datenschutzseite nennt Freunde, Eltern-Code, wer was sieht, Fristen und das Löschen', async ({ page, context }) => {
  await oeffneAls(page, 'Ben');
  await zuFreunde(page);
  await context.setOffline(true);
  await page.evaluate(() => oeffneDatenschutz(document.body));
  const t = page.locator('#datenschutz-text');
  await expect(t).toBeVisible();
  for (const x of ['Ohne Gruppe und ohne Freunde schickt die App nichts davon ins Internet.', 'Auf dem Server, wenn dein Kind Freunde eingeschaltet hat',
    'Prüfwert des Eltern-Codes', 'spätestens einen Tag nach Ablauf', 'War dein Kind zwölf Monate lang nicht online',
    'Ein Freund sieht nur den Spitznamen und die Ergebnisse gemeinsamer Duelle.', 'Der Betreiber der App',
    '„Für Eltern“ und „Freunde ausschalten“',
    'Ist der Eltern-Code verloren und kein Gerät mehr angemeldet, löscht der Server die Daten nach 12 Monaten ohne Nutzung. Früher geht es nur, wenn wir sicher feststellen können, um welches Kind es geht. Schreib uns dann.',
    'feedback@fluxautomation.de']) await expect(t).toContainText(x);
});

test.describe('FA17: Sichern und Zurücksetzen', () => {
  const RESET = 'Deine Freunde bleiben auf dem Server. Schalte sie vorher aus, wenn du das nicht willst.';
  for (const [was, wer, freunde, code, reset] of [['mit Freunden ohne Gruppe', 'Ben', true, true, true], ['ohne beides', null, false, false, false], ['nur Gruppe', 'Tom', false, false, false]]) {
    test(was, async ({ page }) => {
      await oeffneAls(page, wer, { freunde });
      await zeige(page, 'settings');
      await page.evaluate(() => spielstandSichern(document.body));
      if (code) {
        await expect(page.locator('#sicherung-zeilen')).toHaveText('Auf einem neuen Gerät brauchst du den Eltern-Code.');
        await expect(dialog(page)).not.toContainText('null');
        await page.keyboard.press('Escape');
      } else if (wer) {
        await expect(dialog(page)).toContainText('Gruppen-Code: EINS-0001');
        await expect(dialog(page)).not.toContainText('Eltern-Code');
        await page.keyboard.press('Escape');
      } else await expect(dialog(page)).toBeHidden();
      let frage = '';
      page.once('dialog', d => { frage = d.message(); d.dismiss(); });
      await page.evaluate(() => resetAll());
      if (reset) expect(frage).toContain(RESET); else expect(frage).not.toContain(RESET);
      if (wer !== 'Tom') expect(frage).not.toContain('Deine Daten in der Gruppe');
    });
  }
  test('Eine Sicherung ohne Gruppe fordert nicht zum Anmelden in der Gruppe auf', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    expect(await page.evaluate(() => SicherungLogic.baueSicherung(state, () => null, { appVersion: 'x', jetzt: new Date() }).inGruppe)).toBe(false);
  });
});

test.describe('FA31: Die Antwort auf den Beitritt geht verloren', () => {
  test.beforeEach(async ({ page }) => {
    await oeffneAls(page, 'Ben');
    let einmal = true;
    w.stoerung = async (p, methode, inhalt) => {
      if (p === '/api/challenges' && methode === 'POST') return 'netz';
      if (p !== '/api/players/join' || !einmal) return undefined;
      einmal = false;
      await w.ruf('POST', 'players/join', 'Ben', JSON.parse(inhalt));
      return 'netz';
    };
    await page.evaluate(d => { state.mp.pendingUploads = [d]; saveState(); }, wartendNeu('Ida', fs.benIda));
    await zeige(page, 'mp-beitritt');
    await elternJa(page);
    await fuelleBeitritt(page);
    await expect(page.locator('#mp-join-error')).toHaveText('Kein Internet? Versuch es nochmal.');
  });

  test('dieselben Angaben gelingen, Freunde und Wartendes sind da', async ({ page }) => {
    w.stoerung = null;
    await druecke(page, 'Gruppe beitreten ✓');
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(1);
    await zuFreunde(page);
    await expect(seite(page).locator('.fr-name')).toContainText('Ida');
    expect(w.db.prepare("SELECT COUNT(*) AS n FROM players WHERE nickname = 'Benno'").get().n).toBe(1);
  });

  test('andere Angaben: Hinweis über dem Formular, „Anmelden“ führt weiter', async ({ page }) => {
    await fuelleBeitritt(page, 'Anders');
    await expect(schonDabei(page)).toContainText(SCHON);
    await expect(schonDabei(page).locator('small')).toHaveText(SCHON_PIN);
    await expect(page.locator('#mp-join-error')).toBeHidden();
    const [oben, form] = await page.evaluate(() => [document.querySelector('.screen.active .schon-dabei'), document.getElementById('mp-join-code')].map(e => e.getBoundingClientRect().top));
    expect(oben).toBeLessThan(form);
    await schonDabei(page).getByRole('button', { name: 'Anmelden' }).click();
    await anmeldeReiter(page);
    w.stoerung = null;
    await meldeAn(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(1);
  });
});

test.describe('FA32: Beigetreten auf einem anderen Gerät', () => {
  test('Hinweis statt Karte „Gruppe“ und auf „Für Eltern“, Freunde und Duelle gehen weiter', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await tritt('Ben');
    w.stoerung = p => (p === '/api/challenges' ? 'netz' : undefined);
    await page.evaluate(d => { state.mp.pendingUploads = [d]; saveState(); }, wartendNeu('Ida', fs.benIda));
    await zeige(page, 'mp-join');
    await expect(schonDabei(page)).toContainText(SCHON);
    await expect(schonDabei(page).locator('small')).toHaveText(SCHON_PIN);
    await expect(page.locator('#mp-gruppe-karte')).toBeHidden();
    await expect(s(page).getByRole('button', { name: 'Jemanden herausfordern' })).toBeVisible();
    await karte(page, 'Freunde').click();
    await expect(seite(page).locator('.fr-name')).toContainText('Ida');
    await druecke(page, 'Für Eltern');
    await expect(schonDabei(page)).toContainText(SCHON);
    for (const n of ['Neuen Eltern-Code holen', 'Freunde ausschalten']) await expect(seite(page).getByRole('button', { name: n })).toHaveCount(0);
    await schonDabei(page).getByRole('button', { name: 'Anmelden' }).click();
    await anmeldeReiter(page);
    w.stoerung = null;
    await meldeAn(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(1);
    expect((await mp(page)).inGruppe).toBeUndefined();
  });

  for (const [was, knopf, ja] of [['Neuen Eltern-Code', 'Neuen Eltern-Code holen', 'Neuen Code holen'], ['Freunde ausschalten', 'Freunde ausschalten', 'Ja, ausschalten']]) {
    test(`Veralteter Stand, „${was}“ zeigt denselben Hinweis`, async ({ page }) => {
      await oeffneAls(page, 'Ben');
      await zumAusschalten(page);
      await tritt('Ben');
      await druecke(page, knopf);
      await antworte(page, ja);
      await expect(schonDabei(page)).toContainText(SCHON);
      await expect(seite(page).getByRole('button', { name: knopf })).toHaveCount(0);
      expect(freundschaften()).toBe(2);
    });
  }

  test('Anmeldung abgelaufen, bevor das Gerät davon erfuhr: Weg über „Kein Eltern-Code mehr da?“', async ({ page }) => {
    await tritt('Ben');
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', fs.benIda)], mehr: { abgelaufen: true } });
    await zeige(page, 'mp-join');
    await druecke(page, 'Kein Eltern-Code mehr da?');
    await druecke(page, 'Anmelden');
    await anmeldeReiter(page);
    await meldeAn(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(1);
  });

  test('Anmelden als ein anderes Kind fragt vorher, „Zurück“ ändert nichts', async ({ page }) => {
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', fs.benIda)], mehr: { abgelaufen: true } });
    const vorher = await mp(page);
    await zeige(page, 'mp-join');
    await druecke(page, 'Kein Eltern-Code mehr da?');
    await druecke(page, 'Anmelden');
    await meldeAn(page, 'Tom', '2222');
    await expect(dialog(page)).toContainText('Hier wartet noch 1 Ergebnis von Ben.');
    await antworte(page, 'Zurück');
    expect(await mp(page)).toEqual(vorher);
    await druecke(page, 'Anmelden →');
    await antworte(page, 'Trotzdem anmelden');
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(await mp(page)).toMatchObject({ nickname: 'Tom', pendingUploads: [] });
    expect((await mp(page)).freunde).toBeUndefined();
    expect(pfade()).not.toContain('POST challenges');
  });
});

for (const [breite, hoehe] of [[390, 760], [320, 568], [734, 343]]) {
  test(`FA33: „PIN vergessen?“ steht unter dem PIN-Feld, ${breite}×${hoehe}`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await oeffneAls(page, null);
    await zeige(page, 'mp-beitritt');
    await page.locator('#mp-tab-login').click();
    const satz = page.locator('#mp-panel-login').getByText(VERGESSEN), pin = feld(page, 'login-pin'), b = page.getByRole('button', { name: 'Anmelden →' });
    await satz.scrollIntoViewIfNeeded();
    await expect(satz).toBeInViewport({ ratio: 0.98 }); // halbe Pixel beim Scrollen
    const [p, t] = [await pin.boundingBox(), await satz.boundingBox()];
    expect(t.y).toBeGreaterThanOrEqual(p.y + p.height);
    expect(t.x + t.width).toBeLessThanOrEqual(breite);
    await b.scrollIntoViewIfNeeded();
    await expect(b).toBeInViewport({ ratio: 1 });
  });
}
