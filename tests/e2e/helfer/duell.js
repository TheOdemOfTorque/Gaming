// Zwei Kinder und ihre Duelle: echter Server-Code (cloudflare/worker.js) mit einer Datenbank im Speicher,
// dazu die Wege durch die App. Der Service Worker muss geblockt sein (test.use({ serviceWorkers: 'block' })),
// er würde Anfragen an page.route vorbei schicken.
const { test, expect } = require('@playwright/test');
const { neueUmgebung } = require('../../unit/helfer/worker-d1');
const { frischerStart } = require('./start');
const { laeuft } = require('./runde-starten');
const { uhrAnhalten } = require('./uhr-schritte');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const STAND = '/api/challenges/stand', GESEHEN = '/api/challenges/gesehen';
const NICHT = 'Das hat nicht geklappt. Versuch es später nochmal.';
const TAG = 86400, MIN = 60000;
const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const antwort = (status, body) => ({ status, headers: KOPF, contentType: 'application/json', body: JSON.stringify(body) });

// ── Server ──
async function gruppe(ordner) {
  const { db, env, worker } = neueUmgebung(ordner);
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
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
    db, env, worker, token, ruf, anfragen: [], stoerung: null, unterwegs: 0, gehalten: 0,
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
  w.unterwegs--; w.gehalten++; // was der Test absichtlich hält, zählt nicht
  let s;
  try { s = w.stoerung && await w.stoerung(pfad, r.method()); } finally { w.unterwegs++; w.gehalten--; }
  if (s === 'netz') return route.abort().catch(() => {});
  if (s) return route.fulfill(s).catch(() => {});
  const res = await w.worker.fetch(new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() ?? undefined }), w.env);
  if (w.verliere && w.verliere(`${r.method()} ${pfad}`)) return route.abort().catch(() => {}); // verarbeitet, aber die Antwort kommt nie an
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
// toHaveText allein liest auch ein ausgeblendetes Schildchen mit altem Text.
const zeigt = async (schild, inhalt) => { await expect(schild).toBeVisible(); await expect(schild).toHaveText(inhalt); };
// Die letzte Nachfrage ist beantwortet und verarbeitet, die nächste Minute hat begonnen.
const standDa = page => expect.poll(() => page.evaluate(() => _standGilt === _standNr)).toBe(true);
const einblendung = page => text(page, 'sicherung-meldung');
const dialog = page => text(page, 'sicherung-dialog');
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

// Hält Antworten zurück, deren Pfad passt, bis los() gerufen wird.
function halte(w, passt, ergebnis) {
  let los;
  const wartet = new Promise(r => { los = r; });
  w.stoerung = async pfad => { if (passt(pfad)) { await wartet; return ergebnis; } };
  return () => los();
}
function verdecke(page, ja) {
  return page.evaluate(v => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, ja);
}

// ── Wege durch die App ──
const einladung = (page, von) => page.locator('#duell-einladungen .dl', { hasText: `${von} fordert dich heraus!` });
const seiteDuell = page => page.locator('#screen-mp-duell');
// Mia nimmt an, Tom wählt ein Kind. Beide enden auf der Seite vor dem Duell.
async function zumSpielen(page, von) {
  await zeige(page, 'mp-join');
  await knopf(einladung(page, von), 'Spielen').click();
  await expect(page.locator('#screen-mp-vor')).toBeVisible();
}
async function waehle(page, wen) {
  await zeige(page, 'mp-challenge-send');
  await page.locator('#challenge-player-list button', { hasText: wen }).click();
  await expect(page.locator('#screen-mp-vor')).toBeVisible();
}
// Startet die Runde mit angehaltener Uhr: Die 60 Sekunden beginnen genau mit dem Tipp.
async function los(page) {
  await uhrAnhalten(page);
  await page.clock.runFor(400); // die Seite nimmt kurz keine Tipps an
  await page.locator('#duell-los').click();
  await laeuft(page);
  await page.clock.runFor(400); // ebenso die Spielseite
}
const nimmAn = async (page, von) => { await zumSpielen(page, von); await los(page); };
const fordereHeraus = async (page, wen) => { await waehle(page, wen); await los(page); };
// Beantwortet n Aufgaben; endet, wenn die nächste offen ist.
async function antworte(page, n = 1, ok = true) {
  for (let i = 0; i < n; i++) {
    await tippe(page, ok);
    await naechste(page);
  }
}
const tippe = async (page, ok = true) =>
  page.locator('#choice-' + await page.evaluate(r => game.q.choices.findIndex(c => (c === game.q.ans) === r), ok)).click();
const naechste = page => laufeBis(page, () => page.evaluate(() => game.active && !game.answered));
// Lässt die Uhr in Sekunden laufen, bis die Runde vorbei ist. Gibt die Zahl der Sekunden zurück.
async function bisEnde(page, max = 70) {
  test.info().setTimeout(test.info().timeout + 30000); // langsame Rechner
  for (let s = 0; s <= max; s++) {
    if (!await page.evaluate(() => game.active)) return s;
    await page.clock.fastForward(1000); // jeder fällige Zeitgeber einmal, ohne die 60 Bilder je Sekunde
  }
  throw new Error('Die Runde endet nicht');
}
const beenden = async page => {
  await page.locator('#runde-beenden-btn').click();
  await expect(dialog(page)).toBeVisible();
  await page.clock.runFor(600);
  await knopf(dialog(page), 'Beenden').click();
};
// Netz und Server haben alles verarbeitet, was unterwegs ist. Zwischen zwei Anfragen eines Sendelaufs ist
// kurz keine unterwegs, deshalb muss auch der Lauf der App zu Ende sein (außer der Test hält gerade etwas).
const ruhig = async page => {
  const w = server.get(page);
  const still = () => expect.poll(async () => w.unterwegs === 0 && (w.gehalten > 0 || await page.evaluate(() => !_sendelauf)), { timeout: 15000 }).toBe(true);
  await still();
  await laufe(page, 500);
  await still();
};
const wartende = page => page.evaluate(() => state.mp.pendingUploads.map(u => u.type));

module.exports = { API, STAND, GESEHEN, NICHT, TAG, MIN, KOPF, antwort, gruppe, verbinde, mp, oeffne, neuLaden, zeige, text, zeigt, standDa,
  einblendung, dialog, knopf, aktiv, laufe, springe, laufeBis, halte, verdecke, einladung, seiteDuell, zumSpielen, waehle, los, nimmAn,
  fordereHeraus, antworte, tippe, naechste, bisEnde, beenden, ruhig, wartende };
