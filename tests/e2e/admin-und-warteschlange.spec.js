/**
 * Admin-Seite: „Scores zurücksetzen“ löscht den gewählten Tag (Marco, 15.12.2026; vorher immer heute).
 * Warteschlange: Uploads, die der Server endgültig ablehnt, fliegen raus (Review 15.12.2026).
 * Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
const antwort = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

test('Admin: Scores zurücksetzen schickt den gewählten Tag mit', async ({ page }) => {
  const loeschungen = [];
  await page.route('**/api/**', route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'DELETE') { loeschungen.push(url); return antwort(route, { deleted: 3 }); }
    if (url.includes('/api/admin/group/')) return antwort(route, { code: 'TEST-0001', name: 'Test', players: [] });
    if (url.includes('/api/admin/players/')) return antwort(route, { players: [] });
    return antwort(route, { entries: [] });
  });
  // Nach dem Löschen kommt noch ein alert; der Test kann vorher enden.
  page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto('/1x1-trainer/admin.html');
  await page.fill('#l-code', 'TEST-0001');
  await page.fill('#l-pin', '1234');
  await page.click('button:has-text("Anmelden")');
  await expect(page.locator('#dashboard')).toBeVisible();
  const gestern = await page.locator('#lb-date-select option').nth(1).getAttribute('value');
  await page.evaluate(() => showTab('tab-leaderboard'));
  await page.selectOption('#lb-date-select', gestern);
  await page.click('button:has-text("Scores zurücksetzen")');
  await expect.poll(() => loeschungen.length).toBe(1);
  expect(new URL(loeschungen[0]).searchParams.get('date')).toBe(gestern);
});

test('Warteschlange: vom Server endgültig abgelehnte Runden fliegen raus, Netzfehler bleiben', async ({ page }) => {
  await page.route('**/api/**', route => {
    const url = route.request().url();
    if (url.includes('blitz-runden')) {
      const datum = JSON.parse(route.request().postData() || '{}').datum;
      if (datum === '2026-12-01') return antwort(route, { error: 'Player not found' }, 404);
      if (datum === '2026-12-02') return antwort(route, { error: 'bad' }, 400);
      return antwort(route, { error: 'kaputt' }, 503);
    }
    return antwort(route, { error: 'nicht gemockt' }, 501);
  });
  await frischerStart(page, { klasse: 4 });
  const rest = await page.evaluate(async () => {
    state.mp = { ...state.mp, enabled: true, groupCode: 'G', nickname: 'Henry', token: 't', pendingUploads: [
      { type: 'blitz-runden', payload: { datum: '2026-12-01' } },
      { type: 'blitz-runden', payload: { datum: '2026-12-02' } },
      { type: 'blitz-runden', payload: { datum: '2026-12-03' } },
    ] };
    await mpSyncPending();
    return state.mp.pendingUploads.map(u => u.payload.datum);
  });
  expect(rest).toEqual(['2026-12-03']);
});
