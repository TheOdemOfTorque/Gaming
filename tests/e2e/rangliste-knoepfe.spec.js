// Spec „Rangliste Knöpfe Design“ (RK1 bis RK18, Testfälle RP1 bis RP30): „Blitz spielen“ und „Zum Duell
// herausfordern“ in der Wochen-Rangliste, die Liste auf einer Karte. Kein echter Netzverkehr: der Server ist nachgebildet, RP2 und das
// Duell in RP4 und RP24 nutzen den echten Server-Code mit einer Datenbank im Speicher.
const { test, expect } = require('./fixtures');
const { frischerStart, zuModus } = require('./helfer/start');
const { laeuft, blitzStarten, pmBlitzStarten } = require('./helfer/runde-starten');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { bildKontrastBereit, pruefeKontrast } = require('./helfer/bild-kontrast');
const { gruppe, oeffne, knopf, laufeBis, aktiv, fordereHeraus, nimmAn, antworte, bisEnde, ruhig } = require('./helfer/duell');

test.use({ serviceWorkers: 'block', timezoneId: 'Europe/Berlin' });

const VERBESSERE = 'Verbessere deinen Platz in der Rangliste';
const HOL = 'Hol dir einen Platz in der Rangliste';
const VORSPRUNG = 'Bau deinen Vorsprung aus';
const OHNE = 'Mit deinen Reihen 1, 2, 5 und 10, noch ohne Rangliste';
const OHNE_GROSS = 'Mit deinen Reihen, noch ohne Rangliste';
const NUR_ALLE = 'In die Rangliste kommen nur Runden mit allen Reihen.';
const SOBALD = 'In die Rangliste kommst du hier, sobald du alle Reihen hast. Bei Plus und Minus zählt deine Runde schon jetzt.';
const KERN = [1, 2, 5, 10];

const HERBST = '2026-12-16T15:00:00+01:00'; // 1. Halbjahr

// ── Nachgebildeter Server ──
const KOPF = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const liste = (...namen) => namen.map((nickname, i) => ({ nickname, correct_count: 30 - i, score: 300 - i }));
async function app(page, { klasse = 5, zeit = HERBST, zusatz = [], einst = {}, blitz = {} } = {}) {
  const s = { posts: [], duelle: [], listen: {}, antwort: null };
  await page.route('**/api/**', async route => {
    const r = route.request(), u = new URL(r.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: KOPF, body: typeof body === 'string' ? body : JSON.stringify(body) }).catch(() => {});
    if (r.method() === 'OPTIONS') return json({});
    if (u.pathname.startsWith('/api/leaderboard/')) {
      const bereich = u.searchParams.get('bereich'), a = s.antwort && await s.antwort(bereich);
      return a ? json(...a) : json({ entries: s.listen[bereich] || [] });
    }
    if (u.pathname === '/api/blitz-runden') s.posts.push(JSON.parse(r.postData()));
    if (u.pathname === '/api/players') return json({ players: [{ nickname: 'Mia' }] });
    return json({ ok: true, eingehend: [], ausgehend: [], ergebnisse: [] });
  });
  await page.clock.install({ time: new Date(zeit) });
  await frischerStart(page, { klasse, name: 'Tom' });
  await page.evaluate(([zusatz, einst, blitz]) => {
    Object.assign(state.mp, { enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Tom', token: 'mock', pendingUploads: [] });
    state.settings.inputMode = 'tap'; state.changelogSeenVersion = '999.0';
    Object.assign(state.settings, einst);
    Object.assign(state.blitzConfig, { verdecken: 0 }, blitz);
    state.profil.zusatz = zusatz;
    saveState();
  }, [zusatz, einst, blitz]);
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  return s;
}
const NUR7 = { alleReihen: false, reihen: [7] };

// ── Wege ──
const seite = page => page.locator('#screen-mp-leaderboard');
const blitzKnopf = page => page.locator('#mp-rangliste-nochmal');
const duellKnopf = page => page.locator('#mp-rangliste-herausfordern');
const unter = page => blitzKnopf(page).locator('small');
const reiter = (page, name) => page.locator('#mp-rangliste-bereiche').getByRole('button', { name, exact: true });
const satz = page => page.locator('#mp-leaderboard-offline');
const geladen = page => expect(page.locator('#mp-leaderboard-body')).not.toContainText('Lade…');
const offenerReiter = page => page.locator('#mp-rangliste-bereiche [aria-pressed="true"]');
async function zurRangliste(page) {
  await page.evaluate(() => showScreen('mp-join'));
  await page.locator('#mp-gruppe-an').getByRole('button', { name: /Rangliste/ }).click();
  await expect(seite(page)).toBeVisible();
}
async function blitzVonRangliste(page) {
  await zurRangliste(page);
  await reiter(page, 'Einmaleins').click();
  await geladen(page);
  await blitzKnopf(page).click();
}
// Aufgaben der laufenden Runde, wie die App sie stellt
const aufgaben = (page, n = 200) => page.evaluate(n => Array.from({ length: n }, () => { const q = makeQuestion(); return { a: q.a, b: q.b, art: q.rechenart }; }), n);
const reihenDer = async page => [...new Set((await aufgaben(page)).map(q => q.a))].sort((a, b) => a - b);
const gespeichert = page => page.evaluate(() => { const b = JSON.parse(localStorage.getItem('henry_einmaleins')).blitzConfig; return { alleReihen: b.alleReihen, reihen: b.reihen }; });
async function bisErgebnis(page, richtig = 1) {
  await laeuft(page);
  if (richtig) await page.locator(`#choice-${await page.evaluate(() => game.q.choices.indexOf(game.q.ans))}`).click();
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect.poll(async () => { await page.clock.runFor(200); return aktiv(page); }).toBe('screen-results');
}
const vonSelbst = page => expect.poll(async () => { await page.clock.runFor(300); return aktiv(page); }).toBe('screen-mp-leaderboard');
async function spiele(page) { await uhrAnhalten(page); await bisErgebnis(page); }
async function startfenster(page) {
  await zuModus(page, 'blitz');
  const gewaehlt = await page.locator('#blitz-reihe-grid .selected').allInnerTexts();
  await expect(page.locator('#blitz-alle-icon')).toHaveText('☐');
  await page.evaluate(() => closeBlitzModal());
  return gewaehlt;
}

// ── Start und Umfang ──
test('RP1: In jedem Reiter steht „Blitz spielen“ zwischen Platz und Liste, „Nochmal“ nirgends', async ({ page }) => {
  const s = await app(page);
  await page.evaluate(() => ranglisteBereiche()).then(b => b.forEach(x => { s.listen[x] = liste('Ben', 'Tom'); }));
  const pruefe = async () => {
    await expect(page.locator('#mp-own-rank')).toBeVisible();
    const lage = await page.evaluate(() => ['mp-own-rank', 'mp-rangliste-nochmal', 'mp-leaderboard-body'].map(id => document.getElementById(id))
      .map((el, i, a) => [i === 0 || !!(a[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING), i === 0 || el.getBoundingClientRect().top >= a[i - 1].getBoundingClientRect().bottom]));
    expect(lage).toEqual([[true, true], [true, true], [true, true]]);
    await expect(blitzKnopf(page).locator('b')).toHaveText('Blitz spielen');
    await expect(seite(page)).not.toContainText(/nochmal/i);
  };
  await zurRangliste(page);
  const namen = await page.locator('#mp-rangliste-bereiche button').allInnerTexts();
  expect(namen).toHaveLength(8);
  for (const n of namen) { await reiter(page, n).click(); await geladen(page); await pruefe(); }
  await blitzVonRangliste(page);
  await spiele(page);
  await vonSelbst(page);
  await geladen(page);
  await pruefe();
});

test('RP2: Nach der 7er-Reihe zählt der Blitz aus der Rangliste (echter Server)', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  await blitzStarten(page, { reihe: 7 });
  await page.evaluate(() => quitGame());
  await page.clock.resume();
  await blitzVonRangliste(page);
  await uhrAnhalten(page);
  await laeuft(page);
  expect((await reihenDer(page)).filter(r => r !== 7).length).toBeGreaterThan(5);
  await bisErgebnis(page);
  await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
  await expect(page.locator('#mp-leaderboard-body .rangliste-eigene')).toContainText('Tom');
  await expect(page.locator('#mp-leaderboard-body .rangliste-umfang')).toHaveText('kleines 1×1');
  await expect(satz(page)).toHaveText('');
  expect(w.db.prepare('SELECT umfang, correct_count FROM blitz_runden').all().map(z => ({ ...z }))).toEqual([{ umfang: 'klein', correct_count: 1 }]);
});

const AUSGAENGE = {
  'zu Ende': async page => { await blitzKnopf(page).click(); await laeuft(page); expect(await gespeichert(page)).toEqual(NUR7); await spiele(page); await vonSelbst(page); await page.clock.resume(); },
  abgebrochen: async page => { await blitzKnopf(page).click(); await laeuft(page); expect(await gespeichert(page)).toEqual(NUR7); await page.evaluate(() => quitGame()); },
  'Auswahl mit Knopf geschlossen': async page => { await page.evaluate(() => { state.settings.inputMode = 'both'; }); await blitzKnopf(page).click(); await page.locator('#input-type-modal').getByRole('button', { name: 'Abbrechen' }).click(); await page.evaluate(() => { state.settings.inputMode = 'tap'; }); },
  'Tipp neben die Auswahl': async page => { await page.evaluate(() => { state.settings.inputMode = 'both'; }); await blitzKnopf(page).click(); await page.locator('#input-type-modal').click({ position: { x: 5, y: 5 } }); await page.evaluate(() => { state.settings.inputMode = 'tap'; }); },
  'neu geladen': async page => { await blitzKnopf(page).click(); await laeuft(page); await page.reload(); await expect(page.locator('#screen-home')).toBeVisible(); },
};
for (const [name, ausgang] of Object.entries(AUSGAENGE)) {
  test(`RP3, RP4: Die 7er-Reihe bleibt gewählt, Runde ${name}`, async ({ page }) => {
    await app(page, { blitz: NUR7 });
    await zurRangliste(page);
    await geladen(page);
    await ausgang(page);
    expect(await gespeichert(page)).toEqual(NUR7);
    expect(await startfenster(page)).toEqual(['7er']);
    await blitzStarten(page);
    expect(await reihenDer(page)).toEqual([7]);
  });
}

test('RP4: Das Duell danach geht mit der 7er-Reihe an den Server', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  await page.evaluate(b => { Object.assign(state.blitzConfig, b, { verdecken: 0 }); saveState(); }, NUR7);
  await blitzVonRangliste(page);
  await laeuft(page);
  await page.evaluate(() => quitGame());
  await fordereHeraus(page, 'Mia');
  expect(await reihenDer(page)).toEqual([7]);
  await antworte(page);
  await bisEnde(page);
  await ruhig(page);
  expect(JSON.parse(w.db.prepare('SELECT reihen_config AS c FROM direct_challenges').get().c)).toMatchObject(NUR7);
});

test('RP5: Auswahl der Antwortart abbrechen führt dorthin zurück, wo das Kind war', async ({ page }) => {
  await app(page, { blitz: NUR7, einst: { inputMode: 'both' } });
  const wahl = page.locator('#input-type-modal'), weg = () => wahl.getByRole('button', { name: 'Abbrechen' }).click();
  const tippen = () => wahl.getByRole('button', { name: /Antippen/ }).click();
  await zurRangliste(page);
  await blitzKnopf(page).click();
  await expect(wahl).toBeVisible();
  await weg();
  expect(await aktiv(page)).toBe('screen-mp-leaderboard');
  await expect(offenerReiter(page)).toHaveText('Einmaleins');
  await expect(page.locator('#blitz-modal')).toBeHidden();
  expect(await page.evaluate(() => !!game.active)).toBe(false);
  await blitzKnopf(page).click();
  await tippen();
  await laeuft(page);
  expect((await reihenDer(page)).length).toBeGreaterThan(5);
  // „Nochmal spielen“
  await spiele(page);
  await page.locator('#results-again-btn').click();
  await expect(wahl).toBeVisible();
  await weg();
  expect(await aktiv(page)).toBe('screen-results');
  await expect(page.locator('#blitz-modal')).toBeHidden();
  await page.locator('#results-again-btn').click();
  await tippen();
  await laeuft(page);
  expect((await reihenDer(page)).length).toBeGreaterThan(5);
  // Von der Einmaleins-Seite: zurück zum Startfenster, und die Runde nimmt wieder die 7er-Reihe
  await page.evaluate(() => quitGame());
  await page.clock.resume();
  await zuModus(page, 'blitz');
  await page.locator('#blitz-start-btn').click();
  await weg();
  await expect(page.locator('#blitz-modal')).toBeVisible();
  await page.locator('#blitz-start-btn').click();
  await tippen();
  await laeuft(page);
  expect(await reihenDer(page)).toEqual([7]);
});

test('RP6: Die besten Runden nennen „alle Reihen“, auch für Kinder mit eingeschränkten Reihen', async ({ page }) => {
  const s = await app(page, { blitz: NUR7 });
  await page.evaluate(() => { state.highScores.blitzListe = [{ score: 9, reihen: [7], alleReihen: false, inputType: 'tap', rechenart: 'mult', datum: '1.12.2026' }]; saveState(); });
  await blitzVonRangliste(page);
  await spiele(page);
  const runden = () => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).highScores.blitzListe.map(r => [r.score, r.alleReihen, r.reihen]));
  expect(await runden()).toEqual([[9, false, [7]], [1, true, []]]);
  await vonSelbst(page);
  await page.clock.resume();
  // Dasselbe Kind in Klasse 2
  await page.evaluate(() => { state.profil.klasse = 2; state.highScores.blitzListe = []; Object.assign(state.blitzConfig, { alleReihen: false, reihen: [5] }); saveState(); });
  await blitzVonRangliste(page);
  await spiele(page);
  expect(await runden()).toEqual([[1, true, []]]);
  expect(s.posts).toHaveLength(1);
});

for (const art of ['tap', 'both']) {
  test(`RP7: „Nochmal spielen“ behält alle Reihen, nach einem Blitz von der Einmaleins-Seite die 7er-Reihe (${art})`, async ({ page }) => {
    const s = await app(page, { blitz: NUR7, einst: { inputMode: art } });
    const waehle = async () => { if (art === 'both') await page.locator('#input-type-modal').getByRole('button', { name: /Antippen/ }).click(); await laeuft(page); };
    await blitzVonRangliste(page);
    await waehle();
    await uhrAnhalten(page);
    for (let i = 1; i <= 3; i++) {
      expect((await reihenDer(page)).length).toBeGreaterThan(5);
      await bisErgebnis(page);
      await expect.poll(() => s.posts.length).toBe(i);
      if (i < 3) { await page.locator('#results-again-btn').click(); await waehle(); }
    }
    expect(s.posts.map(p => p.umfang)).toEqual(['klein', 'klein', 'klein']);
    await page.clock.resume();
    await zuModus(page, 'blitz');
    await page.locator('#blitz-start-btn').click();
    await waehle();
    await spiele(page);
    await page.locator('#results-again-btn').click();
    await waehle();
    expect(await reihenDer(page)).toEqual([7]);
    expect(s.posts).toHaveLength(3);
  });
}

for (const [rechenart, arten] of [['mult', ['mult']], ['div', ['div']], ['gemischt', ['div', 'mult']]]) {
  test(`RP8: Die Rechenart „${rechenart}“ und die übrigen Einstellungen bleiben`, async ({ page }) => {
    await app(page, { klasse: 4, einst: { rechenart: 'both' }, blitz: { ...NUR7, rechenart, verdecken: 2000, ueberspringen: 10 } });
    const vorher = await page.evaluate(() => JSON.stringify(state.blitzConfig));
    await blitzVonRangliste(page);
    await laeuft(page);
    expect([...new Set((await aufgaben(page)).map(q => q.art))].sort()).toEqual(arten);
    expect(await reihenDer(page)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(await page.evaluate(() => JSON.stringify(state.blitzConfig))).toBe(vorher);
  });
}

test('RP8: Mit großem 1×1 kommen alle Reihen bis 20, gemeldet als „gross“', async ({ page }) => {
  const s = await app(page, { klasse: 4, einst: { grosses1x1: true }, blitz: NUR7 });
  await blitzVonRangliste(page);
  await laeuft(page);
  expect((await reihenDer(page)).some(r => r > 10)).toBe(true);
  await spiele(page);
  await expect.poll(() => s.posts.map(p => p.umfang)).toEqual(['gross']);
});

test('RP9: In jedem anderen Reiter öffnet sich die Auswahl des Bereichs, die Runde zählt dort', async ({ page }) => {
  test.setTimeout(120000);
  const s = await app(page);
  const bereiche = await page.evaluate(() => ranglisteBereiche().filter(b => b !== 'einmaleins').map(b => [b, ranglisteName(b)]));
  expect(bereiche).toHaveLength(7);
  for (const [b, name] of bereiche) {
    await zurRangliste(page);
    await reiter(page, name).click();
    await geladen(page);
    await blitzKnopf(page).click();
    // Beim ersten Besuch erklärt der Bereich sich zuerst (nicht bei Plus und Minus).
    if (!['plus', 'minus'].includes(b)) await page.locator('#erklaer-modal').getByRole('button', { name: 'Überspringen' }).click();
    await expect(page.locator('#pm-modal')).toBeVisible();
    await expect(page.locator('#pm-modal-titel')).toContainText(`${name}-Blitz`);
    await page.locator('#pm-start').click();
    await laeuft(page);
    await page.evaluate(() => { game.correct = 1; game.qCount = 1; });
    await uhrAnhalten(page);
    await bisErgebnis(page, 0);
    await vonSelbst(page);
    await expect(offenerReiter(page)).toHaveText(name);
    expect(s.posts.at(-1).bereich).toBe(b);
    await page.clock.resume();
  }
});

// ── Texte ──
test('RP10: Der Text folgt dem Platz in der Liste des offenen Reiters', async ({ page }) => {
  const s = await app(page);
  for (const [einmaleins, plus, t1, t2] of [
    [liste('Tom', 'Ben'), liste('Ben', 'Tom'), VORSPRUNG, VERBESSERE],
    [liste('A', 'B', 'C', 'D', 'Tom'), liste('Tom'), VERBESSERE, VORSPRUNG],
    [liste('Ben'), [], HOL, HOL],
  ]) {
    s.listen = { einmaleins, plus };
    await zurRangliste(page);
    await reiter(page, 'Einmaleins').click();
    await geladen(page);
    await expect(unter(page)).toHaveText(t1);
    await reiter(page, 'Plus').click();
    await geladen(page);
    await expect(unter(page)).toHaveText(t2);
  }
});

test('RP11: Solange die Liste lädt, bei Störung und offline steht dort „Verbessere …“', async ({ page, context }) => {
  const s = await app(page);
  s.listen.einmaleins = liste('Tom');
  const platz1 = async () => { s.antwort = null; await reiter(page, 'Einmaleins').click(); await expect(unter(page)).toHaveText(VORSPRUNG); };
  await zurRangliste(page);
  await platz1();
  let los;
  s.antwort = () => new Promise(r => { los = () => r(null); });
  await reiter(page, 'Einmaleins').click();
  expect(await unter(page).textContent()).toBe(VERBESSERE);
  await expect.poll(() => typeof los).toBe('function');
  los();
  await expect(unter(page)).toHaveText(VORSPRUNG);
  for (const a of [[{ error: 'x' }, 500], ['kein JSON', 200]]) {
    await platz1();
    s.antwort = () => a;
    await reiter(page, 'Einmaleins').click();
    await expect(page.locator('#mp-leaderboard-body')).toHaveText('Rangliste konnte nicht geladen werden.');
    expect(await unter(page).textContent()).toBe(VERBESSERE);
  }
  await platz1();
  await context.setOffline(true);
  await reiter(page, 'Einmaleins').click();
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Offline');
  expect(await unter(page).textContent()).toBe(VERBESSERE);
});

for (const [fall, spaet] of [['mit Einträgen', [{ entries: liste('Ben') }]], ['als Fehler', [{ error: 'x' }, 500]]]) {
  test(`RP12: Die verspätete Antwort des alten Reiters ändert nichts (${fall})`, async ({ page }) => {
    const s = await app(page);
    let los;
    s.listen.plus = liste('Tom', 'Ben');
    s.antwort = b => (b === 'einmaleins' ? new Promise(r => { los = () => r(spaet); }) : null);
    await zurRangliste(page);
    await expect.poll(() => typeof los).toBe('function');
    await reiter(page, 'Plus').click();
    await expect(unter(page)).toHaveText(VORSPRUNG);
    const da = page.waitForResponse(r => r.url().includes('bereich=einmaleins'));
    los();
    await (await da).finished();
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(unter(page)).toHaveText(VORSPRUNG);
    await expect(page.locator('#mp-own-rank')).toHaveText('Du bist auf Platz #1');
    await expect(page.locator('#mp-leaderboard-body tr')).toHaveCount(2);
  });
}

const EINGESCHRAENKT = {
  'Klasse 2 am 31.01.2027': { klasse: 2, zeit: '2027-01-31T15:00:00+01:00' },
  'Klasse 1 am 31.01.2027': { klasse: 1, zusatz: ['einmaleins'], zeit: '2027-01-31T15:00:00+01:00' },
  'Klasse 1 am 03.05.2027': { klasse: 1, zusatz: ['einmaleins'], zeit: '2027-05-03T15:00:00+02:00' },
};
for (const [name, kind] of Object.entries(EINGESCHRAENKT)) {
  test(`RP13: Nur die Reihen des Kindes, vorher steht „noch ohne Rangliste“ (${name})`, async ({ page }) => {
    const s = await app(page, { ...kind, blitz: { alleReihen: false, reihen: [5] } });
    s.antwort = () => new Promise(() => {}); // die Liste lädt noch
    await zurRangliste(page);
    await reiter(page, 'Einmaleins').click();
    expect(await unter(page).textContent()).toBe(OHNE);
    s.antwort = null;
    for (const l of [[], liste('Tom')]) {
      s.listen.einmaleins = l;
      await reiter(page, 'Einmaleins').click();
      await geladen(page);
      await expect(unter(page)).toHaveText(OHNE);
    }
    await reiter(page, 'Plus').click(); // dort zählt die Runde, also steht dort das Gewohnte
    await geladen(page);
    await expect(unter(page)).toHaveText(HOL);
    await reiter(page, 'Einmaleins').click();
    await blitzKnopf(page).click();
    await laeuft(page);
    expect(await reihenDer(page)).toEqual(KERN);
    await spiele(page);
    await vonSelbst(page);
    expect(s.posts).toEqual([]);
    expect(await gespeichert(page)).toEqual({ alleReihen: false, reihen: [5] });
  });
}

test('RP13, RP14: offline und mit großem 1×1', async ({ page, context }) => {
  await app(page, EINGESCHRAENKT['Klasse 2 am 31.01.2027']);
  await context.setOffline(true);
  await zurRangliste(page);
  await reiter(page, 'Einmaleins').click();
  await expect(unter(page)).toHaveText(OHNE);
  await page.evaluate(() => { state.settings.grosses1x1 = true; saveState(); });
  await reiter(page, 'Einmaleins').click();
  await expect(unter(page)).toHaveText(OHNE_GROSS);
});

test('RP15: Ab dem 1. Februar gelten in Klasse 2 alle Reihen, auch wenn die App seit dem 31.01. offen ist', async ({ page }) => {
  const s = await app(page, { klasse: 2, zeit: '2027-01-31T23:50:00+01:00' });
  await zurRangliste(page);
  await reiter(page, 'Einmaleins').click();
  await expect(unter(page)).toHaveText(OHNE);
  await uhrAnhalten(page);
  await page.clock.pauseAt(new Date('2027-02-01T00:00:00+01:00'));
  await zurRangliste(page);
  await geladen(page);
  await expect(unter(page)).toHaveText(HOL);
  await blitzKnopf(page).click();
  await laeuft(page);
  expect(await reihenDer(page)).toHaveLength(10);
  await bisErgebnis(page);
  await expect.poll(() => s.posts.length).toBe(1);
  await vonSelbst(page);
  await geladen(page);
  await expect(satz(page)).toHaveText('');
});

for (const fall of ['online', 'offline', 'Fehler 500']) {
  test(`RP16, RP17: Der Satz für Kinder ohne alle Reihen (${fall})`, async ({ page, context }) => {
    const s = await app(page, EINGESCHRAENKT['Klasse 2 am 31.01.2027']);
    if (fall === 'Fehler 500') s.antwort = () => [{ error: 'x' }, 500];
    // Merkt sich jeden Text, der dort auch nur kurz steht.
    await page.evaluate(() => { window.__saetze = []; const el = document.getElementById('mp-leaderboard-offline'); new MutationObserver(() => window.__saetze.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); });
    if (fall === 'offline') await context.setOffline(true);
    for (const start of [() => blitzVonRangliste(page), () => blitzStarten(page, { anhalten: false })]) {
      await start();
      await spiele(page);
      await vonSelbst(page);
      await geladen(page);
      await expect(offenerReiter(page)).toHaveText('Einmaleins');
      await expect(satz(page)).toHaveText(SOBALD);
      await page.clock.resume();
    }
    expect((await page.evaluate(() => window.__saetze)).filter(t => t.includes('kommen nur'))).toEqual([]);
    await reiter(page, 'Plus').click();
    await geladen(page);
    await expect(satz(page)).toHaveText('');
    await reiter(page, 'Einmaleins').click();
    await geladen(page);
    await expect(satz(page)).toHaveText('');
  });
}

test('RP17: Nach dem Verlassen der Seite und nach einem Plus-Blitz steht kein Satz da, Tom liest den bisherigen', async ({ page }) => {
  await app(page, EINGESCHRAENKT['Klasse 2 am 31.01.2027']);
  await blitzVonRangliste(page);
  await spiele(page);
  await vonSelbst(page);
  await expect(satz(page)).toHaveText(SOBALD);
  await page.clock.resume();
  await knopf(seite(page), '← Gruppe').click();
  await zurRangliste(page);
  await geladen(page);
  await expect(offenerReiter(page)).toHaveText('Einmaleins');
  await expect(satz(page)).toHaveText('');
  await page.evaluate(() => showScreen('home'));
  await pmBlitzStarten(page, 'plus', { anhalten: false });
  await spiele(page);
  await vonSelbst(page);
  await geladen(page);
  await expect(satz(page)).toHaveText('');
  await page.clock.resume();
  await page.evaluate(() => { state.profil.klasse = 5; saveState(); });
  await blitzStarten(page, { reihe: 7 });
  await bisErgebnis(page);
  await vonSelbst(page);
  await expect(satz(page)).toHaveText(NUR_ALLE);
});

// ── Reiter, Duell und Aussehen ──
test('RP18: Kinder ohne alle Reihen beginnen bei Plus, ihre eigene Wahl gilt bis zum Neuladen', async ({ page }) => {
  await app(page, EINGESCHRAENKT['Klasse 2 am 31.01.2027']);
  await zurRangliste(page);
  await expect(offenerReiter(page)).toHaveText('Plus');
  await reiter(page, 'Einmaleins').click();
  await knopf(seite(page), '← Gruppe').click();
  await zurRangliste(page);
  await expect(offenerReiter(page)).toHaveText('Einmaleins');
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  await zurRangliste(page);
  await expect(offenerReiter(page)).toHaveText('Plus');
});
for (const [name, start] of [['Einmaleins', p => blitzStarten(p)], ['Minus', p => pmBlitzStarten(p, 'minus')]]) {
  test(`RP18: Nach einer ersten Runde in ${name} ist ${name} offen und bleibt es`, async ({ page }) => {
    await app(page, EINGESCHRAENKT['Klasse 2 am 31.01.2027']);
    await start(page);
    await bisErgebnis(page);
    await vonSelbst(page);
    await expect(offenerReiter(page)).toHaveText(name);
    await page.clock.resume();
    await zurRangliste(page);
    await expect(offenerReiter(page)).toHaveText(name);
  });
}

test('RP18: Verlässt das Kind die Ergebnisseite, bevor die Rangliste kommt, ist trotzdem der gespielte Bereich offen', async ({ page }) => {
  await app(page, EINGESCHRAENKT['Klasse 2 am 31.01.2027']);
  await blitzStarten(page);
  await bisErgebnis(page);
  await zurRangliste(page); // die Uhr steht, von selbst hat sich noch nichts geöffnet
  await expect(offenerReiter(page)).toHaveText('Einmaleins');
});

test('RP19: Der erste Reiter der anderen Kinder', async ({ page }) => {
  await app(page);
  const kind = async (klasse, erwartet) => {
    await page.evaluate(k => { state.profil.klasse = k; saveState(); }, klasse);
    await zurRangliste(page);
    await expect(offenerReiter(page)).toHaveText(erwartet);
  };
  await kind(5, 'Einmaleins');
  await kind(1, 'Plus');
  await kind(2, 'Plus');
  await kind(3, 'Einmaleins'); // ohne eigene Wahl
  await uhrAnhalten(page);
  await page.clock.pauseAt(new Date('2027-02-01T08:00:00+01:00'));
  await kind(2, 'Einmaleins');
});

test('RP1: Mit „Eintippen“ steht der Cursor nach dem Start aus der Rangliste im Eingabefeld', async ({ page }) => {
  await app(page, { einst: { inputMode: 'type' } });
  await page.evaluate(() => {
    window.vorgehalten = 0;
    const alt = window.tastaturVorhalten;
    window.tastaturVorhalten = (...a) => { window.vorgehalten++; return alt(...a); };
  });
  await zurRangliste(page);
  await blitzKnopf(page).click();
  await laeuft(page);
  await expect(page.locator('#type-answer-input')).toBeFocused();
  // Auf dem iPhone geht die Tastatur nur auf, wenn das Feld schon beim Antippen vorgehalten wird.
  expect(await page.evaluate(() => window.vorgehalten)).toBeGreaterThan(0);
});

test('RP20: „Zum Duell herausfordern“ steht nur im Einmaleins, unter der Liste', async ({ page }) => {
  await app(page);
  await zurRangliste(page);
  const oder = page.getByRole('heading', { name: 'Oder gegen jemanden spielen' });
  const da = async () => {
    await expect(oder).toBeVisible();
    await expect(duellKnopf(page).locator('b')).toHaveText('Zum Duell herausfordern');
    await expect(duellKnopf(page).locator('small')).toHaveText('Beide spielen eine Blitzrunde mit denselben Aufgaben');
    const [l, o, d] = [await page.locator('#mp-leaderboard-body').boundingBox(), await oder.boundingBox(), await duellKnopf(page).boundingBox()];
    expect(o.y).toBeGreaterThanOrEqual(l.y + l.height);
    expect(d.y).toBeGreaterThanOrEqual(o.y + o.height);
  };
  await geladen(page);
  await da();
  for (const name of (await page.locator('#mp-rangliste-bereiche button').allInnerTexts()).slice(1)) {
    await reiter(page, name).click();
    await expect(duellKnopf(page)).toBeHidden();
    await expect(oder).toBeHidden();
  }
  await reiter(page, 'Einmaleins').click();
  await da();
  await duellKnopf(page).click();
  await expect(page.locator('#screen-mp-challenge-send')).toBeVisible();
  await page.evaluate(() => showScreen('mp-join'));
  await expect(knopf(page.locator('#mp-gruppe-an'), 'Jemanden herausfordern')).toBeVisible();
});

test('RP21: Ohne Platz und ohne Runde ist kein leeres Feld zu sehen', async ({ page, context }) => {
  const s = await app(page);
  const platz = page.locator('#mp-own-rank');
  const abstand = () => page.evaluate(() => document.getElementById('mp-rangliste-nochmal').getBoundingClientRect().top - document.getElementById('mp-rangliste-bereiche').getBoundingClientRect().bottom);
  const leer = async () => { await expect(platz).toBeHidden(); expect(await abstand()).toBeLessThan(24); };
  let los;
  s.antwort = () => new Promise(r => { los = () => r(null); });
  await zurRangliste(page);
  await leer();
  await expect.poll(() => typeof los).toBe('function');
  los(); s.antwort = null;
  await geladen(page);
  await leer();
  await blitzKnopf(page).click();
  await spiele(page);
  await vonSelbst(page);
  await expect(platz).toHaveText('Diese Runde: 1 Aufgaben');
  await expect(platz).toBeVisible();
  await page.clock.resume();
  await zurRangliste(page);
  await geladen(page);
  await leer();
  await context.setOffline(true);
  await reiter(page, 'Einmaleins').click();
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Offline');
  await leer();
});

for (const [width, height] of [[320, 568], [390, 760], [734, 343], [1100, 800]]) {
  test(`RP22: ${width}×${height}: Alle Texte passen, Kontrast und Höhe stimmen in jedem Thema`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    const s = await app(page);
    s.listen.einmaleins = liste('Tom', 'Maximiliane-Sophie-Charlotte');
    await zurRangliste(page);
    await geladen(page);
    const passt = () => page.evaluate(() => {
      const fehler = [];
      if (document.documentElement.scrollWidth > innerWidth) fehler.push(`Seite ${document.documentElement.scrollWidth} breit`);
      for (const k of document.querySelectorAll('#screen-mp-leaderboard .btn')) {
        if (!k.offsetParent) continue;
        const r = k.getBoundingClientRect();
        if (r.height < 44) fehler.push(`${k.id} ${r.height} hoch`);
        if (r.left < 0 || r.right > innerWidth) fehler.push(`${k.id} ragt aus dem Bild`);
        const b = document.createRange(); b.selectNodeContents(k);
        for (const t of b.getClientRects()) if (t.width && (t.left < r.left || t.right > r.right || t.top < r.top - 0.5 || t.bottom > r.bottom + 0.5)) fehler.push(`${k.textContent.trim()}: Text ragt heraus`);
      }
      return fehler;
    });
    await bildKontrastBereit(page);
    for (const schrift of [null, 'DejaVu Sans']) {
      if (schrift) await page.addStyleTag({ content: `* { font-family: "${schrift}", Verdana, sans-serif !important; }` });
      for (const thema of ['tag', 'nacht', 'dino']) {
        await page.evaluate(t => { state.settings.hintergrund = t; themaAnwenden(); }, thema);
        for (const t of [VERBESSERE, HOL, VORSPRUNG, OHNE, OHNE_GROSS]) {
          await page.evaluate(([t, satz]) => { document.querySelector('#mp-rangliste-nochmal small').textContent = t; document.getElementById('mp-leaderboard-offline').textContent = satz; }, [t, SOBALD]);
          expect(await passt(), `${thema}, ${schrift}, ${t}`).toEqual([]);
        }
        // Nur der Titel steht frei über dem Hintergrundbild (RK16, eigener Punkt für alle Seitentitel).
        const k = await pruefeKontrast(page, '#screen-mp-leaderboard');
        expect(k.fehler.filter(f => !/^h1\b/.test(f)), thema).toEqual([]);
      }
    }
    await page.evaluate(() => { document.getElementById('mp-leaderboard-offline').textContent = ''; });
    for (const name of await page.locator('#mp-rangliste-bereiche button').allInnerTexts()) {
      await reiter(page, name).click();
      await geladen(page);
      expect(await passt(), name).toEqual([]);
    }
  });
}

test('RP23: Die Vorlesehilfe nennt Name und Untertitel ohne Zeichen, beide Knöpfe starten mit Enter', async ({ page }) => {
  const s = await app(page);
  s.listen.einmaleins = liste('Ben', 'Tom');
  await zurRangliste(page);
  await geladen(page);
  await expect(unter(page)).toHaveText(VERBESSERE);
  await expect(blitzKnopf(page)).toHaveAccessibleName(`Blitz spielen ${VERBESSERE}`);
  await expect(duellKnopf(page)).toHaveAccessibleName('Zum Duell herausfordern Beide spielen eine Blitzrunde mit denselben Aufgaben');
  const baum = await seite(page).ariaSnapshot();
  const stellen = ['button "Blitz spielen', 'table', 'button "Zum Duell'].map(t => baum.indexOf(t));
  expect(stellen.every(i => i >= 0)).toBe(true);
  expect([...stellen].sort((a, b) => a - b)).toEqual(stellen);
  await duellKnopf(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#screen-mp-challenge-send')).toBeVisible();
  await zurRangliste(page);
  await geladen(page);
  await blitzKnopf(page).focus();
  await page.keyboard.press('Enter');
  await laeuft(page);
});

test('RP24: Ein Doppeltipp auf „Blitz spielen“ startet eine Runde', async ({ page }) => {
  const s = await app(page);
  await zurRangliste(page);
  await geladen(page);
  await page.evaluate(() => { window.__starts = 0; const alt = _doStartGame; _doStartGame = (...a) => { window.__starts++; return alt(...a); }; });
  await blitzKnopf(page).dblclick();
  await laeuft(page);
  expect(await page.evaluate(() => window.__starts)).toBe(1);
  await spiele(page);
  await vonSelbst(page);
  expect(s.posts).toHaveLength(1);
});

test('RP24: Ein angenommenes Duell nach einem Blitz aus der Rangliste hat den Umfang des anderen Kindes', async ({ page }) => {
  const w = await gruppe();
  await w.ruf('Mia', 'POST', '/api/challenges', { challengedNickname: 'Tom', seed: 1, seedDate: '2026-12-27', score: 10, correctCount: 1, reihenConfig: { ...NUR7, rechenart: 'mult' } });
  await oeffne(page, w, 'Tom');
  await page.evaluate(() => { Object.assign(state.blitzConfig, { alleReihen: false, reihen: [3], verdecken: 0 }); saveState(); });
  await blitzVonRangliste(page);
  await laeuft(page);
  await page.evaluate(() => quitGame());
  await nimmAn(page, 'Mia');
  expect(await reihenDer(page)).toEqual([7]);
  expect(await gespeichert(page)).toEqual({ alleReihen: false, reihen: [3] });
});

// ── Karte hinter der Liste (RK14 bis RK18) ──
const HINWEIS = 'Hier zählt deine beste Blitz-Runde der Woche.';
const SPAETER = 'Dein Ergebnis kommt später in die Rangliste.';
// Maße und Reihenfolge der Seite, wie sie auf dem Bildschirm ankommen
const karte = page => page.evaluate(() => {
  const $ = id => document.getElementById(id), k = $('mp-rangliste-karte');
  if (!k) return null;
  const r = el => el.getBoundingClientRect(), stil = getComputedStyle(k), kr = r(k), b = r($('mp-rangliste-nochmal'));
  const hinweis = $('mp-rangliste-hinweis'), tabelle = k.querySelector('table'), meldung = $('mp-leaderboard-offline');
  return {
    drin: [hinweis, tabelle, meldung].map(el => k.contains(el)),
    folge: r(hinweis).bottom <= r(tabelle).top && (!meldung.textContent || r(tabelle).bottom <= r(meldung).top),
    breite: Math.abs(kr.width - b.width) <= 1 && Math.abs(kr.left - b.left) <= 1,
    flaeche: stil.backgroundColor !== 'rgba(0, 0, 0, 0)',
    meldungFlaeche: getComputedStyle(meldung).backgroundColor,
    unten: Math.round(kr.bottom - r(meldung.textContent ? meldung : tabelle).bottom - parseFloat(stil.paddingBottom)),
    hinweise: $('screen-mp-leaderboard').innerText.split('Hier zählt deine beste Blitz-Runde der Woche.').length - 1,
  };
});
const GANZ = { drin: [true, true, true], folge: true, breite: true, flaeche: true, meldungFlaeche: 'rgba(0, 0, 0, 0)', unten: 0, hinweise: 1 };
const stehtAufKarte = (page, was) => expect.poll(() => karte(page), was).toEqual(GANZ);

test('RP25: Satz, Tabelle und Meldung stehen in jedem Zustand auf einer Karte', async ({ page, context }) => {
  const s = await app(page);
  const liste8 = liste('Ben', 'Tom');
  await zurRangliste(page);
  for (const [name, bereich] of [['Einmaleins', 'einmaleins'], ['Plus', 'plus'], ['Brüche', 'brueche']]) {
    let los = null;
    const zustand = async (antwort, text) => {
      s.antwort = antwort;
      await reiter(page, name).click();
      await expect(page.locator('#mp-leaderboard-body')).toContainText(text);
      await stehtAufKarte(page, `${name}: ${text}`);
    };
    await zustand(() => new Promise(r => { los = () => r(null); }), 'Lade…');
    s.listen[bereich] = liste8;
    los();
    await expect(page.locator('#mp-leaderboard-body')).toContainText('Ben');
    await stehtAufKarte(page, `${name}: Einträge`);
    s.listen[bereich] = [];
    await zustand(null, 'Noch keine Einträge diese Woche');
    await zustand(() => [{ error: 'x' }, 500], 'Rangliste konnte nicht geladen werden.');
    s.antwort = null; s.listen[bereich] = liste8;
    await reiter(page, name).click();
    await expect(page.locator('#mp-leaderboard-body')).toContainText('Ben');
    await zustand(() => ['kein JSON'], 'Rangliste konnte nicht geladen werden.');
    await context.setOffline(true);
    await zustand(null, 'Offline: keine Rangliste');
    await context.setOffline(false);
  }
});

test('RP26: Die Meldung nach einer Runde steht ohne eigene Fläche unter der Tabelle', async ({ page, context }) => {
  await app(page);
  // 7er-Runde aus dem Startfenster: zählt nicht
  await blitzStarten(page, { reihe: 7 });
  await spiele(page);
  await vonSelbst(page);
  await geladen(page);
  await expect(satz(page)).toHaveText(NUR_ALLE);
  await stehtAufKarte(page, 'nur alle Reihen');
  // offline gespielt
  await page.clock.resume();
  await blitzKnopf(page).click();
  await laeuft(page);
  await context.setOffline(true);
  await spiele(page);
  await vonSelbst(page);
  await expect(satz(page)).toHaveText(SPAETER);
  await stehtAufKarte(page, 'später');
  // ohne Runde bleibt keine leere Stelle
  await page.clock.resume();
  await context.setOffline(false);
  await zurRangliste(page);
  await geladen(page);
  await expect(satz(page)).toHaveText('');
  await stehtAufKarte(page, 'ohne Meldung');
});

test('RP26: Bei Mia steht der Satz zu ihren Reihen auf der Karte', async ({ page }) => {
  await app(page, { klasse: 2, zusatz: ['einmaleins'] });
  await blitzVonRangliste(page);
  await spiele(page);
  await vonSelbst(page);
  await geladen(page);
  await expect(satz(page)).toHaveText(SOBALD);
  await stehtAufKarte(page, 'Mia');
});

for (const [width, height] of [[320, 568], [390, 760], [734, 343], [1100, 800]]) {
  test(`RP27 und RP28: ${width}×${height}: Alles auf der Karte ist lesbar, und nichts ragt heraus`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height });
    const s = await app(page);
    // Platz 1 bis 8, die eigene Zeile mitten darin, der längste Name ohne Leerzeichen, große Zahlen
    s.listen.einmaleins = ['W'.repeat(20), 'Ben', 'Tom', 'Maximiliane-Sophie', 'Lina', 'Ida', 'Emil', 'Mia'].map((nickname, i) => ({
      nickname, correct_count: 188 - i, score: 9876 - i, umfang: i % 2 ? 'klein' : 'gross', offline_played: i === 0 || i === 2 }));
    await zurRangliste(page);
    await expect(page.locator('#mp-leaderboard-body tr')).toHaveCount(8);
    const ragt = () => page.evaluate(() => {
      const fehler = [], k = document.getElementById('mp-rangliste-karte'), kr = k.getBoundingClientRect(), stil = getComputedStyle(k);
      if (document.documentElement.scrollWidth > innerWidth) fehler.push(`Seite ${document.documentElement.scrollWidth} breit`);
      if (kr.left < 0 || kr.right > innerWidth) fehler.push('Karte ragt aus dem Bild');
      for (const el of [k, ...k.querySelectorAll('*')]) if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth && getComputedStyle(el).display !== 'inline') fehler.push(`${el.tagName} lässt sich schieben`);
      for (const z of k.querySelectorAll('th, td, #mp-rangliste-hinweis, #mp-leaderboard-offline')) {
        const zr = z.getBoundingClientRect(), b = document.createRange(); b.selectNodeContents(z);
        for (const t of b.getClientRects()) if (t.width && (t.left < Math.max(zr.left, kr.left + parseFloat(stil.paddingLeft) / 2) - 0.5 || t.right > Math.min(zr.right, kr.right - parseFloat(stil.paddingRight) / 2) + 0.5)) fehler.push(`${z.textContent.trim()} ragt heraus`);
      }
      return fehler;
    });
    await bildKontrastBereit(page);
    for (const schrift of [null, 'DejaVu Sans']) {
      if (schrift) await page.addStyleTag({ content: `* { font-family: "${schrift}", Verdana, sans-serif !important; }` });
      for (const thema of ['tag', 'nacht', 'dino']) {
        await page.evaluate(t => { state.settings.hintergrund = t; themaAnwenden(); }, thema);
        for (const t of [SPAETER, NUR_ALLE, SOBALD]) {
          await page.evaluate(t => { document.getElementById('mp-leaderboard-offline').textContent = t; }, t);
          expect(await ragt(), `${thema}, ${schrift}, ${t}`).toEqual([]);
          const k = await pruefeKontrast(page, '#mp-rangliste-karte');
          expect(k.fehler, `${thema}, ${t}`).toEqual([]);
          expect(k.geprueft, 'Texte auf der Karte').toBeGreaterThan(30);
        }
      }
    }
  });
}

test('RP29: Reihenfolge der Seite, auf dem Bildschirm und für die Vorlesehilfe', async ({ page }) => {
  const s = await app(page);
  s.listen.einmaleins = s.listen.plus = liste('Ben', 'Tom');
  await zurRangliste(page);
  for (const [name, ids] of [['Einmaleins', ['mp-rangliste-karte', 'mp-rangliste-duell']], ['Plus', ['mp-rangliste-karte']]]) {
    await reiter(page, name).click();
    await expect(page.locator('#mp-leaderboard-body')).toContainText('Ben');
    await expect(page.locator('#mp-own-rank')).toBeVisible();
    const lage = await page.evaluate(ids => ids.map(id => document.getElementById(id)?.getBoundingClientRect()).map((r, i, a) => !!r && (i === 0 || r.top >= a[i - 1].bottom)),
      ['mp-leaderboard-title', 'mp-rangliste-bereiche', 'mp-own-rank', 'mp-rangliste-nochmal', ...ids]);
    expect(lage, name).toEqual(lage.map(() => true));
    const baum = await seite(page).ariaSnapshot();
    const stellen = ['Rangliste dieser Woche', 'button "Einmaleins"', 'Du bist auf Platz', 'button "Blitz spielen', HINWEIS, 'table', ...(ids.length > 1 ? ['button "Zum Duell'] : [])].map(t => baum.indexOf(t));
    expect(stellen.every(i => i >= 0), baum).toBe(true);
    expect([...stellen].sort((a, b) => a - b), baum).toEqual(stellen);
  }
});

test('RP30: Beim schnellen Wechsel bleiben Karte und Satz stehen, eine späte Antwort ändert nichts', async ({ page }) => {
  const s = await app(page);
  let spaet;
  s.antwort = bereich => bereich === 'einmaleins' ? new Promise(r => { spaet = () => r([{ entries: liste('Zoe') }]); }) : null;
  s.listen.plus = liste('Ben', 'Tom');
  await zurRangliste(page);
  await expect.poll(() => typeof spaet).toBe('function');
  await stehtAufKarte(page, 'lädt');
  await reiter(page, 'Plus').click();
  await expect(page.locator('#mp-leaderboard-body')).toContainText('Ben');
  const da = page.waitForResponse(r => r.url().includes('bereich=einmaleins'));
  spaet();
  await (await da).finished();
  await page.evaluate(() => new Promise(r => setTimeout(r)));
  await expect(page.locator('#mp-leaderboard-body')).not.toContainText('Zoe');
  await stehtAufKarte(page, 'Plus');
  await expect(offenerReiter(page)).toHaveText('Plus');
});
