// Kein Text verschwindet vor Planet, Sonne oder Dino (HT1 bis HT3, HT5, HT7 bis HT10, HT12).
// HT4 und HT11: themen.spec.js und freunde-seiten.spec.js. HT6: runde-fest.spec.js, hier nur der Rand unten.
// Spec: Vault dev/gaming/specs/Text auf dem Hintergrundbild lesbar Design.md
const { test, expect } = require('./fixtures');
const D = require('./helfer/duell');
const { frischerStart } = require('./helfer/start');

test.use({ autoThema: null, serviceWorkers: 'block' });
const THEMEN = ['nacht', 'tag', 'dino'];

async function oeffne(page, [width, height], thema = 'nacht', klasse = 3) {
  await page.setViewportSize({ width, height });
  await frischerStart(page, { klasse });
  await page.evaluate(t => setzeHintergrund(t), thema);
}
const setze = (page, thema) => page.evaluate(t => setzeHintergrund(t), thema);
const rand = page => page.evaluate(() => getComputedStyle(document.querySelector('.screen.active')).paddingBottom);
// Lage aller gezeichneten Teile des Bildes, der Hügel im Thema Dino getrennt
const teile = page => page.evaluate(() => {
  const r = e => { const b = e.getBoundingClientRect(); return { links: b.left, rechts: b.right, oben: b.top, unten: b.bottom, breit: b.width }; };
  const alle = [...document.querySelectorAll('#hintergrund-bild svg')].filter(s => s.getClientRects().length && s.children.length);
  return { bild: alle.filter(s => !s.matches('.huegel')).map(r).sort((a, b) => a.links - b.links), huegel: alle.filter(s => s.matches('.huegel')).map(r) };
});
const ganzUnten = page => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
const klein = (n, b) => { expect(b.bild).toHaveLength(n); expect(b.bild.every(t => t.breit <= 150)).toBe(true); };

// ── HT1: quer ──
for (const g of [[568, 320], [667, 375], [734, 343], [844, 390], [932, 430]]) test(`HT1: quer ${g.join(' × ')}: je ein Teil links und rechts neben der Spalte`, async ({ page }) => {
  await oeffne(page, g);
  for (const thema of THEMEN) {
    await setze(page, thema);
    for (const seite of ['home', 'settings', 'spiele', 'mp-leaderboard']) for (const unten of [false, true]) {
      await page.evaluate(s => showScreen(s), seite);
      if (unten) await ganzUnten(page);
      const b = await teile(page);
      klein(2, b);
      const mitte = await page.evaluate(() => document.documentElement.clientWidth / 2);
      expect(b.bild[0].rechts).toBeLessThanOrEqual(mitte - 224); // Spalte 480 breit, innen 16 Rand
      expect(b.bild[1].links).toBeGreaterThanOrEqual(mitte + 224);
      expect(b.bild[0].rechts).toBeGreaterThan(0);
      expect(b.bild[1].links).toBeLessThan(g[0]);
      expect(b.huegel).toHaveLength(thema === 'dino' ? 1 : 0);
    }
  }
});

// ── HT2: hochkant ──
for (const [g, breit] of [[[320, 568], 60], [[350, 700], 60], [[351, 700], 84], [[390, 664], 84], [[500, 800], 84]]) test(`HT2: hochkant ${g.join(' × ')}: nur rechts unten, ${breit} breit`, async ({ page }) => {
  await oeffne(page, g);
  for (const thema of THEMEN) {
    await setze(page, thema);
    const b = await teile(page);
    klein(1, b);
    expect(b.bild[0].breit).toBeCloseTo(breit, 0);
    expect(g[0] - b.bild[0].rechts).toBeLessThanOrEqual(24); // Rollbalken am Rechner
    expect(b.bild[0].rechts).toBeLessThanOrEqual(g[0]);
    expect(g[1] - b.bild[0].unten).toBeLessThanOrEqual(8);
    expect(b.huegel).toHaveLength(thema === 'dino' ? 1 : 0);
    if (thema === 'dino') expect([b.huegel[0].links <= 0, b.huegel[0].rechts >= g[0] - 16]).toEqual([true, true]);
    expect(await rand(page)).toBe('84px');
  }
});

// ── HT3: alles andere wie vorher ──
for (const g of [[501, 800], [390, 801], [844, 501], [390, 844], [768, 954], [1024, 690], [1366, 650]]) test(`HT3: ${g.join(' × ')}: Bild wie bisher`, async ({ page }) => {
  await oeffne(page, g);
  for (const thema of THEMEN) {
    await setze(page, thema);
    const b = await teile(page), w = await page.evaluate(() => document.documentElement.clientWidth), breit = Math.min(w, 560);
    expect([b.bild.length, b.huegel.length]).toEqual([1, 0]);
    expect(b.bild[0].breit).toBeCloseTo(breit, 0);
    expect(b.bild[0].links).toBeCloseTo((w - breit) / 2, 0);
    expect(b.bild[0].unten).toBeCloseTo(g[1], 0);
    expect(b.bild[0].unten - b.bild[0].oben).toBeCloseTo(breit * 844 / 390, 0);
    expect(await rand(page)).toBe('40px');
  }
});

// ── HT5, HT8: Flächen ──
const FLAECHE = e => { const s = getComputedStyle(e), p = document.createElement('i'); p.style.color = 'var(--grund)'; e.append(p); const grund = getComputedStyle(p).color; p.remove(); return s.backgroundColor === grund; };
test('HT5: „Runde beenden“ ist deckend, der Satz unter der Klassenwahl hat die Farbe der Seite', async ({ page }) => {
  await oeffne(page, [390, 664]);
  for (const thema of [...THEMEN, 'sterne']) {
    await setze(page, thema);
    await page.evaluate(() => zeigeKlassenfrage());
    expect(await page.getByText('Du kannst das später in den Einstellungen ändern.').evaluate(FLAECHE)).toBe(true);
    await page.evaluate(() => { state.settings.inputMode = 'tap'; startGame('training', [7], 'einmaleins'); });
    expect(await page.locator('#runde-beenden-btn').evaluate(e => getComputedStyle(e).backgroundColor)).toMatch(/^rgb\(/);
    expect(await rand(page)).toBe('40px'); // HT6: in der Runde bleibt der Rand
    await page.evaluate(() => { game.active = false; clearInterval(game.timerInterval); showScreen('home'); });
  }
});
for (const g of [[320, 568], [390, 844], [1280, 720]]) test(`HT8: ${g.join(' × ')}: Zwischenüberschriften mit Fläche, nichts verschoben, nichts verdeckt`, async ({ page }) => {
  await oeffne(page, g, 'nacht', 5);
  await page.evaluate(() => { state.achievements = ['first']; state.highScores.blitzListe = [{ score: 9, datum: '05.12.2026' }]; });
  let n = 0;
  for (const seite of ['zeigeKlassenfrage()', "showScreen('home')", "zeigeFortschritt('home')", "zeigeFortschritt('home'); fsReiter('rekorde')", "zeigeFortschritt('home'); fsReiter('trophaeen')",
    "game = { mode: 'training', bereich: 'plus', pakete: ['P1'], reihen: null, correct: 9, wrong: 1, perReihe: {}, score: 90, xpEarned: 20, maxCombo: 4, lives: 3, active: true, albumRunde: AlbumLogic.neueRunde() }; state.achievements = []; endGame('complete')"]) {
    await page.evaluate(seite);
    const r = await page.evaluate(() => {
      const sel = '.hub-titel, .fs-hinweis, .new-ach-title, .fortschritt-titel, .klasse-spaeter', aktiv = document.querySelector('.screen.active');
      const titel = [...aktiv.querySelectorAll(sel)].filter(e => e.getClientRects().length);
      const kasten = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(Math.round).join(); };
      const lage = () => [...aktiv.querySelectorAll('*')].filter(e => !e.matches(sel)).map(kasten).concat(titel.map(t => { const r = document.createRange(); r.selectNodeContents(t); return kasten(r); }));
      const mit = lage(), breit = document.documentElement.scrollWidth;
      // Die Fläche ragt 5 Pixel über den Text hinaus. Darunter liegt kein anderer Text und kein Knopf.
      const verdeckt = titel.flatMap(t => { const a = t.getBoundingClientRect(); return [...aktiv.querySelectorAll('button, .fs-hinweis, .hub-titel, .new-ach-title, .fortschritt-titel, .ach-item')]
        .filter(e => e !== t && !e.contains(t) && e.getClientRects().length).filter(e => { const b = e.getBoundingClientRect(); return b.left < a.right + 5 && b.right > a.left - 5 && b.top < a.bottom + 5 && b.bottom > a.top - 5; }).map(e => t.textContent + ' / ' + e.textContent.trim().slice(0, 20)); });
      const st = document.createElement('style'); st.textContent = `.screen :is(${sel}) { width: auto !important; background: none !important; box-shadow: none !important; }`; document.head.append(st);
      const ohne = lage(); st.remove();
      return { titel: titel.length, gleich: mit.join('|') === ohne.join('|'), breit, verdeckt };
    });
    n += r.titel;
    expect(r).toEqual({ titel: r.titel, gleich: true, breit: await page.evaluate(() => document.documentElement.clientWidth), verdeckt: [] });
    for (const t of await page.locator('.screen.active :is(.hub-titel, .fs-hinweis, .new-ach-title, .fortschritt-titel, .klasse-spaeter):visible').all()) expect(await t.evaluate(FLAECHE)).toBe(true);
  }
  expect(n).toBeGreaterThanOrEqual(6);
});

// ── HT7: ganz unten endet der letzte Text über dem Bild ──
const SEITEN = ["showScreen('home')", "showScreen('name')", "showScreen('defekt')", 'zeigeKlassenfrage()', 'zeigeWechselfrage({ von: 3, nach: 4 })', "showScreen('einmaleins')", "oeffnePM('minus')",
  "showScreen('album')", 'zeigeDinos()', "showScreen('spiele')", "showScreen('fortschritt')", "showScreen('stats')", "showScreen('settings')", "showScreen('mp-join')", "geheFreunde('eltern')", "showScreen('mp-gruppe')",
  "oeffneVorDuell({ richtung: 'neu', name: 'Mia' })", "oeffneErgebnis({ id: 'x', richtung: 'neu', name: 'Mia', result: 'win', myCorrect: 5, theirCorrect: 3, myScore: 50, theirScore: 30 })",
  'mpShowLeaderboard()', "showScreen('mp-challenge-send')",
  "game = { mode: 'training', bereich: 'plus', pakete: ['P1'], reihen: null, correct: 9, wrong: 1, perReihe: {}, score: 90, xpEarned: 20, maxCombo: 4, lives: 3, active: true, albumRunde: AlbumLogic.neueRunde() }; endGame('complete')"];
for (const [width, height] of [[320, 568], [390, 664], [390, 770]]) test(`HT7: ${width} × ${height}: auf jeder Seite endet der letzte Text über dem Bild`, async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width, height });
  const w = await D.gruppe();
  await D.oeffne(page, w, 'Tom');
  await D.standDa(page);
  const drunter = [];
  for (const seite of SEITEN) {
    await page.evaluate(seite);
    await D.ruhig(page);
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(d => d.classList.remove('active')));
    for (const thema of THEMEN) {
      await page.evaluate(t => { state.settings.hintergrund = t; themaAnwenden(); }, thema);
      await ganzUnten(page);
      const { bild: [b] } = await teile(page);
      const ende = await page.evaluate(() => { let u = 0; const t = document.createTreeWalker(document.querySelector('.screen.active'), NodeFilter.SHOW_TEXT); let n;
        while (n = t.nextNode()) { if (!n.textContent.trim() || !n.parentElement.checkVisibility({ visibilityProperty: true })) continue;
          const r = document.createRange(); r.selectNodeContents(n); for (const x of [...r.getClientRects(), (n.parentElement.closest('button') || document.createElement('i')).getBoundingClientRect()]) u = Math.max(u, x.bottom); }
        return u; });
      if (ende > b.oben + 0.5) drunter.push([seite.slice(0, 40), thema, Math.round(ende - b.oben)]);
    }
  }
  expect(drunter).toEqual([]);
});

// ── HT9: Drehen und Thema ──
test('HT9: Drehen, Themen reihum, Sterne: immer genau eine Fassung', async ({ page }) => {
  await oeffne(page, [390, 664]);
  for (const [g, n, r] of [[[664, 390], 2, '40px'], [[390, 664], 1, '84px'], [[768, 954], 1, '40px'], [[390, 664], 1, '84px']]) {
    await page.setViewportSize({ width: g[0], height: g[1] });
    await expect.poll(async () => [(await teile(page)).bild.length, await rand(page)]).toEqual([n, r]);
  }
  for (let i = 0; i < 3; i++) for (const thema of [...THEMEN, 'sterne']) {
    await setze(page, thema);
    const b = await teile(page);
    expect([thema, b.bild.length, b.huegel.length, await rand(page)]).toEqual([thema, thema === 'sterne' ? 0 : 1, thema === 'dino' ? 1 : 0, thema === 'sterne' ? '40px' : '84px']);
  }
});
test('HT9: „Auto“ um 7 und 19 Uhr, offen und nach der Rückkehr', async ({ page }) => {
  await page.clock.install({ time: new Date(2027, 2, 15, 6, 59, 50) });
  await oeffne(page, [390, 664], 'auto');
  const da = async motiv => { await expect(page.locator('#hintergrund-bild')).toHaveAttribute('data-motiv', motiv); klein(1, await teile(page)); };
  await da('nacht');
  await page.clock.runFor(15000);
  await da('tag');
  await page.clock.setSystemTime(new Date(2027, 2, 15, 19, 5));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await da('nacht');
});

// ── HT10: keine Tipps, nicht vorgelesen ──
test('HT10: ein Tipp auf das Bild kommt bei der Seite an, die Vorlesehilfe kennt es nicht', async ({ page }) => {
  for (const g of [[390, 664], [734, 343]]) {
    await oeffne(page, g);
    for (const t of (await teile(page)).bild) {
      const treffer = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !e.closest('#hintergrund-bild'); },
        [Math.min(g[0] - 2, Math.max(2, (t.links + t.rechts) / 2)), (t.oben + t.unten) / 2]);
      expect(treffer).toBe(true);
    }
    await expect(page.locator('#hintergrund-bild')).toHaveAttribute('aria-hidden', 'true');
    expect(await page.locator('#hintergrund-bild :is(a, button, [tabindex])').count()).toBe(0);
  }
});

// ── HT12: nur die Höhe ändert sich ──
for (const [name, start, dann, n, r] of [['Leisten klappen ein', [430, 760], [430, 840], 1, '84px'], ['Leisten klappen aus', [430, 840], [430, 760], 1, '40px'], ['Bildschirmtastatur', [412, 915], [412, 560], 1, '40px']]) {
  test(`HT12: ${name}: Bild, Rand und Rollstelle bleiben, erst Drehen entscheidet neu`, async ({ page }) => {
    await oeffne(page, start);
    await page.evaluate(() => { showScreen('settings'); });
    const breite = async () => (await teile(page)).bild.map(t => Math.round(t.breit));
    for (const ende of [false, true]) {
      await page.evaluate(e => scrollTo(0, e ? document.documentElement.scrollHeight : 300), ende);
      const vor = [await breite(), await rand(page), await page.evaluate(() => document.querySelector('.screen.active').scrollHeight)];
      expect([vor[0].length, vor[1]]).toEqual([n, r]);
      for (const g of [dann, start]) {
        await page.setViewportSize({ width: g[0], height: g[1] });
        await page.waitForTimeout(150);
        expect([await breite(), await rand(page), await page.evaluate(() => document.querySelector('.screen.active').scrollHeight)]).toEqual(vor);
      }
    }
    await page.setViewportSize({ width: 800, height: 390 });
    await expect.poll(async () => (await breite()).length).toBe(2);
  });
}
// Beim Drehen ist die Tastatur offen: Danach zählt die Höhe ohne sie.
for (const [name, start, offen, zu, n, r] of [['Handy', [640, 360], [360, 330], [360, 640], 1, '84px'], ['großes Handy', [915, 412], [412, 560], [412, 915], 1, '40px'], ['Tablet', [800, 1280], [1280, 420], [1280, 800], 1, '40px']]) {
  for (const verlassen of [true, false]) test(`HT12: ${name}: gedreht mit offener Tastatur, danach geschlossen${verlassen ? '' : ', Feld bleibt gewählt'}`, async ({ page }) => {
    await oeffne(page, start);
    await page.evaluate(() => showScreen('settings'));
    await page.locator('#settings-name-input').focus();
    await page.setViewportSize({ width: offen[0], height: offen[1] });
    await page.waitForTimeout(700);
    if (verlassen) await page.evaluate(() => document.activeElement.blur());
    await page.setViewportSize({ width: zu[0], height: zu[1] });
    const lage = async () => { const b = (await teile(page)).bild; return [b.length, await rand(page), b.every(t => t.rechts > 0 && t.links < zu[0])]; };
    await expect.poll(lage).toEqual([n, r, true]);
    // Danach gilt wieder: Nur die Höhe ändert nichts.
    if (!verlassen) return;
    const breit = (await teile(page)).bild.map(t => Math.round(t.breit));
    await page.waitForTimeout(700);
    await page.setViewportSize({ width: zu[0], height: zu[1] === 640 ? 840 : 480 });
    await page.waitForTimeout(150);
    expect([(await teile(page)).bild.map(t => Math.round(t.breit)), await rand(page)]).toEqual([breit, r]);
  });
}
