// Duell mit gleichen Aufgaben (Spec „Duell mit gleichen Aufgaben Design“, D1 bis D13).
// Zwei Kinder, zwei Seiten: Das erste fordert über die Oberfläche heraus, die Seite des zweiten bekommt
// genau das, was die App an den Server geschickt hat, und nimmt über den Knopf an.
// Der Server selbst (D14) wird in tests/unit/duell-aufgaben.test.js geprüft.
const { test, expect } = require('./fixtures');
const { frischerStart, zuModus } = require('./helfer/start');
const { laeuft } = require('./helfer/runde-starten');
const { wieVersion219 } = require('./helfer/antworten-219');

const API = 'https://1x1-api.marco-moebus.workers.dev';
const DEZEMBER = '2026-12-28T12:00:00', FEBRUAR = '2027-02-01T12:00:00';
const ALLE = { alleReihen: true, reihen: [], rechenart: 'mult' };

// Seite mit angemeldetem Kind. blitz und settings ergänzen den Spielstand vor dem Neuladen.
async function kind(browser, { klasse, datum = DEZEMBER, blitz = {}, settings = {}, reiheMax = {}, eingang = [], alt = false, zufall = null }) {
  // Service Worker aus: sonst gehen Anfragen an page.route vorbei.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.addInitScript(() => { window.__pwThema = 'tag'; });
  if (zufall !== null) await context.addInitScript(z => { Math.random = () => z; }, zufall);
  if (alt) await wieVersion219(context);
  const page = await context.newPage();
  const post = {};
  const json = (body) => ({ contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(`${API}/**`, route => {
    const pfad = new URL(route.request().url()).pathname;
    if (route.request().method() === 'POST') (post[pfad] = post[pfad] || []).push(route.request().postDataJSON());
    if (pfad === '/api/challenges/stand') return route.fulfill(json({ eingehend: eingang, ausgehend: [], ergebnisse: [] }));
    if (pfad === '/api/players') return route.fulfill(json({ players: [{ nickname: 'Ben' }] }));
    if (pfad.endsWith('/respond')) return route.fulfill(json({ result: 'won', myScore: 1, theirScore: 1, myCorrect: 1, theirCorrect: 1, theirNickname: 'Anna' }));
    return route.fulfill(json({ ok: true, id: 'neu', leaderboard: [] }));
  });
  await page.clock.install({ time: new Date(datum) });
  await frischerStart(page, { klasse });
  await page.evaluate(({ blitz, settings, reiheMax }) => {
    Object.assign(state.blitzConfig, blitz);
    Object.assign(state.settings, { inputMode: 'tap' }, settings);
    Object.assign(state.settings.reiheMax, reiheMax);
    Object.assign(state.mp, { enabled: true, groupCode: 'G', nickname: 'Kind', token: 't', pendingUploads: [] });
    state.changelogSeenVersion = '999.0';
    saveState();
  }, { blitz, settings, reiheMax });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  return { page, post, context };
}

// Die ersten 40 Aufgaben der laufenden Runde: Aufgabentext und die vier Antworten in ihrer Reihenfolge.
// Die erste steht schon da, die weiteren zieht die App selbst (nextQuestion).
function vierzig(page) {
  return page.evaluate(() => {
    const folge = [];
    for (let i = 0; i < 40; i++) {
      folge.push([game.q.display, game.q.choices.join(' ')].join(' | '));
      nextQuestion();
    }
    return folge;
  });
}

// Eine Aufgabe richtig lösen und die Uhr der Runde ablaufen lassen.
async function rundeBeenden(page) {
  const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  await page.locator(`#choice-${idx}`).click();
  await page.evaluate(() => { game.timeLeft = 1; });
  await page.clock.runFor(2000);
  await expect.poll(() => page.evaluate(() => game.active)).toBe(false);
}

async function herausfordern(browser, wer) {
  const { page, post, context } = await kind(browser, wer);
  await page.evaluate(() => { window.zufallsSeed = () => 4711; showScreen('mp-challenge-send'); });
  await page.locator('#challenge-player-list button', { hasText: 'Ben' }).click();
  await page.clock.runFor(200);
  await laeuft(page);
  const folge = await vierzig(page);
  await rundeBeenden(page);
  await expect.poll(() => (post['/api/challenges'] || []).length).toBe(1);
  await context.close();
  return { folge, duell: post['/api/challenges'][0] };
}

const alsEingang = (duell) => [{ id: 'c1', challenger_nickname: 'Anna', challenger_score: duell.score,
  seed: duell.seed, seed_date: duell.seedDate, reihen_config: duell.reihenConfig }];

async function eingangOeffnen(page) {
  await page.evaluate(() => showScreen('mp-challenge-inbox'));
  await expect(page.locator('#challenge-inbox-list button', { hasText: 'Annehmen' }).first()).toBeVisible();
}
async function annehmen(page) {
  await eingangOeffnen(page);
  await page.locator('#challenge-inbox-list button', { hasText: 'Annehmen' }).click();
  await page.clock.runFor(200);
}

// Beide Seiten eines Duells spielen lassen; prüft die gleiche Folge und gibt sie mit dem Duell zurück.
async function duell(browser, a, b) {
  const { folge, duell } = await herausfordern(browser, a);
  const gegner = await kind(browser, { ...b, eingang: alsEingang(duell) });
  await annehmen(gegner.page);
  await laeuft(gegner.page);
  const folgeB = await vierzig(gegner.page);
  await gegner.context.close();
  expect(folge).toHaveLength(40);
  expect(folgeB).toEqual(folge);
  return { folge, config: duell.reihenConfig };
}
// Die beiden Faktoren jeder Mal-Aufgabe.
const faktoren = (folge) => folge.map(z => z.match(/^(\d+) × (\d+) /)).filter(Boolean).map(m => [Number(m[1]), Number(m[2])]);

test('D1: Klasse 2 mit „Alle Reihen“ gegen Klasse 4: gleiche Aufgaben', async ({ browser }) => {
  const { config } = await duell(browser, { klasse: 2 }, { klasse: 4 });
  expect(config).toEqual({ alleReihen: false, reihen: [1, 2, 5, 10], rechenart: 'mult', grosses1x1: false });
});

for (const [gespeichert, gespielt] of [[[7, 5], [5]], [[7], [1, 2, 5, 10]]]) {
  test(`D2: Klasse 2 mit gespeicherten Reihen ${gespeichert}: gespielt und verschickt wird ${gespielt}`, async ({ browser }) => {
    const { config } = await duell(browser, { klasse: 2, blitz: { alleReihen: false, reihen: gespeichert } }, { klasse: 4 });
    expect(config.reihen).toEqual(gespielt);
  });
}

test('gewählte Reihen gehen in der angetippten Reihenfolge mit: gleiche Aufgaben', async ({ browser }) => {
  const { config } = await duell(browser, { klasse: 4, blitz: { alleReihen: false, reihen: [7, 3] } }, { klasse: 4 });
  expect(config.reihen).toEqual([7, 3]);
});

for (const rechenart of ['gemischt', 'div']) {
  test(`D3: Klasse 2 mit gespeicherter Rechenart „${rechenart}“: beide sehen nur Mal`, async ({ browser }) => {
    const { folge, config } = await duell(browser, { klasse: 2, blitz: { rechenart } }, { klasse: 4 });
    expect(config.rechenart).toBe('mult');
    expect(faktoren(folge)).toHaveLength(40);
  });
}

test('D4: kleines 1×1 gegen großes 1×1: gleiche Aufgaben, nichts über 10', async ({ browser }) => {
  const { folge } = await duell(browser, { klasse: 4 }, { klasse: 4, settings: { grosses1x1: true } });
  expect(faktoren(folge)).toHaveLength(40);
  expect(Math.max(...faktoren(folge).flat())).toBeLessThanOrEqual(10);
});

test('D5: großes 1×1 gegen Klasse 3 ohne großes 1×1: gleiche Aufgaben, auch über 10', async ({ browser }) => {
  const { folge } = await duell(browser, { klasse: 4, settings: { grosses1x1: true } }, { klasse: 3 });
  expect(Math.max(...faktoren(folge).flat())).toBeGreaterThan(10);
});

test('D6: größte Zahl 12 in der Reihe 17 gilt für beide', async ({ browser }) => {
  const { folge } = await duell(browser,
    { klasse: 4, settings: { grosses1x1: true }, reiheMax: { 17: 12 }, blitz: { alleReihen: false, reihen: [17] } },
    { klasse: 4, settings: { grosses1x1: true } });
  const zweite = faktoren(folge).filter(([a]) => a === 17).map(([, b]) => b);
  expect(Math.max(...zweite)).toBe(12);
});

test('D7: Klasse 2 am 01.02.2027 verschickt alle Reihen', async ({ browser }) => {
  const { config } = await duell(browser, { klasse: 2, datum: FEBRUAR }, { klasse: 4, datum: FEBRUAR });
  expect(config).toEqual({ alleReihen: true, reihen: [], rechenart: 'mult', grosses1x1: false });
});

test('D8: gemischt: gleiche Aufgaben, auch der Wechsel von Mal und Geteilt', async ({ browser }) => {
  const { folge } = await duell(browser, { klasse: 4, blitz: { rechenart: 'gemischt' } },
    { klasse: 4, settings: { rechenart: 'mult' } }); // eigene feste Rechenart zählt im Duell nicht
  expect(folge.some(z => z.includes('÷'))).toBe(true);
  expect(folge.some(z => z.includes('×'))).toBe(true);
});

const eingangMit = (reihenConfig) => alsEingang({ score: 90, seed: 4711, seedDate: '2026-12-28', reihenConfig });

test('D9: der Umfang steht vor dem Annehmen da und passt bei 390 px auf die Karte', async ({ browser }) => {
  const faelle = [
    [{ ...ALLE, grosses1x1: false }, 'alle Reihen, kleines 1×1'],
    [{ ...ALLE, grosses1x1: true }, 'alle Reihen, großes 1×1'],
    [{ alleReihen: false, reihen: [1, 2, 5, 10], rechenart: 'mult', grosses1x1: false }, 'Reihen: 1, 2, 5, 10'],
    [{ alleReihen: false, reihen: [3, 7], rechenart: 'mult', grosses1x1: true }, 'Reihen: 3, 7, großes 1×1'],
    [ALLE, 'alle Reihen'],
    [{ alleReihen: false, reihen: [3, 7], rechenart: 'mult' }, 'Reihen: 3, 7'],
  ];
  const { page, context } = await kind(browser, { klasse: 4, eingang: faelle.flatMap(([cfg]) => eingangMit(cfg)) });
  await page.setViewportSize({ width: 390, height: 844 });
  await eingangOeffnen(page);
  const zeilen = page.locator('#challenge-inbox-list .card > div:nth-child(2)');
  await expect(zeilen).toHaveText(faelle.map(([, text]) => `90 Punkte · × · ${text} · 2026-12-28`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  for (const karte of await page.locator('#challenge-inbox-list .card').all()) {
    expect(await karte.evaluate(k => k.scrollWidth <= k.clientWidth)).toBe(true);
  }
  await context.close();
});

const GROSSES_DUELL = { alleReihen: false, reihen: [17], rechenart: 'div', grosses1x1: true, reiheMax: { 17: 12 } };
const eigenes = (page) => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('henry_einmaleins'));
  return { settings: s.settings, blitzConfig: s.blitzConfig, profil: s.profil };
});
const wege = {
  'zu Ende gespielt': async (page) => { await laeuft(page); await rundeBeenden(page); },
  'über „Runde beenden“ verlassen': async (page) => { await laeuft(page); await page.locator('#runde-beenden-btn').click(); },
  'über „Abbrechen“ verlassen': async (page) => { await page.locator('#input-type-modal button', { hasText: 'Abbrechen' }).click(); },
};
for (const [name, verlassen] of Object.entries(wege)) {
  for (const [zusatz, blitz, neuladen] of [['', {}, false], [', eigene Auswahl leer', { alleReihen: false, reihen: [] }, false], [', nach Neuladen', {}, true]])
  test(`D10: Duell ${name}${zusatz}: eigene Einstellungen bleiben, der nächste Blitz nutzt sie`, async ({ browser }) => {
    const inputMode = name.includes('Abbrechen') ? 'both' : 'tap';
    const { page, context } = await kind(browser, { klasse: 3, blitz, settings: { inputMode }, eingang: eingangMit(GROSSES_DUELL) });
    const vorher = await eigenes(page);
    await annehmen(page);
    await verlassen(page);
    expect(await eigenes(page)).toEqual(vorher);
    if (neuladen) {
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
      expect(await eigenes(page)).toEqual(vorher);
    }
    // Ohne Neuladen zeigt der nächste Blitz, ob der Umfang des Duells im Arbeitsspeicher hängen bleibt.
    await page.evaluate(() => { state.settings.inputMode = 'tap'; });
    await page.clock.runFor(5000); // Rangliste oder Ergebnis nach der Runde abwarten
    await zuModus(page, 'blitz');
    await page.locator('#blitz-start-btn').click();
    await laeuft(page);
    const folge = await vierzig(page);
    expect(faktoren(folge)).toHaveLength(40);
    expect(Math.max(...faktoren(folge).flat())).toBeLessThanOrEqual(10);
    await context.close();
  });
}

for (const [name, cfg, eigenGross, umfang] of [
  ['kleines 1×1, alle Reihen', { ...ALLE, grosses1x1: false }, true, 'klein'],
  ['großes 1×1, alle Reihen', { ...ALLE, grosses1x1: true }, false, 'gross'],
  ['einzelne Reihen', { alleReihen: false, reihen: [3], rechenart: 'mult', grosses1x1: true }, true, null],
]) {
  test(`D11: Rangliste zählt den Umfang des Duells: ${name}`, async ({ browser }) => {
    const { page, post, context } = await kind(browser, { klasse: 4, settings: { grosses1x1: eigenGross }, eingang: eingangMit(cfg) });
    await annehmen(page);
    await laeuft(page);
    await rundeBeenden(page);
    await expect.poll(() => (post['/api/challenges/c1/respond'] || []).length).toBe(1);
    expect((post['/api/blitz-runden'] || []).map(r => r.umfang)).toEqual(umfang ? [umfang] : []);
    await context.close();
  });
}

for (const [name, extra] of [['D12: Duell ohne grosses1x1', {}], ['D13: grosses1x1: "ja"', { grosses1x1: 'ja' }]]) {
  test(`${name}: es gelten die eigenen Einstellungen`, async ({ browser }) => {
    const spiele = async (settings) => {
      const { page, context } = await kind(browser, { klasse: 4, settings, eingang: eingangMit({ ...ALLE, ...extra }) });
      await annehmen(page);
      await laeuft(page);
      const hoechste = Math.max(...faktoren(await vierzig(page)).flat());
      await context.close();
      return hoechste;
    };
    expect(await spiele({ grosses1x1: true })).toBeGreaterThan(10);
    expect(await spiele({ grosses1x1: false })).toBeLessThanOrEqual(10);
  });
}

test('D13: kaputte größte Zahlen gelten als 20, ohne Fehler', async ({ browser }) => {
  const { page, context } = await kind(browser, { klasse: 3,
    eingang: eingangMit({ alleReihen: false, reihen: [17, 18], rechenart: 'mult', grosses1x1: true, reiheMax: { 17: 999, 18: 'x' } }) });
  const fehler = [];
  page.on('pageerror', e => fehler.push(e.message));
  await annehmen(page);
  await laeuft(page);
  const paare = [...faktoren(await vierzig(page)), ...faktoren(await vierzig(page)), ...faktoren(await vierzig(page))];
  for (const reihe of [17, 18]) {
    const b = paare.filter(([a]) => a === reihe).map(([, x]) => x);
    expect(Math.max(...b)).toBeGreaterThan(12);
    expect(Math.max(...b)).toBeLessThanOrEqual(20);
  }
  expect(fehler).toEqual([]);
  await context.close();
});

test('D15: Die Rekordliste nennt bei einer Duell-Runde den Umfang des Duells, bei eigenen Runden wie bisher', async ({ browser }) => {
  const { page, context } = await kind(browser, { klasse: 4, blitz: { alleReihen: false, reihen: [3] },
    eingang: eingangMit({ alleReihen: false, reihen: [7, 5], rechenart: 'mult', grosses1x1: false }) });
  const liste = () => page.evaluate(() => state.highScores.blitzListe.map(e => ({ reihen: e.reihen, alleReihen: e.alleReihen })));
  await annehmen(page);
  await laeuft(page);
  await rundeBeenden(page);
  expect(await liste()).toEqual([{ reihen: [5, 7], alleReihen: false }]);
  // Das Duell-Ergebnis öffnet sich erst 1,5 s nach dem Ende: abwarten, sonst käme es dem nächsten Schritt dazwischen.
  await page.clock.runFor(1500);
  await expect(page.locator('#screen-mp-leaderboard')).toBeVisible();
  await page.evaluate(() => { state.highScores.blitzListe = []; });
  await zuModus(page, 'blitz');
  await page.locator('#blitz-start-btn').click();
  await laeuft(page);
  await rundeBeenden(page);
  expect(await liste()).toEqual([{ reihen: [3], alleReihen: false }]);
  await context.close();
});

test('D16: leere Auswahl in Klasse 4: gespielt und verschickt werden alle Reihen', async ({ browser }) => {
  const { config } = await duell(browser, { klasse: 4, blitz: { alleReihen: false, reihen: [] } }, { klasse: 4 });
  expect(config).toEqual({ alleReihen: true, reihen: [], rechenart: 'mult', grosses1x1: false });
});

test('D17: Runde über Mitternacht am 31.01.: Umfang vom Start der Runde', async ({ browser }) => {
  const { page, post, context } = await kind(browser, { klasse: 2, datum: '2027-01-31T23:59:30' });
  await page.evaluate(() => showScreen('mp-challenge-send'));
  await page.locator('#challenge-player-list button', { hasText: 'Ben' }).click();
  await page.clock.runFor(200);
  await laeuft(page);
  await page.clock.setSystemTime(new Date('2027-02-01T00:00:10'));
  // Vorbedingung: Für das Kind gilt jetzt schon das 2. Halbjahr mit allen Reihen.
  expect(await page.evaluate(() => inhalte().einmaleins.reihen.length)).toBe(10);
  const folge = await vierzig(page);
  // Eine der Kernreihen steht in jeder Aufgabe vorn, nur bei „0 × Reihe“ hinten.
  for (const [a, b] of faktoren(folge)) expect([1, 2, 5, 10]).toContain(a === 0 ? b : a);
  await rundeBeenden(page);
  await expect.poll(() => (post['/api/challenges'] || []).length).toBe(1);
  expect(post['/api/challenges'][0].reihenConfig).toEqual({ alleReihen: false, reihen: [1, 2, 5, 10], rechenart: 'mult', grosses1x1: false });
  await context.close();
});

test('D18: gespeicherte Reihe 15 ohne großes 1×1: gleiche Aufgaben, zweiter Faktor höchstens 10', async ({ browser }) => {
  const { folge, config } = await duell(browser, { klasse: 4, blitz: { alleReihen: false, reihen: [15] } }, { klasse: 4, settings: { grosses1x1: true } });
  expect(config).toEqual({ alleReihen: false, reihen: [15], rechenart: 'mult', grosses1x1: false });
  for (const [a, b] of faktoren(folge)) expect(a === 15 ? b : a).toBeLessThanOrEqual(10);
});

// ── Antworten verraten nichts (AN12 bis AN14) ──
// alt: Diese Seite wählt die falschen Antworten wie Version 2.19.
const nurAufgaben = folge => folge.map(z => z.split(' | ')[0]);
const GEMISCHT = { klasse: 4, blitz: { rechenart: 'gemischt' } }, GROSS = { klasse: 4, settings: { grosses1x1: true } };
for (const [wer, a, b] of [['2.19 fordert die neue Fassung', { alt: true }, {}], ['die neue Fassung fordert 2.19', {}, { alt: true }]]) {
  for (const [umfang, wahl] of [['gemischt', GEMISCHT], ['groß', GROSS]]) {
    test(`AN12: ${wer} heraus (${umfang}): gleiche Aufgaben, das Ergebnis kommt an`, async ({ browser }) => {
      const { folge, duell } = await herausfordern(browser, { ...wahl, ...a });
      const gegner = await kind(browser, { klasse: 4, ...b, eingang: alsEingang(duell) });
      await annehmen(gegner.page);
      await laeuft(gegner.page);
      const folgeB = await vierzig(gegner.page);
      expect(folge).toHaveLength(40);
      expect(nurAufgaben(folgeB)).toEqual(nurAufgaben(folge));
      expect(folgeB).not.toEqual(folge); // sonst liefe auf beiden Seiten dieselbe Fassung
      await rundeBeenden(gegner.page);
      await expect.poll(() => (gegner.post['/api/challenges/c1/respond'] || []).length).toBe(1);
      await gegner.context.close();
    });
  }
}

test('AN13: zwei neue Fassungen zeigen dieselben Antworten auf denselben Knöpfen, auch wenn Math.random verschieden ist', async ({ browser }) => {
  await duell(browser, { ...GEMISCHT, zufall: 0.1 }, { klasse: 4, zufall: 0.8 });
});

test('AN14: Eintippen gegen Antippen: gleiche Aufgaben', async ({ browser }) => {
  await duell(browser, GEMISCHT, { klasse: 4, settings: { inputMode: 'type' } });
});
