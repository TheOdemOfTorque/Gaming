// Blitz-Rangliste je Bereich für eine Woche (Marco, 14.12.2026):
// - jede Blitz-Runde wird gemeldet, in jedem Bereich (Einmaleins, Plus, Minus, Klasse 5/6);
// - jede Runde hat zufällige Aufgaben, die App holt keine Tagesfolge mehr;
// - die Rangliste zeigt je Bereich die beste Runde der Woche, sortiert nach richtigen Aufgaben.
// Kein echter Netzverkehr: der Server ist gemockt.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');
const { blitzMinuteAblaufen, uhrBis } = require('./helfer/uhr-schritte');
// Starts wie das Kind (Karte, Dialog, Start-Knopf). Die Uhr der Seite hält direkt vor dem Start-Tipp an
// und läuft danach nur noch in Schritten (runFor, blitzMinuteAblaufen, uhrBis): keine Echtzeit-Rennen.
const { blitzStarten, pmBlitzStarten } = require('./helfer/runde-starten');

// Feste Uhr und Zeitzone für alle Tests der Datei: Mittwoch, 16.12.2026, 0:30 Uhr in Berlin. In UTC
// ist es dann noch Dienstag, der 15.12. Die Runde muss mit dem UTC-Datum gemeldet werden (der Server
// rechnet die Woche in UTC); eine App, die das lokale Datum meldet, fällt so auf.
const JETZT = new Date('2026-12-16T00:30:00+01:00');
test.use({ timezoneId: 'Europe/Berlin' });

let api, unmocked;
test.beforeEach(async ({ page }) => {
  // Beobachtet fetch in der Seite (die App selbst bleibt unverändert):
  // - zählt jeden Abruf der Rangliste sofort beim Aufruf (der Mock unten sieht eine Anfrage erst etwas
  //   später, dieser Zähler fängt auch einen Abruf, der gerade erst losging);
  // - merkt sich die Seiten-Uhr, wenn die Antwort auf die Meldung einer Runde ankommt.
  await page.addInitScript(() => {
    const echtesFetch = window.fetch;
    window.__ranglisteAbrufe = 0;
    window.__meldungBeantwortet = null;
    window.fetch = function (url, ...rest) {
      if (String(url).includes('/api/leaderboard/')) window.__ranglisteAbrufe++;
      const antwort = echtesFetch.call(this, url, ...rest);
      if (!String(url).includes('/api/blitz-runden')) return antwort;
      return antwort.then((r) => { window.__meldungBeantwortet = Date.now(); return r; });
    };
  });
  // zurueckhalten: die Antwort auf die Meldung (POST /api/blitz-runden) wartet in api.wartend, bis der
  // Test sie mit meldungBeantworten schickt. Sonst antwortet der Mock sofort.
  api = { calls: [], posts: [], eintraege: [], zurueckhalten: false, wartend: [] };
  unmocked = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    api.calls.push(`${req.method()} ${u.pathname}${u.search}`);
    const json = (obj, status = 200) => route.fulfill({ status, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(obj) });
    if (u.pathname === '/api/blitz-runden') {
      api.posts.push(JSON.parse(req.postData()));
      if (api.zurueckhalten) { api.wartend.push(() => json({ ok: true })); return; }
      return json({ ok: true });
    }
    if (u.pathname.startsWith('/api/leaderboard/')) {
      return json({ von: '2026-12-14', bis: '2026-12-20', bereich: u.searchParams.get('bereich'), entries: api.eintraege });
    }
    if (u.pathname === '/api/challenges/stand') return json({ eingehend: [], ausgehend: [], ergebnisse: [] });
    if (u.pathname === '/api/freunde') return json({ error: 'x', code: 'freunde_zustimmung_fehlt' }, 403);
    if (u.pathname === '/api/sessions' || u.pathname === '/api/progress') return json({ ok: true });
    unmocked.push(`${req.method()} ${u.pathname}`);
    return json({ error: 'nicht gemockt' }, 501);
  });
});
test.afterEach(() => { expect(unmocked, 'API-Aufrufe ohne Mock').toEqual([]); });

async function eingeloggt(page, klasse = 5) {
  await page.clock.install({ time: JETZT }); // vor dem ersten Laden, die Uhr läuft ab hier normal weiter
  await frischerStart(page, { klasse });
  await page.evaluate(() => {
    state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
    state.settings.inputMode = 'tap';
    state.blitzConfig.verdecken = 0;
    saveState();
  });
}

// Blitz bis zum Ende, mit angehaltener Uhr (Start mit blitzStarten/pmBlitzStarten oder „Blitz spielen“).
// Je richtige Antwort: Knopf antippen, die Rückmeldung (0,6 s) über die Uhr laufen lassen, dann steht
// genau die nächste Aufgabe offen. Danach läuft die Minute ab (blitzMinuteAblaufen, Ergebnis-Bildschirm).
// Die Antwort auf die Meldung hält der Mock zurück: die Rangliste darf erst genau 1,5 s Seiten-Uhr nach
// dieser Antwort erscheinen (#20: sonst zeigt sie den Stand vor der Meldung).
// Endet, wenn die Rangliste genau einmal neu abgerufen wurde, auch 3 s Seiten-Uhr später nicht öfter.
async function blitzZuEnde(page, richtige = 1) {
  const vorher = rangliste().length;
  const vorherSeite = await page.evaluate(() => window.__ranglisteAbrufe);
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  expect(await page.evaluate(() => !!(game.active && game.q && !game.answered)), 'erste Aufgabe offen').toBe(true);
  for (let i = 1; i <= richtige; i++) {
    const knopf = await page.evaluate(() => game.q.choices.findIndex(v => v === game.q.ans));
    expect(knopf, 'richtige Antwort unter den Knöpfen').toBeGreaterThanOrEqual(0);
    await page.locator(`#choice-${knopf}`).click();
    await page.clock.runFor(600);
    expect(await page.evaluate(() => ({ correct: game.correct, qCount: game.qCount, offen: !!(game.active && game.q && !game.answered) })))
      .toEqual({ correct: i, qCount: i, offen: true });
  }
  await bildschirmZeitenMerken(page);
  api.zurueckhalten = true;
  await page.evaluate(() => { window.__meldungBeantwortet = null; });
  await blitzMinuteAblaufen(page);
  // Die Meldung ist unterwegs, ihre Antwort steht aus (die Uhr der Seite steht ab hier still).
  await expect.poll(() => api.wartend.length).toBe(1);
  await page.clock.runFor(5000);
  expect(await page.evaluate(ranglisteOffen), 'keine Rangliste, solange die Meldung unbeantwortet ist').toBe(false);
  api.zurueckhalten = false;
  await api.wartend.shift()();
  // Warten in Echtzeit, bis die Antwort in der Seite angekommen ist; die Seiten-Uhr steht dabei.
  await expect.poll(() => page.evaluate(() => window.__meldungBeantwortet)).not.toBeNull();
  await page.clock.runFor(1499);
  expect(await page.evaluate(ranglisteOffen), '1499 ms nach der Antwort noch keine Rangliste').toBe(false);
  await page.clock.runFor(1);
  expect(await page.evaluate(ranglisteOffen), 'genau 1500 ms nach der Antwort die Rangliste').toBe(true);
  expect(await page.evaluate(() => window.__erschienen['screen-mp-leaderboard'] - window.__meldungBeantwortet)).toBe(1500);
  await expect.poll(() => rangliste().length).toBe(vorher + 1);
  // Später kommt kein zweiter Abruf dazu (auch nicht über einen Zeitgeber der Seite).
  await page.clock.runFor(3000);
  expect(await page.evaluate(() => window.__ranglisteAbrufe)).toBe(vorherSeite + 1);
  expect(rangliste().length).toBe(vorher + 1);
}
const rangliste = () => api.calls.filter(c => c.startsWith('GET /api/leaderboard/'));
// Merkt sich die Seiten-Uhr (Date.now der Seite) in dem Moment, in dem der Ergebnis-Bildschirm bzw. die
// Rangliste erscheint. So lässt sich der Abstand messen, egal in welchem Uhrschritt das Rundenende lag.
async function bildschirmZeitenMerken(page) {
  await page.evaluate(() => {
    window.__erschienen = {};
    for (const id of ['screen-results', 'screen-mp-leaderboard']) {
      const el = document.getElementById(id);
      new MutationObserver(() => {
        if (el.classList.contains('active') && !(id in window.__erschienen)) window.__erschienen[id] = Date.now();
      }).observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });
}
const ranglisteNach = async (page) => page.evaluate(() =>
  window.__erschienen['screen-mp-leaderboard'] - window.__erschienen['screen-results']);
const ranglisteOffen = () => document.getElementById('screen-mp-leaderboard').classList.contains('active');

const param = (call, name) => new URL('https://x' + call.split(' ')[1]).searchParams.get(name);

// Rangliste ohne gespielte Runde öffnen, wie das Kind: Startseite → Mehrspieler-Karte → Gruppen-Seite →
// „Rangliste“. Auf der Gruppen-Seite steht die Karte schon da.
async function ranglisteUeberKnopf(page) {
  const gruppe = page.locator('#mp-gruppe-an');
  if (!(await gruppe.isVisible())) await page.click('#mp-home-card');
  await gruppe.getByRole('button', { name: /Rangliste/ }).click();
  await expect(page.locator('#screen-mp-leaderboard')).toHaveClass(/active/);
}

test('Einmaleins-Blitz: Runde wird gemeldet, ohne Tagesfolge, Rangliste Einmaleins', async ({ page }) => {
  await eingeloggt(page);
  await blitzStarten(page);
  await blitzZuEnde(page);
  expect(api.calls.some(c => c.includes('/api/challenge/today'))).toBe(false);
  expect(api.calls.some(c => c.startsWith('POST /api/scores'))).toBe(false);
  expect(api.posts).toHaveLength(1);
  // 16.12., 0:30 Uhr in Berlin (JETZT) plus eine Blitz-Minute: in UTC noch der 15.12.
  expect(api.posts[0]).toMatchObject({ bereich: 'einmaleins', datum: '2026-12-15',
    offlinePlayed: false, correctCount: 1 });
  const r = rangliste().at(-1);
  expect(param(r, 'zeitraum')).toBe('woche');
  expect(param(r, 'bereich')).toBe('einmaleins');
  await expect(page.locator('#mp-leaderboard-title')).toHaveText('⚡ Rangliste dieser Woche');
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Einmaleins');
});

test('zweite Runde am selben Tag wird auch gemeldet, mit neuen Aufgaben', async ({ page }) => {
  await eingeloggt(page);
  await blitzStarten(page);
  const aufgabe = () => page.evaluate(() => `${game.q.display} | ${game.q.choices.join(' ')}`);
  const erste = await aufgabe();
  await blitzZuEnde(page);
  // Zweite Runde wie das Kind: „Blitz spielen“ in der Einmaleins-Rangliste startet sofort den nächsten Blitz.
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Einmaleins');
  await page.click('#screen-mp-leaderboard button:has-text("Blitz spielen")');
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  const zweite = await aufgabe();
  await blitzZuEnde(page);
  expect(api.posts).toHaveLength(2);
  expect(zweite).not.toBe(erste); // Aufgabe samt Reihenfolge der Antworten: zufällig gleich fast nie
});

test('Plus-Blitz: Runde wird mit Bereich Plus gemeldet, Rangliste Plus, „Blitz spielen“ startet Plus', async ({ page }) => {
  await eingeloggt(page);
  await pmBlitzStarten(page, 'plus');
  await blitzZuEnde(page);
  expect(api.posts.map(p => p.bereich)).toEqual(['plus']);
  expect(param(rangliste().at(-1), 'bereich')).toBe('plus');
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Plus');
  await page.click('#screen-mp-leaderboard button:has-text("Blitz spielen")');
  await expect(page.locator('#pm-modal')).toHaveClass(/active/);
  await expect(page.locator('#pm-modal-titel')).toContainText('Plus-Blitz');
});

test('Reiter je Bereich: Klasse 5 sieht alle acht, ein Tipp lädt die Liste des Bereichs', async ({ page }) => {
  await eingeloggt(page, 5);
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-rangliste-bereiche button')).toHaveText(
    ['Einmaleins', 'Plus', 'Minus', 'Quadratzahlen', 'Dezimalzahlen', 'Brüche', 'Bruchrechnen', 'Dezimalbrüche']);
  await page.click('#mp-rangliste-bereiche button:has-text("Minus")');
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Minus');
  // Der Abruf folgt dem Tipp asynchron: warten, bis die Minus-Liste angefragt ist.
  await expect.poll(() => param(rangliste().at(-1), 'bereich')).toBe('minus');
});

test('Reiter je Bereich: Klasse 1 öffnet die Rangliste im Reiter Plus und sieht genau Plus und Minus', async ({ page }) => {
  // Klasse 1 hat kein Einmaleins (Klassenkonzept): auch die Karte „Rangliste“ der Gruppe
  // darf keinen Einmaleins-Reiter und kein „Zum Duell herausfordern“ zeigen.
  await eingeloggt(page, 1);
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-rangliste-bereiche button')).toHaveText(['Plus', 'Minus']);
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Plus');
  await expect(page.locator('#mp-rangliste-herausfordern')).toBeHidden();
  // Genau ein Abruf (der Abruf folgt dem Öffnen asynchron), und zwar für Plus.
  await expect.poll(() => rangliste().length).toBe(1);
  expect(param(rangliste()[0], 'bereich')).toBe('plus');
});

// Gegenprobe zum Fix für Klasse 1: ein gemerkter, gültiger Bereich bleibt beim Öffnen über den Knopf erhalten.
test('Klasse 5: zuletzt gewählter Reiter Minus bleibt beim erneuten Öffnen über den Knopf aktiv', async ({ page }) => {
  await eingeloggt(page, 5);
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Einmaleins');
  await page.click('#mp-rangliste-bereiche button:has-text("Minus")');
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Minus');
  await page.click('#screen-mp-leaderboard .zurueck-oben'); // „← Gruppe“
  await expect(page.locator('#screen-mp-join')).toHaveClass(/active/);
  const ab = rangliste().length;
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Minus');
  await expect(page.locator('#mp-rangliste-herausfordern')).toBeHidden();
  await expect.poll(() => rangliste().length).toBe(ab + 1);
  expect(param(rangliste().at(-1), 'bereich')).toBe('minus');
});

// Mit den Reihen 1, 2, 5 und 10 zählt im Einmaleins noch keine Runde: Es beginnt bei Plus (RK10).
test('Klasse 1 mit Zusatz Einmaleins: die Rangliste öffnet im Reiter Plus', async ({ page }) => {
  await eingeloggt(page, 1);
  await page.evaluate(() => { state.profil = Object.assign({}, state.profil, { zusatz: ['einmaleins'] }); saveState(); });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-rangliste-bereiche button')).toHaveText(['Einmaleins', 'Plus', 'Minus']);
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Plus');
  await expect.poll(() => rangliste().length).toBe(1);
  expect(param(rangliste()[0], 'bereich')).toBe('plus');
});

test('Spalten: richtige Aufgaben zuerst, dann Punkte', async ({ page }) => {
  await eingeloggt(page);
  api.eintraege = [
    { nickname: 'Lina', score: 130, correct_count: 14 },
    { nickname: 'Test', score: 150, correct_count: 12 },
  ];
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#screen-mp-leaderboard thead th')).toHaveText(['#', 'Name', 'Aufgaben', 'Punkte']);
  await expect(page.locator('#mp-leaderboard-body tr').first().locator('td')).toHaveText(['🥇', 'Lina', '14', '130']);
  await expect(page.locator('#mp-own-rank')).toHaveText('Du bist auf Platz #2');
});

test('nach einer Runde unter dem Wochenbestwert: Platz und beide Aufgabenzahlen', async ({ page }) => {
  await eingeloggt(page);
  api.eintraege = [{ nickname: 'Test', score: 120, correct_count: 12 }];
  // Diesen Satz sieht das Kind nur nach einer Runde: also eine echte Runde mit 9 richtigen Aufgaben.
  await blitzStarten(page);
  await blitzZuEnde(page, 9);
  await expect(page.locator('#mp-own-rank')).toHaveText('Platz #1 von 1 · diese Runde 9 Aufgaben, deine beste 12');
});

test('neuer Wochenbestwert: Platz und Aufgaben', async ({ page }) => {
  await eingeloggt(page);
  api.eintraege = [{ nickname: 'Test', score: 120, correct_count: 12 }];
  // Eine echte Runde mit 12 richtigen Aufgaben, so viele wie der Wochenbestwert des Servers.
  await blitzStarten(page);
  await blitzZuEnde(page, 12);
  await expect(page.locator('#mp-own-rank')).toHaveText('Platz #1 von 1 · 12 Aufgaben 🎯');
});

test('leere Woche: „Noch keine Einträge diese Woche“', async ({ page }) => {
  await eingeloggt(page);
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Noch keine Einträge diese Woche');
});

test('offline gespielt: Runde wartet und wird später an /api/blitz-runden geschickt', async ({ page, context }) => {
  await eingeloggt(page);
  await context.setOffline(true);
  await pmBlitzStarten(page, 'minus');
  await bildschirmZeitenMerken(page);
  await blitzMinuteAblaufen(page);
  // Offline legt die App die Runde schon beim Rundenende zurück (ohne Netz, ohne Warten).
  expect(await page.evaluate(() => state.mp.pendingUploads.length)).toBe(1);
  // Ohne Netz gibt es nichts abzuwarten: die Rangliste folgt genau 1,5 s Seiten-Uhr nach dem Ergebnis.
  await uhrBis(page, ranglisteOffen, { schrittMs: 100 });
  expect(await ranglisteNach(page)).toBe(1500);
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Offline');
  expect(rangliste()).toEqual([]);
  // Für das Neuladen die Uhr wieder in Echtzeit laufen lassen (Zeitgeber beim Start der App).
  await page.clock.resume();
  expect(await page.evaluate(() => state.mp.pendingUploads[0])).toMatchObject({ type: 'blitz-runden', payload: { bereich: 'minus', offlinePlayed: true } });
  await context.setOffline(false);
  // Wieder online: beim nächsten Öffnen der App schickt sie die wartende Runde ab.
  expect(api.posts).toEqual([]);
  await page.reload();
  await expect.poll(() => api.posts.map(p => p.bereich)).toEqual(['minus']);
  expect(api.posts[0]).toMatchObject({ offlinePlayed: true });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads)).toEqual([]);
});

test('„Zum Duell herausfordern“ nur im Reiter Einmaleins', async ({ page }) => {
  await eingeloggt(page);
  // Klasse 5 öffnet über den Knopf im Reiter Einmaleins: dort ist „Zum Duell herausfordern“ da,
  // im Reiter Plus nicht, und zurück im Reiter Einmaleins wieder.
  await ranglisteUeberKnopf(page);
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Einmaleins');
  await expect(page.locator('#mp-rangliste-herausfordern')).toBeVisible();
  await page.click('#mp-rangliste-bereiche button:has-text("Plus")');
  await expect(page.locator('#mp-rangliste-bereiche [aria-pressed="true"]')).toHaveText('Plus');
  await expect(page.locator('#mp-rangliste-herausfordern')).toBeHidden();
  await page.click('#mp-rangliste-bereiche button:has-text("Einmaleins")');
  await expect(page.locator('#mp-rangliste-herausfordern')).toBeVisible();
});

// Handy-Breite (Befund iPhone-Projekt, 18.12.2026): Ab Klasse 5 hat die Rangliste 7 Reiter. Die Leiste
// muss im Bild bleiben und selbst seitlich scrollen; vorher war sie 776 px breit, begann bei x = −191,
// und „Einmaleins“ und „Plus“ ließen sich nicht erreichen.
test.describe('Reiterleiste auf Handy-Breite', () => {
  test.use({ viewport: { width: 393, height: 659 } });
  test('Klasse 5: Leiste bleibt im Bild, scrollt selbst, jeder Reiter ist erreichbar', async ({ page }) => {
    await eingeloggt(page, 5);
    await ranglisteUeberKnopf(page);
    const leiste = page.locator('#mp-rangliste-bereiche');
    await expect(leiste.locator('button')).toHaveCount(8);
    // Erst in den Reiter Plus wechseln, damit der Tipp auf „Einmaleins“ am Ende etwas ändert.
    await leiste.locator('button[data-bereich="plus"]').click();
    await expect(page.locator('#mp-rangliste-herausfordern')).toBeHidden();
    const m = await leiste.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { links: r.left, rechts: r.right, breite: innerWidth, seite: document.documentElement.scrollWidth,
        scrollt: el.scrollWidth > el.clientWidth };
    });
    expect(m.links, 'Leiste beginnt nicht links außerhalb').toBeGreaterThanOrEqual(0);
    expect(m.rechts, 'Leiste endet nicht rechts außerhalb').toBeLessThanOrEqual(m.breite);
    expect(m.seite, 'Seite wird nicht breiter als der Bildschirm').toBeLessThanOrEqual(m.breite);
    expect(m.scrollt, 'die Leiste selbst scrollt seitlich').toBe(true);
    // Jeden der 8 Reiter (über data-bereich, nicht über den Text) in die Leiste scrollen: er liegt dann ganz im Bild.
    const bereiche = await leiste.locator('button').evaluateAll(bs => bs.map(b => b.dataset.bereich));
    for (const b of bereiche) {
      const knopf = leiste.locator(`button[data-bereich="${b}"]`);
      await knopf.scrollIntoViewIfNeeded();
      const r = await knopf.boundingBox();
      expect(r.x, `${b}: links im Bild`).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width, `${b}: rechts im Bild`).toBeLessThanOrEqual(m.breite);
    }
    await leiste.locator('button[data-bereich="einmaleins"]').click();
    await expect(page.locator('#mp-rangliste-herausfordern')).toBeVisible();
  });
});
