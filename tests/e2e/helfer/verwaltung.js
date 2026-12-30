// Verwaltung gegen den echten Server-Code (cloudflare/worker.js) mit einer Datenbank im Speicher.
// Beide Ordner aus _verwaltung/baue.js stehen samt ihren Kopfzeilen unter zwei erfundenen Adressen bereit, wie später bei Cloudflare.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { expect } = require('@playwright/test');
const { neueUmgebung } = require('../../unit/helfer/worker-d1');
const { baue } = require('../../../_verwaltung/baue');

const API = 'https://1x1-api.marco-moebus.workers.dev', TAG = 86400;
const GRUPPE = 'https://gruppe.example', BETREIBER = 'https://betreiber.example';
const PASSWORT = 'nur-fuer-den-test', PIN = '4711';
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
const jetzt = () => Math.floor(Date.now() / 1000);
const weltzeit = (tage = 0) => new Date(Date.now() - tage * TAG * 1000).toISOString().slice(0, 10);
const deutsch = (tage = 0) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() - tage * TAG * 1000));
const kurz = tag => `${+tag.slice(8, 10)}.${+tag.slice(5, 7)}.`;

function neuerServer(ordner) {
  const { db, env, worker } = neueUmgebung(ordner);
  env.MASTER_ADMIN_PIN_HASH = hash(PASSWORT);
  let nr = 0;
  const setze = (tabelle, zeile) => {
    const felder = Object.keys(zeile);
    db.prepare(`INSERT INTO ${tabelle} (${felder}) VALUES (${felder.map(() => '?')})`).run(...Object.values(zeile));
  };
  const w = {
    db, env, worker, anfragen: [], koepfe: [], inhalte: [], stoerung: null,
    gruppe(code, name = `Klasse ${code}`, pin = PIN) { setze('groups', { id: `g-${code}`, code, name, admin_pin_hash: hash(pin), created_at: jetzt() - 400 * TAG }); },
    kind(code, nickname, dabeiSeitTagen = 10) {
      const id = `k${++nr}`;
      setze('players', { id, group_id: `g-${code}`, nickname, pin_hash: 'x', created_at: jetzt() - dabeiSeitTagen * TAG });
      return { id, gruppe: `g-${code}`, name: nickname };
    },
    blitz: (k, richtige, mehr = {}) => setze('blitz_runden', { id: `r${++nr}`, player_id: k.id, group_id: k.gruppe, bereich: 'einmaleins', datum: weltzeit(), score: richtige * 10,
      correct_count: richtige, submitted_at: jetzt(), offline_played: 0, umfang: (mehr.bereich || 'einmaleins') === 'einmaleins' ? 'klein' : null, ...mehr }),
    zeit: (k, art, sekunden, vorTagen = 0) => setze('session_events', { id: `z${++nr}`, player_id: k.id, game_mode: art, duration_s: sekunden, played_at: jetzt() - vorTagen * TAG }),
    stand: (k, reihen) => setze('progress_snapshots', { id: `l${++nr}`, player_id: k.id, snapshotted_at: jetzt(), reihe_stats: typeof reihen === 'string' ? reihen : JSON.stringify(reihen) }),
    duell: (von, an, mehr = {}) => setze('direct_challenges', { id: `d${String(++nr).padStart(4, '0')}`, group_id: von.gruppe, challenger_id: von.id, challenged_id: an.id, seed: 1, seed_date: weltzeit(),
      challenger_score: 100, challenger_correct: 10, status: 'pending', created_at: jetzt(), ...mehr }),
    // ohne die technische Gruppe für Kinder ohne Gruppe
    zahl: tabelle => db.prepare(`SELECT COUNT(*) n FROM ${tabelle} WHERE ${tabelle === 'groups' ? "id <> 'reservierte-gruppe'" : '1'}`).get().n,
    waren: teil => w.anfragen.filter(a => a.includes(teil)).length,
  };
  return w;
}
const gespielt = (r1, p1, r2, p2) => ({ status: 'completed', challenger_correct: r1, challenger_score: p1, challenged_correct: r2, challenged_score: p2, responded_at: jetzt() });

const ARTEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const KOPF = { 'access-control-allow-origin': '*' };
const antwort = (status, body) => ({ status, headers: KOPF, contentType: 'application/json', body: JSON.stringify(body) });
// Unbekannte Pfade: 404 ohne Inhalt, aber mit Kopfzeilen. So antwortet Cloudflare (gemessen mit wrangler dev 4.177).
let gebaut;
async function liefere(ziel, { mitKopfzeilen = true } = {}) {
  if (!gebaut) {
    gebaut = fs.mkdtempSync(path.join(os.tmpdir(), 'verwaltung-'));
    baue(gebaut);
    process.on('exit', () => fs.rmSync(gebaut, { recursive: true, force: true }));
  }
  for (const [adresse, name] of [[GRUPPE, 'gruppe'], [BETREIBER, 'betreiber']]) {
    const ordner = path.join(gebaut, name);
    const headers = !mitKopfzeilen ? {} : Object.fromEntries(fs.readFileSync(path.join(ordner, '_headers'), 'utf8').trim().split('\n').slice(1).map(z => z.trim().split(/: (.*)/).slice(0, 2)));
    await ziel.route(`${adresse}/**`, route => {
      const pfad = new URL(route.request().url()).pathname, datei = path.join(ordner, pfad === '/' ? 'index.html' : path.extname(pfad) ? pfad : `${pfad}.html`);
      return route.fulfill(fs.existsSync(datei) ? { path: datei, headers: { ...headers, 'content-type': ARTEN[path.extname(datei)] } } : { status: 404, headers, body: '' });
    });
  }
}

// w.stoerung('GET /api/…', anfrage) gibt eine Antwort, 'netz' (kein Netz), ein Promise darauf oder undefined (echter Server) zurück.
// ziel: Seite oder ganzer Browser-Kontext
async function verbinde(ziel, w, wie) {
  await liefere(ziel, wie);
  await ziel.route(`${API}/**`, async route => {
    const r = route.request(), u = new URL(r.url()), name = `${r.method()} ${decodeURIComponent(u.pathname)}${u.search}`;
    if (r.method() !== 'OPTIONS') { w.anfragen.push(name); w.koepfe.push(r.headers()); w.inhalte.push(r.postData()); }
    const s = w.stoerung && await w.stoerung(name, r);
    if (s === 'netz') return route.abort().catch(() => {});
    if (s) return route.fulfill(s).catch(() => {});
    const res = await w.worker.fetch(new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() ?? undefined }), w.env);
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: await res.text() }).catch(() => {});
  });
}

const h1 = seite => seite.getByRole('heading', { level: 1 });
const knopf = (wo, name) => wo.getByRole('button', { name, exact: true });
async function alsAdmin(page, code = 'EINS-0001', pin = PIN) {
  await page.goto(`${GRUPPE}/`);
  await page.getByLabel('Gruppen-Code').fill(code);
  await page.getByLabel('Admin-PIN').fill(pin);
  await knopf(page, 'Gruppe öffnen').click();
}
async function alsMaster(page, passwort = PASSWORT) {
  await page.goto(`${BETREIBER}/`);
  await page.getByLabel('Master-Passwort').fill(passwort);
  await knopf(page, 'Alle Gruppen öffnen').click();
}
async function reiter(page, name) {
  const r = page.getByRole('navigation').getByRole('button', { name });
  await r.click();
  await expect(r).toHaveAttribute('aria-current', 'page');
}

module.exports = { API, GRUPPE, BETREIBER, liefere, PASSWORT, PIN, TAG, hash, jetzt, weltzeit, deutsch, kurz, neuerServer, gespielt, antwort, verbinde, h1, knopf, alsAdmin, alsMaster, reiter };
