/**
 * Marco, 15.12.2026:
 * - Einmaleins-Blitz kommt nur mit dem ganzen 1×1 in die Rangliste; die Liste zeigt je Eintrag,
 *   ob das kleine oder das große 1×1 erlaubt war.
 * - Namen anderer Kinder werden gekürzt und als Text eingesetzt: Ein Name wie <img onerror=…>
 *   darf weder in der App noch in der Admin-Seite Code ausführen.
 * - Die Admin-Seite zeigt die Wochen-Rangliste je Bereich (wie die App).
 * Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt.
 */
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
const antwort = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

// Ein Name, der beim Einsetzen als HTML ein Bild lädt und dabei Code ausführt.
const BOESE = '<img src=x onerror="window.__xss=1">';
const LANG = 'Maximiliane-Sophie-Charlotte';

let api;
async function appMock(page, eintraege = []) {
  api = { posts: [], ranglisten: [], herausforderungen: [] };
  await page.route('**/api/**', route => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (u.pathname === '/api/blitz-runden') { api.posts.push(JSON.parse(req.postData())); return antwort(route, { ok: true }); }
    if (u.pathname.startsWith('/api/leaderboard/')) { api.ranglisten.push(u.search); return antwort(route, { entries: eintraege }); }
    if (u.pathname === '/api/players') {
      return antwort(route, { players: [{ nickname: BOESE }, { nickname: LANG }] });
    }
    if (u.pathname === '/api/challenges' && req.method() === 'POST') { api.herausforderungen.push(JSON.parse(req.postData())); return antwort(route, { id: 'c1' }); }
    if (u.pathname === '/api/challenges/stand') {
      return antwort(route, { ausgehend: [], ergebnisse: [], eingehend: [{ id: 'p1', challenger_nickname: BOESE, challenger_score: 100, seed: 5,
        seed_date: '<b>x</b>', reihen_config: { alleReihen: false, reihen: ['<i>7</i>', 3], rechenart: 'mult' } }] });
    }
    return antwort(route, { challenges: [], ok: true });
  });
}
async function eingeloggt(page, klasse = 4) {
  await frischerStart(page, { klasse });
  await page.evaluate(() => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
    state.settings.inputMode = 'tap';
    state.blitzConfig.verdecken = 0;
    saveState();
  });
}
async function blitzZuEnde(page) {
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect(page.locator('#screen-mp-leaderboard')).toHaveClass(/active/, { timeout: 10000 });
}

test.describe('Rangliste nur mit dem ganzen 1×1', () => {
  test('alle Reihen, kleines 1×1: Runde wird mit umfang „klein“ gemeldet', async ({ page }) => {
    await appMock(page);
    await eingeloggt(page);
    await page.evaluate(() => { state.settings.grosses1x1 = false; state.blitzConfig = { ...state.blitzConfig, alleReihen: true, reihen: [] }; startBlitz(); });
    await blitzZuEnde(page);
    expect(api.posts).toHaveLength(1);
    expect(api.posts[0]).toMatchObject({ bereich: 'einmaleins', umfang: 'klein' });
  });

  test('alle Reihen mit großem 1×1: umfang „gross“', async ({ page }) => {
    await appMock(page);
    await eingeloggt(page);
    await page.evaluate(() => { state.settings.grosses1x1 = true; state.blitzConfig = { ...state.blitzConfig, alleReihen: true, reihen: [] }; startBlitz(); });
    await blitzZuEnde(page);
    expect(api.posts[0]).toMatchObject({ umfang: 'gross' });
  });

  test('einzelne Reihen: keine Meldung, Hinweis unter der Rangliste', async ({ page }) => {
    await appMock(page);
    await eingeloggt(page);
    await page.evaluate(() => { state.blitzConfig = { ...state.blitzConfig, alleReihen: false, reihen: [1, 10] }; startBlitz(); });
    await blitzZuEnde(page);
    await expect(page.locator('#mp-leaderboard-offline')).toHaveText('In die Rangliste kommen nur Runden mit allen Reihen.');
    // Die App meldet eine Runde, bevor sie die Rangliste abruft (Issue #20). Ist der Abruf da, wäre
    // eine Meldung also schon angekommen.
    await expect.poll(() => api.ranglisten.length).toBeGreaterThan(0);
    expect(api.posts).toHaveLength(0);
  });

  test('Plus-Blitz zählt weiter ohne umfang', async ({ page }) => {
    await appMock(page);
    await eingeloggt(page, 5);
    await page.evaluate(() => { oeffnePM('plus'); zeigePMPicker('blitz'); startePM(); });
    await blitzZuEnde(page);
    expect(api.posts).toHaveLength(1);
    expect(api.posts[0].bereich).toBe('plus');
    expect(api.posts[0]).not.toHaveProperty('umfang');
  });

  test('die Rangliste zeigt kleines oder großes 1×1 je Eintrag', async ({ page }) => {
    await appMock(page, [
      { nickname: 'Anna', correct_count: 14, score: 140, umfang: 'gross', offline_played: 0 },
      { nickname: 'Ben', correct_count: 12, score: 120, umfang: 'klein', offline_played: 0 },
    ]);
    await eingeloggt(page);
    await page.evaluate(() => mpShowLeaderboard(null, 'einmaleins'));
    const zeilen = page.locator('#mp-leaderboard-body tr');
    await expect(zeilen.nth(0)).toContainText('großes 1×1');
    await expect(zeilen.nth(1)).toContainText('kleines 1×1');
  });
});

test.describe('Namen anderer Kinder: gekürzt und ohne Code', () => {
  test('Rangliste: Name erscheint als Text, kein Code läuft, langer Name gekürzt', async ({ page }) => {
    await appMock(page, [
      { nickname: BOESE, correct_count: 9, score: 90, umfang: 'klein', offline_played: 0 },
      { nickname: LANG, correct_count: 8, score: 80, umfang: 'klein', offline_played: 0 },
    ]);
    await eingeloggt(page);
    await page.evaluate(() => mpShowLeaderboard(null, 'einmaleins'));
    const zeilen = page.locator('#mp-leaderboard-body tr');
    await expect(zeilen.nth(0)).toContainText('<img src=x onerror=…');
    await expect(zeilen.nth(1)).toContainText('Maximiliane-Sophie-…');
    await expect(page.locator('#mp-leaderboard-body img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('Herausfordern: Namen als Text, Antippen und Spielen schickt den vollen Namen', async ({ page }) => {
    await appMock(page);
    await eingeloggt(page);
    await page.evaluate(() => showScreen('mp-challenge-send'));
    const knopf = page.locator('#challenge-player-list button', { hasText: 'Maximiliane' });
    await expect(knopf).toContainText('Maximiliane-Sophie-…');
    await expect(page.locator('#challenge-player-list img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
    // Nach „Los!“ läuft die Blitz-Runde; an ihrem Ende geht die Herausforderung an den Server.
    await page.locator('#challenge-player-list button').first().click();
    await expect(page.locator('#screen-mp-vor img')).toHaveCount(0);
    await page.locator('#duell-los').click();
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    // Ohne richtige Antwort schickt die App keine Herausforderung.
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
    await page.click('#choice-' + await page.evaluate(() => game.q.choices.indexOf(game.q.ans)));
    await page.evaluate(() => endGame('timeout'));
    await expect.poll(() => api.herausforderungen.length, { timeout: 10000 }).toBe(1);
    expect(api.herausforderungen[0].challengedNickname).toBe(BOESE);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('offene Herausforderung: Name, Datum und Reihen als Text', async ({ page }) => {
    await appMock(page);
    await eingeloggt(page);
    await page.evaluate(() => showScreen('mp-join'));
    const liste = page.locator('#duell-einladungen');
    await expect(liste).toContainText('<img src=x onerror=…');
    await expect(liste.locator('img, i, b b')).toHaveCount(0); // die App selbst setzt den Namen in <b>
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});

test.describe('Admin-Seite', () => {
  let geloescht;
  async function adminMock(page, eintraege) {
    const anfragen = [];
    geloescht = [];
    await page.route('**/api/**', route => {
      const req = route.request(), u = new URL(req.url());
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      if (req.method() === 'DELETE') { geloescht.push(req.url()); return antwort(route, { ok: true }); }
      if (u.pathname.startsWith('/api/admin/group/')) return antwort(route, { code: 'TEST-0001', name: 'Test',
        players: [{ id: 'p1', nickname: BOESE, created_at: 1 }, { id: 'p2', nickname: LANG, created_at: 1 }] });
      if (u.pathname.startsWith('/api/admin/players/')) return antwort(route, { players: [
        { id: 'p1', nickname: BOESE, activeDays30d: 1, sessions7d: [], reiheStats: {} }] });
      if (u.pathname.startsWith('/api/leaderboard/')) { anfragen.push(u.searchParams); return antwort(route, { entries: eintraege }); }
      return antwort(route, { error: 'nicht gemockt' }, 501);
    });
    await page.goto('/1x1-trainer/admin.html');
    await page.fill('#l-code', 'TEST-0001');
    await page.fill('#l-pin', '1234');
    await page.click('button:has-text("Anmelden")');
    await expect(page.locator('#dashboard')).toBeVisible();
    return anfragen;
  }

  test('Rangliste: Woche und Bereich wählbar, Einträge mit 1×1-Umfang', async ({ page }) => {
    const anfragen = await adminMock(page, [{ nickname: 'Anna', correct_count: 14, score: 140, umfang: 'gross', offline_played: 0 }]);
    await page.click('.tabs .tab:has-text("Rangliste")');
    await expect.poll(() => anfragen.length).toBeGreaterThan(0);
    expect(anfragen.at(-1).get('zeitraum')).toBe('woche');
    expect(anfragen.at(-1).get('bereich')).toBe('einmaleins');
    await expect(page.locator('#leaderboard-body tr').first()).toContainText('großes 1×1');
    await page.selectOption('#lb-bereich-select', 'plus');
    await expect.poll(() => anfragen.at(-1).get('bereich')).toBe('plus');
    const letzteWoche = await page.locator('#lb-woche-select option').nth(1).getAttribute('value');
    await page.selectOption('#lb-woche-select', letzteWoche);
    await expect.poll(() => anfragen.at(-1).get('date')).toBe(letzteWoche);
  });

  test('Namen in Spielerliste, Rangliste und Auswertungen: als Text, gekürzt, kein Code', async ({ page }) => {
    await adminMock(page, [{ nickname: BOESE, correct_count: 9, score: 90, umfang: 'klein', offline_played: 0 }]);
    await expect(page.locator('#players-body')).toContainText('<img src=x onerror=…');
    await expect(page.locator('#players-body')).toContainText('Maximiliane-Sophie-…');
    // Auswertungen (Reihen-Power, aus /api/admin/players/) kommen asynchron nach: erst abwarten, dann
    // nach eingesetzten Bildern suchen.
    await expect(page.locator('#reihenpower-container')).toContainText('<img src=x onerror=…');
    await page.click('.tabs .tab:has-text("Rangliste")');
    await expect(page.locator('#leaderboard-body')).toContainText('<img src=x onerror=…');
    await expect(page.locator('#dashboard img')).toHaveCount(0);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });

  test('Entfernen fragt mit dem vollen Namen und löscht den richtigen Spieler', async ({ page }) => {
    await adminMock(page, []);
    let frage = '';
    page.on('dialog', d => { frage = frage || d.message(); d.accept().catch(() => {}); });
    await page.locator('#players-body tr').nth(1).locator('button').click();
    await expect.poll(() => geloescht.length).toBe(1);
    expect(geloescht[0]).toContain('p2');
    expect(frage).toContain(LANG);
    expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  });
});
