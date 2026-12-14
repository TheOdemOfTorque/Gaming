// Blitz-Rangliste gilt eine Woche (Marco, 14.12.2026, Variante A): die App fragt die
// Wochen-Rangliste ab (beste Runde je Kind, Montag bis Sonntag) und sagt das im Titel.
// Kein echter Netzverkehr: der Server ist gemockt.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const HOST = 'https://1x1-api.marco-moebus.workers.dev';
const json = (body) => (route) => route.fulfill({ contentType: 'application/json',
  headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

async function eingeloggt(page, eintraege) {
  const anfragen = [];
  await page.route(`${HOST}/api/leaderboard/**`, (route) => {
    anfragen.push(route.request().url());
    return json({ von: '2026-12-14', bis: '2026-12-20', groupCode: 'MOCK-GROUP', entries: eintraege })(route);
  });
  await frischerStart(page);
  await page.evaluate(() => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
    saveState();
  });
  return anfragen;
}

test('die Rangliste fragt die Woche ab und heißt „Rangliste dieser Woche“', async ({ page }) => {
  const anfragen = await eingeloggt(page, [
    { nickname: 'Lina', score: 130, correct_count: 13 },
    { nickname: 'Test', score: 120, correct_count: 12 },
  ]);
  await page.evaluate(() => mpShowLeaderboard(null));
  await expect(page.locator('#mp-leaderboard-title')).toHaveText('⚡ Rangliste dieser Woche');
  await expect(page.locator('#mp-leaderboard-body tr')).toHaveCount(2);
  await expect(page.locator('#mp-own-rank')).toHaveText('Du bist auf Platz #2');
  expect(anfragen).toHaveLength(1);
  expect(new URL(anfragen[0]).searchParams.get('zeitraum')).toBe('woche');
});

test('nach einer Runde unter dem Wochenbestwert: Platz und beide Werte', async ({ page }) => {
  await eingeloggt(page, [{ nickname: 'Test', score: 120, correct_count: 12 }]);
  await page.evaluate(() => mpShowLeaderboard(90));
  await expect(page.locator('#mp-own-rank')).toHaveText('Platz #1 von 1 · diese Runde 90 Punkte, deine beste 120');
});

test('neuer Wochenbestwert: Platz und Punkte wie bisher', async ({ page }) => {
  await eingeloggt(page, [{ nickname: 'Test', score: 120, correct_count: 12 }]);
  await page.evaluate(() => mpShowLeaderboard(120));
  await expect(page.locator('#mp-own-rank')).toHaveText('Platz #1 von 1 · 120 Punkte 🎯');
});

test('leere Woche: „Noch keine Einträge diese Woche“', async ({ page }) => {
  await eingeloggt(page, []);
  await page.evaluate(() => mpShowLeaderboard(null));
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Noch keine Einträge diese Woche');
});
