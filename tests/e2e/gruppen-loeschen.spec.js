// Gruppen schützen, Teil 2, App: „Nur abmelden“ und „Abmelden und alles löschen“ (Spec „Gruppen schützen Design“,
// Testfälle LB1 bis LB12). Den Server prüft tests/unit/gruppen-loeschen.test.js.
const { test, expect } = require('./fixtures');
const { STAND_2_17 } = require('../unit/helfer/worker-d1');
const { pmBlitzStarten } = require('./helfer/runde-starten');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { w, neueWelt, h, runde, oeffne, zeige, feld, knopf, mp, wartet, dialog, zumFormular } = require('./helfer/gruppen');

// Der Service Worker würde Anfragen an page.route vorbei schicken.
test.use({ serviceWorkers: 'block' });
test.beforeEach(() => neueWelt());

const GELOESCHT = 'Deine Daten in der Gruppe sind gelöscht.';
const NOCH_EINMAL = 'Das hat nicht geklappt. Versuch es noch einmal.';
const wahl = page => page.locator('#verlassen-dialog'), loeschDialog = page => page.locator('#loeschen-dialog');
const pin = page => page.locator('#loeschen-pin'), endgueltig = page => page.locator('#loeschen-ja');
const verlassen = page => page.locator('#mp-verlassen');
const nurAbmelden = page => wahl(page).getByRole('button', { name: 'Nur abmelden', exact: true });
const abgemeldet = async page => {
  await expect.poll(async () => (await mp(page)).nickname).toBeNull();
  await expect(feld(page, 'form-panel')).toBeVisible();
};
// Nach dem Löschen steht die gemeinsame Seite „Freunde und Gruppe“ da, das Formular erst hinter der Karte „Gruppe“.
const istGeloescht = async page => {
  await expect.poll(async () => (await mp(page)).nickname).toBeNull();
  await expect(page.locator('#mp-wege')).toBeVisible(); await expect(feld(page, 'form-panel')).toBeHidden();
};
const bestand = () => JSON.stringify(['players', 'blitz_runden', 'direct_challenges', 'session_events', 'progress_snapshots', 'scores']
  .map(t => w.db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()));
const amGeraet = page => page.evaluate(() => { const { mp: _, ...rest } = JSON.parse(localStorage.getItem('henry_einmaleins')); return JSON.stringify(rest); });
// Knöpfe eines Dialogs gelten erst eine halbe Sekunde nach dem Öffnen (Doppeltipp).
const bereit = d => expect(d).not.toHaveClass(/frisch/);
const zumVerlassen = async page => { await zeige(page, 'mp-gruppe'); await verlassen(page).click(); await expect(wahl(page)).toBeVisible(); await bereit(wahl(page)); };
async function zumLoeschen(page) {
  await zumVerlassen(page);
  await wahl(page).getByRole('button', { name: 'Abmelden und alles löschen', exact: true }).click();
  await expect(loeschDialog(page)).toBeVisible();
  await bereit(loeschDialog(page));
}
// Wer selbst gelöscht hat, braucht die Erklärung für gelöschte Kinder (G-21c) nicht.
async function nurKurzeMeldung(page) {
  await zeige(page, 'mp-join');
  await expect(page.locator('#mp-wege')).toBeVisible();
  await expect(feld(page, 'geloescht')).toBeHidden();
}
const frage = n => (n === 1
  ? '1 Ergebnis ist noch nicht in der Gruppe angekommen. Wenn du jetzt gehst, ist es dort weg.'
  : `${n} Ergebnisse sind noch nicht in der Gruppe angekommen. Wenn du jetzt gehst, sind sie dort weg.`) + ' Dein Spielstand auf diesem Gerät bleibt.';
// Der Server hält Antworten zurück, bis der Test sie freigibt.
function halte(pfad = '/api/blitz-runden') {
  let auf; const zu = new Promise(r => { auf = r; });
  w.stoerung = async p => { if (p === pfad) return zu; };
  return antwort => auf(antwort);
}
// Vier Runden warten, ohne dass der Start der App sie schon verschickt
async function mitWartenden(page, runden) {
  await oeffne(page);
  await page.evaluate(r => { state.mp.pendingUploads = r; saveState(); }, runden);
}
const gesendet = () => w.anfragen.filter(a => a.url.endsWith('/blitz-runden')).map(a => JSON.parse(a.body).correctCount);

test.describe('Nur abmelden', () => {
  test('LB1: nichts wartet: Texte, keine Nachfrage, auf dem Server ändert sich nichts', async ({ page }) => {
    await oeffne(page);
    const vorher = bestand();
    await zumVerlassen(page);
    await expect(wahl(page)).toHaveText(/^\s*Gruppe verlassen\?\s*Nur abmelden\s*Deine Ergebnisse bleiben\. Mit Code, Spitzname und PIN kommst du wieder rein\.\s*Abmelden und alles löschen\s*Hol dafür einen Erwachsenen dazu\.\s*Abbrechen\s*$/);
    await nurAbmelden(page).click();
    await abgemeldet(page);
    await expect(wahl(page)).toBeHidden(); await expect(dialog(page)).toBeHidden();
    await expect(page.locator('#mp-tab-join')).toBeFocused();
    expect(bestand()).toBe(vorher);
    await knopf(page, 'Anmelden').click();
    await feld(page, 'login-code').fill('EINS-0001'); await feld(page, 'login-nick').fill('Mia'); await feld(page, 'login-pin').fill('1111');
    await knopf(page, 'Anmelden →').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect((await mp(page)).nickname).toBe('Mia');
  });

  test('LB2: alle Ergebnisse kommen an: abgemeldet ohne Nachfrage', async ({ page }) => {
    await mitWartenden(page, [1, 2, 3, 4].map(n => runde(n)));
    const antworte = halte();
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await expect(wahl(page)).toContainText('Deine Ergebnisse werden noch geschickt …');
    await expect(nurAbmelden(page)).toBeDisabled();
    expect((await mp(page)).nickname).toBe('Mia');
    antworte();
    await abgemeldet(page);
    await expect(dialog(page)).toBeHidden();
    expect(w.runden('Mia').map(r => r[1])).toEqual([1, 2, 3, 4]);
    expect(gesendet()).toEqual([1, 2, 3, 4]);
  });

  for (const scheitert of [1, 2]) test(`LB2: ${scheitert} von vier scheitern: Nachfrage mit der Zahl`, async ({ page }) => {
    await mitWartenden(page, [1, 2, 3, 4].map(n => runde(n)));
    let nr = 0;
    w.stoerung = p => (p === '/api/blitz-runden' && nr++ < scheitert ? [500, {}] : undefined);
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await expect(dialog(page)).toContainText(frage(scheitert));
    await expect(knopf(page, 'Noch bleiben')).toBeFocused();
    expect((await mp(page)).nickname).toBe('Mia');
    expect(await wartet(page)).toEqual([1, 2, 3, 4].slice(0, scheitert));
  });

  test('LB2: Die Antwort kommt nach 4,9 Sekunden', async ({ page }) => {
    await mitWartenden(page, [runde(1)]);
    const antworte = halte();
    await zumVerlassen(page);
    await uhrAnhalten(page);
    await nurAbmelden(page).click();
    await page.clock.runFor(4900);
    await expect(dialog(page)).toBeHidden();
    antworte();
    await abgemeldet(page);
    await page.clock.runFor(5000);
    await expect(dialog(page)).toBeHidden();
  });

  test('LB2, LB4: keine Antwort: Nachfrage nach 5 Sekunden, danach geht nichts mehr raus', async ({ page }) => {
    await mitWartenden(page, [runde(1), runde(2)]);
    const antworte = halte();
    await zumVerlassen(page);
    await uhrAnhalten(page);
    await nurAbmelden(page).click();
    await page.clock.runFor(4900);
    await expect(dialog(page)).toBeHidden();
    await page.clock.runFor(200);
    await expect(dialog(page)).toContainText(frage(2));
    // Doppeltipp: Der Knopf der Nachfrage gilt erst nach einer halben Sekunde, der Hintergrund ebenso.
    await knopf(page, 'Trotzdem verlassen').click();
    await dialog(page).click({ position: { x: 5, y: 5 } });
    await expect(dialog(page)).toBeVisible();
    await page.clock.runFor(600);
    await knopf(page, 'Trotzdem verlassen').click();
    await abgemeldet(page);
    antworte();
    await page.clock.runFor(30000);
    await page.evaluate(() => mpSyncPending());
    expect(gesendet()).toEqual([1]);
    expect(await wartet(page)).toEqual([]);
  });

  test('LB4: „Noch bleiben“: Alles wartet weiter und kommt später an', async ({ page }) => {
    await mitWartenden(page, [runde(1), runde(2)]);
    w.stoerung = p => (p === '/api/blitz-runden' ? 'netz' : undefined);
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await expect(dialog(page)).toContainText(frage(2));
    await bereit(dialog(page));
    await knopf(page, 'Noch bleiben').click();
    await expect(dialog(page)).toBeHidden();
    await expect(verlassen(page)).toBeFocused();
    expect(await wartet(page)).toEqual([1, 2]);
    w.stoerung = null;
    await page.evaluate(() => mpSyncPending());
    expect(w.runden('Mia').map(r => r[1])).toEqual([1, 2]);
    // Der nächste Versuch beginnt wieder von vorn.
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await abgemeldet(page);
  });

  test('LB4: dreimal schnell tippen schickt jedes Ergebnis nur einmal', async ({ page }) => {
    await mitWartenden(page, [runde(1), runde(2)]);
    const antworte = halte();
    await zumVerlassen(page);
    await page.evaluate(() => { const b = document.getElementById('verlassen-abmelden'); b.click(); b.click(); b.click(); });
    await expect.poll(() => gesendet().length).toBe(1);
    antworte();
    await abgemeldet(page);
    await expect(dialog(page)).toBeHidden();
    expect(gesendet()).toEqual([1, 2]);
  });

  test('„Abbrechen“ während des Sendens: Das Kind bleibt angemeldet', async ({ page }) => {
    await mitWartenden(page, [runde(1)]);
    const antworte = halte();
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await wahl(page).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(wahl(page)).toBeHidden();
    antworte();
    await expect.poll(() => wartet(page)).toEqual([]);
    expect((await mp(page)).nickname).toBe('Mia');
    await expect(dialog(page)).toBeHidden();
    // Wieder geöffnet, ist nichts mehr gesperrt.
    await zumVerlassen(page);
    await expect(nurAbmelden(page)).toBeEnabled();
    await expect(wahl(page)).not.toContainText('werden noch geschickt');
  });

  test('„Abbrechen“, nachdem der Server die Anmeldung abgelehnt hat: Die Anmeldeseite öffnet sich', async ({ page }) => {
    await oeffne(page);
    w.stoerung = (p, m, body) => (p !== '/api/blitz-runden' ? undefined
      : JSON.parse(body).correctCount === 9 ? new Promise(() => {}) : [503, { code: 'anmeldung_abgelaufen' }]);
    await page.evaluate(([p, r]) => { mpUploadBlitzRunde(p); state.mp.pendingUploads = [r]; saveState(); }, [runde(9).payload, runde(1)]);
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await expect.poll(async () => !!(await mp(page)).abgelaufen).toBe(true);
    await expect(wahl(page)).toBeVisible();
    await wahl(page).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(page.locator('#screen-mp-join')).toBeVisible();
    await expect(page.locator('#mp-neu-anmelden')).toBeVisible();
    expect((await mp(page)).nickname).toBe('Mia');
  });

  test('LB3: ohne Netz kommt die Nachfrage sofort', async ({ page, context }) => {
    await mitWartenden(page, [runde(1)]);
    await zumVerlassen(page);
    await context.setOffline(true);
    await uhrAnhalten(page);
    await nurAbmelden(page).click();
    await expect(dialog(page)).toContainText(frage(1));
    expect(gesendet()).toEqual([]);
  });

  test('LB3: Endet die Anmeldung beim Senden, kommt die Nachfrage ohne Wartezeit', async ({ page }) => {
    await mitWartenden(page, [runde(1), runde(2)]);
    w.stoerung = p => (p === '/api/blitz-runden' ? [503, { code: 'anmeldung_abgelaufen' }] : undefined);
    await zumVerlassen(page);
    await uhrAnhalten(page);
    await nurAbmelden(page).click();
    await expect(dialog(page)).toContainText(frage(2));
    await expect(wahl(page)).toBeHidden();
    expect(gesendet()).toEqual([1]);
    await page.clock.runFor(600);
    await knopf(page, 'Trotzdem verlassen').click();
    await abgemeldet(page);
  });

  for (const art of ['mpUploadBlitzRunde', 'mpUploadScore']) test(`LB5: Ein Ergebnis in Übertragung zählt mit und geht nie unter Tom raus (${art})`, async ({ page }) => {
    await oeffne(page);
    const pfad = art === 'mpUploadScore' ? '/api/scores' : '/api/blitz-runden';
    const antworte = halte(pfad);
    await page.evaluate(([f, p]) => { window.__fertig = window[f](p).then(() => true); }, [art, runde(5).payload]);
    await zumVerlassen(page);
    await uhrAnhalten(page);
    await nurAbmelden(page).click();
    await page.clock.runFor(5100);
    await expect(dialog(page)).toContainText(frage(1));
    await page.clock.runFor(600);
    await knopf(page, 'Trotzdem verlassen').click();
    await abgemeldet(page);
    await page.clock.resume();
    await knopf(page, 'Anmelden').click();
    await feld(page, 'login-code').fill('EINS-0001'); await feld(page, 'login-nick').fill('Tom'); await feld(page, 'login-pin').fill('2222');
    await knopf(page, 'Anmelden →').click();
    await expect.poll(async () => (await mp(page)).nickname).toBe('Tom');
    antworte('netz');
    await page.evaluate(() => window.__fertig);
    w.stoerung = null;
    await page.evaluate(() => mpSyncPending());
    expect(await wartet(page)).toEqual([]);
    expect(w.anfragen.filter(a => a.url.endsWith(pfad)).map(a => a.token)).toEqual([w.token.Mia]);
  });

  test('LB5: Eine Runde ist gerade unterwegs: Das Abmelden wartet auf die Antwort, ohne Nachfrage', async ({ page }) => {
    await oeffne(page);
    const antworte = halte();
    await page.evaluate(p => { mpUploadBlitzRunde(p); }, runde(5).payload);
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await page.waitForTimeout(500);
    expect((await mp(page)).nickname).toBe('Mia');
    antworte();
    await abgemeldet(page);
    await expect(dialog(page)).toBeHidden();
    expect(w.runden('Mia').map(r => r[1])).toEqual([5]);
  });

  test('LB5: Bricht die Übertragung beim Abmelden ab, zählt das Ergebnis einmal', async ({ page }) => {
    await oeffne(page);
    const antworte = halte();
    await page.evaluate(p => { mpUploadBlitzRunde(p); }, runde(5).payload);
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    w.stoerung = p => (p === '/api/blitz-runden' ? 'netz' : undefined);
    antworte('netz');
    await expect(dialog(page)).toContainText(frage(1));
  });
});

// Der zweite Tipp landet auf dem Dialog, der sich beim ersten geöffnet hat.
test.describe('Doppeltipp', () => {
  test.use({ hasTouch: true });
  for (const [width, height] of [[320, 568], [393, 659]]) for (const pause of [0, 150, 400]) {
    test(`auf „Gruppe verlassen“ öffnet nur den Dialog (${width} px, ${pause} ms)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await oeffne(page);
      await zeige(page, 'mp-gruppe');
      const { x, y, width: b, height: t } = await verlassen(page).boundingBox();
      for (const anteil of [0.1, 0.5, 0.9]) {
        const ort = [x + b / 2, y + t * anteil];
        await page.touchscreen.tap(...ort);
        await page.waitForTimeout(pause);
        await page.touchscreen.tap(...ort);
        await expect(wahl(page)).toBeVisible();
        expect((await mp(page)).nickname).toBe('Mia');
        await bereit(wahl(page));
        await wahl(page).getByRole('button', { name: 'Abbrechen' }).click();
        await expect(wahl(page)).toBeHidden();
      }
    });
  }

  test('auf „Abmelden und alles löschen“ lässt den nächsten Dialog offen', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await oeffne(page);
    await zumVerlassen(page);
    const k = await wahl(page).getByRole('button', { name: 'Abmelden und alles löschen' }).boundingBox();
    const ort = [k.x + k.width / 2, k.y + k.height / 2];
    await page.waitForTimeout(600);
    await page.touchscreen.tap(...ort); await page.touchscreen.tap(...ort);
    await page.evaluate(() => document.getElementById('loeschen-dialog').click()); // der Hintergrund
    await expect(loeschDialog(page)).toBeVisible();
  });

  test('bei abgelaufener Anmeldung meldet ein Doppeltipp nicht ab', async ({ page }) => {
    await oeffne(page);
    await page.evaluate(() => { state.mp.abgelaufen = true; saveState(); showScreen('mp-join'); });
    const knopfZu = page.locator('#mp-abgelaufen-verlassen');
    await knopfZu.click();
    await page.waitForTimeout(350); // Der Dialog ist eingeblendet.
    const k = await page.locator('#sicherung-ja').boundingBox();
    await page.touchscreen.tap(k.x + k.width / 2, k.y + k.height / 2);
    await expect(dialog(page)).toBeVisible();
    expect((await mp(page)).nickname).toBe('Mia');
    await bereit(dialog(page));
    await page.locator('#sicherung-ja').click();
    await abgemeldet(page);
  });
});

test('Übertragung hängt: Was wartet, geht trotzdem raus, und die Nachfrage zählt nur das eine', async ({ page }) => {
  await oeffne(page);
  w.stoerung = (p, m, body) => (body && JSON.parse(body).correctCount === 9 ? new Promise(() => {}) : undefined);
  await page.evaluate(([p, r]) => { mpUploadBlitzRunde(p); state.mp.pendingUploads = r; saveState(); }, [runde(9).payload, [1, 2, 3].map(n => runde(n))]);
  await zumVerlassen(page);
  await uhrAnhalten(page);
  await nurAbmelden(page).click();
  await expect.poll(() => w.runden('Mia').map(r => r[1])).toEqual([1, 2, 3]);
  await page.clock.runFor(5100);
  await expect(dialog(page)).toContainText(frage(1));
});

test('G-16a: Auch ein Ergebnis in Übertragung zählt, wenn sich ein anderes Kind anmeldet', async ({ page }) => {
  await oeffne(page);
  halte();
  await page.evaluate(p => { mpUploadBlitzRunde(p); }, runde(5).payload);
  await w.neuePin('Mia', '5555');
  await page.evaluate(() => mpCheckPendingChallenges());
  await zeige(page, 'mp-join');
  await feld(page, 'login-nick').fill('Tom'); await feld(page, 'login-pin').fill('2222');
  await knopf(page, 'Anmelden →').click();
  await expect(dialog(page)).toContainText('Hier wartet noch 1 Ergebnis von Mia.');
});

test('Nach dem Abmelden hängt noch eine Übertragung: Tom muss darauf nicht warten', async ({ page }) => {
  await oeffne(page);
  halte();
  await page.evaluate(p => { mpUploadBlitzRunde(p); mpLogout(); }, runde(5).payload);
  await page.evaluate(([token, r]) => { Object.assign(state.mp, { enabled: true, groupCode: 'EINS-0001', nickname: 'Tom', token, pendingUploads: [r] }); saveState(); }, [w.token.Tom, runde(6)]);
  w.stoerung = null;
  await zumVerlassen(page);
  await uhrAnhalten(page);
  await nurAbmelden(page).click();
  await abgemeldet(page);
});

test.describe('Alles löschen', () => {
  test('LB6: richtige PIN: auf dem Server ist alles weg, am Gerät bleibt der Spielstand', async ({ page }) => {
    await mitWartenden(page, [runde(1), runde(2), runde(3)]);
    await page.evaluate(() => { state.xp = 321; saveState(); });
    const vorher = await amGeraet(page);
    await zumLoeschen(page);
    await expect(loeschDialog(page)).toContainText('Alles aus der Gruppe löschen?');
    await expect(loeschDialog(page)).toContainText('Weg sind dann: Spitzname, Ergebnisse, Duelle, Lernstand und Spielzeiten auf dem Server. Das lässt sich nicht rückgängig machen.');
    await expect(loeschDialog(page)).toContainText('Dein Spielstand auf diesem Gerät bleibt.');
    await expect(loeschDialog(page)).toContainText('PIN vergessen? Frag die Person, von der du den Gruppen-Code hast.');
    expect((await loeschDialog(page).getByRole('button').allTextContents()).map(t => t.trim())).toEqual(['Abbrechen', 'Endgültig löschen']);
    await expect(pin(page)).toBeFocused();
    await pin(page).fill('1111');
    await endgueltig(page).click();
    await abgemeldet(page);
    await expect(page.getByText(GELOESCHT, { exact: true })).toBeVisible();
    await nurKurzeMeldung(page);
    await expect(loeschDialog(page)).toBeHidden(); await expect(dialog(page)).toBeHidden();
    expect(bestand()).not.toContain(w.id.Mia);
    expect(gesendet()).toEqual([]);
    expect(await wartet(page)).toEqual([]);
    expect(await amGeraet(page)).toBe(vorher);
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(await page.evaluate(() => state.xp)).toBe(321);
    expect((await mp(page)).nickname).toBeNull();
    await nurKurzeMeldung(page);
  });

  for (const [was, stoerung, text] of [
    ['falsche PIN', null, 'Die PIN stimmt nicht. Es ist noch nichts gelöscht.'],
    ['Fehler 500', () => [500, { error: 'x' }], NOCH_EINMAL],
    ['Verbindung bricht ab', () => 'netz', NOCH_EINMAL],
    ['Sperre', () => [429, { retryAfter: 900 }], null],
  ]) test(`LB7: ${was}: Das Kind bleibt angemeldet`, async ({ page }) => {
    await oeffne(page);
    const vorher = bestand();
    await zumLoeschen(page);
    w.stoerung = stoerung && (p => (p === '/api/players/loeschen' ? stoerung() : undefined));
    await pin(page).fill('9999');
    await endgueltig(page).click();
    await expect(page.locator('#loeschen-fehler')).toHaveText(text || await page.evaluate(() => sperrHinweis(900)));
    await expect(loeschDialog(page)).toContainText('PIN vergessen?');
    expect((await mp(page)).nickname).toBe('Mia');
    expect(bestand()).toBe(vorher);
    // Gleich noch einmal, diesmal richtig
    w.stoerung = null;
    await pin(page).fill('1111');
    await endgueltig(page).click();
    await abgemeldet(page);
  });

  test('LB7: ohne Netz geht keine Anfrage raus', async ({ page, context }) => {
    await oeffne(page);
    await zumLoeschen(page);
    await context.setOffline(true);
    await pin(page).fill('1111');
    await endgueltig(page).click();
    await expect(page.locator('#loeschen-fehler')).toHaveText('Dafür brauchst du Internet. Es ist noch nichts gelöscht.');
    expect(w.zahl('loeschen')).toBe(0);
  });

  test('LB7: ohne vollständige PIN geht keine Anfrage raus', async ({ page }) => {
    await oeffne(page);
    await zumLoeschen(page);
    for (const wert of ['', '12', 'abcd']) {
      await pin(page).fill(wert);
      await endgueltig(page).click();
      await expect(page.locator('#loeschen-fehler')).toHaveText('Die PIN hat 4 Ziffern.');
    }
    expect(w.zahl('loeschen')).toBe(0);
  });

  test('LB7: keine Antwort: Meldung nach dem Zeitlimit, so lange ist alles gesperrt', async ({ page }) => {
    await oeffne(page);
    await zumLoeschen(page);
    halte('/api/players/loeschen');
    await uhrAnhalten(page);
    await pin(page).fill('1111');
    await page.evaluate(() => { const b = document.getElementById('loeschen-ja'); b.click(); b.click(); });
    await expect.poll(() => w.zahl('loeschen')).toBe(1);
    await expect(endgueltig(page)).toBeDisabled();
    await expect(endgueltig(page)).toHaveText('Wird gelöscht …');
    await page.keyboard.press('Escape');
    await loeschDialog(page).click({ position: { x: 5, y: 5 } });
    await expect(loeschDialog(page)).toBeVisible();
    await page.clock.runFor(21000);
    await expect(page.locator('#loeschen-fehler')).toHaveText(NOCH_EINMAL);
    await expect(endgueltig(page)).toBeEnabled();
    await expect(endgueltig(page)).toHaveText('Endgültig löschen');
    expect(w.zahl('loeschen')).toBe(1);
  });

  test('LB8: Die Antwort geht verloren, der zweite Versuch meldet „gelöscht“', async ({ page }) => {
    await oeffne(page);
    await zumLoeschen(page);
    w.stoerung = async p => {
      if (p !== '/api/players/loeschen') return undefined;
      await w.anfrage('POST', p, { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia });
      return 'netz';
    };
    await pin(page).fill('1111');
    await endgueltig(page).click();
    await expect(page.locator('#loeschen-fehler')).toHaveText(NOCH_EINMAL);
    expect(bestand()).not.toContain(w.id.Mia);
    w.stoerung = null;
    await endgueltig(page).click();
    await expect(page.getByText(GELOESCHT, { exact: true })).toBeVisible();
    await abgemeldet(page);
    await nurKurzeMeldung(page);
    await page.reload();
    await nurKurzeMeldung(page);
  });

  test('LB9: Abbrechen, Escape und Tippen daneben ändern nichts, das PIN-Feld ist danach leer', async ({ page }) => {
    await oeffne(page);
    const vorher = bestand();
    const daneben = d => d.click({ position: { x: 5, y: 5 } });
    for (const zu of [d => d.getByRole('button', { name: 'Abbrechen' }).click(), daneben, () => page.keyboard.press('Escape')]) {
      await zumVerlassen(page);
      await zu(wahl(page));
      await expect(wahl(page)).toBeHidden();
      await expect(verlassen(page)).toBeFocused();
      await zumLoeschen(page);
      await expect(pin(page)).toHaveValue('');
      await expect(page.locator('#loeschen-fehler')).toHaveText('');
      await pin(page).fill('12');
      await endgueltig(page).click();
      await zu(loeschDialog(page));
      await expect(loeschDialog(page)).toBeHidden();
      await expect(verlassen(page)).toBeFocused();
    }
    expect((await mp(page)).nickname).toBe('Mia');
    expect(bestand()).toBe(vorher);
    expect(w.zahl('loeschen')).toBe(0);
  });

  test('Klein und im Querformat sind alle Knöpfe erreichbar', async ({ page }) => {
    await oeffne(page);
    for (const [width, height] of [[320, 568], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await zumVerlassen(page);
      await wahl(page).getByRole('button', { name: 'Abmelden und alles löschen' }).click();
      await page.locator('#loeschen-fehler').evaluate(e => { e.textContent = 'Die PIN stimmt nicht. Es ist noch nichts gelöscht.'; });
      for (const k of await loeschDialog(page).getByRole('button').all()) {
        await k.scrollIntoViewIfNeeded();
        await expect(k).toBeInViewport({ ratio: 1 });
      }
      expect(await loeschDialog(page).evaluate(d => d.scrollWidth - d.clientWidth)).toBe(0);
      await bereit(loeschDialog(page));
      await loeschDialog(page).getByRole('button', { name: 'Abbrechen' }).click();
    }
  });

  test('Die Tabulatortaste bleibt im Dialog', async ({ page }) => {
    await oeffne(page);
    await zumLoeschen(page);
    const ziele = [];
    for (let i = 0; i < 4; i++) { ziele.push(await page.evaluate(() => document.activeElement.id)); await page.keyboard.press('Tab'); }
    expect(ziele).toEqual(['loeschen-pin', 'loeschen-abbrechen', 'loeschen-ja', 'loeschen-pin']);
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => document.activeElement.id)).toBe('loeschen-pin');
  });

  test('Ist die Anmeldung beim Löschen abgelaufen, kommt das Formular zum Anmelden', async ({ page }) => {
    await oeffne(page);
    await zumLoeschen(page);
    await w.neuePin('Mia', '5555');
    await pin(page).fill('5555');
    await endgueltig(page).click();
    await expect(page.getByText('Melde dich noch einmal in deiner Gruppe an. Deine Ergebnisse warten hier.', { exact: true })).toBeVisible();
    await expect(loeschDialog(page)).toBeHidden();
    expect((await mp(page)).nickname).toBe('Mia');
  });

  test('LB11: Das zweite Gerät meldet sich beim nächsten Aufruf ab und erklärt es', async ({ page }) => {
    const HINWEIS = 'Deine Daten in der Gruppe sind gelöscht. Dein Spielstand auf diesem Gerät ist noch da. Mit deinen Eltern kannst du neu beitreten.';
    await mitWartenden(page, [runde(1)]);
    const vorher = await amGeraet(page);
    await zeige(page, 'mp-join');
    await w.anfrage('POST', '/api/players/loeschen', { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia });
    await page.evaluate(() => mpCheckPendingChallenges());
    await istGeloescht(page);
    await expect(page.getByText(HINWEIS, { exact: true })).toBeVisible();
    expect(await wartet(page)).toEqual([]);
    expect(await amGeraet(page)).toBe(vorher);
    // Der Hinweis steht auch nach einem Neustart da, bis sich wieder jemand anmeldet.
    await page.reload();
    await zeige(page, 'mp-join');
    await expect(page.getByText(HINWEIS, { exact: true })).toBeVisible();
    await zumFormular(page);
    await knopf(page, 'Anmelden').click();
    await feld(page, 'login-code').fill('EINS-0001'); await feld(page, 'login-nick').fill('Tom'); await feld(page, 'login-pin').fill('2222');
    await knopf(page, 'Anmelden →').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await abgemeldet(page);
    await expect(page.getByText(HINWEIS, { exact: true })).toBeHidden();
  });

  test('LB11: Mitten in einer Aufgabe merkt das Kind nichts davon', async ({ page }) => {
    await oeffne(page);
    await zeige(page, 'spiele');
    await w.anfrage('POST', '/api/players/loeschen', { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia });
    await page.evaluate(p => mpUploadBlitzRunde(p), runde(1).payload);
    expect((await mp(page)).nickname).toBeNull();
    expect(await wartet(page)).toEqual([]);
    await expect(page.locator('#screen-spiele')).toBeVisible();
  });

  test('LB11: Nach einer gespielten Runde öffnet sich keine Rangliste, sondern die Erklärung', async ({ page }) => {
    await oeffne(page);
    await pmBlitzStarten(page, 'plus');
    await w.anfrage('POST', '/api/players/loeschen', { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia });
    await page.evaluate(() => { game.timeLeft = 1; });
    await page.clock.runFor(1000);
    await expect(page.locator('#screen-results')).toBeVisible();
    await expect.poll(async () => (await mp(page)).nickname).toBeNull();
    await page.clock.runFor(3000);
    await expect(page.locator('#screen-mp-leaderboard')).toBeHidden();
    expect(w.zahl('leaderboard')).toBe(0);
    await expect(page.locator('#mp-geloescht')).toBeVisible();
    // Nur dieses eine Mal: Danach bleibt der Ergebnisbildschirm stehen.
    await zeige(page, 'home');
    await expect(page.locator('#screen-home')).toBeVisible();
  });

  const HINWEIS = 'Deine Daten in der Gruppe sind gelöscht. Dein Spielstand auf diesem Gerät ist noch da. Mit deinen Eltern kannst du neu beitreten.';
  const loesche = () => w.anfrage('DELETE', `/api/admin/players/${w.id.Mia}?group=EINS-0001`, undefined, { 'X-Admin-Pin': h('9001') });

  test('G-21c: Gelöscht, als die Anmeldung schon ungültig war: Die Gruppen-Seite erklärt es trotzdem', async ({ page }) => {
    await oeffne(page);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => mpCheckPendingChallenges());
    expect((await mp(page)).abgelaufen).toBe(true);
    await page.evaluate(r => { state.mp.pendingUploads = [r]; saveState(); }, runde(1));
    await zeige(page, 'mp-join');
    await page.waitForTimeout(300);
    expect((await mp(page)).nickname).toBe('Mia'); // nur ungültig, noch nicht gelöscht
    expect((await loesche()).status).toBe(200);
    await zeige(page, 'home');
    await zeige(page, 'mp-join');
    await istGeloescht(page);
    await expect(page.getByText(HINWEIS, { exact: true })).toBeVisible();
    expect(await wartet(page)).toEqual([]);
  });

  test('G-21c: Tritt ein gelöschtes Kind mit demselben Namen neu bei, geht nichts Altes raus', async ({ page }) => {
    await oeffne(page);
    await page.evaluate(r => { state.mp.abgelaufen = true; state.mp.pendingUploads = [r]; saveState(); }, runde(1));
    await loesche();
    w.stoerung = p => (p === '/api/challenges/stand' ? 'netz' : undefined);
    await zeige(page, 'mp-join');
    await page.locator('#mp-tab-join').click();
    await page.locator('#mp-eltern-ja').check();
    await page.locator('#mp-eltern-weiter').click();
    await feld(page, 'join-code').fill('EINS-0001'); await feld(page, 'join-nick').fill('Mia'); await feld(page, 'join-pin').fill('1234');
    await page.evaluate(() => mpJoin());
    await expect(page.locator('#screen-home')).toBeVisible();
    w.stoerung = null;
    await page.evaluate(() => mpSyncPending());
    expect(await wartet(page)).toEqual([]);
    expect(gesendet()).toEqual([]);
    expect(w.db.prepare('SELECT COUNT(*) AS n FROM blitz_runden').get().n).toBe(0);
  });

  test('G-21c: Ein zweites Fenster mit dem alten Stand bringt kein Duell des gelöschten Kindes zurück', async ({ page }) => {
    await oeffne(page);
    const uebernommen = token => page.evaluate(t => {
      const alt = JSON.parse(localStorage.getItem('henry_einmaleins'));
      Object.assign(alt.mp, { token: t, pendingUploads: [DuellLogic.wartendeAntwort({ id: 'd1', name: 'Tom', richtig: 3, punkte: 30, jetzt: Date.now() })] });
      window.dispatchEvent(new StorageEvent('storage', { key: 'henry_einmaleins', newValue: JSON.stringify(alt) }));
      return state.mp.pendingUploads.length;
    }, token);
    expect(await uebernommen('altes-kind:' + w.token.Mia.split(':').slice(1).join(':'))).toBe(0);
    expect(await uebernommen(w.token.Mia)).toBe(1);
  });

  test('G-21c: Mitten im Duell gelöscht: Nach der Runde kommt die Erklärung statt der Duell-Seite', async ({ page }) => {
    await w.anfrage('POST', '/api/challenges', { challengedNickname: 'Mia', seed: 5, seedDate: '2027-02-01', score: 0, correctCount: 0,
      reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } }, { 'X-Player-Token': w.token.Tom });
    await oeffne(page);
    await zeige(page, 'mp-join');
    await page.locator('#duell-einladungen .dl').getByRole('button', { name: 'Spielen', exact: true }).click();
    await page.locator('#duell-los').click();
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
    await loesche();
    await page.evaluate(() => mpCheckPendingChallenges());
    expect((await mp(page)).nickname).toBeNull();
    await expect(page.locator('#screen-game')).toBeVisible();
    await page.evaluate(() => { game.correct = 7; endGame('timeout'); });
    await expect(page.getByText(HINWEIS, { exact: true })).toBeVisible();
    await expect(page.locator('#screen-mp-duell')).toBeHidden();
  });

  test('G-21c: Gelöscht, während die Rückfrage offen ist: Sie schließt sich, die Erklärung bleibt', async ({ page }) => {
    await mitWartenden(page, [runde(1)]);
    w.stoerung = p => (p === '/api/blitz-runden' ? 'netz' : undefined);
    await zumVerlassen(page);
    await nurAbmelden(page).click();
    await expect(dialog(page)).toContainText(frage(1));
    await loesche();
    await page.evaluate(() => mpCheckPendingChallenges());
    await expect(page.getByText(HINWEIS, { exact: true })).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    expect((await mp(page)).geloescht).toBe(true);
  });

  test('LB16: Gelöscht, während das Lösch-Fenster offen ist: Es schließt sich, die Erklärung bleibt', async ({ page }) => {
    await mitWartenden(page, [runde(1)]);
    await zumLoeschen(page);
    await pin(page).fill('1111');
    await loesche();
    await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await expect(page.getByText(HINWEIS, { exact: true })).toBeVisible();
    await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
    expect((await mp(page)).geloescht).toBe(true);
  });

  test('LB12: Ein alter Server kennt das Löschen nicht: Das Kind bleibt angemeldet', async ({ page }) => {
    await neueWelt(STAND_2_17);
    await oeffne(page);
    await zumLoeschen(page);
    await pin(page).fill('1111');
    await endgueltig(page).click();
    await expect(page.locator('#loeschen-fehler')).toHaveText(NOCH_EINMAL);
    expect((await mp(page)).nickname).toBe('Mia');
  });
});

for (const wer of ['Mia', null]) test(`LB10: „Alle Daten zurücksetzen“ ${wer ? 'in einer Gruppe' : 'ohne Gruppe'}`, async ({ page }) => {
  await oeffne(page, wer);
  const vorher = bestand(), texte = [];
  page.on('dialog', d => { texte.push(d.message()); d.accept(); });
  await page.evaluate(() => resetAll());
  await expect(page.locator('#screen-name')).toBeVisible();
  expect(texte).toEqual(['Alle Daten wirklich löschen? Das kannst du nicht rückgängig machen.' +
    (wer ? '\n\nDeine Daten in der Gruppe bleiben auf dem Server. Lösch sie vorher unter Gruppe, wenn du das willst.' : '')]);
  expect(bestand()).toBe(vorher);
});

test('G-21c: Eine späte Antwort für die gelöschte Mia meldet Tom nicht ab', async ({ page }) => {
  await oeffne(page);
  const antworte = halte();
  await page.evaluate(p => { mpUploadBlitzRunde(p); mpLogout(); }, runde(5).payload);
  await page.evaluate(token => { Object.assign(state.mp, { enabled: true, groupCode: 'EINS-0001', nickname: 'Tom', token }); saveState(); }, w.token.Tom);
  await w.anfrage('POST', '/api/players/loeschen', { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia });
  const spaet = page.waitForResponse(r => r.url().endsWith('/blitz-runden') && r.request().method() === 'POST');
  antworte();
  expect((await spaet).status()).toBe(404);
  await page.waitForTimeout(300);
  expect((await mp(page)).nickname).toBe('Tom');
  await zeige(page, 'mp-join');
  await expect(feld(page, 'geloescht')).toBeHidden();
});
