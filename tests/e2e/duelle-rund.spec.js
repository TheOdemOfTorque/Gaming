// Duelle rund machen (Spec „Duelle rund machen Design“, Testfälle HB1 bis HB34).
// Hinter der Seite läuft der echte Server-Code (cloudflare/worker.js) mit einer Datenbank im Speicher.
// Reine Texte und Regeln prüft tests/unit/duelle-anzeige.test.js, den Server tests/unit/mp-duelle-rund.test.js.
const { test, expect } = require('./fixtures');
const S = require('../../1x1-trainer/sicherung-logic.js');
const { neueUmgebung } = require('../unit/helfer/worker-d1');
const { frischerStart } = require('./helfer/start');
const { laeuft, trainingStarten } = require('./helfer/runde-starten');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { pruefeKontrast } = require('./helfer/bild-kontrast');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const STAND = '/api/challenges/stand', GESEHEN = '/api/challenges/gesehen';
const NICHT = 'Das hat nicht geklappt. Versuch es später nochmal.';
const TAG = 86400, MIN = 60000;
const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const antwort = (status, body) => ({ status, headers: KOPF, contentType: 'application/json', body: JSON.stringify(body) });

// Der Service Worker würde Anfragen an page.route vorbei schicken.
test.use({ serviceWorkers: 'block' });

// ── Server ──
async function gruppe() {
  const { db, env, worker } = neueUmgebung();
  db.prepare("INSERT INTO groups VALUES ('g1','TEST-0001','Test','x',0)").run();
  const token = {};
  const ruf = async (wer, methode, pfad, body) => {
    const headers = { 'Content-Type': 'application/json', ...(wer ? { 'X-Player-Token': token[wer] } : {}) };
    const res = await worker.fetch(new Request(API + pfad, { method: methode, headers, body: body && JSON.stringify(body) }), env);
    return { status: res.status, body: await res.json() };
  };
  for (const nickname of ['Tom', 'Mia', 'Ben']) {
    token[nickname] = (await ruf(null, 'POST', '/api/players/join', { groupCode: 'TEST-0001', nickname, pinHash: 'x' })).body.token;
  }
  const w = {
    db, env, worker, token, ruf, anfragen: [], stoerung: null, unterwegs: 0,
    fordere: async (von, an, richtig = 12, punkte = 180) => (await ruf(von, 'POST', '/api/challenges',
      { challengedNickname: an, seed: 1, seedDate: '2026-12-27', score: punkte, correctCount: richtig, reihenConfig: { alleReihen: true, rechenart: 'mult' } })).body.id,
    spiele: (wer, id, richtig = 9, punkte = 130) => ruf(wer, 'POST', `/api/challenges/${id}/respond`, { score: punkte, correctCount: richtig }),
    lehneAb: (wer, id) => ruf(wer, 'POST', `/api/challenges/${id}/ablehnen`),
    status: id => db.prepare('SELECT status FROM direct_challenges WHERE id = ?').get(id).status,
    vor: (id, sek, feld = 'responded_at') => db.prepare(`UPDATE direct_challenges SET ${feld} = ? WHERE id = ?`).run(Math.floor(Date.now() / 1000) - sek, id),
    zahl: teil => w.anfragen.filter(a => a.includes(teil)).length,
  };
  // Ergebnis eines Duells von Tom gegen Mia
  w.ergebnis = async (richtig = 9, punkte = 130) => { const id = await w.fordere('Tom', 'Mia'); await w.spiele('Mia', id, richtig, punkte); return id; };
  return w;
}

// ── Seite ──
// w.stoerung(pfad, methode) gibt eine Antwort, 'netz' (kein Netz), ein Promise darauf oder undefined (echter Server) zurück.
const server = new WeakMap(); // Seite → ihr Server
async function verbinde(page, w) {
  server.set(page, w);
  await page.route(`${API}/**`, async route => {
    w.unterwegs++;
    try { await beantworte(w, route); } finally { w.unterwegs--; }
  });
}
async function beantworte(w, route) {
  const r = route.request();
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: KOPF });
  const pfad = new URL(r.url()).pathname;
  w.anfragen.push(`${r.method()} ${pfad}`);
  w.unterwegs--; // was der Test absichtlich hält, zählt nicht
  let s;
  try { s = w.stoerung && await w.stoerung(pfad, r.method()); } finally { w.unterwegs++; }
  if (s === 'netz') return route.abort().catch(() => {});
  if (s) return route.fulfill(s).catch(() => {});
  const res = await w.worker.fetch(new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() ?? undefined }), w.env);
  await route.fulfill({ status: res.status, headers: { ...Object.fromEntries(res.headers), ...KOPF }, body: await res.text() }).catch(() => {});
}
const mp = (w, wer) => ({ enabled: true, groupCode: 'TEST-0001', nickname: wer, token: w.token[wer], pinHash: 'x', pendingUploads: [] });

// Startseite des angemeldeten Kindes, der erste Stand ist geladen.
async function oeffne(page, w, wer) {
  await verbinde(page, w);
  await page.clock.install({ time: new Date() });
  await frischerStart(page, { name: wer });
  await page.evaluate(m => {
    state.settings.inputMode = 'tap'; state.changelogSeenVersion = '999.0';
    Object.assign(state.mp, m); saveState();
  }, mp(w, wer));
  await neuLaden(page);
}
async function neuLaden(page) {
  const da = page.waitForResponse(r => r.url().includes('/api/challenges/') && r.request().method() === 'GET').catch(() => null);
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  await da;
}
const zeige = (page, name) => page.evaluate(n => showScreen(n), name);
const text = (page, id) => page.locator('#' + id);
const eingehend = page => text(page, 'mp-challenge-badge');
const ausgehend = page => text(page, 'mp-outgoing-badge');
// toHaveText allein liest auch ein ausgeblendetes Schildchen mit altem Text.
const zeigt = async (schild, inhalt) => { await expect(schild).toBeVisible(); await expect(schild).toHaveText(inhalt); };
// Die letzte Nachfrage ist beantwortet und verarbeitet, die nächste Minute hat begonnen.
const standDa = page => expect.poll(() => page.evaluate(() => _standGilt === _standNr)).toBe(true);
const einblendung = page => text(page, 'sicherung-meldung');
const zeile = page => text(page, 'duell-meldung');
const dialog = page => text(page, 'sicherung-dialog');
const karten = page => page.locator('#challenge-inbox-list .card');
const knopf = (ort, name) => ort.getByRole('button', { name, exact: true });
const aktiv = page => page.evaluate(() => document.querySelector('.screen.active').id);
// Angehaltene Uhr in kleinen Schritten laufen lassen, damit Antworten des Servers dazwischen ankommen.
async function laufe(page, ms, schritt = 250) {
  for (let t = 0; t < ms; t += schritt) {
    await page.clock.runFor(Math.min(schritt, ms - t));
    await page.evaluate(() => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }));
  }
}
// Lange Zeit in Sprüngen von 5 s: ohne die vielen Bilder dazwischen, jeder fällige Zeitgeber läuft einmal.
async function springe(page, ms) {
  for (let t = 0; t < ms; t += 5000) {
    await page.clock.fastForward(Math.min(5000, ms - t));
    await page.evaluate(() => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }));
  }
}
// Lässt die Uhr laufen, bis die Prüfung stimmt. Antworten des Servers brauchen echte Zeit: Auf langsamen
// Rechnern wartet die angehaltene Uhr auf sie.
async function laufeBis(page, pruefe, maxMs = 6000) {
  for (let t = 0; t <= maxMs; t += 250) {
    if (await pruefe()) return;
    await expect.poll(() => server.get(page)?.unterwegs ?? 0, { timeout: 15000 }).toBe(0);
    await laufe(page, 250);
  }
  throw new Error('laufeBis: Bedingung nicht erfüllt: ' + pruefe);
}

// Laufende Runde beenden: eine Aufgabe richtig (oder keine), dann läuft die Zeit ab. Endet auf dem Ergebnisbildschirm.
async function rundeBeenden(page, richtig = true) {
  await laeuft(page);
  await uhrAnhalten(page);
  if (richtig) await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
  await page.evaluate(() => { game.timeLeft = 1; });
  await page.clock.runFor(1000);
  await expect(page.locator('#screen-results')).toBeVisible();
}
async function fordereHeraus(page, wen, richtig = true) {
  await zeige(page, 'mp-challenge-send');
  await page.locator('#challenge-player-list button', { hasText: wen }).click();
  await page.clock.runFor(200);
  await rundeBeenden(page, richtig);
}
async function nimmAn(page, richtig = true) {
  await zeige(page, 'mp-challenge-inbox');
  await karten(page).first().getByRole('button', { name: /Annehmen/ }).click();
  await page.clock.runFor(200);
  await rundeBeenden(page, richtig);
}
async function blitz(page) {
  await page.evaluate(() => startBlitz());
  await rundeBeenden(page);
}
// Hält Antworten zurück, deren Pfad passt, bis los() gerufen wird.
function halte(w, passt, ergebnis) {
  let los;
  const wartet = new Promise(r => { los = r; });
  w.stoerung = async pfad => { if (passt(pfad)) { await wartet; return ergebnis; } };
  return () => los();
}
const lernstand = page => page.evaluate(() => { const { mp, ...rest } = state; return JSON.stringify([rest.xp, rest.stars, rest.questionStats, rest.totalGames, rest.totalCorrect]); });

// ── Ablehnen ──
test('HB1: Ablehnen nimmt genau dieses Duell weg, auch nach dem Neuladen', async ({ page }) => {
  const w = await gruppe();
  const a = await w.fordere('Tom', 'Mia'), b = await w.fordere('Ben', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeigt(eingehend(page), '⚔️ 2 an dich');
  const vorher = await lernstand(page);
  await zeige(page, 'mp-challenge-inbox');
  await expect(karten(page)).toHaveCount(2);
  await knopf(karten(page).filter({ hasText: 'Tom' }), 'Ablehnen').click();
  await expect(dialog(page)).toBeVisible();
  await expect(text(page, 'sicherung-titel')).toHaveText('Herausforderung von Tom ablehnen?');
  await expect(text(page, 'sicherung-zeilen')).toHaveText('Tom erfährt, dass du gerade nicht spielen möchtest.');
  await expect(dialog(page).getByRole('button')).toHaveText(['Zurück', 'Ablehnen']);
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toHaveCount(1);
  await expect(karten(page)).toContainText('Ben');
  expect([w.status(a), w.status(b)]).toEqual(['declined', 'pending']);
  await zeige(page, 'mp-join');
  await expect(text(page, 'mp-inbox-btn')).toHaveText('📬 Herausforderungen an dich (1)');
  await zeige(page, 'home');
  await zeigt(eingehend(page), '⚔️ 1 an dich');
  expect(await lernstand(page)).toBe(vorher);
  await neuLaden(page);
  await zeigt(eingehend(page), '⚔️ 1 an dich');
  expect(await lernstand(page)).toBe(vorher);
});

test('HB2: „Zurück“ und Tippen neben den Dialog ändern nichts', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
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
    await zeige(page, 'mp-challenge-inbox');
    w.stoerung = pfad => (pfad.endsWith('/ablehnen') ? stoerung : undefined);
    await knopf(karten(page), 'Ablehnen').click();
    await knopf(dialog(page), 'Ablehnen').click();
    await expect(einblendung(page)).toHaveText(NICHT);
    await expect(karten(page)).toHaveCount(1);
    w.stoerung = null;
    await knopf(karten(page), 'Ablehnen').click();
    await knopf(dialog(page), 'Ablehnen').click();
    await expect(karten(page)).toHaveCount(0);
    expect(w.status(id)).toBe('declined');
  });
}

test('HB3: Nach dem gelungenen Ablehnen kommt keine alte Fehlermeldung mehr', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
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
  await expect(karten(page)).toHaveCount(0);
  await zaehleEinblendungen(page);
  await laufe(page, 15000, 1000);
  expect(await einblendungen(page)).toEqual([]);
  await expect(einblendung(page)).toBeEmpty();
});

test('HB3: auf einem anderen Gerät schon beendet: Liste neu, keine Meldung', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
  await expect(karten(page)).toHaveCount(1);
  await w.spiele('Mia', id);
  await w.fordere('Ben', 'Mia');
  await knopf(karten(page), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toContainText('Ben');
  await expect(karten(page)).toHaveCount(1);
  await expect(einblendung(page)).toBeEmpty();
  expect(w.status(id)).toBe('completed');
});

test('Kommt im Hintergrund ein neuer Stand, gelten die Knöpfe weiter für die gezeigte Karte', async ({ page }) => {
  const w = await gruppe();
  const tom = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
  await expect(karten(page)).toHaveCount(1);
  // Auf einem anderen Gerät ist Toms Duell weg, dafür kam eines von Ben.
  await w.lehneAb('Mia', tom);
  const ben = await w.fordere('Ben', 'Mia');
  await verdecke(page, true); await verdecke(page, false);
  await expect.poll(() => page.evaluate(() => _pendingChallenges.map(c => c.challenger_nickname))).toEqual(['Ben']);
  await knopf(karten(page).filter({ hasText: 'Tom' }), 'Ablehnen').click();
  await expect(text(page, 'sicherung-titel')).toHaveText('Herausforderung von Tom ablehnen?');
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(karten(page)).toContainText('Ben');
  expect(w.status(ben)).toBe('pending');
});

test('Nach dem Abmelden zeigt die Gruppen-Seite nur noch die Anmeldung', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-join');
  await expect(text(page, 'mp-group-actions')).toBeVisible();
  await page.evaluate(() => mpLogout());
  await expect(text(page, 'mp-group-actions')).toBeHidden();
  await expect(text(page, 'mp-form-panel')).toBeVisible();
});

// ── Ergebnis melden ──
test('HB4: neue Ergebnisse auf Startseite und Gruppen-Seite, gesehen erst beim Öffnen der Liste', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Ben');
  await oeffne(page, w, 'Tom');
  await zeigt(ausgehend(page), '📤 1 von dir');
  await w.ergebnis();
  await neuLaden(page);
  await zeigt(ausgehend(page), '🏁 1 Ergebnis');
  await w.ergebnis(12, 170);
  await neuLaden(page);
  await zeigt(ausgehend(page), '🏁 2 Ergebnisse');
  await zeige(page, 'mp-join');
  await expect(text(page, 'mp-outgoing-btn')).toHaveText('📤 Herausforderungen von dir (2 neu)');
  expect(w.zahl(GESEHEN)).toBe(0);
  await text(page, 'mp-outgoing-btn').click();
  await expect(page.locator('.duell-neu')).toHaveCount(2);
  await expect.poll(() => w.zahl(GESEHEN)).toBe(1);
  await knopf(page.locator('#screen-mp-challenge-outgoing'), '← Gruppe').click();
  await expect(text(page, 'mp-outgoing-btn')).toHaveText('📤 Herausforderungen von dir');
  await neuLaden(page);
  await zeigt(ausgehend(page), '📤 1 von dir');
  await ausgehend(page).click();
  await expect(page.locator('#challenge-outgoing-list')).toContainText('Gewonnen gegen Mia!');
  await expect(page.locator('.duell-neu')).toHaveCount(0);
  expect(w.zahl(GESEHEN)).toBe(1);
});

test('HB4: Ergebnisse, die im Hintergrund geladen wurden, gelten erst bei der Rückkehr als gesehen', async ({ page }) => {
  const w = await gruppe();
  await w.ergebnis();
  await oeffne(page, w, 'Tom');
  const los = halte(w, p => p === STAND);
  await zeige(page, 'mp-challenge-outgoing');
  await verdecke(page, true);
  los();
  await expect(page.locator('.duell-neu')).toHaveCount(1);
  expect(w.zahl(GESEHEN)).toBe(0);
  await verdecke(page, false);
  await expect.poll(() => w.zahl(GESEHEN)).toBe(1);
});

for (const [schild, ziel] of [['an dich', 'screen-mp-challenge-inbox'], ['Ergebnis', 'screen-mp-challenge-outgoing']]) {
  test(`HB4: Antippen von „${schild}“ öffnet die Liste, die Karte daneben die Gruppen-Seite`, async ({ page }) => {
    const w = await gruppe();
    await w.ergebnis();
    await w.fordere('Mia', 'Tom');
    await oeffne(page, w, 'Tom');
    await zeigt(ausgehend(page), '🏁 1 Ergebnis');
    await (schild === 'an dich' ? eingehend(page) : ausgehend(page)).click();
    expect(await aktiv(page)).toBe(ziel);
    await zeige(page, 'home');
    await text(page, 'mp-home-desc').click();
    expect(await aktiv(page)).toBe('screen-mp-join');
  });
}

test('HB4: Verlässt das Kind die Liste vor dem Laden, gelten die Ergebnisse nicht als gesehen', async ({ page }) => {
  const w = await gruppe();
  await w.ergebnis();
  await oeffne(page, w, 'Tom');
  const los = halte(w, p => p === STAND);
  await zeige(page, 'mp-challenge-outgoing');
  await zeige(page, 'settings');
  los();
  await expect(page.locator('.duell-neu')).toHaveCount(1);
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
    if (was === 'Gesehen') await zeige(page, 'mp-challenge-outgoing');
    else {
      await zeige(page, 'mp-challenge-inbox');
      await knopf(karten(page), 'Ablehnen').click();
      await knopf(dialog(page), 'Ablehnen').click();
    }
    await expect.poll(() => w.zahl(pfad)).toBe(1);
    await w.fordere('Ben', 'Tom');
    haltStand = true;
    const n = w.zahl(STAND);
    await zeige(page, 'mp-challenge-inbox');
    await expect.poll(() => w.zahl(STAND)).toBe(n + 1);
    losMeldung();
    await EMPFANGEN(page);
    losStand();
    await expect(karten(page).filter({ hasText: 'Ben' })).toHaveCount(1);
    await expect(karten(page)).toHaveCount(was === 'Gesehen' ? 2 : 1);
    expect(await page.evaluate(() => neueErgebnisse().length)).toBe(was === 'Gesehen' ? 0 : 1);
  });
}

for (const [seite, liste, leer, frueher] of [
  ['mp-challenge-outgoing', 'challenge-outgoing-list', 'Du hast gerade niemanden herausgefordert.', 'Gewonnen gegen Mia!'],
  ['mp-challenge-inbox', 'challenge-inbox-list', 'Gerade keine offenen Herausforderungen an dich.', 'Ben fordert dich heraus!'],
]) {
  for (const art of ['kein Netz', '500', 'keine Antwort']) {
    test(`HB22: „${seite}“ ohne geladenen Stand (${art})`, async ({ page }) => {
      const w = await gruppe();
      const fehler = async p => {
        if (p !== STAND) return undefined;
        if (art === 'keine Antwort') await new Promise(() => {});
        return art === '500' ? antwort(500, { error: 'x' }) : 'netz';
      };
      const oeffneListe = async inhalt => {
        await zeige(page, seite);
        if (art === 'keine Antwort' && w.stoerung) {
          await laufe(page, 19000, 1000);
          await expect(text(page, liste)).toHaveText('Lade…');
          await laufe(page, 2000);
        }
        await expect(text(page, liste)).toContainText(inhalt);
      };
      w.stoerung = p => (p === STAND ? antwort(500, { error: 'x' }) : undefined);
      await oeffne(page, w, 'Tom');
      await uhrAnhalten(page);
      w.stoerung = fehler;
      await oeffneListe(NICHT);
      w.stoerung = null;
      await oeffneListe(leer);
      await w.ergebnis(); await w.fordere('Ben', 'Tom');
      await oeffneListe(frueher);
      w.stoerung = fehler;
      await oeffneListe(frueher); // der frühere Stand bleibt zu sehen
    });
  }
}

test('HB5: Melden scheitert: keine Meldung, nach dem Neuladen wieder neu', async ({ page }) => {
  const w = await gruppe();
  await w.ergebnis();
  await oeffne(page, w, 'Tom');
  w.stoerung = pfad => (pfad === GESEHEN ? antwort(500, { error: 'x' }) : undefined);
  await zeige(page, 'mp-challenge-outgoing');
  await expect.poll(() => w.zahl(GESEHEN)).toBe(1);
  await expect(einblendung(page)).toBeEmpty();
  w.stoerung = null;
  await neuLaden(page);
  await zeigt(ausgehend(page), '🏁 1 Ergebnis');
});

test('HB6: „Herausforderungen von dir“ mit beiden Abschnitten, allen Ausgängen und Einzelfällen', async ({ page }) => {
  const w = await gruppe();
  const liste = page.locator('#challenge-outgoing-list');
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-challenge-outgoing');
  await expect(liste).toHaveText('Du hast gerade niemanden herausgefordert.');

  const offen = await w.fordere('Tom', 'Ben', 9, 130);
  w.vor(offen, 7200 + 60, 'created_at');
  await zeige(page, 'mp-challenge-outgoing');
  await expect(liste.getByRole('heading')).toHaveText(['Wartet auf Antwort']);
  await expect(liste).toContainText('Du hast Ben herausgefordert');
  await expect(liste).toContainText('vor 2 Stunden · 130 Punkte, 9 richtig');

  const faelle = [
    [9, 130, '🏆 Gewonnen gegen Mia!', 'Du 12 richtig · Mia 9 richtig · gestern'],
    [12, 180, '🤝 Unentschieden mit Mia!', 'Du 12 richtig · Mia 12 richtig · gestern'],
    [14, 200, '💪 Mia war diesmal besser.', 'Du 12 richtig · Mia 14 richtig · gestern'],
    [12, 170, '🏆 Gewonnen gegen Mia!', 'Du 12 richtig, 180 Punkte · Mia 12 richtig, 170 Punkte · gestern'],
  ];
  for (const [i, [richtig, punkte]] of faelle.entries()) w.vor(await w.ergebnis(richtig, punkte), TAG + 60 + i);
  const nein = await w.fordere('Tom', 'Mia');
  await w.lehneAb('Mia', nein);
  w.vor(nein, 7200 + 60);
  await zeige(page, 'mp-challenge-outgoing');
  await expect(liste.getByRole('heading')).toHaveText(['Ergebnisse', 'Wartet auf Antwort']);
  await expect(liste.locator('.duell-titel')).toHaveText(['Mia möchte gerade nicht spielen. neu', ...faelle.map(f => f[2] + ' neu'), 'Du hast Ben herausgefordert']);
  await expect(liste.locator('.duell-zeile')).toHaveText(['vor 2 Stunden', ...faelle.map(f => f[3]), 'vor 2 Stunden · 130 Punkte, 9 richtig']);

  await w.lehneAb('Ben', offen);
  await zeige(page, 'mp-challenge-outgoing');
  await expect(liste.getByRole('heading')).toHaveText(['Ergebnisse']);
});

// ── Stand zeigen ──
test('HB7: vier Knöpfe auf der Gruppen-Seite bei 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const w = await gruppe();
  await w.ergebnis();
  await w.fordere('Mia', 'Tom');
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-join');
  const knoepfe = page.locator('#mp-group-actions button');
  await expect(knoepfe).toHaveText(['⚡ Rangliste anzeigen', '⚔️ Jemanden herausfordern', '📬 Herausforderungen an dich (1)', '📤 Herausforderungen von dir (1 neu)']);
  for (const k of await knoepfe.all()) {
    const b = await k.boundingBox();
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(await k.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
  await expect(eintrag('Mia').locator('.duell-hinweis')).toHaveText('📤 Warte, bis Mia gespielt hat');
  await expect(eintrag('Ben').locator('.duell-hinweis')).toHaveText('📬 wartet auf dich');
  await expect(eintrag('Eva').locator('.duell-hinweis')).toHaveText('📤 hat noch nicht gespielt');
  await expect(eintrag('Udo').locator('.duell-hinweis')).toHaveCount(0);
  const vorher = w.anfragen.length;
  await expect(eintrag('Mia')).toBeDisabled();
  await eintrag('Mia').click({ force: true });
  await page.clock.runFor(300);
  expect(await aktiv(page)).toBe('screen-mp-challenge-send');
  expect(w.anfragen.length).toBe(vorher);
  await expect(eintrag('Eva')).toBeEnabled();

  w.stoerung = pfad => (pfad === STAND ? 'netz' : undefined);
  await zeige(page, 'mp-challenge-send');
  await expect(eintrag('Mia')).toBeEnabled();
  await expect(page.locator('.duell-hinweis')).toHaveCount(0);
});

// ── Nachfragen ──
function verdecke(page, ja) {
  return page.evaluate(v => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, ja);
}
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
    await expect(seite === 'home' ? eingehend(page) : text(page, 'mp-inbox-btn')).toContainText(seite === 'home' ? '1 an dich' : '(1)');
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
const ANLAESSE = [
  ['verschickt', '✓ Mia wurde herausgefordert!'],
  ['keine Aufgabe richtig', 'Nicht abgeschickt: Du brauchst mindestens eine richtige Aufgabe.', { richtig: false }],
  ['Grenze (409)', 'Nicht abgeschickt: Warte, bis Mia gespielt hat.', { voll: true }],
  ['Abschicken fehlgeschlagen', 'Die Herausforderung ist nicht angekommen. Versuch es später nochmal.', { stoerung: (p, m) => (p === '/api/challenges' && m === 'POST' ? 'netz' : undefined) }],
];
for (const [name, meldung, { richtig = true, voll, stoerung } = {}] of ANLAESSE) {
  test(`HB12: ${name}: Meldung steht über der Rangliste und ist in der nächsten Runde weg`, async ({ page }) => {
    const w = await gruppe();
    await oeffne(page, w, 'Tom');
    await zeige(page, 'mp-challenge-send');
    await expect(page.locator('#challenge-player-list button')).toHaveCount(2);
    if (voll) for (let i = 0; i < 3; i++) await w.fordere('Tom', 'Mia');
    if (stoerung) w.stoerung = stoerung;
    await page.locator('#challenge-player-list button', { hasText: 'Mia' }).click();
    await page.clock.runFor(200);
    const xp = await page.evaluate(() => state.xp);
    await rundeBeenden(page, richtig);
    await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
    await expect(zeile(page)).toHaveText(meldung);
    await laufe(page, 3500);
    await expect(zeile(page)).toBeVisible();
    await expect(zeile(page)).toHaveText(meldung);
    await expect(einblendung(page)).toBeEmpty();
    // ein anderer Reiter lädt die Rangliste neu, die Meldung bleibt
    await page.locator('.rangliste-reiter-btn[data-bereich="plus"]').click();
    await expect(zeile(page)).toHaveText(meldung);
    if (voll) { // HB13: Die Runde zählt trotzdem.
      expect(await page.evaluate(() => state.xp)).toBeGreaterThan(xp);
      expect(w.db.prepare('SELECT correct_count AS n FROM blitz_runden').all().map(z => z.n)).toEqual([1]);
      expect(w.db.prepare('SELECT COUNT(*) AS n FROM direct_challenges').get().n).toBe(3);
    }
    w.stoerung = null;
    await blitz(page);
    await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
    await laufe(page, 500);
    await expect(zeile(page)).toBeHidden();
  });
}

for (const [name, stoerung] of [['kein Netz', 'netz'], ['Serverfehler', antwort(500, { error: 'x' })]]) {
  test(`HB12: Antwort auf ein Duell fehlgeschlagen (${name}): Duell bleibt in der Liste`, async ({ page }) => {
    const w = await gruppe();
    const id = await w.fordere('Tom', 'Mia');
    await oeffne(page, w, 'Mia');
    w.stoerung = pfad => (pfad.endsWith('/respond') || pfad === STAND ? stoerung : undefined);
    await nimmAn(page);
    await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
    await laufe(page, 3500);
    await expect(zeile(page)).toHaveText('Dein Ergebnis ist nicht angekommen. Die Herausforderung ist noch offen.');
    await zeige(page, 'home');
    await zeigt(eingehend(page), '⚔️ 1 an dich');
    expect(w.status(id)).toBe('pending');
  });
}

test('HB12: Duell ist inzwischen beendet: Meldung, das Duell verlässt die Liste', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  w.stoerung = async pfad => { if (pfad.endsWith('/respond')) await w.lehneAb('Mia', id); };
  await nimmAn(page);
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
  await laufe(page, 3500);
  await expect(zeile(page)).toHaveText('Diese Herausforderung ist schon beendet.');
  w.stoerung = pfad => (pfad === STAND ? 'netz' : undefined); // die App selbst nimmt es heraus
  await zeige(page, 'home');
  await expect(eingehend(page)).toBeHidden();
});

// ── Knöpfe nach einem Duell (H34 bis H38, HB23 bis HB34; Marco, 28.12.2026) ──
// „Nochmal“ startete nach einem Duell einen normalen Blitz mit anderen Aufgaben, und die Wochen-Rangliste
// danach sah aus wie ein neues Ergebnis des Duells.
const nochmal = page => page.locator('.screen.active').getByRole('button', { name: /nochmal/i });
const herausfordern = page => text(page, 'mp-rangliste-herausfordern');
const zurRangliste = page => laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
const spalten = page => page.locator('#screen-mp-leaderboard thead th').filter({ visible: true });
const zellen = page => page.locator('#mp-leaderboard-body td').filter({ visible: true });
const reiter = (page, bereich) => page.locator(`.rangliste-reiter-btn[data-bereich="${bereich}"]`);
const SATZ = 'Hier zählt deine beste Blitz-Runde der Woche.';
const duellZeile = (w, id) => ({ ...w.db.prepare('SELECT status, challenged_score, challenged_correct FROM direct_challenges WHERE id = ?').get(id) });
const farbe = ort => ort.evaluate(el => getComputedStyle(el).backgroundColor);
// Auf dem Ergebnisbildschirm: kein „Nochmal“.
async function ergebnisOhneNochmal(page) {
  expect(await aktiv(page)).toBe('screen-results');
  await expect(nochmal(page)).toHaveCount(0);
}
// Auf Duell-Ergebnis oder Rangliste nach einem Duell: Herausfordern ist der Hauptknopf.
async function seiteOhneNochmal(page) {
  await expect(nochmal(page)).toHaveCount(0);
  await expect(herausfordern(page)).toBeVisible();
  await expect(herausfordern(page)).toHaveClass(/btn-primary/);
}
async function normaleRangliste(page, bereich = 'einmaleins') {
  await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚡ Rangliste dieser Woche');
  await expect(text(page, 'mp-rangliste-bereiche')).toBeVisible();
  await expect(page.locator('#screen-mp-leaderboard')).toContainText(SATZ);
  await expect(page.getByText(SATZ)).toBeVisible();
  await expect(spalten(page)).toHaveText(['#', 'Name', 'Aufgaben', 'Punkte']);
  await expect(nochmal(page)).toHaveText('Nochmal ⚡');
  await expect(herausfordern(page)).toBeVisible({ visible: bereich === 'einmaleins' });
  await expect(herausfordern(page)).not.toHaveClass(/btn-primary/);
}
async function duellErgebnis(page) {
  await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚔️ Ergebnis der Herausforderung');
  await expect(text(page, 'mp-rangliste-bereiche')).toBeHidden();
  await expect(page.getByText(SATZ)).toBeHidden();
  await expect(spalten(page)).toHaveText(['Name', 'Aufgaben', 'Punkte']);
  await expect(zellen(page)).toHaveCount(6);
  expect(await text(page, 'mp-leaderboard-body').textContent()).not.toMatch(/🥇|🥈|🥉|🤝/u);
  await expect(text(page, 'mp-leaderboard-offline')).toBeEmpty();
  await seiteOhneNochmal(page);
}

// Mia hat 1 richtige mit PUNKTE Punkten, Toms Werte bestimmen den Ausgang.
for (const [name, tom, ausgang] of [
  ['gewonnen', () => [0, 0], '🏆 Gewonnen gegen Tom!'],
  ['verloren', () => [5, 90], '💪 Tom war diesmal besser.'],
  ['unentschieden', p => [1, p], '🤝 Unentschieden mit Tom!'],
  ['gleich viele richtige, weniger Punkte', p => [1, p + 5], '💪 Tom war diesmal besser.'],
]) {
  test(`HB23, HB31: Herausgefordert, ${name}: kein „Nochmal“, Ausgang mit Namen, keine Plätze`, async ({ page }) => {
    const w = await gruppe();
    const id = await w.fordere('Tom', 'Mia', 1, 1);
    await oeffne(page, w, 'Mia');
    // Toms Punkte erst setzen, wenn Mias feststehen
    w.stoerung = async pfad => {
      if (!pfad.endsWith('/respond')) return;
      const [richtig, punkte] = tom(await page.evaluate(() => game.score));
      w.db.prepare('UPDATE direct_challenges SET challenger_correct = ?, challenger_score = ? WHERE id = ?').run(richtig, punkte, id);
    };
    await nimmAn(page);
    await ergebnisOhneNochmal(page);
    await zurRangliste(page);
    await expect(text(page, 'mp-own-rank')).toHaveText(ausgang);
    await duellErgebnis(page);
    const punkte = await page.evaluate(() => game.score);
    const [tr, tp] = tom(punkte);
    await expect(zellen(page)).toHaveText(['Mia', '1', String(punkte), 'Tom', String(tr), String(tp)]);
    await page.locator('#screen-mp-leaderboard').getByRole('button', { name: '← Gruppe' }).click();
    expect(await aktiv(page)).toBe('screen-mp-join');
  });
}

for (const [name, , { richtig = true, voll, stoerung } = {}] of ANLAESSE) {
  test(`HB24, HB25: Selbst herausgefordert, ${name}: kein „Nochmal“, in keinem Reiter`, async ({ page }) => {
    const w = await gruppe();
    await oeffne(page, w, 'Tom');
    await zeige(page, 'mp-challenge-send');
    await expect(page.locator('#challenge-player-list button')).toHaveCount(2);
    if (voll) for (let i = 0; i < 3; i++) await w.fordere('Tom', 'Mia');
    if (stoerung) w.stoerung = stoerung;
    await page.locator('#challenge-player-list button', { hasText: 'Mia' }).click();
    await page.clock.runFor(200);
    await rundeBeenden(page, richtig);
    await ergebnisOhneNochmal(page);
    await zurRangliste(page);
    await seiteOhneNochmal(page);
    await expect(spalten(page)).toHaveText(['#', 'Name', 'Aufgaben', 'Punkte']);
    for (const bereich of ['plus', 'einmaleins']) {
      await reiter(page, bereich).click();
      await expect(reiter(page, bereich)).toHaveAttribute('aria-pressed', 'true');
      await seiteOhneNochmal(page);
    }
  });
}

for (const [name, stoerung] of [['kein Netz', () => 'netz'], ['500', () => antwort(500, { error: 'x' })],
  ['schon beendet', async (w, id) => { await w.lehneAb('Mia', id); }]]) {
  test(`HB25: Antwort auf ein Duell scheitert (${name}): kein „Nochmal“`, async ({ page }) => {
    const w = await gruppe();
    const id = await w.fordere('Tom', 'Mia');
    await oeffne(page, w, 'Mia');
    w.stoerung = pfad => (pfad.endsWith('/respond') ? stoerung(w, id) : undefined);
    await nimmAn(page);
    await ergebnisOhneNochmal(page);
    await zurRangliste(page);
    await expect(zeile(page)).toBeVisible();
    await seiteOhneNochmal(page);
  });
}

test('HB25: Duell-Runde ganz ohne Netz: kein „Nochmal“', async ({ page, context }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
  await expect(karten(page)).toHaveCount(1);
  await context.setOffline(true);
  w.stoerung = () => 'netz'; // page.route antwortet sonst auch ohne Netz
  await karten(page).first().getByRole('button', { name: /Annehmen/ }).click();
  await page.clock.runFor(200);
  await rundeBeenden(page);
  await ergebnisOhneNochmal(page);
  await zurRangliste(page);
  await expect(zeile(page)).toHaveText('Dein Ergebnis ist nicht angekommen. Die Herausforderung ist noch offen.');
  await expect(text(page, 'mp-leaderboard-body')).toContainText('Offline: keine Rangliste');
  await seiteOhneNochmal(page);
});

test('HB23: Nichts beantwortet: der Ergebnisbildschirm lädt nicht zu „nochmal“ ein, nach einem normalen Blitz schon', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await nimmAn(page, false);
  await expect(page.locator('#screen-results')).toContainText('Die Zeit ist um!');
  await expect(page.locator('#screen-results')).toContainText('Rekord: 0');
  await expect(page.locator('#screen-results').getByText(/nochmal/i).filter({ visible: true })).toHaveCount(0);
  await zurRangliste(page);
  await page.clock.resume();
  await page.evaluate(() => startBlitz());
  await rundeBeenden(page, false);
  await expect(page.locator('#screen-results')).toContainText("Probier's gleich nochmal!");
});

test('HB23: „← Zurück“ auf dem Ergebnisbildschirm führt zur Gruppe, „Menü“ auf dem Duell-Ergebnis zur Startseite', async ({ page }) => {
  const w = await gruppe();
  for (let i = 0; i < 2; i++) await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  const los = halte(w, p => p.endsWith('/respond'));
  await nimmAn(page);
  await page.locator('#screen-results').getByRole('button', { name: '← Zurück' }).click();
  expect(await aktiv(page)).toBe('screen-mp-join');
  los();
  await expect.poll(() => w.db.prepare("SELECT COUNT(*) AS n FROM direct_challenges WHERE status = 'completed'").get().n).toBe(1);
  await laufe(page, 1000);
  expect(await aktiv(page)).toBe('screen-mp-join');
  w.stoerung = null;
  await page.clock.resume();
  await zeige(page, 'mp-challenge-inbox');
  await expect(karten(page)).toHaveCount(1);
  await nimmAn(page);
  await zurRangliste(page);
  await page.locator('#screen-mp-leaderboard').getByRole('button', { name: /Menü/ }).click();
  expect(await aktiv(page)).toBe('screen-home');
});

const RUNDEN = [
  ['Blitz', () => startGame('blitz'), 'Nochmal spielen', ['blitz', undefined]],
  ['Plus-Blitz', () => startGame('blitz', null, 'plus'), 'Nochmal spielen', ['blitz', 'plus']],
  ['Training', () => startGame('training', [7]), /nochmal/, ['training', undefined]],
  ['Marathon', () => startGame('turnier'), 'Nochmal spielen', ['turnier', undefined]],
];
for (const seite of ['angenommen', 'verschickt']) {
  test(`HB26: Nach einem Duell (${seite}) hat jede andere Runde wieder „Nochmal“`, async ({ page }) => {
    const w = await gruppe();
    if (seite === 'angenommen') await w.fordere('Tom', 'Mia');
    await oeffne(page, w, seite === 'angenommen' ? 'Mia' : 'Tom');
    if (seite === 'angenommen') await nimmAn(page); else await fordereHeraus(page, 'Mia');
    await zurRangliste(page);
    await jedeRundeMitNochmal(page);
  });
}
async function jedeRundeMitNochmal(page, runden = RUNDEN) {
  for (const [name, starte, beschriftung, [modus, bereich]] of runden) {
    await page.evaluate(starte);
    await page.clock.runFor(200);
    await laeuft(page);
    await page.evaluate(() => { endGame(); });
    await page.clock.runFor(1000);
    await expect(page.locator('#screen-results'), name).toBeVisible();
    await expect(nochmal(page), name).toHaveText(beschriftung);
    await nochmal(page).click();
    await page.clock.runFor(200);
    await laeuft(page);
    expect(await page.evaluate(() => [game.mode, istPM() ? game.bereich : undefined]), name).toEqual([modus, bereich]);
    await page.evaluate(() => { quitGame(); });
  }
}

test('HB27: Nach dem Duell über die Gruppen-Seite in die Rangliste: „Nochmal“ startet einen normalen Blitz', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await nimmAn(page);
  await zurRangliste(page);
  for (const neu of [false, true]) {
    if (neu) { await neuLaden(page); await zeige(page, 'mp-join'); }
    else await page.locator('#screen-mp-leaderboard').getByRole('button', { name: '← Gruppe' }).click();
    await page.getByRole('button', { name: /Rangliste anzeigen/ }).click();
    await normaleRangliste(page);
  }
  await nochmal(page).click();
  await page.clock.runFor(200);
  await laeuft(page);
  expect(await page.evaluate(() => [game.mode, game.ausGruppe])).toEqual(['blitz', false]);
});

for (const [name, abbruch] of [
  ['„Runde beenden“', page => page.evaluate(() => quitGame())],
  ['Neuladen', page => neuLaden(page)],
]) {
  // Jede Art als erste Runde danach: Eine frühere Runde würde Reste des Duells wegräumen.
  for (const runde of RUNDEN) test(`HB28: Duell abgebrochen (${name}), danach ${runde[0]}: „Nochmal“ ist da, das Duell noch offen`, async ({ page }) => {
    const w = await gruppe();
    const id = await w.fordere('Tom', 'Mia');
    await oeffne(page, w, 'Mia');
    await zeige(page, 'mp-challenge-inbox');
    await karten(page).first().getByRole('button', { name: /Annehmen/ }).click();
    await page.clock.runFor(200);
    await laeuft(page);
    await abbruch(page);
    await jedeRundeMitNochmal(page, [runde]);
    await blitz(page);
    await expect(nochmal(page)).toBeVisible();
    await zurRangliste(page);
    await normaleRangliste(page);
    expect(w.status(id)).toBe('pending');
    expect(w.zahl('/respond')).toBe(0);
  });
}

test('HB28: Duell abgebrochen (Dialog für die Antwortart geschlossen): der nächste Blitz hat „Nochmal“', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await page.evaluate(() => { state.settings.inputMode = 'both'; saveState(); });
  await zeige(page, 'mp-challenge-inbox');
  await karten(page).first().getByRole('button', { name: /Annehmen/ }).click();
  const wahl = page.locator('.modal-overlay.active');
  await expect(wahl).toBeVisible();
  await wahl.click({ position: { x: 3, y: 3 } });
  await expect(wahl).toBeHidden();
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  await blitz(page);
  await expect(nochmal(page)).toBeVisible();
  expect(w.status(id)).toBe('pending');
  expect(w.zahl('/respond')).toBe(0);
});

test('HB29: Verlorenes Duell, danach ein besserer normaler Blitz: das Duell bleibt verloren, für beide', async ({ page }) => {
  const w = await gruppe();
  for (let i = 0; i < 2; i++) await w.fordere('Tom', 'Mia', 1, 9000);
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
  await karten(page).nth(1).getByRole('button', { name: /Annehmen/ }).click();
  await page.clock.runFor(200);
  await rundeBeenden(page);
  await zurRangliste(page);
  const gespielt = w.db.prepare("SELECT id FROM direct_challenges WHERE status = 'completed'").all().map(z => z.id);
  expect(gespielt).toHaveLength(1);
  await expect(text(page, 'mp-own-rank')).toHaveText('💪 Tom war diesmal besser.');
  const vorher = duellZeile(w, gespielt[0]);
  await zeige(page, 'home');
  await page.clock.resume();
  await page.evaluate(() => startBlitz());
  await laeuft(page);
  await page.evaluate(() => { game.correct = 30; game.score = 500; });
  await rundeBeenden(page);
  await zurRangliste(page);
  await normaleRangliste(page);
  await expect(zellen(page).first()).toHaveText('🥇');
  expect(w.db.prepare('SELECT COUNT(*) AS n FROM blitz_runden').get().n).toBe(2);
  expect(duellZeile(w, gespielt[0])).toEqual(vorher);
  expect(w.zahl('/respond')).toBe(1);
  const stand = (await w.ruf('Tom', 'GET', STAND)).body.ergebnisse;
  expect(stand.map(e => [e.id, e.theirCorrect])).toEqual([[gespielt[0], 1]]);
});

test('HB30: „Jemanden herausfordern“ ist nach einem Duell der Hauptknopf, auch wenn vorher „Plus“ offen war', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await page.evaluate(() => mpShowLeaderboard(null, 'plus'));
  await normaleRangliste(page, 'plus');
  await page.evaluate(() => mpShowLeaderboard(null, 'einmaleins'));
  const haupt = await farbe(nochmal(page));
  expect(await farbe(herausfordern(page))).not.toBe(haupt);
  await page.evaluate(() => mpShowLeaderboard(null, 'plus'));
  await nimmAn(page);
  await zurRangliste(page);
  await seiteOhneNochmal(page);
  await expect(herausfordern(page)).toBeInViewport();
  expect(await farbe(herausfordern(page))).toBe(haupt);
  await zeige(page, 'home');
  await page.clock.resume();
  await blitz(page);
  await zurRangliste(page);
  await normaleRangliste(page);
  expect(await farbe(herausfordern(page))).not.toBe(haupt);
});

for (const [breite, thema] of [[320, 'tag'], [390, 'nacht'], [320, 'nacht'], [390, 'tag']]) {
  test(`HB32: Lange Namen und HTML im Namen auf dem Duell-Ergebnis, ${breite} px, ${thema}`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 700 });
    const w = await gruppe();
    await oeffne(page, w, 'Mia');
    await page.evaluate(t => { state.settings.hintergrund = t; saveState(); }, thema);
    await neuLaden(page);
    for (const name of ['W'.repeat(20), '<img src=x onerror="window.__xss=1">']) {
      await page.evaluate(n => mpShowChallengeResult({ result: 'lost', myScore: 1234, myCorrect: 12, theirScore: 5678, theirCorrect: 34, theirNickname: n }), name);
      await expect(text(page, 'mp-own-rank')).toHaveText(`💪 ${name} war diesmal besser.`);
      await expect(zellen(page).nth(3)).toHaveText(name[0] === '<' ? /^<img src=x/ : name); // Namen über 20 Zeichen kürzt die App
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      const ueber = await page.evaluate(() => [...document.querySelectorAll('#mp-own-rank, #screen-mp-leaderboard table')]
        .filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth).map(el => el.id || el.tagName));
      expect(ueber).toEqual([]);
      expect((await pruefeKontrast(page, '#screen-mp-leaderboard')).fehler).toEqual([]);
    }
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
}

test('HB33: Rangliste und Duell-Ergebnis im Wechsel, ohne Neuladen', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Mia');
  await blitz(page);
  await zurRangliste(page);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => { showScreen('mp-join'); mpShowLeaderboard(null, 'einmaleins', true); });
    await normaleRangliste(page);
    await expect(zellen(page)).toHaveText(['🥇', /^Mia/, '1', /\d+/]);
    await expect(text(page, 'mp-own-rank')).toHaveText('Du bist auf Platz #1');
    await expect(text(page, 'mp-leaderboard-offline')).not.toBeEmpty();
    await page.evaluate(() => mpShowChallengeResult({ result: 'won', myScore: 20, myCorrect: 2, theirScore: 10, theirCorrect: 1, theirNickname: 'Tom' }));
    await duellErgebnis(page);
    await expect(text(page, 'mp-own-rank')).toHaveText('🏆 Gewonnen gegen Tom!');
  }
});

for (const [name, spaet] of [['mit Einträgen', undefined], ['als Fehler', 'netz']]) {
  test(`HB34: Späte Antwort einer früher geöffneten Rangliste (${name}) ändert das Duell-Ergebnis nicht`, async ({ page }) => {
    const w = await gruppe();
    await w.fordere('Tom', 'Mia', 0, 0);
    await oeffne(page, w, 'Mia');
    await blitz(page);
    await zurRangliste(page);
    await zeige(page, 'mp-join');
    let los;
    const wartet = new Promise(r => { los = r; });
    let erste = true, fertig = false;
    w.stoerung = async pfad => {
      if (!pfad.startsWith('/api/leaderboard/') || !erste) return;
      erste = false; await wartet; fertig = true; return spaet;
    };
    await page.evaluate(() => { mpShowLeaderboard(); });
    await expect.poll(() => erste).toBe(false);
    await page.clock.resume();
    await nimmAn(page);
    await zurRangliste(page);
    await duellErgebnis(page);
    const vorher = await page.locator('#screen-mp-leaderboard').innerHTML();
    const da = page.waitForEvent(spaet ? 'requestfailed' : 'requestfinished', r => r.url().includes('/api/leaderboard/'));
    los();
    await da;
    await laufe(page, 1000);
    expect(fertig).toBe(true);
    expect(await page.locator('#screen-mp-leaderboard').innerHTML()).toBe(vorher);
  });
}

const GEWONNEN = '🏆 Gewonnen gegen Tom! Du 1 richtig, Tom 0 richtig.';
// Zählt, wie oft eine Einblendung erscheint.
const zaehleEinblendungen = page => page.evaluate(() => {
  window.__einblendungen = [];
  new MutationObserver(() => { const t = document.getElementById('sicherung-meldung').textContent; if (t) window.__einblendungen.push(t); })
    .observe(document.getElementById('sicherung-meldung'), { childList: true, characterData: true, subtree: true });
});
const einblendungen = page => page.evaluate(() => window.__einblendungen);

// ohne Duell (HB15): dieselben Wege, das Hochladen der Runde hängt
for (const art of ['Duell', 'Rangliste', 'Duell fehlgeschlagen']) {
  const mitDuell = art !== 'Rangliste';
  const nummer = art === 'Duell' ? 'HB14' : 'HB15';
  const erwartet = { Duell: [GEWONNEN], Rangliste: [], 'Duell fehlgeschlagen': ['Dein Ergebnis ist nicht angekommen. Die Herausforderung ist noch offen.'] }[art];
  const ziel = page => expect(text(page, 'mp-leaderboard-title')).toHaveText(art === 'Duell' ? '⚔️ Ergebnis der Herausforderung' : '⚡ Rangliste dieser Woche');
  const beginne = async page => {
    const w = await gruppe();
    if (mitDuell) await w.fordere('Tom', 'Mia', 0, 0);
    await oeffne(page, w, 'Mia');
    await zaehleEinblendungen(page);
    const los = halte(w, p => p.endsWith('/respond') || p === '/api/blitz-runden', art === 'Duell fehlgeschlagen' ? antwort(500, { error: 'x' }) : undefined);
    await (mitDuell ? nimmAn(page) : blitz(page));
    return { w, los };
  };

  test(`${nummer} (${art}): bleibt das Kind auf dem Ergebnisbildschirm, öffnet sich die Seite`, async ({ page }) => {
    const { los } = await beginne(page);
    await laufe(page, 3000);
    expect(await aktiv(page)).toBe('screen-results');
    los();
    await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
    await ziel(page);
    await laufe(page, 3000);
    expect(await einblendungen(page)).toEqual([]);
  });

  test(`${nummer} (${art}): nach „Menü“ bleibt das Kind dort`, async ({ page }) => {
    const { los } = await beginne(page);
    await zeige(page, 'home');
    los();
    if (erwartet.length) {
      await laufeBis(page, async () => (await einblendungen(page)).length > 0);
      await expect(einblendung(page)).toBeVisible();
    }
    await laufe(page, 15000, 1000);
    expect(await aktiv(page)).toBe('screen-home');
    expect(await einblendungen(page)).toEqual(erwartet);
    await expect(einblendung(page)).toBeEmpty();
  });

  test(`${nummer} (${art}): offener Dialog auf dem Ergebnisbildschirm: erst nach dem Schließen`, async ({ page }) => {
    const { los } = await beginne(page);
    await page.evaluate(() => document.getElementById('changelog-modal').classList.add('active'));
    los();
    await laufe(page, 4000);
    expect(await aktiv(page)).toBe('screen-results');
    await page.evaluate(() => document.getElementById('changelog-modal').classList.remove('active'));
    await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard', 2000);
    await ziel(page);
    expect(await einblendungen(page)).toEqual([]);
  });

  test(`${nummer} (${art}): neue Runde läuft: Einblendung erst danach, die Runde bleibt unberührt`, async ({ page }) => {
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
    expect(await einblendungen(page)).toEqual(erwartet);
  });
}

test('HB14: Solange ein Spiel im Fenster offen ist, wartet die Einblendung', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia', 0, 0);
  await oeffne(page, w, 'Mia');
  await nimmAn(page);
  await page.evaluate(() => { showScreen('home'); currentGame = 'jnr'; });
  await laufe(page, 5000);
  await expect(einblendung(page)).toBeEmpty();
  await page.evaluate(() => { currentGame = null; });
  await laufe(page, 500);
  await expect(einblendung(page)).toHaveText(GEWONNEN);
});

// Der Server antwortet nach so vielen Sekunden (Uhr der Seite), null: nie
for (const [name, haengt, beginne, gut, schlecht] of [
  ['Hochladen der Runde', '/api/blitz-runden', page => fordereHeraus(page, 'Mia'), '✓ Mia wurde herausgefordert!', '✓ Mia wurde herausgefordert!'],
  ['Antwort auf das Duell', '/respond', page => nimmAn(page), null, 'Dein Ergebnis ist nicht angekommen. Die Herausforderung ist noch offen.'],
  ['Abschicken der Herausforderung', '/api/challenges', page => fordereHeraus(page, 'Mia'), '✓ Mia wurde herausgefordert!', 'Die Herausforderung ist nicht angekommen. Versuch es später nochmal.'],
]) {
  for (const sekunden of [15, 21, null]) {
    test(`HB20: ${name}: Antwort ${sekunden ? `nach ${sekunden} s` : 'kommt nie'}`, async ({ page }) => {
      const w = await gruppe();
      await w.fordere('Ben', 'Tom', 0, 0);
      await oeffne(page, w, 'Tom');
      const los = halte(w, p => p.endsWith(haengt));
      await beginne(page);
      await expect.poll(() => w.anfragen.filter(a => a.startsWith('POST') && a.endsWith(haengt)).length).toBe(1);
      await laufe(page, (sekunden || 25) * 1000, 500);
      if (sekunden) { los(); await EMPFANGEN_ECHT(page); await laufe(page, 2500); }
      expect(await aktiv(page)).toBe('screen-mp-leaderboard');
      const meldung = sekunden === 15 ? gut : schlecht;
      if (meldung) { await expect(zeile(page)).toBeVisible(); await expect(zeile(page)).toHaveText(meldung); }
      else await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚔️ Ergebnis der Herausforderung');
      const wartend = await page.evaluate(() => state.mp.pendingUploads.length);
      expect(wartend).toBe(name === 'Hochladen der Runde' && sekunden !== 15 ? 1 : 0);
    });
  }
}

for (const nochmal of [false, true]) {
  test(`HB21: Der Server hat die Antwort auf das Duell gespeichert, sie kam aber nie an${nochmal ? '; zweiter Versuch' : ''}`, async ({ page }) => {
    const w = await gruppe();
    const id = await w.fordere('Ben', 'Tom');
    await oeffne(page, w, 'Tom');
    await zeigt(eingehend(page), '⚔️ 1 an dich');
    let erste = true;
    w.stoerung = async p => {
      if (p.endsWith('/respond') && erste) { erste = false; await w.spiele('Tom', id, 7, 100); await new Promise(() => {}); }
      return nochmal && p === STAND ? 'netz' : undefined;
    };
    await nimmAn(page);
    await expect.poll(() => erste).toBe(false);
    await laufe(page, 25000, 500);
    await expect(zeile(page)).toHaveText('Dein Ergebnis ist nicht angekommen. Die Herausforderung ist noch offen.');
    if (nochmal) {
      await page.clock.resume();
      await nimmAn(page);
      await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
      await expect(zeile(page)).toHaveText('Diese Herausforderung ist schon beendet.');
    }
    await zeige(page, 'home');
    await expect(eingehend(page)).toBeHidden();
    expect(w.db.prepare('SELECT challenged_correct AS n FROM direct_challenges WHERE id = ?').get(id).n).toBe(7);
  });
}

test('HB14: Ein Tipp direkt nach dem Erscheinen räumt die Einblendung nicht weg', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia', 0, 0);
  await oeffne(page, w, 'Mia');
  await nimmAn(page);
  await zeige(page, 'home');
  await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
  await page.mouse.click(5, 5);
  await expect(einblendung(page)).toHaveText(GEWONNEN);
  await laufe(page, 2500);
  await page.mouse.click(5, 5);
  await expect(einblendung(page)).toBeEmpty();
});

// ── Sicherheit und Bestand ──
test('HB16: Spitzname mit HTML erscheint überall als Text', async ({ page }) => {
  const BOESE = '<img src=x onerror=window.__boese=1>';
  const w = await gruppe();
  await w.ergebnis();
  await w.fordere('Tom', 'Mia');
  await w.fordere('Mia', 'Tom', 0, 0);
  w.db.prepare("UPDATE players SET nickname = ? WHERE nickname = 'Mia'").run(BOESE);
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-challenge-outgoing');
  await expect(page.locator('#challenge-outgoing-list')).toContainText(`Gewonnen gegen ${BOESE}!`);
  await expect(page.locator('#challenge-outgoing-list')).toContainText(`Du hast ${BOESE} herausgefordert`);
  await zeige(page, 'mp-challenge-send');
  await expect(page.locator('.duell-hinweis')).toHaveText('📬 wartet auf dich');
  await zeige(page, 'mp-challenge-inbox');
  await knopf(karten(page), 'Ablehnen').click();
  await expect(text(page, 'sicherung-titel')).toHaveText(`Herausforderung von ${BOESE} ablehnen?`);
  await knopf(dialog(page), 'Zurück').click();
  await nimmAn(page);
  await zeige(page, 'home');
  await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
  await expect(einblendung(page)).toContainText(`Gewonnen gegen ${BOESE}!`);
  await page.clock.resume();
  await fordereHeraus(page, 'img');
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
  await expect(zeile(page)).toHaveText(`✓ ${BOESE} wurde herausgefordert!`);
  await page.clock.resume();
  // jetzt sind es zwei; ein drittes sperrt den Eintrag
  await w.fordere('Tom', BOESE);
  await zeige(page, 'mp-challenge-send');
  await expect(page.locator('.duell-hinweis')).toHaveText(`📤 Warte, bis ${BOESE} gespielt hat`);
  expect(await page.evaluate(() => window.__boese)).toBeUndefined();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
});

test('HB17: Kennt der Server den neuen Stand nicht, kommen die Duelle wie bisher', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Mia', 'Tom');
  await w.fordere('Tom', 'Ben');
  const alt = pfad => (pfad === STAND || pfad === GESEHEN || pfad.endsWith('/ablehnen') ? antwort(404, { error: 'Not Found' }) : undefined);
  w.stoerung = alt;
  await oeffne(page, w, 'Tom');
  await zeigt(eingehend(page), '⚔️ 1 an dich');
  await zeigt(ausgehend(page), '📤 1 von dir');
  await expect(einblendung(page)).toBeEmpty();
  await zeige(page, 'mp-challenge-inbox');
  await knopf(karten(page), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(einblendung(page)).toHaveText(NICHT);
  await expect(karten(page)).toHaveCount(1);
  await nimmAn(page);
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
  await expect(text(page, 'mp-leaderboard-title')).toHaveText('⚔️ Ergebnis der Herausforderung');
  await page.clock.resume();
  await fordereHeraus(page, 'Ben');
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
  await expect(zeile(page)).toHaveText('✓ Ben wurde herausgefordert!');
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
const anzeige = page => page.evaluate(() => ({
  ein: getComputedStyle(document.getElementById('mp-challenge-badge')).display === 'none' ? '' : document.getElementById('mp-challenge-badge').textContent,
  aus: getComputedStyle(document.getElementById('mp-outgoing-badge')).display === 'none' ? '' : document.getElementById('mp-outgoing-badge').textContent,
}));
// auch bei angehaltener Uhr
const EMPFANGEN_ECHT = async page => { for (let i = 0; i < 20; i++) { await laufe(page, 1); } };
const EMPFANGEN = page => page.evaluate(() => new Promise(r => setTimeout(r, 300)));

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
      await zeige(page, 'mp-challenge-outgoing');
      await expect.poll(() => w.zahl(GESEHEN)).toBe(1);
      await zeige(page, 'mp-challenge-inbox');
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
      expect(vorher).toEqual(name === 'anderes Kind' ? { ein: '⚔️ 1 an dich', aus: '' } : { ein: '', aus: '' });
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
  ['Antwort auf ein Duell', '/respond', page => nimmAn(page)],
  ['Abschicken einer Herausforderung', '/api/challenges', page => fordereHeraus(page, 'Mia')],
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
      await zeigt(eingehend(page), '⚔️ 1 an dich');
      await zaehleEinblendungen(page);
      los();
      await laufe(page, 5000);
      expect(await aktiv(page)).toBe('screen-home');
      expect(await einblendungen(page)).toEqual([]);
      await zeigt(eingehend(page), '⚔️ 1 an dich');
    });
  }
}

test('HB19: Eine wartende Meldung verfällt beim Abmelden', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia', 0, 0);
  await oeffne(page, w, 'Mia');
  await nimmAn(page);
  await page.evaluate(() => { showScreen('home'); currentGame = 'jnr'; });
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
  await zeige(page, 'mp-challenge-inbox');
  const los = halte(w, p => p.endsWith('/ablehnen'));
  await knopf(karten(page).first(), 'Ablehnen').click();
  await knopf(dialog(page), 'Ablehnen').click();
  await expect.poll(() => w.zahl('/ablehnen')).toBe(1);
  await hole(page, 'Tom');
  await zeigt(eingehend(page), '⚔️ 2 an dich');
  los();
  await zeigt(eingehend(page), '⚔️ 1 an dich');
});

test('Eine ältere Antwort auf „Stand“ überschreibt keine neuere', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zeige(page, 'mp-challenge-inbox');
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
  await expect(eingehend(page)).toHaveCSS('display', 'none');
  expect(w.status(id)).toBe('declined');
});
