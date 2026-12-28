// Antwortet der Server mit einem Fehler (Pause beim Umzug der Datenbank, Störung), darf die App
// nicht „Noch keine Einträge“ melden: Kinder denken sonst, ihre Ergebnisse seien weg.
// Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
const antwort = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
const PAUSE = { error: 'Die Gruppen machen gerade Pause. Versuch es später nochmal.' };

async function app(page, rangliste) {
  await page.route('**/api/**', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (route.request().url().includes('/api/leaderboard/')) return antwort(route, ...rangliste);
    return antwort(route, { ok: true, challenges: [], ausgehend: [], ergebnisse: [], eingehend: [] });
  });
  await frischerStart(page, { klasse: 4 });
  await page.evaluate(() => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
    saveState();
    return mpShowLeaderboard();
  });
}

for (const status of [500, 503]) {
  test(`Rangliste: bei Antwort ${status} steht dort die Störung`, async ({ page }) => {
    await app(page, [PAUSE, status]);
    await expect(page.locator('#mp-leaderboard-body')).toHaveText('Rangliste konnte nicht geladen werden.');
  });
}

test('Rangliste: eine leere Woche zeigt weiter „Noch keine Einträge“', async ({ page }) => {
  await app(page, [{ entries: [] }]);
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Noch keine Einträge diese Woche');
});

async function admin(page, { rangliste, loeschen }) {
  const meldungen = [];
  page.on('dialog', d => { if (d.type() === 'alert') meldungen.push(d.message()); d.accept().catch(() => {}); });
  await page.route('**/api/**', route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'DELETE') return antwort(route, ...loeschen);
    if (url.includes('/api/admin/group/')) return antwort(route, { code: 'TEST-0001', name: 'Test', players: [] });
    if (url.includes('/api/admin/players/')) return antwort(route, { players: [] });
    return antwort(route, ...rangliste);
  });
  await page.goto('/1x1-trainer/admin.html');
  await page.fill('#l-code', 'TEST-0001');
  await page.fill('#l-pin', '1234');
  await page.click('button:has-text("Anmelden")');
  await expect(page.locator('#dashboard')).toBeVisible();
  await page.click('button.tab:has-text("Rangliste")');
  return meldungen;
}

test('Admin-Seite: Die Rangliste zeigt eine Störung als Fehler', async ({ page }) => {
  await admin(page, { rangliste: [PAUSE, 503], loeschen: [{ deleted: 0 }] });
  await expect(page.locator('#leaderboard-body')).toHaveText('Fehler beim Laden');
});

test('Admin-Seite: Misslingt das Zurücksetzen, steht nicht „0 gelöscht“ da', async ({ page }) => {
  const meldungen = await admin(page, { rangliste: [{ entries: [] }], loeschen: [PAUSE, 503] });
  await page.click('button:has-text("Scores zurücksetzen")');
  await expect.poll(() => meldungen).toEqual([`Nicht gelöscht: ${PAUSE.error}`]);
});
