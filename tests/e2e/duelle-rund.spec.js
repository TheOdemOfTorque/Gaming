// Duelle auf Startseite und Gruppen-Seite: Ablehnen, Nachfragen beim Server, späte Antworten, Rangliste danach
// (Spec „Duelle rund machen Design“, Testfälle HB; was „Klare Duelle Design“ ersetzt hat, steht in
// klare-duelle.spec.js und klare-duelle-seiten.spec.js). Hinter der Seite läuft der echte Server-Code
// (cloudflare/worker.js) mit einer Datenbank im Speicher.
const { test, expect } = require('./fixtures');
const S = require('../../1x1-trainer/sicherung-logic.js');
const { laeuft, trainingStarten } = require('./helfer/runde-starten');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { STAND, GESEHEN, NICHT, MIN, antwort, gruppe, mp, oeffne, neuLaden, zeige, text, standDa, einblendung, dialog, knopf, aktiv,
  laufe, springe, laufeBis, halte, verdecke, einladung, seiteDuell, nimmAn, fordereHeraus, antworte, bisEnde, ruhig } = require('./helfer/duell');

// Der Service Worker würde Anfragen an page.route vorbei schicken.
test.use({ serviceWorkers: 'block' });

const karten = page => page.locator('#duell-einladungen .dl');
const ergebnisse = page => page.locator('#duell-ergebnisse .dl');
const startText = page => text(page, 'mp-home-desc');
const startZahl = page => text(page, 'mp-home-zahl');
const zurRangliste = page => laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');

// Laufende Blitz-Runde beenden: eine Aufgabe richtig, dann läuft die Zeit ab. Endet auf dem Ergebnisbildschirm.
async function rundeBeenden(page) {
  await laeuft(page);
  await uhrAnhalten(page);
  await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
  await page.evaluate(() => { game.timeLeft = 1; });
  await page.clock.runFor(1000);
  await expect(page.locator('#screen-results')).toBeVisible();
}
async function blitz(page) {
  await page.evaluate(() => startBlitz());
  await rundeBeenden(page);
}
const EMPFANGEN_ECHT = async page => { for (let i = 0; i < 20; i++) { await laufe(page, 1); } }; // auch bei angehaltener Uhr
const EMPFANGEN = page => page.evaluate(() => new Promise(r => setTimeout(r, 300)));
// Zählt, wie oft eine Einblendung erscheint.
const zaehleEinblendungen = page => page.evaluate(() => {
  window.__einblendungen = [];
  new MutationObserver(() => { const t = document.getElementById('sicherung-meldung').textContent; if (t) window.__einblendungen.push(t); })
    .observe(document.getElementById('sicherung-meldung'), { childList: true, characterData: true, subtree: true });
});
const einblendungen = page => page.evaluate(() => window.__einblendungen);
const lernstand = page => page.evaluate(() => { const { mp, ...rest } = state; return JSON.stringify([rest.xp, rest.stars, rest.questionStats, rest.totalGames, rest.totalCorrect]); });

// ── Ablehnen ──
test('HB1: Ablehnen nimmt genau dieses Duell weg, auch nach dem Neuladen', async ({ page }) => {
  const w = await gruppe();
  const a = await w.fordere('Tom', 'Mia'), b = await w.fordere('Ben', 'Mia');
  await oeffne(page, w, 'Mia');
  await expect(startText(page)).toHaveText('2 Herausforderungen an dich');
  const vorher = await lernstand(page);
  await zeige(page, 'mp-join');
  await expect(karten(page)).toHaveCount(2);
  await knopf(karten(page).filter({ hasText: 'Tom' }), 'Ablehnen').click();
  await expect(dialog(page)).toBeVisible();
  await expect(text(page, 'sicherung-titel')).toHaveText('Herausforderung von Tom ablehnen?');
  await expect(text(page, 'sicherung-zeilen')).toHaveText('Tom erfährt, dass du gerade nicht spielen möchtest.');
  await expect(dialog(page).getByRole('button')).toHaveText(['Zurück', 'Ablehnen']);
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toHaveCount(1);
  await expect(karten(page)).toContainText('Ben');
  await expect(ergebnisse(page)).toHaveCount(0); // was man abgelehnt hat, ist kein Ergebnis
  expect([w.status(a), w.status(b)]).toEqual(['declined', 'pending']);
  await zeige(page, 'home');
  await expect(startText(page)).toHaveText('Ben fordert dich heraus!');
  expect(await lernstand(page)).toBe(vorher);
  await neuLaden(page);
  await expect(startText(page)).toHaveText('Ben fordert dich heraus!');
  expect(await lernstand(page)).toBe(vorher);
});

test('HB2: „Zurück“ und Tippen neben den Dialog ändern nichts', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await knopf(karten(page), 'Ablehnen').click();
  await knopf(dialog(page), 'Zurück').click();
  await expect(dialog(page)).toBeHidden();
  await knopf(karten(page), 'Ablehnen').click();
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog(page)).toBeHidden();
  await expect(karten(page)).toHaveCount(1);
  expect(w.zahl('ablehnen')).toBe(0);
});

for (const [name, stoerung] of [
  ['ohne Netz', 'netz'], ['bei 500', antwort(500, { error: 'x' })], ['bei 404 ohne Zusatz', antwort(404, { error: 'Player not found' })],
]) {
  test(`HB3: Ablehnen ${name}: Karte bleibt, Meldung, zweiter Versuch geht`, async ({ page }) => {
    const w = await gruppe();
    const id = await w.fordere('Tom', 'Mia');
    await oeffne(page, w, 'Mia');
    await zeige(page, 'mp-join');
    w.stoerung = pfad => (pfad.endsWith('/ablehnen') ? stoerung : undefined);
    await knopf(karten(page), 'Ablehnen').click();
    await knopf(dialog(page), 'Ablehnen').click();
    await expect(einblendung(page)).toHaveText(NICHT);
    await expect(einladung(page, 'Tom')).toHaveCount(1);
    w.stoerung = null;
    await knopf(karten(page), 'Ablehnen').click();
    await knopf(dialog(page), 'Ablehnen').click();
    await expect(einladung(page, 'Tom')).toHaveCount(0);
    expect(w.status(id)).toBe('declined');
  });
}

test('HB3: Nach dem gelungenen Ablehnen kommt keine alte Fehlermeldung mehr', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await uhrAnhalten(page);
  w.stoerung = pfad => (pfad.endsWith('/ablehnen') ? antwort(500, { error: 'x' }) : undefined);
  const lehneAb = async n => {
    await knopf(karten(page), 'Ablehnen').click();
    await knopf(dialog(page), 'Ablehnen').click();
    await expect.poll(() => w.zahl('/ablehnen')).toBe(n);
    await EMPFANGEN_ECHT(page);
  };
  await lehneAb(1);
  await expect(einblendung(page)).toHaveText(NICHT);
  await lehneAb(2);
  w.stoerung = null;
  await lehneAb(3);
  await expect(einladung(page, 'Tom')).toHaveCount(0);
  await zaehleEinblendungen(page);
  await laufe(page, 15000, 1000);
  expect(await einblendungen(page)).toEqual([]);
  await expect(einblendung(page)).toBeEmpty();
});

test('HB3: auf einem anderen Gerät schon beendet: Liste neu, keine Meldung', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await expect(karten(page)).toHaveCount(1);
  await ruhig(page); // Eine späte Antwort dürfte sonst den Stand zwischen den nächsten zwei Zeilen zeigen.
  await w.spiele('Mia', id);
  await w.fordere('Ben', 'Mia');
  await knopf(karten(page), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toContainText('Ben');
  await expect(karten(page)).toHaveCount(1);
  await expect(einblendung(page)).toBeEmpty();
  expect(w.status(id)).toBe('completed');
});

test('Kommt bei offener Rückfrage ein neuer Stand, gilt sie weiter für die gezeigte Karte', async ({ page }) => {
  const w = await gruppe();
  const tom = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await expect(karten(page)).toHaveCount(1);
  await knopf(karten(page), 'Ablehnen').click();
  // Auf einem anderen Gerät ist Toms Duell weg, dafür kam eines von Ben.
  await w.lehneAb('Mia', tom);
  const ben = await w.fordere('Ben', 'Mia');
  await verdecke(page, true); await verdecke(page, false);
  await expect(karten(page)).toContainText('Ben');
  await expect(text(page, 'sicherung-titel')).toHaveText('Herausforderung von Tom ablehnen?');
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toContainText('Ben');
  expect(w.status(ben)).toBe('pending');
});

test('Nach dem Abmelden stehen keine Duelle mehr da, das Formular liegt hinter der Karte „Gruppe“', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await expect(text(page, 'mp-gruppe-an')).toBeVisible();
  await page.evaluate(() => mpLogout());
  await expect(text(page, 'mp-wege')).toBeVisible();
  await expect(text(page, 'duell-einladungen')).toBeHidden();
  await expect(text(page, 'mp-gruppe-an').getByText('Tom fordert dich heraus!')).toBeHidden();
  await text(page, 'mp-gruppe-karte').click();
  await expect(text(page, 'mp-gruppe-an')).toBeHidden();
  await expect(text(page, 'mp-form-panel')).toBeVisible();
});

// ── Neue Ergebnisse ──
test('HB4: Eine Absage, die im Hintergrund geladen wurde, gilt erst bei der Rückkehr als gesehen', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await w.lehneAb('Mia', id);
  await oeffne(page, w, 'Tom');
  await zeige(page, 'home');
  await standDa(page);
  await verdecke(page, true);
  await zeige(page, 'mp-join');
  await expect(ergebnisse(page)).toContainText('Mia möchte gerade nicht spielen.');
  await EMPFANGEN(page);
  expect(w.zahl(GESEHEN)).toBe(0);
  await verdecke(page, false);
  await expect.poll(() => w.zahl(GESEHEN)).toBeGreaterThan(0);
  await ruhig(page);
  expect((await w.ruf('Tom', 'GET', STAND)).body.ergebnisse.map(e => !!e.neu)).toEqual([false]);
});

test('HB4: Verlässt das Kind die Seite vor dem Laden, gilt die Absage nicht als gesehen', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  await standDa(page);
  await w.lehneAb('Mia', await w.fordere('Tom', 'Mia'));
  const los = halte(w, p => p === STAND);
  await zeige(page, 'mp-join');
  await zeige(page, 'settings');
  los();
  await expect.poll(() => page.evaluate(() => neueErgebnisse().length)).toBe(1);
  await EMPFANGEN(page);
  expect(w.zahl(GESEHEN)).toBe(0);
});

for (const [was, pfad] of [['Gesehen', GESEHEN], ['Ablehnen', '/ablehnen']]) {
  test(`Kommt die Antwort auf „${was}“ vor einem neueren Stand, gilt der neue Stand trotzdem`, async ({ page }) => {
    const w = await gruppe();
    await w.ergebnis();
    await w.fordere('Mia', 'Tom');
    await oeffne(page, w, 'Tom');
    await standDa(page);
    // Beide Antworten hängen: erst die auf die Meldung, dann die auf den Stand.
    let losMeldung, losStand, haltStand = false;
    const meldung = new Promise(r => { losMeldung = r; }), stand = new Promise(r => { losStand = r; });
    w.stoerung = async p => { if (p.endsWith(pfad)) await meldung; if (p === STAND && haltStand) await stand; };
    await zeige(page, 'mp-join');
    await standDa(page); // Sonst nennt die Antwort das Ergebnis noch neu, und es wird ein zweites Mal gemeldet.
    if (was === 'Gesehen') await ergebnisse(page).click();
    else {
      await knopf(karten(page), 'Ablehnen').click();
      await knopf(dialog(page), 'Ablehnen').click();
    }
    await expect.poll(() => w.zahl(pfad)).toBe(1);
    await w.fordere('Ben', 'Tom');
    haltStand = true;
    const n = w.zahl(STAND);
    await zeige(page, 'mp-join');
    await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
    losMeldung();
    await EMPFANGEN(page);
    losStand();
    await expect(karten(page).filter({ hasText: 'Ben' })).toHaveCount(1);
    await expect(karten(page)).toHaveCount(was === 'Gesehen' ? 2 : 1);
    expect(await page.evaluate(() => neueErgebnisse().length)).toBe(was === 'Gesehen' ? 0 : 1);
  });
}

test('HB5: Melden scheitert: keine Meldung, mit dem nächsten Stand geht es noch einmal raus', async ({ page }) => {
  const w = await gruppe();
  await w.ergebnis();
  await oeffne(page, w, 'Tom');
  w.stoerung = pfad => (pfad === GESEHEN ? antwort(500, { error: 'x' }) : undefined);
  await zeige(page, 'mp-join');
  await ergebnisse(page).click();
  await expect.poll(() => w.zahl(GESEHEN)).toBe(1);
  await expect(einblendung(page)).toBeEmpty();
  await neuLaden(page);
  await expect(startText(page)).toHaveText('Dein Duell mit Mia ist fertig'); // der Server weiß noch nichts
  await zeige(page, 'mp-join');
  await ergebnisse(page).click();
  await expect.poll(() => w.zahl(GESEHEN)).toBe(2);
  w.stoerung = null;
  await zeige(page, 'home');
  await expect.poll(() => w.zahl(GESEHEN)).toBe(3);
  await ruhig(page);
  await neuLaden(page);
  await expect(startText(page)).toHaveText('Fordere jemanden heraus');
});

test('HB8: Auswahlliste zeigt, wer dran ist; bei drei offenen Duellen ist der Eintrag gesperrt', async ({ page }) => {
  const w = await gruppe();
  w.token.Eva = (await w.ruf(null, 'POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Eva', pinHash: 'x' })).body.token;
  w.token.Udo = (await w.ruf(null, 'POST', '/api/players/join', { groupCode: 'TEST-0001', nickname: 'Udo', pinHash: 'x' })).body.token;
  for (let i = 0; i < 3; i++) await w.fordere('Tom', 'Mia');
  await w.fordere('Mia', 'Tom');
  await w.fordere('Ben', 'Tom');
  await w.fordere('Tom', 'Eva');
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-challenge-send');
  const eintrag = n => page.locator('#challenge-player-list button', { hasText: n });
  await expect(eintrag('Mia').locator('.duell-hinweis')).toHaveText('Warte, bis Mia gespielt hat');
  await expect(eintrag('Ben').locator('.duell-hinweis')).toHaveText('fordert dich heraus');
  await expect(eintrag('Eva').locator('.duell-hinweis')).toHaveText('hat noch nicht gespielt');
  await expect(eintrag('Udo').locator('.duell-hinweis')).toBeEmpty();
  const vorher = w.anfragen.length;
  await expect(eintrag('Mia')).toBeDisabled();
  await eintrag('Mia').click({ force: true });
  await page.clock.runFor(300);
  expect(await aktiv(page)).toBe('screen-mp-challenge-send');
  expect(w.anfragen.length).toBe(vorher);
  await expect(eintrag('Eva')).toBeEnabled();

  // Ohne neuen Stand gilt, was das Gerät zuletzt wusste.
  w.stoerung = pfad => (pfad === STAND ? 'netz' : undefined);
  await zeige(page, 'home');
  await zeige(page, 'mp-challenge-send');
  await expect(eintrag('Mia').locator('.duell-hinweis')).toHaveText('Warte, bis Mia gespielt hat');
  await expect(eintrag('Mia')).toBeDisabled();
});

// ── Nachfragen ──
for (const seite of ['home', 'mp-join']) {
  test(`HB9: Seite „${seite}“ fragt einmal je Minute nach und beim Wechsel sofort`, async ({ page }) => {
    const w = await gruppe();
    await oeffne(page, w, 'Mia');
    await uhrAnhalten(page);
    let n = w.zahl(STAND);
    await zeige(page, seite);
    await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
    await standDa(page);
    n++;
    await springe(page, MIN - 1000);
    expect(w.zahl(STAND)).toBe(n);
    await laufe(page, 1500);
    await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
    await standDa(page);
    await w.fordere('Tom', 'Mia');
    await springe(page, MIN);
    await expect(seite === 'home' ? startText(page) : karten(page)).toContainText('Tom fordert dich heraus!');
    await standDa(page);
    await springe(page, MIN);
    await expect.poll(() => w.zahl(STAND)).toBe(n + 3);
    await standDa(page);
    // mitten in der Minute: Wechsel und Rückkehr fragen sofort, die Minute beginnt von vorn
    await springe(page, MIN / 2);
    await zeige(page, 'settings');
    await zeige(page, seite);
    await expect.poll(() => w.zahl(STAND)).toBe(n + 4);
    await standDa(page);
    await verdecke(page, true); await verdecke(page, false);
    await expect.poll(() => w.zahl(STAND)).toBe(n + 5);
    await standDa(page);
    await springe(page, MIN - 1000);
    expect(w.zahl(STAND)).toBe(n + 5);
  });
}

test('HB10: im Spiel, auf anderen Seiten, im Hintergrund, ohne Netz und ohne Anmeldung keine Nachfrage', async ({ page, context }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Mia');
  await uhrAnhalten(page);
  const ruhe = async name => {
    await laufe(page, 500);
    const n = w.zahl('/api/challenges');
    await springe(page, 5 * MIN);
    expect(w.zahl('/api/challenges'), name).toBe(n);
  };
  await zeige(page, 'settings');
  await ruhe('andere Seite');
  await trainingStarten(page, 2, { anhalten: false });
  await ruhe('Spiel');
  await zeige(page, 'home');
  await page.evaluate(() => { currentGame = 'jnr'; });
  await ruhe('Spiel im Fenster');
  await page.evaluate(() => { currentGame = null; });
  await verdecke(page, true);
  await ruhe('Hintergrund');
  await verdecke(page, false);
  await context.setOffline(true);
  await ruhe('ohne Netz');
  await context.setOffline(false);
  await springe(page, MIN + 500);
  const n = w.zahl(STAND);
  await springe(page, MIN);
  await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
  await page.evaluate(() => { mpLogout(); showScreen('home'); });
  await ruhe('ohne Anmeldung');
});

test('HB11: nach Fehlern wird der Abstand größer, nach 401 ist Ruhe bis zur Anmeldung', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Mia');
  await uhrAnhalten(page);
  const anfang = w.zahl(STAND);
  await zeige(page, 'home');
  await expect.poll(() => w.zahl(STAND)).toBe(anfang + 1);
  await standDa(page);
  w.stoerung = pfad => (pfad === STAND ? antwort(500, { error: 'x' }) : undefined);
  const naechste = async minuten => {
    const n = w.zahl(STAND);
    await springe(page, minuten * MIN - 3000);
    expect(w.zahl(STAND), `vor ${minuten} Minuten`).toBe(n);
    await laufeBis(page, () => w.zahl(STAND) === n + 1, 4000);
  };
  // Die Antwort ist da, wenn die App die Fehler in Folge gezählt hat.
  const fehler = n => expect.poll(() => page.evaluate(() => _standFehler)).toBe(n);
  await naechste(1); await fehler(1);
  await naechste(2); await fehler(2);
  await naechste(4); await fehler(3);
  w.stoerung = null;
  await naechste(8); await fehler(0);
  w.stoerung = pfad => (pfad === STAND ? antwort(401, { error: 'x' }) : undefined);
  await naechste(1); await fehler(1);
  const n = w.zahl(STAND);
  await springe(page, 12 * MIN);
  expect(w.zahl(STAND)).toBe(n);
  w.stoerung = null;
  await page.evaluate(m => { mpLogout(); Object.assign(state.mp, m); showScreen('home'); }, mp(w, 'Tom'));
  await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
  await standDa(page);
  await naechste(1);
});

// ── Nach der Runde ──
test('HB27, HB29: Verlorenes Duell, danach ein besserer Blitz aus der Rangliste: das Duell bleibt verloren, für beide', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia', 1, 9000);
  await oeffne(page, w, 'Mia');
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  await bisEnde(page);
  await laufeBis(page, async () => (await text(page, 'duell-ausgang').innerText()).includes('Tom war diesmal besser.'));
  const zeile = () => ({ ...w.db.prepare('SELECT status, challenged_score, challenged_correct FROM direct_challenges WHERE id = ?').get(id) });
  const vorher = zeile();
  expect(vorher).toMatchObject({ status: 'completed', challenged_correct: 1 });
  await page.clock.resume();
  await knopf(seiteDuell(page), '← Zurück').click();
  await page.locator('#screen-mp-join').getByRole('button', { name: /Rangliste/ }).click();
  await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚡ Rangliste dieser Woche');
  await expect(page.locator('#mp-leaderboard-body td').nth(1)).toContainText('Mia');
  await page.locator('#screen-mp-leaderboard').getByRole('button', { name: /^Blitz spielen/ }).click();
  await laeuft(page);
  expect(await page.evaluate(() => [game.mode, game.duell])).toEqual(['blitz', null]);
  await page.evaluate(() => { game.correct = 30; game.score = 500; });
  await rundeBeenden(page);
  await zurRangliste(page);
  await expect(page.locator('#mp-leaderboard-body td').nth(2)).toHaveText('31');
  await ruhig(page);
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM blitz_runden').get().n).toBe(2);
  expect(zeile()).toEqual(vorher);
  expect(w.zahl('/respond')).toBe(1);
});

// Die Rangliste nach einem gewöhnlichen Blitz: Das Hochladen der Runde hängt.
async function beginne(page) {
  const w = await gruppe();
  await oeffne(page, w, 'Mia');
  await zaehleEinblendungen(page);
  const los = halte(w, p => p === '/api/blitz-runden');
  await blitz(page);
  return { w, los };
}

test('HB15: bleibt das Kind auf dem Ergebnisbildschirm, öffnet sich die Seite', async ({ page }) => {
  const { los } = await beginne(page);
  await laufe(page, 3000);
  expect(await aktiv(page)).toBe('screen-results');
  los();
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
  await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚡ Rangliste dieser Woche');
  await laufe(page, 3000);
  expect(await einblendungen(page)).toEqual([]);
});

test('HB15: nach „Menü“ bleibt das Kind dort', async ({ page }) => {
  const { los } = await beginne(page);
  await zeige(page, 'home');
  los();
  await laufe(page, 15000, 1000);
  expect(await aktiv(page)).toBe('screen-home');
  expect(await einblendungen(page)).toEqual([]);
  await expect(einblendung(page)).toBeEmpty();
});

test('HB15: offener Dialog auf dem Ergebnisbildschirm: erst nach dem Schließen', async ({ page }) => {
  const { los } = await beginne(page);
  await page.evaluate(() => document.getElementById('changelog-modal').classList.add('active'));
  los();
  await laufe(page, 4000);
  expect(await aktiv(page)).toBe('screen-results');
  await page.evaluate(() => document.getElementById('changelog-modal').classList.remove('active'));
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard', 2000);
  await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚡ Rangliste dieser Woche');
  expect(await einblendungen(page)).toEqual([]);
});

test('HB15: neue Runde läuft: die Runde bleibt unberührt', async ({ page }) => {
  const { los } = await beginne(page);
  await page.evaluate(() => startBlitz());
  await page.clock.runFor(200);
  await laeuft(page);
  const vorher = await page.evaluate(() => [game.q.display, game.score, game.timeLeft]);
  los();
  await laufe(page, 4000); // nach 5 s ohne Antwort überspringt der Blitz die Aufgabe
  expect(await aktiv(page)).toBe('screen-game');
  expect(await page.evaluate(() => [game.q.display, game.score, game.timeLeft])).toEqual([vorher[0], vorher[1], vorher[2] - 4]);
  expect(await einblendungen(page)).toEqual([]);
  await rundeBeenden(page);
  await laufe(page, 15000, 1000);
  expect(await einblendungen(page)).toEqual([]);
});

// Mia spielt, inzwischen ist das Duell beendet: Sie erfährt es als Einblendung.
const BEENDET = 'Dieses Duell ist schon beendet.';
async function spieleBeendetes(page) {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await nimmAn(page, 'Tom');
  await w.lehneAb('Mia', id);
  const los = halte(w, p => p.endsWith('/respond'));
  await antworte(page, 1);
  await bisEnde(page);
  await expect.poll(() => w.zahl('/respond')).toBe(1);
  return { w, los };
}
test('HB14: Solange ein Spiel im Fenster offen ist, wartet die Einblendung; ein Tipp direkt danach räumt sie nicht weg', async ({ page }) => {
  const { los } = await spieleBeendetes(page);
  await page.evaluate(() => { showScreen('home'); currentGame = 'jnr'; });
  los();
  await laufe(page, 5000);
  await expect(einblendung(page)).toBeEmpty();
  await page.evaluate(() => { currentGame = null; });
  await laufe(page, 500);
  await expect(einblendung(page)).toHaveText(BEENDET);
  await page.mouse.click(5, 5);
  await expect(einblendung(page)).toHaveText(BEENDET);
  await laufe(page, 2500);
  await page.mouse.click(5, 5);
  await expect(einblendung(page)).toBeEmpty();
});

// ── Bestand ──
test('HB17: Kennt der Server den neuen Stand nicht, kommen die Duelle wie bisher', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Mia', 'Tom');
  await w.fordere('Tom', 'Ben');
  w.stoerung = pfad => (pfad === STAND || pfad === GESEHEN || pfad.endsWith('/ablehnen') ? antwort(404, { error: 'Not Found' }) : undefined);
  await oeffne(page, w, 'Tom');
  await expect(startText(page)).toHaveText('Mia fordert dich heraus!');
  await expect(einblendung(page)).toBeEmpty();
  await zeige(page, 'mp-join');
  await expect(page.locator('#duell-wartend .dl')).toContainText('Ben hat noch nicht gespielt');
  await knopf(karten(page), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(einblendung(page)).toHaveText(NICHT);
  await expect(karten(page)).toHaveCount(1);
});

// ── Späte Antworten ──
// wechsel: was passiert, während die Antwort hängt. Danach gehört das Gerät Ben (ein Duell von Mia an Ben) oder niemandem.
const WECHSEL = {
  abmelden: async page => { await page.evaluate(() => { mpLogout(); showScreen('home'); }); },
  'anderes Kind': async (page, w) => { await page.evaluate(m => { mpLogout(); Object.assign(state.mp, m); saveState(); showScreen('home'); }, mp(w, 'Ben')); },
  'Sicherung eines anderen Kindes': page => hole(page, 'Ben'),
};
// Holt eine Sicherung über den vorhandenen Ablauf; bei gleichem Spitznamen bleibt die Anmeldung bestehen.
async function hole(page, name) {
  const stand = await page.evaluate(n => { const s = JSON.parse(JSON.stringify(state)); s.name = n; s.mp.nickname = n; return s; }, name);
  const datei = JSON.stringify(S.baueSicherung(stand, () => null, { appVersion: '2.18', jetzt: new Date() }));
  await zeige(page, 'settings');
  const wahl = page.waitForEvent('filechooser');
  await knopf(page, 'Spielstand wiederherstellen').click();
  await (await wahl).setFiles({ name: 'sicherung.txt', mimeType: 'text/plain', buffer: Buffer.from(datei) });
  await knopf(dialog(page), 'Ersetzen').click();
  await expect(page.locator('#screen-home')).toBeVisible();
}
const anzeige = async page => [await startText(page).innerText(), await startZahl(page).isVisible()];
for (const [name, wechsle] of Object.entries(WECHSEL)) {
  for (const [art, spaet] of [['Erfolg', undefined], ['409', antwort(409, { error: 'x' })], ['kein Netz', 'netz']]) {
    test(`HB19: ${name}, dann späte Antwort (${art}) auf Stand, Ablehnen und Gesehen: nichts ändert sich`, async ({ page }) => {
      const w = await gruppe();
      const id = await w.fordere('Mia', 'Tom');
      await w.ergebnis();
      await w.fordere('Mia', 'Ben');
      await oeffne(page, w, 'Tom');
      // Drei Antworten hängen, alle mit Toms Anmeldung.
      let los;
      const wartet = new Promise(r => { los = r; });
      let haengt = p => p === GESEHEN;
      w.stoerung = async (pfad, methode) => {
        if (!haengt(pfad)) return undefined;
        if (art === 'Erfolg' && pfad.endsWith('/ablehnen')) await w.lehneAb('Tom', id);
        await wartet;
        return art === 'Erfolg' && methode === 'POST' ? antwort(200, { ok: true }) : spaet;
      };
      await zeige(page, 'mp-join');
      await ergebnisse(page).click();
      await expect.poll(() => w.zahl(GESEHEN)).toBe(1);
      await zeige(page, 'mp-join');
      await expect(karten(page)).toHaveCount(1);
      haengt = p => p === GESEHEN || p === STAND || p.endsWith('/ablehnen');
      await knopf(karten(page), 'Ablehnen').click();
      await knopf(dialog(page), 'Ablehnen').click();
      await expect.poll(() => w.zahl('/ablehnen')).toBe(1);
      const n = w.zahl(STAND);
      await page.evaluate(() => { mpCheckPendingChallenges(); });
      await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
      haengt = () => false;
      await wechsle(page, w);
      await EMPFANGEN(page);
      const vorher = await anzeige(page);
      expect(vorher).toEqual(name === 'anderes Kind' ? ['Mia fordert dich heraus!', true] : ['Zusammen macht Rechnen mehr Spaß', false]);
      await page.evaluate(() => { document.getElementById('sicherung-meldung').textContent = ''; });
      await zaehleEinblendungen(page);
      los();
      await EMPFANGEN(page);
      await page.clock.runFor(2000);
      expect(await anzeige(page)).toEqual(vorher);
      expect(await einblendungen(page)).toEqual([]);
      if (art === 'Erfolg') {
        expect(w.status(id)).toBe('declined');
        expect((await w.ruf('Tom', 'GET', STAND)).body.eingehend).toEqual([]);
      }
    });
  }
}

for (const [was, pfad, beginne] of [
  ['Antwort auf ein Duell', '/respond', async page => { await nimmAn(page, 'Ben'); await antworte(page, 1); await bisEnde(page); }],
  ['Abschicken einer Herausforderung', '/api/challenges', async page => { await fordereHeraus(page, 'Mia'); await antworte(page, 1); await bisEnde(page); }],
]) {
  for (const [art, spaet] of [['Erfolg', undefined], ['Fehler', antwort(500, { error: 'x' })]]) {
    test(`HB19: ${was}: Antwort (${art}) erst nach dem Abmelden: keine Meldung, das neue Kind behält seine Duelle`, async ({ page }) => {
      const w = await gruppe();
      await w.fordere('Ben', 'Tom');
      await w.fordere('Mia', 'Ben');
      await oeffne(page, w, 'Tom');
      const los = halte(w, p => p.endsWith(pfad), spaet);
      await beginne(page);
      await expect.poll(() => w.anfragen.filter(a => a.startsWith('POST') && a.endsWith(pfad)).length).toBe(1);
      await WECHSEL['anderes Kind'](page, w);
      await expect(startText(page)).toHaveText('Mia fordert dich heraus!');
      await zaehleEinblendungen(page);
      los();
      await laufe(page, 5000);
      expect(await aktiv(page)).toBe('screen-home');
      expect(await einblendungen(page)).toEqual([]);
      await expect(startText(page)).toHaveText('Mia fordert dich heraus!');
    });
  }
}

test('HB19: Eine wartende Meldung verfällt beim Abmelden', async ({ page }) => {
  const { w, los } = await spieleBeendetes(page);
  await page.evaluate(() => { showScreen('home'); currentGame = 'jnr'; });
  los();
  await laufeBis(page, () => page.evaluate(() => _nachRunde.some(e => e.text)));
  await WECHSEL['anderes Kind'](page, w);
  await page.evaluate(() => { currentGame = null; });
  await laufe(page, 3000);
  await expect(einblendung(page)).toBeEmpty();
});

test('HB19: Sicherung mit gleichem Namen: die Anmeldung bleibt, die Antwort gilt', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Mia', 'Tom');
  await w.fordere('Ben', 'Tom');
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-join');
  const los = halte(w, p => p.endsWith('/ablehnen'));
  await knopf(karten(page).first(), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect.poll(() => w.zahl('/ablehnen')).toBe(1);
  await hole(page, 'Tom');
  await expect(startText(page)).toHaveText('2 Herausforderungen an dich');
  los();
  await expect(startZahl(page)).toHaveText('1');
});

test('Eine ältere Antwort auf „Stand“ überschreibt keine neuere', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await expect(karten(page)).toHaveCount(1);
  const alt = (await w.ruf('Mia', 'GET', STAND)).body;
  let los, erste = true;
  const wartet = new Promise(r => { los = r; });
  w.stoerung = async pfad => { if (pfad === STAND && erste) { erste = false; await wartet; return antwort(200, alt); } };
  await page.evaluate(() => { mpCheckPendingChallenges(); });
  await expect.poll(() => erste).toBe(false);
  await knopf(karten(page), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toHaveCount(0);
  los();
  await EMPFANGEN(page);
  await expect(startZahl(page)).toBeHidden();
  expect(w.status(id)).toBe('declined');
});
