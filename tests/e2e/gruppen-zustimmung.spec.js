// Gruppen schützen, Teil 3, App: Seite „Für Eltern“, Pause ohne Zustimmung, Datenschutz (Spec „Gruppen schützen
// Design“, Testfälle ZB1 bis ZB14). ZB7 und ZB8 laufen mit den alten Apps 2.16 und 2.17 und brauchen deren Stände:
// Sie liegen beim Test Engineer. Den Server prüft tests/unit/gruppen-zustimmung.test.js.
const { test, expect } = require('./fixtures');
const { ladeWorker, STAND_2_17 } = require('../unit/helfer/worker-d1');
const { w, neueWelt, START, TAG, h, runde, oeffne, spaeter, zeige, feld, knopf, mp, wartet, dialog,
  elternJa, zumFormular, tritt, meldeAn, spieleRunde, verbinde } = require('./helfer/gruppen');

const PHASE_B = '2027-02-01T06:00:00Z';
const SPEICHERT = 'In einer Gruppe speichert ein Server im Internet: Spitzname, Ergebnisse der Blitz-Runden und Duelle (auch, wann ein Duell-Ergebnis angesehen wurde), Lernstand im Einmaleins, Spielzeiten und einen Prüfwert der PIN. Später kommen Ergebnisse von Spielen wie Space Invader dazu.';
const SEHEN = 'Spitzname und Ergebnisse sehen die Kinder der Gruppe, die Person, die sie betreut, und der Betreiber der App. Lernstand und Spielzeiten sehen nur diese Person und der Betreiber.';
const LOESCHEN = 'Du kannst alles jederzeit löschen: Gruppe, „Gruppe verlassen“.';
const ERLAUBE = 'Ich bin Mutter, Vater oder sorgeberechtigt und erlaube, dass mein Kind mitmacht.';
const PAUSE = 'Bis dahin macht die Gruppe für dich Pause. Üben und spielen kannst du weiter. Deine Ergebnisse warten hier. Zeig diese Seite deinen Eltern.';
const GELOESCHT = 'Deine Daten in der Gruppe sind gelöscht. Dein Spielstand auf diesem Gerät ist noch da. Mit deinen Eltern kannst du neu beitreten.';

// Der Service Worker würde Anfragen an page.route vorbei schicken.
test.use({ serviceWorkers: 'block' });
test.beforeEach(() => neueWelt());

const eltern = page => page.locator('#mp-eltern'), haken = page => page.locator('#mp-eltern-ja');
const weiter = page => eltern(page).getByRole('button', { name: 'Weiter', exact: true });
const spaeterKnopf = page => eltern(page).getByRole('button', { name: 'Später', exact: true });
const zurueckInApp = page => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
const zugestimmt = wer => w.db.prepare('SELECT zustimmung_at FROM players WHERE id = ?').get(w.id[wer]).zustimmung_at !== null;
const lauf = () => w.worker.scheduled({ cron: '43 2 * * *' }, w.env);
function ohneZustimmung(wer = 'Mia') {
  w.env.PHASE_B_AB = PHASE_B;
  w.db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(w.id[wer]);
}
const pausiert = page => expect.poll(async () => !!(await mp(page)).pause).toBe(true);
// Mia ist angemeldet, die Pause ist entdeckt, und die Seite war heute schon zu sehen.
// Solange eine Nachfrage läuft, stellt die App keine zweite.
const nachfrageFertig = page => expect.poll(() => page.evaluate(() => _fragtPause)).toBe(false);
async function inPause(page, wartend = []) {
  await oeffne(page);
  ohneZustimmung();
  await page.evaluate(r => { state.mp.pendingUploads = r; saveState(); mpCheckPendingChallenges(); }, wartend);
  await expect(eltern(page)).toBeVisible();
  await nachfrageFertig(page);
}
// Der Weg zu „Gruppe verlassen“ bleibt auch in der Pause.
async function verlasse(page) {
  await page.locator('#mp-gruppe-karte').click();
  await page.locator('#mp-verlassen').click();
}
// Der Server arbeitet, aber die Antwort geht verloren.
const verliere = pfad => async (p, methode, inhalt) => {
  if (p !== pfad) return undefined;
  await w.anfrage(methode, p, JSON.parse(inhalt), { 'X-Player-Token': w.anfragen.at(-1).token });
  return 'netz';
};

test.describe('Neu beitreten', () => {
  test('ZB1: Zuerst kommt die Seite „Für Eltern“, ohne Häkchen geht es nicht weiter', async ({ page }) => {
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    await zumFormular(page);
    await knopf(page, 'Neu beitreten').click();
    await expect(page.locator('#mp-eltern-titel')).toHaveText('Hol bitte einen Erwachsenen dazu');
    await expect(eltern(page).locator('p:visible').last()).toHaveText('Rechenheld ist ein privates Projekt ohne kommerzielles Interesse.');
    for (const text of [SPEICHERT, SEHEN, LOESCHEN]) await expect(eltern(page).getByText(text, { exact: true })).toBeVisible();
    await expect(eltern(page).getByLabel(ERLAUBE)).not.toBeChecked();
    await expect(eltern(page)).not.toContainText('Ohne Zustimmung');
    await expect(feld(page, 'panel-join')).toBeHidden();
    await expect(weiter(page)).toBeDisabled();
    await haken(page).check();
    await expect(weiter(page)).toBeEnabled();
    await eltern(page).getByRole('button', { name: 'Zurück', exact: true }).click();
    await expect(page.locator('#mp-wege')).toBeVisible(); // zurück zu „Freunde und Gruppe“
    await zumFormular(page);
    await expect(haken(page)).not.toBeChecked();
    await expect(weiter(page)).toBeDisabled();
    expect(w.anfragen).toEqual([]);
    // Nur mit der Tastatur
    await haken(page).focus();
    await page.keyboard.press('Space');
    await weiter(page).focus();
    await page.keyboard.press('Enter');
    await expect(feld(page, 'panel-join')).toBeVisible();
    await expect(eltern(page)).toBeHidden();
    await expect(feld(page, 'join-code')).toBeFocused();
    expect(w.anfragen).toEqual([]);
  });

  test('G-2: Nach dem Beitritt steht die Zustimmung auf dem Server', async ({ page }) => {
    w.env.PHASE_B_AB = PHASE_B;
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    await tritt(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    expect({ ...w.db.prepare("SELECT zustimmung_at, zustimmung_fassung FROM players WHERE nickname = 'Lia'").get() })
      .toEqual({ zustimmung_at: START / 1000, zustimmung_fassung: 'eltern-1' });
  });

  test('G-19a: Beispiele in den leeren Feldern', async ({ page }) => {
    await oeffne(page, null);
    for (const f of ['join', 'login']) {
      await expect(feld(page, f + '-code')).toHaveAttribute('placeholder', 'z.B. IGEL-7KM4XP');
      await expect(feld(page, f + '-pin')).toHaveAttribute('placeholder', '4 Ziffern');
    }
  });

  test('Die Seite passt auf 320 px und ins Querformat', async ({ page }) => {
    await oeffne(page, null);
    for (const [width, height] of [[320, 568], [390, 700], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await zeige(page, 'mp-join');
      await zumFormular(page);
      await weiter(page).scrollIntoViewIfNeeded();
      await expect(weiter(page)).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      const b = await haken(page).boundingBox();
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(24);
    }
  });
});

test.describe('Pause', () => {
  test('ZB2, ZB9: Die Gruppen-Seite zeigt die Seite für Eltern mit Löschtag, danach ist alles wieder da', async ({ page }) => {
    w.db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct, created_at)
      VALUES ('d1', 'g1', ?, ?, 1, '2027-02-01', 1, 1, ?)`).run(w.id.Tom, w.id.Mia, START / 1000);
    await inPause(page, [runde(1), runde(2)]);
    await expect(page.locator('#mp-eltern-titel')).toHaveText('Neu: Deine Eltern müssen zustimmen');
    await expect(page.locator('#mp-eltern-pause')).toHaveText(PAUSE + ' Ohne Zustimmung werden die Daten in der Gruppe am 01.02.2028 gelöscht.');
    for (const text of [SPEICHERT, SEHEN, LOESCHEN]) await expect(eltern(page).getByText(text, { exact: true })).toBeVisible();
    await expect(page.locator('#mp-gruppe-offen')).toBeHidden();
    await expect(weiter(page)).toBeDisabled();
    expect(await wartet(page)).toEqual([1, 2]);

    await elternJa(page);
    await expect(eltern(page)).toBeHidden();
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
    await expect(page.locator('#mp-karte-name')).toHaveText('Du heißt hier Mia');
    await expect(page.locator('#duell-einladungen .dl')).toHaveCount(1);
    await expect.poll(() => w.runden('Mia')).toEqual([['2027-01-21', 1], ['2027-01-22', 2]]);
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(zugestimmt('Mia')).toBe(true);
    expect(w.zahl('/players/zustimmung')).toBe(1);
  });

  for (const timezoneId of ['Pacific/Kiritimati', 'Pacific/Honolulu']) {
    test.describe(timezoneId, () => {
      test.use({ timezoneId });
      test('ZB9: Der Tag kommt fertig vom Server', async ({ page }) => {
        await inPause(page);
        await expect(page.locator('#mp-eltern-pause')).toContainText('am 01.02.2028 gelöscht.');
      });
    });
  }

  test.describe('Deutsche Zeit', () => {
  test.use({ timezoneId: 'Europe/Berlin' });
  test('ZB3: Von selbst kommt die Seite höchstens einmal je Kalendertag, auf der Gruppen-Seite immer', async ({ page }) => {
    w.stelle(Date.UTC(2027, 1, 1, 21, 30)); // 22:30 Uhr in Deutschland
    await inPause(page);
    await spaeterKnopf(page).click();
    await expect(page.locator('#screen-home')).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
      await zurueckInApp(page);
      await page.waitForTimeout(200);
      await expect(page.locator('#screen-home')).toBeVisible();
    }
    await zeige(page, 'mp-join');
    await expect(eltern(page)).toBeVisible();
    await spaeterKnopf(page).click();
    // 0:30 Uhr am nächsten Tag: Rückkehr in die App
    w.stelle(Date.UTC(2027, 1, 1, 23, 30)); await page.clock.setSystemTime(w.uhr());
    await zurueckInApp(page);
    await expect(eltern(page)).toBeVisible();
    await spaeterKnopf(page).click();
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await page.waitForTimeout(200);
    await expect(page.locator('#screen-home')).toBeVisible();
    // Neustart am übernächsten Tag
    await spaeter(page, 1);
    await page.reload();
    await expect(eltern(page)).toBeVisible();
  });
  });

  test('Während einer Runde oder über einem Dialog öffnet sich nichts', async ({ page }) => {
    await oeffne(page);
    ohneZustimmung();
    await page.evaluate(() => { document.getElementById('changelog-modal').classList.add('active'); mpCheckPendingChallenges(); });
    await pausiert(page);
    await page.waitForTimeout(200);
    await expect(page.locator('#screen-home')).toBeVisible();
    await page.evaluate(() => dismissChangelog());
    await zurueckInApp(page);
    await expect(eltern(page)).toBeVisible();
  });

  test('ZB5: In der Pause fragt die App nur nach dem Stand: beim Start einmal am Tag, auf der Gruppen-Seite immer', async ({ page }) => {
    await inPause(page, [runde(1)]);
    const zeilen = () => JSON.stringify(['players', 'blitz_runden', 'direct_challenges', 'session_events', 'progress_snapshots']
      .map(t => w.db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()));
    const vorher = zeilen();
    w.anfragen.length = 0;
    const fragen = () => w.anfragen.length;
    for (let i = 0; i < 3; i++) {
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
    }
    await expect.poll(fragen).toBe(1);
    await zurueckInApp(page);
    await spieleRunde(page);
    await page.waitForTimeout(1700);
    await expect(page.locator('#screen-results')).toBeVisible(); // Die Seite war heute schon da.
    await page.evaluate(() => { mpUploadProgress(); mpUploadSession('training', 5); });
    await page.clock.fastForward(3600000);
    await page.waitForTimeout(300);
    expect(fragen()).toBe(1);
    // Jeder Weg in die Gruppe führt zur Seite „Für Eltern“.
    let n = 1;
    await page.evaluate(() => { mpShowLeaderboard(null, 'plus'); });
    await expect(eltern(page)).toBeVisible();
    await expect.poll(fragen).toBe(++n);
    for (const s of ['mp-challenge-send', 'mp-vor', 'mp-join']) {
      await nachfrageFertig(page);
      await zeige(page, s);
      await expect(eltern(page)).toBeVisible();
      await expect.poll(fragen).toBe(++n);
    }
    // Am nächsten Tag fragt der Start wieder, auch wenn sich die Seite dabei von selbst öffnet nur einmal.
    await spaeter(page, 1);
    await page.reload();
    await expect(eltern(page)).toBeVisible();
    await page.waitForTimeout(300);
    expect(fragen()).toBe(++n);
    expect(w.anfragen.map(a => [a.methode, a.url.split('/api/')[1], a.body])).toEqual(Array(n).fill(['GET', 'challenges/stand', null]));
    expect(zeilen()).toBe(vorher);
    expect(await wartet(page)).toEqual([1, 1]);
  });

  test('Duelle: In der Pause steht kein Hinweis auf der Startseite, danach kommt er von selbst wieder', async ({ page }) => {
    w.db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct, created_at)
      VALUES ('d1', 'g1', ?, ?, 1, '2027-02-01', 1, 1, ?)`).run(w.id.Tom, w.id.Mia, START / 1000);
    await oeffne(page);
    const hinweis = page.locator('#mp-home-zahl');
    await expect(hinweis).toHaveText('1');
    ohneZustimmung();
    await page.evaluate(() => { mpCheckPendingChallenges(); });
    await expect(eltern(page)).toBeVisible();
    await zeige(page, 'home');
    await expect(hinweis).toBeHidden();
    await w.anfrage('POST', '/api/players/zustimmung', { fassung: 'eltern-1' }, { 'X-Player-Token': w.token.Mia });
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect(hinweis).toHaveText('1');
  });

  test('Eine Antwort von vor der Zustimmung setzt die Pause nicht noch einmal', async ({ page }) => {
    await inPause(page, [1, 2].map(n => runde(n)));
    let los, nr = 0;
    const tor = new Promise(r => { los = r; });
    // Der Server beantwortet die Nachfrage vor der Zustimmung, die Antwort kommt erst nach der ersten Runde an.
    w.stoerung = async (pfad, methode) => {
      if (methode === 'GET' && pfad === '/api/challenges/stand' && !nr++) {
        const a = await w.anfrage('GET', pfad, undefined, { 'X-Player-Token': w.token.Mia });
        expect(a.body.code).toBe('zustimmung_fehlt');
        await tor;
        return [a.status, a.body];
      }
      if (pfad === '/api/blitz-runden') { los(); await expect.poll(() => page.evaluate(() => _fragtPause)).toBe(false); }
      return undefined;
    };
    await zeige(page, 'home');
    await zeige(page, 'mp-join');
    await expect.poll(() => nr).toBe(1);
    await elternJa(page);
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.runden('Mia').map(z => z[1])).toEqual([1, 2]);
    expect((await mp(page)).pause).toBeUndefined();
    await expect(eltern(page)).toBeHidden();
  });

  test('G-7e: Entdeckt die App die Pause beim Senden, probiert sie nur die erste Runde', async ({ page }) => {
    await oeffne(page);
    await page.evaluate(r => { state.mp.pendingUploads = r; saveState(); }, [1, 2, 3, 4].map(n => runde(n)));
    ohneZustimmung();
    w.stoerung = p => (p.endsWith('/stand') ? 'netz' : undefined);
    w.anfragen.length = 0;
    await page.reload();
    await expect(eltern(page)).toBeVisible();
    await page.waitForTimeout(300);
    expect(w.zahl('/blitz-runden')).toBe(1);
    expect(await wartet(page)).toEqual([1, 2, 3, 4]);
  });

  test('Kommt „Zustimmung fehlt“ erst nach „Anmeldung abgelaufen“ an, bleibt es beim Anmelden', async ({ page }) => {
    await oeffne(page);
    ohneZustimmung();
    let los; const spaet = new Promise(r => { los = r; });
    w.stoerung = p => (p.endsWith('/stand') ? spaet : undefined);
    await page.evaluate(() => { mpCheckPendingChallenges(); });
    await expect.poll(() => w.zahl('/stand')).toBeGreaterThan(0);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => { mpUploadSession('training', 5); });
    await expect.poll(async () => (await mp(page)).abgelaufen).toBe(true);
    los([503, { code: 'zustimmung_fehlt', loeschtag: '2028-02-01' }]);
    await page.waitForTimeout(300);
    expect((await mp(page)).pause).toBeUndefined();
    await zeige(page, 'mp-join');
    await expect(eltern(page)).toBeHidden();
    await expect(feld(page, 'login-pin')).toBeVisible();
  });

  test('Nach der Zustimmung mit der Tastatur steht der Fokus auf der Gruppe', async ({ page }) => {
    await inPause(page);
    await haken(page).check();
    await weiter(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
    await expect(page.locator('#mp-gruppe-an')).toBeFocused();
  });

  // Zwei Kinder, ein Gerät: Die Antwort für Mia kommt erst, wenn Tom angemeldet ist, der selbst in der Pause ist.
  for (const [was, pfad, tu] of [
    ['Nachfrage', '/api/challenges/stand', page => zeige(page, 'mp-join')],
    ['Zustimmung', '/api/players/zustimmung', page => elternJa(page)],
  ]) {
    test(`Eine späte Antwort (${was}) für Mia beendet die Pause von Tom nicht`, async ({ page }) => {
      await inPause(page);
      let los; const spaet = new Promise(r => { los = r; });
      w.stoerung = (p, m) => (p === pfad ? spaet : undefined);
      const vorher = w.zahl(pfad);
      await tu(page);
      await expect.poll(() => w.zahl(pfad)).toBe(vorher + 1);
      await page.evaluate(token => {
        mpLogout();
        Object.assign(state.mp, { enabled: true, groupCode: 'EINS-0001', nickname: 'Tom', token, pause: { tag: '2028-02-01' } });
        saveState();
      }, w.token.Tom);
      los([200, { ok: true }]);
      await page.waitForTimeout(300);
      const s = await mp(page);
      expect([s.nickname, s.pause && s.pause.tag]).toEqual(['Tom', '2028-02-01']);
    });
  }

  for (const weg of ['Start', 'Gruppen-Seite']) {
    const frageNach = async page => {
      if (weg === 'Start') await page.reload();
      else await zeige(page, 'mp-join');
    };
    for (const [grund, tu] of [
      ['Zustimmung auf einem zweiten Gerät', () => w.anfrage('POST', '/api/players/zustimmung', { fassung: 'eltern-1' }, { 'X-Player-Token': w.token.Mia })],
      ['Server zurück in Phase A', () => { delete w.env.PHASE_B_AB; }],
    ]) {
      test(`ZB15: ${grund}, ${weg}: Die Pause endet, alles kommt genau einmal an`, async ({ page }) => {
        await inPause(page, [runde(1), runde(2)]);
        await zeige(page, 'home');
        await tu();
        await frageNach(page);
        await expect.poll(() => w.runden('Mia')).toEqual([['2027-01-21', 1], ['2027-01-22', 2]]);
        await expect.poll(() => wartet(page)).toEqual([]);
        expect((await mp(page)).pause).toBeUndefined();
        await zeige(page, 'mp-join');
        await expect(eltern(page)).toBeHidden();
        await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
        expect(w.runden('Mia')).toHaveLength(2);
      });
    }
    test(`ZB15: neuer Löschtag, ${weg}`, async ({ page }) => {
      await inPause(page, [runde(1)]);
      await zeige(page, 'home');
      w.stoerung = p => (p.endsWith('/stand') ? [503, { code: 'zustimmung_fehlt', loeschtag: '2028-05-17' }] : undefined);
      await frageNach(page);
      await expect.poll(async () => (await mp(page)).pause.tag).toBe('2028-05-17');
      await zeige(page, 'mp-join');
      await expect(eltern(page)).toContainText('am 17.05.2028 gelöscht');
      expect(await wartet(page)).toEqual([1]);
    });
    for (const [was, antwort] of [['kein Netz', 'netz'], ['Fehler 500', [500, {}]]]) {
      test(`ZB15: ${was}, ${weg}: Alles bleibt, wie es war`, async ({ page }) => {
        await inPause(page, [runde(1)]);
        await zeige(page, 'home');
        w.stoerung = () => antwort;
        const n = w.anfragen.length, vorher = (await mp(page)).pause.tag;
        await frageNach(page);
        await expect.poll(() => w.anfragen.length).toBe(n + 1);
        await page.waitForTimeout(300);
        const stand = await mp(page);
        expect([stand.pause.tag, stand.token]).toEqual([vorher, w.token.Mia]);
        expect(await wartet(page)).toEqual([1]);
      });
    }
    test(`ZB10: Der Admin löscht Mia in der Pause, ${weg}`, async ({ page }) => {
      await inPause(page, [runde(1)]);
      await zeige(page, 'home');
      expect((await w.anfrage('DELETE', `/api/admin/players/${w.id.Mia}?group=EINS-0001`, undefined, { 'X-Admin-Pin': h('9001') })).status).toBe(200);
      await frageNach(page);
      await expect.poll(async () => (await mp(page)).token).toBe(null);
      await zeige(page, 'mp-join');
      await expect(page.getByText(GELOESCHT, { exact: true })).toBeVisible();
      expect(await wartet(page)).toEqual([]);
      expect(w.anfragen.filter(a => a.methode === 'POST' && a.url.endsWith('/blitz-runden'))).toEqual([]);
    });
  }

  test('Entdeckt die App die Pause nach einer Runde, kommt die Seite nach dem Ergebnis', async ({ page }) => {
    await oeffne(page);
    ohneZustimmung();
    w.stoerung = p => (p.endsWith('/stand') ? 'netz' : undefined);
    await spieleRunde(page);
    await expect(eltern(page)).toBeVisible();
    expect(await wartet(page)).toEqual([1]);
  });

  test('ZB4: Vier Runden aus der Pause kommen genau einmal an, auch bei Abbruch und verlorener Antwort', async ({ page }) => {
    await inPause(page, [runde(1), runde(2)]);
    await spieleRunde(page);
    await spaeter(page, 1);
    await spieleRunde(page);
    await expect.poll(async () => (await wartet(page)).length).toBe(4);
    await zeige(page, 'mp-join');
    // Die zweite Runde kommt an, aber die Antwort geht verloren.
    let nr = 0;
    const verloren = verliere('/api/blitz-runden');
    w.stoerung = (...a) => (a[0] === '/api/blitz-runden' && ++nr >= 2 ? verloren(...a) : undefined);
    await elternJa(page);
    await expect.poll(() => w.runden('Mia').length).toBe(2);
    await expect.poll(() => wartet(page)).toEqual([2, 1, 1]);
    // Neustart und Rückkehr gleichzeitig; das Netz bricht nach der nächsten Runde ab.
    nr = 0;
    w.stoerung = p => (p === '/api/blitz-runden' && ++nr >= 2 ? 'netz' : undefined);
    await page.reload();
    await zurueckInApp(page); await zurueckInApp(page);
    await expect.poll(() => wartet(page)).toEqual([1, 1]);
    w.stoerung = null;
    await zurueckInApp(page); await zurueckInApp(page);
    await expect.poll(() => wartet(page)).toEqual([]);
    expect(w.runden('Mia')).toEqual([['2027-01-21', 1], ['2027-01-22', 2], ['2027-02-01', 1], ['2027-02-02', 1]]);
    const kennungen = w.db.prepare('SELECT kennung FROM blitz_runden').all().map(z => z.kennung);
    expect(new Set(kennungen).size).toBe(4);
    expect(kennungen.every(k => typeof k === 'string' && k.length <= 64)).toBe(true);
  });

  test('ZB6: „Nur abmelden“ fragt in der Pause sofort, ohne eine Anfrage', async ({ page }) => {
    await inPause(page, [runde(1), runde(2)]);
    const vorher = w.anfragen.length;
    await verlasse(page);
    await expect(page.locator('#verlassen-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#verlassen-abmelden').click();
    await expect(dialog(page)).toContainText('2 Ergebnisse sind noch nicht in der Gruppe angekommen.');
    expect(w.anfragen.length).toBe(vorher);
    // ZB13: Danach meldet sich Tom an. Mias Runden gehen nicht unter seinem Namen raus.
    await expect(dialog(page)).not.toHaveClass(/frisch/);
    await page.waitForTimeout(600);
    await dialog(page).getByRole('button', { name: 'Trotzdem verlassen', exact: true }).click();
    await expect(feld(page, 'form-panel')).toBeVisible();
    ohneZustimmung('Tom');
    await meldeAn(page, { code: 'EINS-0001', nick: 'Tom', pin: '2222' });
    await expect(eltern(page)).toBeVisible();
    await expect(page.locator('#mp-karte-name')).toHaveText('Du heißt hier Tom');
    await elternJa(page);
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
    expect([zugestimmt('Tom'), zugestimmt('Mia')]).toEqual([true, false]);
    expect([w.runden('Tom'), w.runden('Mia')]).toEqual([[], []]);
  });

  test('Löschen geht auch in der Pause', async ({ page }) => {
    await inPause(page, [runde(1)]);
    await verlasse(page);
    await expect(page.locator('#verlassen-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#verlassen-loeschen').click();
    await page.locator('#loeschen-pin').fill('1111');
    await expect(page.locator('#loeschen-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#loeschen-ja').click();
    await expect(page.locator('#sicherung-meldung')).toHaveText('Deine Daten in der Gruppe sind gelöscht.');
    expect(w.db.prepare('SELECT 1 FROM players WHERE id = ?').get(w.id.Mia)).toBeUndefined();
    expect((await mp(page)).pause).toBeUndefined();
  });

  test('Zustimmen ohne Netz oder bei einem Fehler: Meldung, die Pause bleibt, der zweite Versuch gelingt', async ({ page }) => {
    await inPause(page);
    const fehler = page.locator('#mp-eltern-fehler');
    w.stoerung = () => 'netz';
    await elternJa(page);
    await expect(fehler).toHaveText('Kein Internet? Versuch es nochmal.');
    w.stoerung = () => [500, { error: 'x' }];
    await weiter(page).click();
    await expect(fehler).toHaveText('Das hat nicht geklappt. Versuch es später nochmal.');
    expect(!!(await mp(page)).pause).toBe(true);
    // Doppeltipp: nur eine Anfrage
    let auf; const zu = new Promise(r => { auf = r; });
    w.stoerung = p => (p.endsWith('/zustimmung') ? zu : undefined);
    const vorher = w.zahl('/players/zustimmung');
    await weiter(page).click();
    await expect(weiter(page)).toBeDisabled();
    await page.evaluate(() => elternWeiter());
    auf(undefined);
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
    expect(w.zahl('/players/zustimmung')).toBe(vorher + 1);
  });

  test('ZB14: Nach 4 Monaten geht die Antwort auf die Zustimmung verloren: einmal neu anmelden, alles kommt an', async ({ page }) => {
    await inPause(page, [runde(1), runde(2)]);
    await spaeter(page, 120);
    await zeige(page, 'mp-join');
    w.stoerung = verliere('/api/players/zustimmung');
    await elternJa(page);
    await expect(page.locator('#mp-eltern-fehler')).toHaveText('Kein Internet? Versuch es nochmal.');
    expect(zugestimmt('Mia')).toBe(true);
    w.stoerung = null;
    await weiter(page).click();
    await expect(page.locator('#mp-neu-anmelden')).toBeVisible();
    await expect(eltern(page)).toBeHidden();
    await expect(feld(page, 'login-code')).toHaveValue('EINS-0001');
    await expect(feld(page, 'login-nick')).toHaveValue('Mia');
    await meldeAn(page, { pin: '1111' });
    await expect.poll(() => w.runden('Mia').map(z => z[1])).toEqual([1, 2]);
    await expect.poll(() => wartet(page)).toEqual([]);
  });

  test('ZB14: Nach 4 Monaten mit Zustimmung geht es ohne PIN weiter, auch später', async ({ page }) => {
    await inPause(page, [runde(1)]);
    await spaeter(page, 120);
    await zeige(page, 'mp-join');
    await elternJa(page);
    await expect.poll(() => w.runden('Mia').length).toBe(1);
    await spaeter(page, 80);
    await zeige(page, 'home');
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-karte-name')).toBeVisible();
    await expect(page.locator('#mp-neu-anmelden')).toBeHidden();
  });

  test('ZB10: Nach 12 Monaten ist das Kind gelöscht und erfährt es, bis zur nächsten Anmeldung', async ({ page }) => {
    await inPause(page, [runde(1)]);
    await lauf();
    const vorher = await page.evaluate(() => JSON.stringify([state.xp, state.reiheStats, state.highScores]));
    await spaeter(page, 366);
    await lauf();
    await zeige(page, 'home');
    await zeige(page, 'mp-join');
    await expect(page.getByText(GELOESCHT, { exact: true })).toBeVisible();
    const stand = await mp(page);
    expect([stand.nickname, stand.pendingUploads, stand.pause]).toEqual([null, [], undefined]);
    expect(await page.evaluate(() => JSON.stringify([state.xp, state.reiheStats, state.highScores]))).toBe(vorher);
    await page.reload();
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-geloescht')).toBeVisible();
    await meldeAn(page, { code: 'EINS-0001', nick: 'Tom', pin: '2222' });
    await expect(page.locator('#screen-home')).toBeVisible();
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-geloescht')).toBeHidden();
  });

  test('ZB12: Gegen den Server von 2.17 geht der Beitritt, danach kommt die Seite noch einmal', async ({ page }) => {
    const neu = w.worker;
    w.worker = ladeWorker(STAND_2_17);
    await oeffne(page, null);
    await zeige(page, 'mp-join');
    await tritt(page);
    await expect(page.locator('#screen-home')).toBeVisible();
    w.id.Lia = w.db.prepare("SELECT id FROM players WHERE nickname = 'Lia'").get().id;
    expect(zugestimmt('Lia')).toBe(false);
    w.worker = neu; w.env.PHASE_B_AB = PHASE_B;
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-eltern-titel')).toHaveText('Neu: Deine Eltern müssen zustimmen');
    expect(w.zahl('/players/zustimmung')).toBe(0);
    // Der alte Server kennt die Zustimmung nicht: Die Gruppe geht trotzdem weiter.
    w.worker = ladeWorker(STAND_2_17);
    await elternJa(page);
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
  });
});

test.describe('Pause und wartende Duelle', () => {
  const lege = (id, von, an) => w.db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct, created_at)
    VALUES (?, 'g1', ?, ?, 1, '2027-02-01', 10, 1, ?)`).run(id, w.id[von], w.id[an], START / 1000);
  // Eine Herausforderung an das andere Kind und ein Ergebnis zu dessen Duell d1 warten auf dem Gerät.
  const stelleBeideAn = (page, gegen) => page.evaluate(name => {
    const jetzt = Date.now();
    state.mp.pendingUploads = [
      DuellLogic.wartendesNeu({ id: DuellLogic.neueKennung(crypto), name, richtig: 4, punkte: 40, jetzt, payload: { challengedNickname: name, seed: 7, seedDate: '2027-02-01', score: 40,
        correctCount: 4, reihenConfig: { alleReihen: true, reihen: [], rechenart: 'mult' } } }),
      DuellLogic.wartendeAntwort({ id: 'd1', name, richtig: 3, punkte: 30, jetzt })];
    saveState();
  }, gegen);
  const sende = page => page.evaluate(() => mpSyncPending());
  const offen = async page => (await mp(page)).pendingUploads.length;
  const duelle = () => w.db.prepare('SELECT id, status, challenged_correct AS n FROM direct_challenges ORDER BY created_at, id').all().map(z => ({ ...z }));
  const angekommen = (von, an) => {
    const neu = w.db.prepare('SELECT challenger_correct AS n FROM direct_challenges WHERE challenger_id = ? AND challenged_id = ?').all(w.id[von], w.id[an]);
    const d1 = w.db.prepare("SELECT status, challenged_correct AS n FROM direct_challenges WHERE id = 'd1'").get();
    return [neu.map(z => z.n), d1.status, d1.n];
  };

  test('ZB16: Nur das andere Kind pausiert: Herausforderung und Ergebnis warten und kommen genau einmal an', async ({ page }) => {
    lege('d1', 'Mia', 'Tom'); lege('d2', 'Mia', 'Tom');
    await oeffne(page, 'Tom');
    await expect(page.locator('#mp-home-zahl')).toHaveText('2');
    await zeige(page, 'mp-join');
    await expect.poll(() => page.evaluate(() => _standGilt === _standNr)).toBe(true); // keine Nachfrage mehr unterwegs
    ohneZustimmung('Mia');
    const vorher = duelle();
    // Eine Absage: Meldung wie bei jedem Fehler, das Duell bleibt in der Liste.
    const zweites = page.locator('#duell-einladungen .dl').nth(1);
    await zweites.getByRole('button', { name: 'Ablehnen' }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).not.toHaveClass(/frisch/);
    await dialog(page).getByRole('button', { name: 'Ablehnen', exact: true }).click();
    await expect(page.getByText('Das hat nicht geklappt. Versuch es später nochmal.')).toBeVisible();
    await expect(page.locator('#duell-einladungen .dl')).toHaveCount(2);
    await zeige(page, 'home');
    await stelleBeideAn(page, 'Mia');
    for (let i = 0; i < 3; i++) {
      await sende(page);
      expect(await offen(page)).toBe(2);
    }
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect.poll(() => page.evaluate(() => mpSyncPending().then(() => state.mp.pendingUploads.length))).toBe(2);
    expect(duelle()).toEqual(vorher);
    await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
    await expect(page.locator('#screen-home')).not.toContainText(/Zustimmung|Eltern/);
    await w.anfrage('POST', '/api/players/zustimmung', { fassung: 'eltern-1' }, { 'X-Player-Token': w.token.Mia });
    await expect.poll(async () => { await sende(page); return offen(page); }).toBe(0);
    await sende(page);
    expect(angekommen('Tom', 'Mia')).toEqual([[4], 'completed', 3]);
  });

  test('ZB16: Das andere Kind ist gelöscht: eine Meldung zur Herausforderung, danach wartet nichts mehr', async ({ page }) => {
    lege('d1', 'Mia', 'Tom');
    await oeffne(page, 'Tom');
    await stelleBeideAn(page, 'Mia');
    await w.anfrage('POST', '/api/players/loeschen', { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia });
    await sende(page);
    await expect(page.getByText('Nicht abgeschickt: Mia ist nicht mehr in der Gruppe.')).toBeVisible();
    await expect.poll(() => offen(page)).toBe(0);
  });

  test('KD36: Die eigene Gruppe pausiert, beides wartet und kommt nach der Zustimmung genau einmal an', async ({ page }) => {
    lege('d1', 'Tom', 'Mia');
    await inPause(page);
    const vorher = duelle();
    await stelleBeideAn(page, 'Tom');
    await sende(page);
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect([await offen(page), duelle()]).toEqual([2, vorher]);
    await zeige(page, 'mp-join');
    await elternJa(page);
    await expect.poll(() => offen(page)).toBe(0);
    expect(angekommen('Mia', 'Tom')).toEqual([[4], 'completed', 3]);
  });

  test('In der Pause führen die Duell-Seiten zur Seite „Für Eltern“, „Gruppe“ mit dem Verlassen bleibt offen', async ({ page }) => {
    await inPause(page);
    for (const seite of ['mp-challenge-send', 'mp-vor']) {
      await zeige(page, 'home');
      await zeige(page, seite);
      await expect(eltern(page)).toBeVisible();
      await expect(page.locator('#mp-gruppe-offen')).toBeHidden();
    }
    await page.locator('#mp-gruppe-karte').click();
    await expect(page.locator('#screen-mp-gruppe')).toBeVisible();
    await expect(page.locator('#mp-verlassen')).toBeVisible();
    await page.locator('#screen-mp-gruppe').getByRole('button', { name: '← Zurück' }).click();
    await expect(eltern(page)).toBeVisible();
  });

  test('Fehlt die Zustimmung nach einem Duell, wartet das Ergebnis bis zur Zustimmung', async ({ page }) => {
    lege('d1', 'Tom', 'Mia');
    await oeffne(page);
    await zeige(page, 'mp-join');
    await page.locator('#duell-einladungen .dl').getByRole('button', { name: 'Spielen', exact: true }).click();
    await page.locator('#duell-los').click();
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
    ohneZustimmung();
    await page.evaluate(() => { game.correct = 7; endGame('timeout'); });
    await page.locator('#screen-mp-duell').getByRole('button', { name: 'Für Eltern', exact: true }).click();
    await expect(eltern(page)).toBeVisible();
    // Das Ergebnis des Duells und dieselbe Runde für die Wochen-Rangliste
    expect((await mp(page)).pendingUploads.map(u => u.type).sort()).toEqual(['blitz-runden', 'challenges/d1/respond']);
    await elternJa(page);
    await expect.poll(() => offen(page)).toBe(0);
    expect(w.db.prepare("SELECT status FROM direct_challenges WHERE id = 'd1'").get().status).toBe('completed');
  });
});

test.describe('Zwei Fenster in der Pause', () => {
  // Beide Fenster zeigen Mia in der Pause. Der Speicher ist derselbe.
  async function zweites(page, context) {
    await inPause(page);
    await zeige(page, 'home');
    const b = await context.newPage();
    await verbinde(b);
    await b.clock.install({ time: w.uhr() });
    await b.goto(page.url());
    await expect(b.locator('#screen-home')).toBeVisible();
    await expect.poll(() => b.evaluate(() => !!state.mp.pause)).toBe(true);
    await nachfrageFertig(b);
    return b;
  }

  test('G-7d: Speichert ein zweites Fenster, geht keine wartende Runde verloren', async ({ page, context }) => {
    const b = await zweites(page, context);
    await page.evaluate(r => { state.mp.pendingUploads = r; saveState(); }, [runde(1), runde(2)]);
    await zeige(b, 'mp-join');
    await nachfrageFertig(b);
    await b.evaluate(() => saveState());
    expect(await wartet(b)).toEqual([1, 2]);
    await b.evaluate(r => { state.mp.pendingUploads.push(r); saveState(); }, runde(3));
    expect(await wartet(b)).toEqual([1, 2, 3]);
    await page.evaluate(() => saveState());
    expect(await wartet(page)).toEqual([1, 2, 3]);
    await elternJa(b);
    await expect.poll(() => wartet(b)).toEqual([]);
    await page.evaluate(() => mpSyncPending()); // auch aus dem ersten Fenster: jede Runde zählt einmal
    await expect.poll(() => w.runden('Mia').map(z => z[1])).toEqual([1, 2, 3]);
  });

  test('G-7g: Nach 4 Monaten in einem Fenster zugestimmt: Das andere übernimmt es, die PIN ist nicht nötig', async ({ page, context }) => {
    const b = await zweites(page, context);
    await spaeter(page, 120);
    await b.clock.setSystemTime(w.uhr());
    await zeige(page, 'mp-join');
    await nachfrageFertig(page);
    await elternJa(page);
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
    await expect.poll(() => b.evaluate(() => !!state.mp.pause)).toBe(false);
    await b.evaluate(() => saveState());
    await b.reload();
    await zeige(b, 'mp-join');
    await expect(b.locator('#mp-gruppe-offen')).toBeVisible();
    await expect(b.locator('#mp-neu-anmelden')).toBeHidden();
  });

  test('Ein Fenster, das von der Pause noch nichts weiß, beendet sie nicht', async ({ page, context }) => {
    const b = await zweites(page, context);
    await page.evaluate(r => { state.mp.pendingUploads = r; saveState(); }, [runde(1)]);
    w.anfragen.length = 0;
    const pausen = await page.evaluateHandle(() => { const l = []; addEventListener('storage', () => l.push(!!state.mp.pause)); return l; });
    await b.evaluate(() => { delete state.mp.pause; saveState(); });
    await expect.poll(() => pausen.evaluate(l => l.length)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    expect(await pausen.evaluate(l => l.every(Boolean))).toBe(true);
    expect(await page.evaluate(() => !!state.mp.pause)).toBe(true);
    expect(w.anfragen.map(a => a.url)).toEqual([]);
  });
});

test('Kommt die Pause, während „Ablehnen?“ offen ist, schließt sich die Rückfrage', async ({ page }) => {
  w.db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct, created_at)
    VALUES ('d1', 'g1', ?, ?, 1, '2027-02-01', 1, 1, ?)`).run(w.id.Tom, w.id.Mia, START / 1000);
  await oeffne(page);
  await zeige(page, 'mp-join');
  await page.locator('#duell-einladungen').getByRole('button', { name: 'Ablehnen' }).click();
  await expect(dialog(page)).toBeVisible();
  ohneZustimmung();
  await page.evaluate(() => { mpCheckPendingChallenges(); });
  await expect(eltern(page)).toBeVisible();
  await expect(page.locator('.modal-overlay.active')).toHaveCount(0);
});

test('ZB11: Datenschutz ist von drei Stellen aus zu lesen, auch ohne Netz', async ({ page, context }) => {
  await oeffne(page, null);
  await context.setOffline(true);
  const seite = page.locator('#datenschutz-dialog');
  const lies = async bereich => {
    await bereich.getByRole('button', { name: /^Datenschutz( lesen)?$/ }).click();
    await expect(seite).toBeVisible();
    for (const text of ['Nur auf dem Gerät', 'Auf dem Server', '90 Tage', '12 Monate', 'Internet-Adresse', 'Zustimmung', 'GitHub', 'Cloudflare',
      'Ergebnisse von Spielen wie Space Invader (Punkte, Schwierigkeit und Datum), sobald sich die Kinder einer Gruppe auch darin messen können: 12 Monate.',
      'lassen sich gelöschte Daten noch 7 Tage zurückholen',
      'Die App selbst kommt von GitHub. Server und Datenbank für Gruppen und Freunde laufen bei Cloudflare. Die Datenbank läuft und speichert nur in der Europäischen Union. Das Server-Programm kann auch an anderen Standorten von Cloudflare laufen. Beide Dienste sehen dabei die Internet-Adresse des Geräts.',
      'Ohne Zustimmung macht die Gruppe Pause. Andere Kinder sehen dann nur noch offene Duelle mit deinem Kind und höchstens 30 Tage lang die Ergebnisse beendeter Duelle.',
      'Rechenheld ist ein privates Projekt von Marco Moebus, ohne kommerzielles Interesse. Die App kostet nichts und zeigt keine Werbung. Die Anschrift steht im Impressum. Impressum und Kontaktadresse laufen über Marcos Firma Flux Automation, mit der App verdient sie nichts.',
      'Kontakt: feedback@fluxautomation.de']) await expect(seite).toContainText(text);
    // Das Impressum darf die App nicht ersetzen, sonst fehlt in der installierten App der Weg zurück.
    const impressum = seite.getByRole('link', { name: 'Impressum', exact: true });
    await expect(impressum).toHaveAttribute('href', 'https://fluxautomation.de/impressum/');
    await expect(impressum).toHaveAttribute('target', '_blank');
    await expect(impressum).toHaveAttribute('rel', /noopener/);
    await expect(seite.getByRole('link', { name: 'feedback@fluxautomation.de', exact: true })).toHaveAttribute('href', 'mailto:feedback@fluxautomation.de');
    await expect(seite).not.toContainText(/OFFEN|Osteuropa|nicht eingestellt/);
    await expect(seite).not.toHaveClass(/frisch/);
    await seite.getByRole('button', { name: 'Schließen', exact: true }).click();
    await expect(seite).toBeHidden();
  };
  await zeige(page, 'settings');
  await lies(page.locator('#screen-settings'));
  await zeige(page, 'mp-join');
  await zumFormular(page);
  await haken(page).check();
  await lies(eltern(page));
  await expect(haken(page)).toBeChecked(); // Lesen setzt nichts zurück.
  await page.evaluate(() => { Object.assign(state.mp, { enabled: true, groupCode: 'EINS-0001', nickname: 'Mia', token: 'x' }); });
  await zeige(page, 'mp-join');
  await page.locator('#mp-gruppe-karte').click();
  await lies(page.locator('#screen-mp-gruppe'));
  await page.keyboard.press('Escape');
});

test('FA35: Ein Tipp neben den Datenschutz schließt ihn, ein Tipp in den Text nicht', async ({ page }) => {
  const fehler = [];
  page.on('pageerror', e => fehler.push(e.message));
  await oeffne(page, null);
  await zeige(page, 'settings');
  await page.locator('#screen-settings').getByRole('button', { name: 'Datenschutz', exact: true }).click();
  const seite = page.locator('#datenschutz-dialog');
  await expect(seite).not.toHaveClass(/frisch/);
  await seite.getByRole('heading', { name: 'Nur auf dem Gerät' }).click();
  await expect(seite).toBeVisible();
  expect(fehler).toEqual([]);
  await page.mouse.click(5, 5);
  await expect(seite).toBeHidden();
  expect(fehler).toEqual([]);
});

test('Der Datenschutz lässt sich nur mit der Tastatur bis zum Ende lesen', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 500 });
  await oeffne(page, null);
  await zeige(page, 'settings');
  await page.locator('#screen-settings').getByRole('button', { name: 'Datenschutz', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#datenschutz-zu')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#datenschutz-text')).toBeFocused();
  await page.keyboard.press('End');
  await expect.poll(() => page.locator('#datenschutz-text').evaluate(e => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
  const links = page.locator('#datenschutz-text a');
  await expect(links).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Tab');
    await expect(links.nth(i)).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(page.locator('#datenschutz-zu')).toBeFocused();
});
