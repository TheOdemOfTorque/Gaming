// Texte auf den Karten der Bereichsseiten und Marcos Name (Spec „Befunde der UI-Prüfung beheben Design“,
// UB25 bis UB28, Testfälle WT1 und WT3 bis WT8). WT2 steht in tests/unit/karten-umfang.test.js.
const { test, expect } = require('./fixtures');

test.use({ serviceWorkers: 'block' });

const ERSATZ = "* { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }";
const TRAINING = '#screen-einmaleins .mode-card.training .mode-desc';
const BLITZ = '#blitz-rekord-label', MARATHON = '#turnier-rekord';
const REKORDE = { blitz: 21, blitzDiv: 22, blitzGemischt: 23, turnier: 34, turnierDiv: 35, turnierGemischt: 36 };

// aendern läuft im Browser über den Spielstand, bevor er gespeichert wird.
async function app(page, aendern = () => {}, wert = null) {
  await page.route('**/api/**', r => r.fulfill({ status: 501, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(([quelle, wert]) => {
    const heute = new Date();
    const s = Object.assign(defaultState(), { name: 'Mia', lastPlayDate: heute.toDateString(), changelogSeenVersion: '999.0',
      profil: { klasse: 5, schuljahr: heute.getMonth() >= 7 ? heute.getFullYear() : heute.getFullYear() - 1, zusatz: [] } });
    Object.values(s.pm).forEach(b => { b.erklaert = true; });
    s.settings.inputMode = 'tap';
    new Function('s', 'wert', `(${quelle})(s, wert)`)(s, wert);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, [aendern.toString(), wert]);
  await neuLaden(page);
}
async function neuLaden(page) {
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
}
const zumEinmaleins = page => page.evaluate(() => showScreen('einmaleins'));
const mitRekorden = (s, r) => { Object.assign(s.highScores, r); };

test('WT1: Training nennt den Umfang, umgeschaltet ohne Neuladen', async ({ page }) => {
  await app(page);
  await zumEinmaleins(page);
  await expect(page.locator(TRAINING)).toHaveText('20 Aufgaben');
  for (const text of ['20 oder 30 Aufgaben', '20 Aufgaben']) {
    await page.evaluate(() => showScreen('settings'));
    await page.locator('#grosses1x1-toggle .toggle').click();
    await zumEinmaleins(page);
    await expect(page.locator(TRAINING)).toHaveText(text);
  }
  for (const b of await page.evaluate(() => Object.keys(PAKET_BEREICHE))) {
    await page.evaluate(b => oeffnePM(b), b);
    await expect(page.locator('#screen-pm .mode-card.pm-training .mode-desc'), b).toHaveText('10 Aufgaben');
  }
});

test('WT3: Rekorde heißen überall gleich, ohne Rekord steht nichts da', async ({ page }) => {
  await app(page);
  await zumEinmaleins(page);
  for (const k of [BLITZ, MARATHON]) { await expect(page.locator(k)).toHaveText(''); await expect(page.locator(k)).toBeHidden(); }
  await app(page, (s, r) => {
    Object.assign(s.highScores, r);
    Object.values(s.pm).forEach(b => { b.blitzRekord = 21; b.marathonRekord = 12; });
  }, REKORDE);
  await zumEinmaleins(page);
  for (const [art, zeichen, b, m] of [['mult', '×', 21, 34], ['div', '÷', 22, 35], ['gemischt', '× ÷', 23, 36]]) {
    await page.evaluate(art => { selectBlitzRechenart(art); selectTurnierRechenart(art); }, art);
    await expect(page.locator(BLITZ)).toHaveText(`🏆 Rekord: ${b} (${zeichen})`);
    await expect(page.locator(MARATHON)).toHaveText(`🏆 Rekord: ${m} (${zeichen})`);
  }
  for (const b of await page.evaluate(() => Object.keys(PAKET_BEREICHE))) {
    await page.evaluate(b => oeffnePM(b), b);
    await expect(page.locator('#pm-rekord'), b).toHaveText('🏆 Rekord: 21');
    await expect(page.locator('#pm-marathon-rekord'), b).toHaveText('🏆 Rekord: 12');
  }
});

test('WT4: Der Marathon zeigt den Rekord der zuletzt gewählten Rechenart, sofort und nach dem Neuladen', async ({ page }) => {
  await app(page, mitRekorden, REKORDE);
  await zumEinmaleins(page);
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 34 (×)');
  await page.click('#screen-einmaleins .mode-card.turnier');
  await page.click('#turnier-rechenart-toggle [data-r="div"]');
  await page.locator('#turnier-modal').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 35 (÷)');
  await expect(page.locator(BLITZ)).toHaveText('🏆 Rekord: 21 (×)');
  await neuLaden(page);
  await zumEinmaleins(page);
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 35 (÷)');

  await page.evaluate(() => { _doStartGame('turnier', null, 'tap', 'einmaleins'); game.correct = 40; endGame(); });
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await zumEinmaleins(page);
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 40 (÷)');
});

test('WT4: Auch der Blitz zeigt die neue Wahl sofort, wenn das Blatt abgebrochen wird', async ({ page }) => {
  await app(page, mitRekorden, REKORDE);
  await zumEinmaleins(page);
  await page.click('#screen-einmaleins .mode-card.blitz');
  await page.click('#blitz-rechenart-toggle [data-r="gemischt"]');
  await page.locator('#blitz-modal').getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.locator(BLITZ)).toHaveText('🏆 Rekord: 23 (× ÷)');
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 34 (×)');
});

test('WT5: In Klasse 2 gibt es nur Mal, eine alte Wahl „÷“ zählt nicht', async ({ page }) => {
  await app(page, (s, r) => { Object.assign(s.highScores, r); s.profil.klasse = 2; s.blitzConfig.rechenart = 'div'; s.turnierConfig.rechenart = 'div'; }, REKORDE);
  expect(await page.evaluate(() => inhalte().einmaleins.rechenart)).toBe('mult');
  await zumEinmaleins(page);
  await expect(page.locator(BLITZ)).toHaveText('🏆 Rekord: 21 (×)');
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 34 (×)');
});

test('WT5: Erlauben die Einstellungen nur eine Rechenart, gilt ihr Rekord', async ({ page }) => {
  await app(page, (s, r) => { Object.assign(s.highScores, r); s.blitzConfig.rechenart = 'div'; s.turnierConfig.rechenart = 'div'; }, REKORDE);
  for (const [modus, blitz, marathon] of [['mult', '21 (×)', '34 (×)'], ['div', '22 (÷)', '35 (÷)'], ['mult', '21 (×)', '34 (×)'], ['both', '22 (÷)', '35 (÷)']]) {
    await page.evaluate(m => { showScreen('settings'); setRechenartMode(m); showScreen('einmaleins'); }, modus);
    await expect(page.locator(BLITZ), modus).toHaveText(`🏆 Rekord: ${blitz}`);
    await expect(page.locator(MARATHON), modus).toHaveText(`🏆 Rekord: ${marathon}`);
    // Dieselbe Rechenart hat die nächste Runde wirklich.
    const arten = await page.evaluate(() => ['blitz', 'turnier'].map(m => {
      _doStartGame(m, null, 'tap', 'einmaleins'); const r = game.rechenart; clearInterval(game.timer); game.active = false; return r;
    }));
    const art = modus === 'both' ? 'div' : modus;
    expect(arten, modus).toEqual([art, art]);
  }
});

test('WT6: Die Karten ändern den Spielstand nicht, auch keinen echten aus 2.16', async ({ page }) => {
  await app(page, mitRekorden, REKORDE);
  const alt = Object.assign({}, require('../unit/fixtures/spielstaende/v18-app-2.16.json'), { changelogSeenVersion: '999.0' });
  for (const [stand, erwartet] of [[null, '34 (×)'], [alt, '7 (×)']]) {
    if (stand) {
      await page.evaluate(s => localStorage.setItem('henry_einmaleins', JSON.stringify(s)), stand);
      await neuLaden(page);
    }
    const lies = () => page.evaluate(() => [JSON.stringify(state), localStorage.getItem('henry_einmaleins')]);
    const vorher = await lies();
    await zumEinmaleins(page);
    await expect(page.locator(MARATHON)).toHaveText(`🏆 Rekord: ${erwartet}`);
    expect(await lies()).toEqual(vorher);
    expect(JSON.parse(vorher[0])._version).toBe(21); // die Karten brauchen keine neue Fassung
  }
});

test('WT7: Der Gruppen-Code kommt von einem Erwachsenen', async ({ page }) => {
  await app(page);
  await page.evaluate(() => showScreen('mp-join'));
  await expect(page.locator('#mp-code-hinweis')).toContainText('Du brauchst einen Gruppen-Code. Den bekommst du von einem Erwachsenen.');
});

test('WT7: Marcos Name steht nur auf der Datenschutzseite', async ({ page }) => {
  await app(page);
  const funde = await page.evaluate(() => {
    replayChangelog();
    const f = [], wo = el => el.closest('.screen, .modal-overlay, [id]')?.id || el.tagName;
    const lauf = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
    while (lauf.nextNode()) {
      const n = lauf.currentNode;
      if (!/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName) && /marco/i.test(n.data)) f.push(wo(n.parentElement));
    }
    document.querySelectorAll('*').forEach(el => {
      for (const a of ['aria-label', 'title', 'alt', 'placeholder', 'value', 'content']) if (/marco/i.test(el.getAttribute(a) || '')) f.push(`${wo(el)} ${a}`);
    });
    if (/marco/i.test(JSON.stringify(CHANGELOG))) f.push('Neuigkeiten');
    return f;
  });
  expect([...new Set(funde)]).toEqual(['datenschutz-text']);
});

for (const schrift of ['Nunito', 'Ersatzschrift']) test(`WT8: Lange Rekorde passen bei 320 px, ${schrift}`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await app(page, s => {
    Object.assign(s.highScores, { blitzGemischt: 128, turnierGemischt: 128 });
    s.blitzConfig.rechenart = 'gemischt'; s.turnierConfig.rechenart = 'gemischt'; s.settings.grosses1x1 = true;
    Object.values(s.pm).forEach(b => { b.blitzRekord = 128; b.marathonRekord = 128; });
  });
  if (schrift !== 'Nunito') await page.addStyleTag({ content: ERSATZ });
  for (const seite of ['einmaleins', 'pm']) {
    const fehler = await page.evaluate(seite => {
      if (seite === 'pm') oeffnePM('minus'); else showScreen(seite);
      const f = [], karten = [...document.querySelectorAll(`#screen-${seite} .modus-raster .mode-card`)];
      karten.forEach(k => {
        const kr = k.getBoundingClientRect();
        k.querySelectorAll('span').forEach(s => {
          const bereich = document.createRange(); bereich.selectNodeContents(s);
          for (const r of bereich.getClientRects()) if (r.left < kr.left || r.right > kr.right || r.top < kr.top || r.bottom > kr.bottom) f.push(`${s.className}: ${s.textContent}`);
        });
      });
      // Die Klammer mit der Rechenart bricht nicht auseinander.
      document.querySelectorAll(`#screen-${seite} .modus-rekord`).forEach(el => {
        const t = el.firstChild, i = t.data.indexOf('('); if (i < 0) return;
        const r = document.createRange(); r.setStart(t, i); r.setEnd(t, t.data.length);
        if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) f.push(`Klammer umbrochen: ${t.data}`);
      });
      const h = karten.slice(0, 2).map(k => Math.round(k.getBoundingClientRect().height));
      if (h[0] !== h[1]) f.push(`Höhen ${h}`);
      if (document.documentElement.scrollWidth > innerWidth) f.push('Seite zu breit');
      return f;
    }, seite);
    expect(fehler, seite).toEqual([]);
  }
  await zumEinmaleins(page);
  await expect(page.locator(BLITZ)).toHaveText('🏆 Rekord: 128 (× ÷)');
  await expect(page.locator(MARATHON)).toHaveText('🏆 Rekord: 128 (× ÷)');
});
