// Die Pause ohne Zustimmung der Eltern, wie das Kind sie nach einem Duell und auf der Startseite sieht (Spec „Gruppen
// schützen Design“, G-7j bis G-7l, Testfälle ZB17 bis ZB21). Den Server prüft tests/unit/gruppen-zustimmung.test.js.
const { test, expect } = require('./fixtures');
const { pruefeKontrast } = require('./helfer/bild-kontrast');
const { w, neueWelt, h, START, oeffne, verbinde, zeige, knopf, feld, mp, elternJa, meldeAn,
  einladungen, duell, duelle, beginneDuell, beendeDuell } = require('./helfer/gruppen');

test.use({ serviceWorkers: 'block' });
test.beforeEach(() => { neueWelt(); });

const PAUSE = 'Macht Pause, bis deine Eltern zustimmen', ANMELDEN = 'Melde dich noch einmal an';
const TEXT = { antwort: 'Geschafft!Deine Eltern müssen erst zustimmen. Dein Ergebnis wartet hier.',
  neu: 'Geschafft!Deine Eltern müssen erst zustimmen. Deine Herausforderung wartet hier.' };
const FERTIG = { antwort: [{ status: 'completed', von: 0, an: 1 }], neu: [{ status: 'pending', von: 1, an: null }] };
const VORHER = { antwort: [{ status: 'pending', von: 0, an: null }], neu: [] };

const seite = page => page.locator('#screen-mp-duell'), ausgang = page => page.locator('#duell-ausgang');
const eltern = page => page.locator('#mp-eltern'), text = page => page.locator('#mp-home-desc'), zahl = page => page.locator('#mp-home-zahl');
const grundKnopf = page => page.locator('#duell-anmelden');
const wartend = async page => (await mp(page)).pendingUploads.filter(u => u.duell).length;
const zurueck = page => seite(page).getByRole('button', { name: '← Zurück' }).click();
function ohneZustimmung(wer = 'Mia') {
  w.env.PHASE_B_AB = '2027-02-01T06:00:00Z';
  w.db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(w.id[wer]);
}
const zustimmen = wer => w.anfrage('POST', '/api/players/zustimmung', { fassung: 'eltern-1' }, { 'X-Player-Token': w.token[wer] });
async function neuStarten(page) {
  await page.reload();
  await expect.poll(() => page.evaluate(() => typeof _fragtPause !== 'undefined' && !_fragtPause && !_sendelauf)).toBe(true);
}
// Endet auf der Seite „Duell“. Die App erfährt erst beim Senden, dass die Zustimmung fehlt.
async function spieleInDiePause(page, richtung) {
  if (richtung === 'antwort') await duell('Tom', 'Mia');
  await oeffne(page);
  await beginneDuell(page, richtung);
  ohneZustimmung();
  await beendeDuell(page);
  await expect(ausgang(page)).toHaveText(TEXT[richtung]);
}

for (const richtung of ['antwort', 'neu']) {
  test(`ZB17: ${richtung === 'neu' ? 'Eigene Herausforderung' : 'Antwort'}: Die Seite bleibt stehen, nach der Zustimmung kommt alles genau einmal an`, async ({ page }) => {
    await spieleInDiePause(page, richtung);
    await page.clock.runFor(5000);
    await expect(ausgang(page)).toHaveText(TEXT[richtung]);
    for (const t of ['Neuer Rekord', 'XP', 'Neue Trophäe']) await expect(page.locator('#duell-lohn')).toContainText(t);
    await expect(seite(page)).not.toContainText(/Gleich siehst du|kein Internet|Melde dich noch einmal/);
    expect(duelle()).toEqual(VORHER[richtung]);
    await grundKnopf(page).click();
    await expect(eltern(page)).toBeVisible();
    await elternJa(page);
    await expect.poll(duelle).toEqual(FERTIG[richtung]);
    await expect.poll(async () => (await mp(page)).pendingUploads.length).toBe(0);
    await page.evaluate(() => mpSyncPending());
    expect(duelle()).toEqual(FERTIG[richtung]);
    expect(w.runden('Mia')).toHaveLength(1);
  });
}

test('ZB17: Die Pause war schon vor dem Ende der Runde bekannt', async ({ page }) => {
  await duell('Tom', 'Mia');
  await oeffne(page);
  await beginneDuell(page, 'antwort');
  ohneZustimmung();
  await page.evaluate(() => mpUploadProgress());
  expect(!!(await mp(page)).pause).toBe(true);
  await expect(page.locator('#screen-game')).toBeVisible();
  await beendeDuell(page);
  await expect(ausgang(page)).toHaveText(TEXT.antwort);
  await expect(grundKnopf(page)).toHaveText('Für Eltern');
});

test('ZB18: Auf der Seite „Duell“ geschlossen: „Für Eltern“ kommt beim nächsten Start einmal von selbst', async ({ page }) => {
  await spieleInDiePause(page, 'antwort');
  await neuStarten(page);
  await expect(eltern(page)).toBeVisible();
  await neuStarten(page);
  await expect(page.locator('#screen-home')).toBeVisible();
  expect(await wartend(page)).toBe(1);
  // Zugestimmt, aber das Ergebnis kommt noch nicht an: Der Server nennt das Duell weiter offen, spielbar ist es nicht.
  w.stoerung = p => (p.endsWith('/respond') ? [500, {}] : undefined);
  await page.locator('#mp-home-card').click();
  await elternJa(page);
  await expect.poll(async () => !!(await mp(page)).pause).toBe(false);
  await neuStarten(page);
  await expect.poll(() => page.evaluate(() => _pendingChallenges.length)).toBe(1);
  await expect(zahl(page)).toBeHidden();
  await zeige(page, 'mp-join');
  await expect(einladungen(page)).toHaveCount(0);
  w.stoerung = null;
  await page.evaluate(() => mpSyncPending());
  await expect.poll(duelle).toEqual(FERTIG.antwort);
  expect(await wartend(page)).toBe(0);
});

test('ZB18: „← Zurück“ zeigt „Für Eltern“ sofort, danach heute nicht mehr von selbst', async ({ page }) => {
  await spieleInDiePause(page, 'antwort');
  await zurueck(page);
  await expect(eltern(page)).toBeVisible();
  await neuStarten(page);
  await expect(page.locator('#screen-home')).toBeVisible();
  expect(await wartend(page)).toBe(1);
});

test('ZB18: War „Für Eltern“ heute schon zu sehen, kommt sie nach dem Neustart nicht von selbst', async ({ page }) => {
  await duell('Tom', 'Mia');
  await oeffne(page);
  await beginneDuell(page, 'antwort');
  await page.evaluate(() => merkeSperreGezeigt());
  ohneZustimmung();
  await beendeDuell(page);
  await expect(ausgang(page)).toHaveText(TEXT.antwort);
  await neuStarten(page);
  await expect(page.locator('#screen-home')).toBeVisible();
  expect(await wartend(page)).toBe(1);
});

test('ZB18: Erst „Anmeldung abgelaufen“, nach dem Anmelden im zweiten Fenster „Zustimmung fehlt“', async ({ page, context }) => {
  w.env.PHASE_B_AB = '2027-02-01T06:00:00Z';
  await duell('Tom', 'Mia');
  await oeffne(page);
  await beginneDuell(page, 'antwort');
  await w.neuePin('Mia', '5555');
  await beendeDuell(page);
  await expect(grundKnopf(page)).toHaveText('Anmelden');
  const b = await zweitesFenster(page, context);
  await zeige(b, 'mp-join');
  ohneZustimmung();
  await meldeAn(b, { pin: '5555' });
  await expect.poll(async () => !!(await mp(b)).pause).toBe(true);
  await expect(ausgang(page)).toHaveText(TEXT.antwort);
  await expect(grundKnopf(page)).toHaveText('Für Eltern');
  expect(await wartend(page)).toBe(1);
  // Die Eltern stimmen im zweiten Fenster zu: Die offene Seite zeigt den Ausgang.
  await zeige(b, 'mp-join');
  w.stelle(w.uhr() + 60000); // Die neue Anmeldung ist jünger als die alte.
  await elternJa(b);
  await expect.poll(duelle).toEqual(FERTIG.antwort);
  await expect(ausgang(page)).toContainText('Gewonnen gegen Tom!');
  await expect(grundKnopf(page)).toBeHidden();
});

// Ein zweites Fenster mit demselben Spielstand
async function zweitesFenster(page, context) {
  const b = await context.newPage();
  await verbinde(b);
  await b.clock.install({ time: w.uhr() });
  await b.goto(page.url());
  return b;
}
const merkeSpeichern = page => page.evaluateHandle(() => { const l = []; addEventListener('storage', () => l.push(!!state.mp.abgelaufen)); return l; });

test('ZB22: Anmeldung abgelaufen, im zweiten Fenster neu angemeldet: Die offene Seite zeigt den Ausgang', async ({ page, context }) => {
  await duell('Tom', 'Mia');
  await oeffne(page);
  await beginneDuell(page, 'antwort');
  await w.neuePin('Mia', '5555');
  await beendeDuell(page);
  await expect(grundKnopf(page)).toHaveText('Anmelden');
  const b = await zweitesFenster(page, context);
  await zeige(b, 'mp-join');
  w.stelle(w.uhr() + 60000);
  await meldeAn(b, { pin: '5555' });
  await expect(ausgang(page)).toContainText('Gewonnen gegen Tom!');
  await expect(grundKnopf(page)).toBeHidden();
  expect(duelle()).toHaveLength(1);
});

test('Zustimmung im zweiten Fenster, und das Senden scheitert: Die offene Seite nennt nicht mehr die Eltern', async ({ page, context }) => {
  await spieleInDiePause(page, 'antwort');
  const b = await zweitesFenster(page, context);
  w.stoerung = p => (p.endsWith('/respond') ? 'netz' : undefined);
  await zeige(b, 'mp-join');
  w.stelle(w.uhr() + 60000);
  await elternJa(b);
  await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet.');
  await expect(grundKnopf(page)).toBeHidden();
  expect(await wartend(page)).toBe(1);
});

test('Ein Fenster, das von der abgelaufenen Anmeldung noch nichts weiß, hebt sie nicht auf', async ({ page, context }) => {
  await duell('Tom', 'Mia');
  await oeffne(page);
  const b = await zweitesFenster(page, context);
  await beginneDuell(page, 'antwort');
  await w.neuePin('Mia', '5555');
  await beendeDuell(page);
  await expect(grundKnopf(page)).toHaveText('Anmelden');
  const gesperrt = await merkeSpeichern(page);
  w.anfragen.length = 0;
  await b.evaluate(() => { delete state.mp.abgelaufen; saveState(); });
  await expect.poll(() => gesperrt.evaluate(l => l.length)).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(await gesperrt.evaluate(l => l.every(Boolean))).toBe(true);
  await expect(grundKnopf(page)).toHaveText('Anmelden');
  expect(w.anfragen.filter(a => a.url.endsWith('/respond'))).toEqual([]);
});

for (const [width, height] of [[320, 568], [390, 760], [734, 343], [1100, 800]]) {
  test(`ZB19: „Für Eltern“ steht direkt unter der Karte (${width} × ${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await oeffne(page);
    for (const richtung of ['antwort', 'neu']) {
      await page.evaluate(r => oeffneDuellSeite({ id: 'x', richtung: r, name: 'W'.repeat(20), ich: 9, art: 'eltern' },
        ['Neuer Rekord: 9 richtig im Blitz!', '+90 XP', 'Neue Trophäe: Kombo!'].map(t => `<div class="du-lohn"><span>${t}</span></div>`).join('')), richtung);
      await expect(grundKnopf(page)).toHaveText('Für Eltern');
      const [karte, k, lohn] = await Promise.all(['.du-blatt', '#duell-anmelden', '#duell-lohn'].map(o => seite(page).locator(o).boundingBox()));
      expect(k.y).toBeGreaterThanOrEqual(karte.y + karte.height);
      expect(k.y - karte.y - karte.height).toBeLessThanOrEqual(24);
      expect(lohn.y).toBeGreaterThanOrEqual(k.y + k.height);
      expect(k.height).toBeGreaterThanOrEqual(44);
      if (height === 568) expect(k.y + k.height).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await expect(seite(page)).not.toHaveClass(/frisch/);
    await grundKnopf(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#screen-mp-join')).toBeVisible();
  });
}

test.describe('ZB20: Karte „Gruppe“ auf der Startseite', () => {
  // Zwei Einladungen und ein neues Ergebnis
  async function dreiNeue(page) {
    await duell('Tom', 'Mia'); await duell('Tom', 'Mia');
    w.db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct,
      challenged_score, challenged_correct, status, created_at, responded_at) VALUES ('alt', 'g1', ?, ?, 1, '2027-02-01', 100, 10, 50, 5, 'completed', ?, ?)`)
      .run(w.id.Mia, w.id.Tom, START / 1000 - 60, START / 1000 - 30);
    await oeffne(page);
    await normal(page);
  }
  const normal = async page => { await expect(text(page)).toHaveText('2 Herausforderungen an dich'); await expect(zahl(page)).toHaveText('3'); };
  const gesperrt = async (page, satz) => { await expect(text(page)).toHaveText(satz); await expect(zahl(page)).toBeHidden(); };
  const merkeTexte = page => page.addInitScript(() => {
    window.__texte = [];
    new MutationObserver(() => { const t = document.getElementById('mp-home-desc')?.textContent; if (t) window.__texte.push(t); })
      .observe(document, { childList: true, subtree: true, characterData: true });
  });

  test('Pause: Der Satz ersetzt Text und Zahl, nach der Zustimmung ist beides sofort wieder da', async ({ page }) => {
    await dreiNeue(page);
    ohneZustimmung();
    await page.evaluate(() => { merkeSperreGezeigt(); mpCheckPendingChallenges(); }); // bleibt auf der Startseite
    await gesperrt(page, PAUSE);
    await merkeTexte(page);
    w.stoerung = () => 'netz';
    await neuStarten(page);
    await gesperrt(page, PAUSE);
    expect(await page.evaluate(() => [...new Set(window.__texte)])).toEqual([PAUSE]);
    w.stoerung = null;
    await page.locator('#mp-home-card').click();
    await elternJa(page);
    await expect(page.locator('#mp-gruppe-offen')).toBeVisible();
    await zeige(page, 'home');
    await normal(page);
  });

  test('Abgelaufene Anmeldung: Der Satz ersetzt Text und Zahl, nach dem Anmelden ist beides wieder da', async ({ page }) => {
    await dreiNeue(page);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => { mpCheckPendingChallenges(); });
    await gesperrt(page, ANMELDEN);
    await merkeTexte(page);
    w.stoerung = () => 'netz';
    await neuStarten(page);
    await gesperrt(page, ANMELDEN);
    expect(await page.evaluate(() => [...new Set(window.__texte)])).toEqual([ANMELDEN]);
    w.stoerung = null;
    await page.locator('#mp-home-card').click();
    await meldeAn(page, { pin: '5555' });
    await expect(page.locator('#screen-home')).toBeVisible();
    await normal(page);
  });

  test('Wechselt das Kind während der Anmeldung zur Startseite, stehen Text und Zahl danach auch dort', async ({ page }) => {
    await dreiNeue(page);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => { mpCheckPendingChallenges(); });
    await gesperrt(page, ANMELDEN);
    await neuStarten(page); // Der Stand von vorher ist weg.
    await page.locator('#mp-home-card').click();
    await knopf(page, 'Anmelden').click();
    await feld(page, 'login-pin').fill('5555');
    await knopf(page, 'Anmelden →').evaluate(k => { k.click(); showScreen('home'); });
    await normal(page);
  });

  for (const pausiert of [false, true]) {
    test(`Anmelden im zweiten Fenster: Die Karte im ersten stimmt danach auch${pausiert ? ', ohne Zustimmung nennt sie die Pause' : ''}`, async ({ page, context }) => {
      await dreiNeue(page);
      await w.neuePin('Mia', '5555');
      await page.evaluate(() => { mpCheckPendingChallenges(); });
      await gesperrt(page, ANMELDEN);
      await neuStarten(page);
      const b = await zweitesFenster(page, context);
      if (pausiert) ohneZustimmung();
      await zeige(b, 'mp-join');
      await meldeAn(b, { pin: '5555' });
      if (pausiert) await gesperrt(page, PAUSE);
      else await normal(page);
    });
  }

  test('Kommt beides zusammen, gilt die Anmeldung', async ({ page }) => {
    await dreiNeue(page);
    ohneZustimmung();
    await page.evaluate(() => { merkeSperreGezeigt(); mpCheckPendingChallenges(); });
    await gesperrt(page, PAUSE);
    await w.neuePin('Mia', '5555');
    await page.evaluate(() => { pruefePause(); });
    await gesperrt(page, ANMELDEN);
  });

  test('Die Sätze passen bei 320 Pixeln und sind in jedem Hintergrund lesbar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await oeffne(page);
    for (const [feld, satz] of [['pause', PAUSE], ['abgelaufen', ANMELDEN]]) for (const thema of ['tag', 'dino', 'nacht', 'sterne']) {
      await page.evaluate(([feld, t]) => {
        delete state.mp.pause; delete state.mp.abgelaufen;
        state.mp[feld] = feld === 'pause' ? { tag: '2028-02-01' } : true;
        setzeHintergrund(t); mpUpdateHomeButton();
      }, [feld, thema]);
      await expect(text(page)).toHaveText(satz);
      const k = await pruefeKontrast(page, '#mp-home-card');
      expect(k.fehler, thema).toEqual([]);
      expect(k.geprueft).toBeGreaterThan(1);
      expect(await page.evaluate(() => {
        const s = document.getElementById('mp-home-desc').getBoundingClientRect(), k = document.getElementById('mp-home-card').getBoundingClientRect();
        return s.left >= k.left && s.right <= k.right && s.bottom <= k.bottom && document.documentElement.scrollWidth <= innerWidth;
      })).toBe(true);
    }
  });
});

test('ZB21: Tom sieht ungesehene Ergebnisse mit der pausierten Mia höchstens 30 Tage, nach der Zustimmung alle', async ({ page }) => {
  for (const tage of [5, 29, 31]) {
    const ende = START / 1000 - tage * 86400;
    w.db.prepare(`INSERT INTO direct_challenges (id, group_id, challenger_id, challenged_id, seed, seed_date, challenger_score, challenger_correct,
      challenged_score, challenged_correct, status, created_at, responded_at) VALUES (?, 'g1', ?, ?, 1, '2027-02-01', 100, 10, 50, 5, 'completed', ?, ?)`)
      .run('d' + tage, w.id.Tom, w.id.Mia, ende - 60, ende);
  }
  ohneZustimmung('Mia');
  await oeffne(page, 'Tom');
  await expect(zahl(page)).toHaveText('2');
  await expect(text(page)).toHaveText('2 neue Ergebnisse');
  await zeige(page, 'mp-join');
  const liste = page.locator('#mp-gruppe-an').getByRole('button', { name: /Mia/ });
  await expect(liste).toHaveCount(2);
  await expect(page.locator('#screen-mp-join')).not.toContainText(/Zustimmung|Eltern|Pause/, { useInnerText: true });
  await zustimmen('Mia');
  await zeige(page, 'home');
  await expect(zahl(page)).toHaveText('3');
  ohneZustimmung('Mia');
  await zeige(page, 'mp-join');
  await expect(liste).toHaveCount(2);
  await liste.first().click();
  await expect(ausgang(page)).toContainText('Gewonnen gegen Mia!');
  await expect(seite(page)).not.toContainText(/Zustimmung|Eltern|Pause/, { useInnerText: true });
  expect((await w.anfrage('POST', '/api/players/loeschen', { pinHash: h('1111') }, { 'X-Player-Token': w.token.Mia })).status).toBe(200);
  await zeige(page, 'mp-join');
  await expect(liste).toHaveCount(0);
  await zeige(page, 'home');
  await expect(zahl(page)).toBeHidden();
  await expect(text(page)).toHaveText('Fordere jemanden heraus');
});
