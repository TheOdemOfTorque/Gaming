// Antwortet der Server mit einem Fehler (Pause beim Umzug der Datenbank, Störung), darf die App
// nicht „Noch keine Einträge“ melden: Kinder denken sonst, ihre Ergebnisse seien weg.
// Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS' };
const antwort = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
const PAUSE = { error: 'Die Gruppen machen gerade Pause. Versuch es später nochmal.' };

async function app(page, rangliste, ...oeffnen) {
  await page.route('**/api/**', route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (route.request().url().includes('/api/leaderboard/')) return antwort(route, ...rangliste);
    return antwort(route, { ok: true, challenges: [], ausgehend: [], ergebnisse: [], eingehend: [] });
  });
  await frischerStart(page, { klasse: 4 });
  await page.evaluate(oeffnen => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
    saveState();
    return mpShowLeaderboard(...oeffnen);
  }, oeffnen);
}

for (const status of [500, 503]) {
  test(`Rangliste: bei Antwort ${status} steht dort die Störung`, async ({ page }) => {
    await app(page, [PAUSE, status]);
    await expect(page.locator('#mp-leaderboard-body')).toHaveText('Rangliste konnte nicht geladen werden.');
  });
}

test('Rangliste nach einer Runde: Das eigene Ergebnis bleibt auch bei einer Störung stehen', async ({ page }) => {
  await app(page, [PAUSE, 503], 12, 'einmaleins');
  await expect(page.locator('#mp-leaderboard-body')).toHaveText('Rangliste konnte nicht geladen werden.');
  await expect(page.locator('#mp-own-rank')).toHaveText('Diese Runde: 12 Aufgaben');
  await expect(page.locator('#mp-leaderboard-offline')).toHaveText('');
});

test('Rangliste nach einer Runde mit einzelnen Reihen: Der Hinweis bleibt auch bei einer Störung', async ({ page }) => {
  await app(page, [PAUSE, 503], 12, 'einmaleins', true);
  await expect(page.locator('#mp-leaderboard-offline')).toHaveText('In die Rangliste kommen nur Runden mit allen Reihen.');
});

test('Rangliste: Scheitert die Abfrage des alten Reiters verspätet, bleibt die Liste des neuen stehen', async ({ page }) => {
  await app(page, [{ entries: [] }]);
  await page.evaluate(async () => {
    const echt = window.fetch;
    let scheitern;
    window.fetch = (url, ...rest) => String(url).includes('bereich=einmaleins')
      ? new Promise((_, nein) => { scheitern = () => nein(new TypeError('Netz weg')); }) : echt(url, ...rest);
    const alt = mpShowLeaderboard(null, 'einmaleins');
    await mpShowLeaderboard(null, 'plus');
    scheitern();
    await alt;
  });
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Noch keine Einträge diese Woche');
});

test('Rangliste: eine leere Woche zeigt weiter „Noch keine Einträge“', async ({ page }) => {
  await app(page, [{ entries: [] }]);
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Noch keine Einträge diese Woche');
});

const KIND = { id: 'p1', nickname: 'Anna', created_at: 1 }, KIND2 = { id: 'p2', nickname: 'Ben', created_at: 1 };

// `api` wird bei jeder Anfrage gelesen: So kann die Störung mitten in der Sitzung beginnen.
async function admin(page, api) {
  const meldungen = [];
  page.on('dialog', d => { if (d.type() === 'alert') meldungen.push(d.message()); d.accept().catch(() => {}); });
  await page.route('**/api/**', route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'DELETE') return typeof api.loeschen === 'function' ? api.loeschen(route, 502) : antwort(route, ...(api.loeschen || [{ ok: true, deleted: 0 }]));
    if (url.includes('/api/admin/group/')) return typeof api.gruppe === 'function' ? api.gruppe(route, 502) : antwort(route, ...(api.gruppe || [{ code: 'TEST-0001', name: 'Test', players: [KIND, KIND2] }]));
    if (url.includes('/api/admin/players/')) return antwort(route, ...(api.werte || [{ players: [] }]));
    return antwort(route, ...(api.rangliste || [{ entries: [] }]));
  });
  await page.goto('/1x1-trainer/admin.html');
  await page.fill('#l-code', 'TEST-0001');
  await page.fill('#l-pin', '1234');
  await page.click('button:has-text("Anmelden")');
  return meldungen;
}
const reiter = (page, name) => page.click(`button.tab:has-text("${name}")`);

test('Admin-Seite: Die Rangliste zeigt eine Störung als Fehler', async ({ page }) => {
  await admin(page, { rangliste: [PAUSE, 503] });
  await reiter(page, 'Rangliste');
  await expect(page.locator('#leaderboard-body')).toHaveText('Fehler beim Laden');
});

test('Admin-Seite: Misslingt das Zurücksetzen, steht nicht „0 gelöscht“ da', async ({ page }) => {
  const meldungen = await admin(page, { loeschen: [PAUSE, 503] });
  await reiter(page, 'Rangliste');
  await page.click('button:has-text("Scores zurücksetzen")');
  await expect.poll(() => meldungen).toEqual([`Nicht gelöscht: ${PAUSE.error}`]);
});

test('Admin-Seite: In der Pause liegt es bei der Anmeldung nicht an der PIN', async ({ page }) => {
  await admin(page, { gruppe: [PAUSE, 503] });
  await expect(page.locator('#error')).toHaveText(PAUSE.error);
});

const STOERUNG = 'Der Server hat gerade eine Störung. Versuch es später nochmal.';
const TECHNIK = { error: 'D1_ERROR: no such table: groups: SQLITE_ERROR' };
const html = (route, status) => route.fulfill({ status, contentType: 'text/html', headers: CORS, body: '<h1>Bad gateway</h1>' });

test('Admin-Seite: Technische Fehlertexte des Servers erscheinen bei der Anmeldung nicht', async ({ page }) => {
  await admin(page, { gruppe: [TECHNIK, 500] });
  await expect(page.locator('#error')).toHaveText(STOERUNG);
});

test('Admin-Seite: Auch eine Fehlerseite ohne JSON heißt bei der Anmeldung Störung', async ({ page }) => {
  await admin(page, { gruppe: html });
  await expect(page.locator('#error')).toHaveText(STOERUNG);
});

test('Admin-Seite: Nach zu vielen Versuchen erscheint der Sperrhinweis', async ({ page }) => {
  await admin(page, { gruppe: [{ error: 'zu viele', retryAfter: 600 }, 429] });
  await expect(page.locator('#error')).toHaveText('Zu oft die falsche PIN. Versuch es in 10 Minuten noch einmal.');
});

for (const [name, loeschen, erwartet] of [
  ['technischer Fehlertext', [TECHNIK, 500], STOERUNG],
  ['Fehler ohne Text', [{}, 500], STOERUNG],
  ['Fehlerseite ohne JSON', html, STOERUNG],
  ['abgelehnt ohne Text', [{}, 400], 'Fehler 400'],
]) {
  test(`Admin-Seite: Zurücksetzen, ${name}`, async ({ page }) => {
    const meldungen = await admin(page, { loeschen });
    await reiter(page, 'Rangliste');
    await page.click('button:has-text("Scores zurücksetzen")');
    await expect.poll(() => meldungen).toEqual([`Nicht gelöscht: ${erwartet}`]);
  });
}

test('Admin-Seite: Eine falsche PIN heißt weiter „Falscher Code oder PIN.“', async ({ page }) => {
  await admin(page, { gruppe: [{ error: 'Unauthorized' }, 401] });
  await expect(page.locator('#error')).toHaveText('Falscher Code oder PIN.');
});

test('Admin-Seite: Scheitert nach dem Entfernen das Nachladen, bleiben die anderen Kinder in der Liste', async ({ page }) => {
  const api = {};
  const meldungen = await admin(page, api);
  await expect(page.locator('#players-body')).toContainText('Anna');
  api.gruppe = api.werte = [PAUSE, 503];
  await page.evaluate(() => removePlayer('p1', 'Anna'));
  expect(meldungen).toEqual(['Anna wurde entfernt.']);
  await expect(page.locator('#players-body')).toContainText('Ben');
  await expect(page.locator('#players-body')).not.toContainText('Anna');
});

for (const [name, feld] of [['Reihen-Power', 'reihenpower-container'], ['Nutzung', 'usage-body']]) {
  test(`Admin-Seite: ${name} zeigt eine Störung als Fehler`, async ({ page }) => {
    await admin(page, { werte: [PAUSE, 503] });
    await reiter(page, name);
    await expect(page.locator(`#${feld}`)).toHaveText('Fehler beim Laden.');
  });
}

test('Admin-Seite: Technische Fehlertexte erscheinen beim Löschen einer Gruppe nicht', async ({ page }) => {
  await admin(page, { loeschen: [TECHNIK, 500] });
  await expect(page.locator('#dashboard')).toBeVisible();
  await page.locator('#del-confirm-code').evaluate(e => { e.value = 'TEST-0001'; });
  await page.evaluate(() => adminDeleteGroup());
  await expect(page.locator('#del-error')).toHaveText(STOERUNG);
});

test('Admin-Seite: Technische Fehlertexte erscheinen beim Anlegen einer Gruppe nicht', async ({ page }) => {
  await admin(page, { rangliste: [TECHNIK, 500] }); // POST /api/groups fällt in die allgemeine Antwort
  await page.evaluate(() => {
    for (const [id, wert] of [['c-name', 'Neu'], ['c-code', 'NEU-0001'], ['c-pin', '1234'], ['c-master', 'geheim']]) document.getElementById(id).value = wert;
    return adminCreateGroup();
  });
  await expect(page.locator('#create-error')).toHaveText(STOERUNG);
});

test('Admin-Seite: Eine Erfolgsantwort ohne JSON gilt nicht als gelöscht', async ({ page }) => {
  const meldungen = await admin(page, { loeschen: route => html(route, 200) });
  await reiter(page, 'Rangliste');
  await page.click('button:has-text("Scores zurücksetzen")');
  await expect.poll(() => meldungen).toEqual(['Netzwerkfehler.']);
});
