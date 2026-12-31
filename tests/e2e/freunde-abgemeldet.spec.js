// Freundes-Code, App: abgemeldetes Gerät ohne Gruppe, Eltern-Code eines anderen Kindes, neu anfangen, gelöschtes Kind
// (Spec „Freundes-Code Design“, Testfälle FA23 bis FA29).
const { test, expect } = require('./fixtures');
const { w, zeige, beendeDuell, spieleRunde, einladungen } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls, seite, titel, druecke, karte, erlaube, pfade, gespeichert, mp, uuid, wartendNeu, wartendAntwort, antworte } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
let fs;
test.beforeEach(async () => {
  await neueFreundeWelt();
  await w.kind('Ben', 'Blitzfuchs'); await w.kind('Ida');
  fs = await w.befreunde('Ben', 'Ida');
});

const TEXT = 'Dieses Gerät ist abgemeldet. Hol einen Erwachsenen dazu und gebt den Eltern-Code ein. Dann siehst du sie wieder.';
const GELOESCHT = 'Deine Daten und deine Freunde sind auf dem Server gelöscht. Dein Spielstand auf diesem Gerät ist noch da. Mit deinen Eltern kannst du Freunde wieder einschalten.';
const s = page => page.locator('#screen-mp-join');
const abKarte = page => page.locator('#mp-abgemeldet');
const dialog = page => page.locator('#sicherung-dialog');
const meldung = page => page.locator('#sicherung-meldung');
// Gerät B holt einen neuen Eltern-Code und meldet sich damit, die Anmeldung von A gilt dann nicht mehr.
async function erneuere(wer = 'Ben') {
  const alt = w.token[wer], r = await w.ruf('POST', 'freunde/eltern-code', wer);
  expect(r.status).toBe(200);
  w.token[wer] = r.body.token; w.eltern[wer] = r.body.elternCode;
  await w.ruf('GET', 'freunde', wer);
  return alt;
}
const fordere = async (von, richtig = 7) => (await w.ruf('POST', 'challenges', von, { id: uuid(), freundschaft: fs, seed: 5, seedDate: '2027-02-01', score: 90, correctCount: richtig, reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } })).body.id;
const wartende = async page => (await mp(page)).pendingUploads.length;
const duelleAmServer = () => w.db.prepare('SELECT id, status FROM direct_challenges ORDER BY id').all();
async function gibElternCodeEin(page, code) {
  await seite(page).getByLabel('Eltern-Code vom Zettel').fill(code);
  await druecke(page, 'Anmelden');
}
// Öffnet Bens Gerät, das von der Erneuerung noch nichts weiß, und geht auf „Freunde und Gruppe“.
async function oeffneAbgemeldet(page, wartend = []) {
  await oeffneAls(page, 'Ben', { wartend, mehr: { nickname: 'Blitzfuchs', abgelaufen: true } });
  await zeige(page, 'mp-join');
  await expect(abKarte(page)).toBeVisible();
}

test.describe('FA23: Gerät B hat den Eltern-Code erneuert', () => {
  test('Karte statt Listen, auch nach einem Neustart; Üben und Spielen gehen weiter', async ({ page }) => {
    const alt = await erneuere();
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', fs)], mehr: { nickname: 'Blitzfuchs', token: alt } });
    for (let i = 0; i < 2; i++) {
      await page.locator('#mp-home-card').click();
      await expect(abKarte(page).getByRole('heading')).toHaveText('Deine Freunde sind noch da');
      await expect(abKarte(page).locator('p')).toHaveText(TEXT);
      await expect(abKarte(page).getByRole('button')).toHaveText(['Eltern-Code eingeben', 'Kein Eltern-Code mehr da?']);
      await expect(s(page).getByRole('button', { name: 'Jemanden herausfordern' })).toBeHidden();
      await expect(s(page).locator('#duell-einladungen')).toBeHidden();
      await expect(karte(page, 'Freunde')).toBeHidden();
      await expect(karte(page, 'Gruppe')).toBeVisible();
      for (const t of ['in deiner Gruppe', 'kein Internet', 'Kein Internet']) await expect(s(page)).not.toContainText(t, { useInnerText: true });
      expect(await wartende(page)).toBe(1);
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
    }
    await spieleRunde(page);
    await zeige(page, 'spiele');
    await expect(page.locator('#screen-spiele')).toBeVisible();
    expect(await wartende(page)).toBe(1);
  });

  for (const [richtung, text] of [['neu', 'Dieses Gerät ist abgemeldet. Deine Herausforderung wartet hier, bis ihr den Eltern-Code eingebt.'],
    ['antwort', 'Dieses Gerät ist abgemeldet. Dein Ergebnis wartet hier, bis ihr den Eltern-Code eingebt.']]) {
    test(`Mitten im Duell abgemeldet (${richtung}), FA24: Der Knopf steht direkt unter der Karte`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      if (richtung === 'antwort') await fordere('Ida');
      await oeffneAls(page, 'Ben', { mehr: { nickname: 'Blitzfuchs' } });
      await zeige(page, richtung === 'neu' ? 'mp-challenge-send' : 'mp-join');
      if (richtung === 'neu') await page.locator('[data-nickname="Ida"]').click();
      else await einladungen(page).getByRole('button', { name: 'Spielen', exact: true }).click();
      await page.locator('#duell-los').click();
      await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
      await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
      await erneuere();
      await beendeDuell(page);
      await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Geschafft!');
      await expect(page.locator('#duell-ausgang .du-s')).toHaveText(text);
      const b = page.locator('#screen-mp-duell').getByRole('button', { name: 'Eltern-Code eingeben' });
      await expect(b).toBeInViewport({ ratio: 1 });
      const [oben, blatt, lohn] = await page.evaluate(() => ['#duell-anmelden', '.du-blatt', '#duell-lohn'].map(q => document.querySelector(q).getBoundingClientRect().top));
      expect(blatt).toBeLessThan(oben);
      expect(oben).toBeLessThan(lohn);
      expect(await wartende(page)).toBe(1);
      await b.click();
      await expect(titel(page)).toHaveText('Eltern-Code');
      await gibElternCodeEin(page, w.eltern.Ben);
      await expect(titel(page)).toHaveText('Freunde');
      await expect.poll(() => wartende(page)).toBe(0);
      expect(duelleAmServer()).toHaveLength(1);
    });
  }
});

test('FA24: „Kein Eltern-Code mehr da?“ zeigt drei Absätze und nur ein „Zurück“', async ({ page }) => {
  await oeffneAbgemeldet(page);
  await druecke(page, 'Kein Eltern-Code mehr da?');
  await expect(titel(page)).toHaveText('Eltern-Code');
  const k = seite(page).locator('.fx-k');
  await expect(k).toHaveCount(3);
  for (const [i, t] of ['Ist ein anderes Gerät noch angemeldet? Dann macht dort unter „Für Eltern“ einen neuen Eltern-Code.',
    'Bist du inzwischen in einer Gruppe? Dann melde dich mit Gruppen-Code, Spitzname und PIN an. Anmelden',
    'Sonst fängst du neu an. Deine Freunde und wartenden Duelle sind dann weg, dein Lernstand bleibt. Mit neuen Freundes-Codes könnt ihr euch wieder verbinden. Neu anfangen'].entries()) {
    expect((await k.nth(i).innerText()).replace(/\s+/g, ' ').trim()).toBe(t);
  }
  await expect(page.locator('.screen.active').getByRole('button', { name: /Zurück/ })).toHaveCount(1);
  await druecke(page, '← Zurück');
  await expect(abKarte(page)).toBeVisible();
});

test('FA25: Mit dem gültigen Eltern-Code kommt alles genau einmal an, auch wenn eine Antwort verloren geht', async ({ page }) => {
  const id = await fordere('Ida');
  await erneuere();
  await oeffneAbgemeldet(page, [wartendNeu('Ida', fs), wartendAntwort(id, 'Ida', fs)]);
  let weg = 1;
  w.stoerung = async (p, methode, inhalt, kopf) => {
    if (!/challenges(\/[^/]+\/respond)?$/.test(p) || methode !== 'POST' || !weg) return undefined;
    weg--;
    await w.anfrage(methode, p, JSON.parse(inhalt), { 'X-Player-Token': (kopf || {})['x-player-token'] || w.token.Ben });
    return 'netz';
  };
  await druecke(page, 'Eltern-Code eingeben');
  await gibElternCodeEin(page, w.eltern.Ben);
  await expect(titel(page)).toHaveText('Freunde');
  await expect(seite(page).locator('.fr-name')).toContainText('Ida');
  await expect(dialog(page)).toBeHidden();
  await page.evaluate(() => mpSyncPending());
  await expect.poll(() => wartende(page)).toBe(0);
  expect(duelleAmServer()).toHaveLength(2);
  expect(duelleAmServer().find(d => d.id === id).status).toBe('completed');
  expect(pfade()).not.toContain('POST freunde/zustimmung');
  expect((await mp(page)).abgelaufen).toBeUndefined();
});

test.describe('FA26: Eltern-Code eines anderen Kindes, das genauso heißt', () => {
  test.beforeEach(() => w.kind('Zwilling', 'Blitzfuchs'));

  for (const [n, satz] of [[1, 'Hier wartet noch 1 Duell. Wenn ihr weitermacht, ist es weg.'], [2, 'Hier warten noch 2 Duelle. Wenn ihr weitermacht, sind sie weg.']]) {
    test(`${n} wartend: Zurück und Schließen ändern nichts, „Trotzdem anmelden“ verwirft`, async ({ page }) => {
      await erneuere();
      await oeffneAbgemeldet(page, Array.from({ length: n }, () => wartendNeu('Ida', fs)));
      const vorher = await mp(page);
      await druecke(page, 'Eltern-Code eingeben');
      await gibElternCodeEin(page, w.eltern.Zwilling);
      await expect(page.locator('#sicherung-titel')).toHaveText('Das ist der Eltern-Code von einem anderen Kind');
      await expect(page.locator('#sicherung-zeilen')).toHaveText(satz);
      await expect(dialog(page).getByRole('button', { name: 'Zurück' })).toBeFocused();
      await expect(dialog(page).getByRole('button', { name: 'Zurück' })).toHaveClass(/btn-primary/);
      expect(await mp(page)).toEqual(vorher);
      await antworte(page, 'Zurück');
      expect(await mp(page)).toEqual(vorher);
      await druecke(page, 'Anmelden');
      await expect(dialog(page)).toBeVisible();
      await page.reload();
      expect(await mp(page)).toMatchObject({ token: vorher.token, abgelaufen: true });
      expect(await wartende(page)).toBe(n);
      await zeige(page, 'mp-join');
      await druecke(page, 'Eltern-Code eingeben');
      await gibElternCodeEin(page, w.eltern.Zwilling);
      await antworte(page, 'Trotzdem anmelden');
      await expect(titel(page)).toHaveText('Freunde');
      await expect(seite(page)).toContainText('Noch keine Freunde');
      expect(await wartende(page)).toBe(0);
      expect(duelleAmServer()).toEqual([]);
      expect(pfade()).not.toContain('POST challenges');
    });
  }

  test('Ohne Wartendes keine Rückfrage', async ({ page }) => {
    await oeffneAbgemeldet(page);
    await druecke(page, 'Eltern-Code eingeben');
    await gibElternCodeEin(page, w.eltern.Zwilling);
    await expect(titel(page)).toHaveText('Freunde');
    await expect(dialog(page)).toBeHidden();
    expect((await mp(page)).kind).toBe(w.id.Zwilling);
  });

  test('Ein Duell, das gerade übertragen wird, zählt mit und landet nicht beim anderen Kind', async ({ page }) => {
    const alt = w.token.Ben;
    await oeffneAls(page, 'Ben', { mehr: { nickname: 'Blitzfuchs' } });
    let los;
    const halt = new Promise(r => { los = r; });
    w.stoerung = async (p, m) => { if (p === '/api/challenges' && m === 'POST') await halt; };
    await page.evaluate(d => { state.mp.pendingUploads.push(d); saveState(); mpSyncPending(); }, wartendNeu('Ida', fs));
    await expect.poll(pfade).toContain('POST challenges');
    await erneuere();
    expect(w.token.Ben).not.toBe(alt);
    await zeige(page, 'mp-join');
    await expect(abKarte(page)).toBeVisible();
    await druecke(page, 'Eltern-Code eingeben');
    await gibElternCodeEin(page, w.eltern.Zwilling);
    await expect(page.locator('#sicherung-zeilen')).toHaveText('Hier wartet noch 1 Duell. Wenn ihr weitermacht, ist es weg.');
    await antworte(page, 'Trotzdem anmelden');
    await expect(titel(page)).toHaveText('Freunde');
    los();
    await page.waitForLoadState('networkidle');
    expect(await mp(page)).toMatchObject({ kind: w.id.Zwilling, pendingUploads: [] });
    expect(duelleAmServer()).toEqual([]);
  });
});

test.describe('FA27: Anmeldung ohne das Feld mit der Kennung', () => {
  for (const [was, kaputt] of [['lesbar', false], ['beschädigt', true]]) {
    test(was, async ({ page }) => {
      const alt = await erneuere();
      await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', fs)], mehr: { nickname: 'Blitzfuchs', abgelaufen: true, kind: undefined, token: kaputt ? '???' : alt } });
      await zeige(page, 'mp-join');
      await druecke(page, 'Eltern-Code eingeben');
      await gibElternCodeEin(page, w.eltern.Ben);
      if (kaputt) return expect(page.locator('#sicherung-titel')).toHaveText('Das ist der Eltern-Code von einem anderen Kind');
      await expect(titel(page)).toHaveText('Freunde');
      await expect.poll(() => wartende(page)).toBe(0);
      expect(duelleAmServer()).toHaveLength(1);
      const datei = await page.evaluate(() => JSON.stringify(SicherungLogic.baueSicherung(state, k => localStorage.getItem(k), { appVersion: 'x', jetzt: new Date() })));
      expect(datei).not.toContain(w.id.Ben);
      for (const z of ['home', 'mp-join']) { await zeige(page, z); expect(await page.locator('body').innerText()).not.toContain(w.id.Ben); }
    });
  }
});

test.describe('FA28: Es ändert sich nichts, bis es gelungen ist', () => {
  test('falscher und alter Eltern-Code', async ({ page }) => {
    const alterCode = w.eltern.Ben;
    await erneuere();
    await oeffneAbgemeldet(page, [wartendNeu('Ida', fs)]);
    const vorher = await mp(page);
    await druecke(page, 'Eltern-Code eingeben');
    for (const code of ['ABCD-EFGH-JKLM-NPQR', alterCode]) {
      await gibElternCodeEin(page, code);
      await expect(seite(page).getByRole('alert')).toHaveText('Dieser Eltern-Code gilt nicht. Nehmt den, den ihr zuletzt aufgeschrieben habt.');
      expect(await mp(page)).toEqual(vorher);
    }
  });

  test('„Neu anfangen“: Abbruch, Schließen, ohne Netz und Fehler, dann erfolgreich', async ({ page }) => {
    await oeffneAbgemeldet(page, [wartendNeu('Ida', fs)]);
    const { token } = await mp(page), xp = await page.evaluate(() => { state.xp = 321; saveState(); return state.xp; });
    const bleibt = async () => {
      expect(await mp(page)).toMatchObject({ token, abgelaufen: true });
      expect(await wartende(page)).toBe(1);
    };
    const neu = async () => { await druecke(page, 'Kein Eltern-Code mehr da?'); await druecke(page, 'Neu anfangen'); };
    await neu();
    await expect(seite(page).getByRole('heading', { name: 'Hol bitte einen Erwachsenen dazu' })).toBeVisible();
    await druecke(page, 'Zurück');
    await bleibt();
    await page.reload();
    await bleibt();
    await zeige(page, 'mp-join');
    await neu();
    await erlaube(page);
    await seite(page).getByLabel('So sehen dich deine Freunde').fill('Nordstern');
    for (const antwort of ['netz', [500, {}]]) {
      w.stoerung = p => (p === '/api/freunde/kind' ? antwort : undefined);
      await druecke(page, 'Weiter');
      await expect(seite(page).getByRole('alert')).toHaveText(antwort === 'netz' ? 'Dafür brauchst du Internet.' : 'Das hat nicht geklappt. Versuch es später nochmal.');
      await bleibt();
    }
    w.stoerung = null;
    await druecke(page, 'Weiter');
    await expect(titel(page)).toHaveText('Für deine Eltern');
    expect(await wartende(page)).toBe(0);
    expect((await mp(page)).abgelaufen).toBeUndefined();
    expect(await page.evaluate(() => state.xp)).toBe(xp);
    expect(w.kinder()).toEqual(['Blitzfuchs', 'Ida', 'Nordstern']);
    expect(pfade()).not.toContain('POST challenges');
  });
});

test.describe('FA29: Das Kind ist auf dem Server gelöscht', () => {
  const loesche = async () => expect((await w.ruf('POST', 'freunde/ausschalten', 'Ben')).status).toBe(200);
  const geloescht = page => page.locator('#mp-geloescht');
  const merke = page => page.evaluate(() => mpCheckPendingChallenges());

  test('Text genau einmal, nichts wartet mehr, Einschalten geht', async ({ page }) => {
    await oeffneAls(page, 'Ben', { mehr: { nickname: 'Blitzfuchs' } });
    await loesche();
    await page.reload();
    await expect(geloescht(page)).toHaveText(GELOESCHT);
    await expect(abKarte(page)).toBeHidden();
    await expect(karte(page, 'Freunde')).toContainText('Mit einem Code, auch ohne Gruppe');
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
      await page.clock.runFor(1000);
      await expect(page.locator('#screen-home')).toBeVisible();
    }
    await page.locator('#mp-home-card').click();
    await expect(geloescht(page)).toBeHidden();
    w.anfragen.length = 0;
    await karte(page, 'Freunde').click();
    await erlaube(page);
    await seite(page).getByLabel('So sehen dich deine Freunde').fill('Blitzfuchs');
    await druecke(page, 'Weiter');
    await expect(titel(page)).toHaveText('Für deine Eltern');
    for (const a of w.anfragen) expect(a.token).not.toBe(w.token.Ben);
  });

  for (const [wo, los, zu] of [
    ['in einer Runde', page => page.evaluate(() => _doStartGame('training', [3], 'tap')), page => page.evaluate(() => quitGame(true))],
    ['in Lumo', page => page.evaluate(() => { currentGame = 'jumpnrun'; }), page => page.evaluate(() => { currentGame = null; })],
  ]) {
    test(`${wo}: erst danach, und nach dem Schließen beim nächsten Start`, async ({ page }) => {
      await oeffneAls(page, 'Ben', { mehr: { nickname: 'Blitzfuchs' } });
      await los(page);
      await loesche();
      await merke(page);
      await expect.poll(async () => (await mp(page)).nickname).toBeNull();
      await page.clock.runFor(1000);
      await expect(geloescht(page)).toBeHidden();
      const stand = await gespeichert(page);
      await zu(page);
      await zeige(page, 'home');
      await page.clock.runFor(1000);
      await expect(geloescht(page)).toHaveText(GELOESCHT);
      // Zweiter Durchgang: vor dem Lesen geschlossen
      await page.evaluate(t => { saveState = () => true; localStorage.clear(); JSON.parse(t).forEach(([k, v]) => localStorage.setItem(k, v)); }, stand);
      await page.reload();
      await expect(geloescht(page)).toHaveText(GELOESCHT);
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
      await page.clock.runFor(1000);
      await expect(geloescht(page)).toBeHidden();
    });
  }

  test('Wartende Duelle sind verworfen, auch wenn das Gerät schon abgemeldet war', async ({ page }) => {
    await erneuere();
    await loesche();
    await oeffneAls(page, 'Ben', { wartend: [wartendNeu('Ida', fs), wartendNeu('Ida', fs)], mehr: { nickname: 'Blitzfuchs', abgelaufen: true } });
    await zeige(page, 'mp-join');
    await expect(geloescht(page)).toHaveText(GELOESCHT);
    expect(await wartende(page)).toBe(0);
    await expect(meldung(page)).toHaveText('');
  });
});
