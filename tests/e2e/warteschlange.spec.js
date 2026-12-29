/**
 * Warteschlange: Uploads, die der Server endgültig ablehnt, fliegen raus (Review 15.12.2026).
 * Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
const antwort = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

test('Warteschlange: beim Start fliegen vom Server endgültig abgelehnte Runden raus, Server- und Netzfehler bleiben', async ({ page }) => {
  const gesendet = [];
  await page.route('**/api/**', route => {
    const url = route.request().url();
    if (url.includes('blitz-runden')) {
      const datum = JSON.parse(route.request().postData() || '{}').datum;
      gesendet.push(datum);
      if (datum === '2026-12-01') return antwort(route, { error: 'Player not found' }, 404);
      if (datum === '2026-12-02') return antwort(route, { error: 'bad' }, 400);
      if (datum === '2026-12-03') return antwort(route, { error: 'kaputt' }, 503);
      if (datum === '2026-12-04') return route.abort('internetdisconnected'); // Netzfehler
      return antwort(route, { error: 'Player not found' }, 404); // käme nur ohne Abbruch beim Netzfehler an
    }
    return antwort(route, { error: 'nicht gemockt' }, 501);
  });
  // Mitschnitt in der Seite: welche Runden die App sendet, und wann sie den Netzfehler verarbeitet hat.
  // Der eigene catch hängt vor dem der App; sein setTimeout läuft also erst, nachdem die App auf den
  // Fehler reagiert hat (abbrechen oder sofort den nächsten Eintrag senden).
  await page.addInitScript(() => {
    window.__blitzGesendet = []; window.__netzfehlerVerarbeitet = false;
    const f = window.fetch;
    window.fetch = function (eingabe, opt) {
      const p = f.apply(this, arguments);
      if (String(eingabe).includes('/api/blitz-runden')) {
        window.__blitzGesendet.push(JSON.parse(opt.body).datum);
        p.catch(() => setTimeout(() => { window.__netzfehlerVerarbeitet = true; }, 0));
      }
      return p;
    };
  });
  await frischerStart(page, { klasse: 4 });
  // Warteschlange im gespeicherten Stand; die App arbeitet sie beim Start ab (wie nach dem Öffnen der App).
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('henry_einmaleins'));
    s.mp = { ...s.mp, enabled: true, groupCode: 'G', nickname: 'Henry', token: 't', pendingUploads:
      ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map(datum => ({ type: 'blitz-runden', payload: { datum } })) };
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__netzfehlerVerarbeitet)).toBe(true);
  // Nach dem Netzfehler bricht die Abarbeitung ab: der 5. Eintrag wird nicht gesendet.
  expect(await page.evaluate(() => window.__blitzGesendet)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  expect(gesendet).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
  const rest = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads.map(u => u.payload.datum));
  expect(rest).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
});
