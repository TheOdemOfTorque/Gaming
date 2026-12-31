// „← Zurück“ in allen Spielen (Spec „Spiele einheitlich bedienen“, SB5 bis SB7; Testfälle ZH1 bis ZH14, ZH59 bis ZH61)
const { test, expect } = require('./fixtures');
const { SPERRE_MS, spiel, knopf, appStart, oeffneSpiel, zurueck, zuGenau } = require('./helfer/spiele');
const { defaultState } = require('../../1x1-trainer/logic.js');
const { zuModus } = require('./helfer/start');
const { starteRaetsel, stand: knobelStand, loeseRaetsel } = require('./helfer/knobel');

const SPIELE = ['jnr', 'knobel', 'jagd', 'invader'];
const NAMEN = { jnr: 'Lumo', knobel: 'Knobelwerkstatt', jagd: 'Zahlenjagd' };
test.use({ viewport: { width: 844, height: 390 } });
const hochkant = page => page.setViewportSize({ width: 390, height: 844 });
const vorbereiten = (page, id) => (id === 'knobel' ? hochkant(page) : null);

const lumoLevel = async page => {
  await spiel(page).locator('button[data-level="1-2"]').click();
  await spiel(page).locator('#rw-los').click();
  await expect(spiel(page).locator('#hud')).toBeVisible();
  await expect.poll(() => page.evaluate(() => lumoAktiv.aktiv)).toBe(true);
};
const jagdRunde = async page => {
  await spiel(page).locator('[data-stufe="1"]').click();
  await expect(spiel(page).locator('#neue-regel')).toBeVisible();
  await page.waitForTimeout(420);
  await spiel(page).locator('#neue-regel button').click();
  await expect(spiel(page).locator('#feld .kugel').first()).toBeVisible();
};

test.describe('ZH1, ZH3, ZH14: Aussehen', () => {
  for (const id of SPIELE) test(`${id}: links oben „← Zurück“, kein ✕`, async ({ page }) => {
    await vorbereiten(page, id);
    await appStart(page);
    await oeffneSpiel(page, id);
    await expect(knopf(page)).toHaveText('← Zurück');
    await expect(page.getByRole('button', { name: '✕' })).toHaveCount(0);
    for (const [width, height] of [[320, 568], [390, 844], [568, 320], [734, 343], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      const k = await knopf(page).boundingBox();
      expect(k.height).toBeGreaterThanOrEqual(44);
      expect(k.x).toBeGreaterThanOrEqual(0); expect(k.x).toBeLessThan(20); expect(k.y).toBeGreaterThanOrEqual(0);
      if (id === 'invader') { expect(k.y + k.height).toBeLessThanOrEqual(50); continue; }
      expect((await page.locator('.game-overlay-bar').boundingBox()).height).toBeLessThanOrEqual(56);
      const titel = page.locator('#game-overlay-titel');
      await expect(titel).toHaveText(NAMEN[id]);
      const t = await titel.boundingBox(), zeit = page.locator('#game-overlay-timer');
      expect(t.x).toBeGreaterThanOrEqual(k.x + k.width);
      const rechts = await zeit.isVisible() ? await zeit.boundingBox() : null;
      expect(t.x + t.width).toBeLessThanOrEqual(rechts ? rechts.x : width);
      if (rechts) expect(rechts.x + rechts.width).toBeLessThanOrEqual(width);
    }
    const kontrast = await knopf(page).evaluate(el => {
      const werte = f => f.match(/[\d.]+/g).map(Number), c = getComputedStyle(el);
      const hell = f => { const [r, g, b] = werte(f).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const [a, b] = [hell(c.color), hell(c.backgroundColor)].sort((x, y) => y - x);
      return { wert: (a + 0.05) / (b + 0.05), deckt: werte(c.backgroundColor).length === 3 };
    });
    expect(kontrast.deckt).toBe(true); // sonst hängt der Kontrast vom Spiel dahinter ab
    expect(kontrast.wert).toBeGreaterThanOrEqual(4.5);
  });

  for (const [width, height] of [[320, 568], [390, 844], [734, 343]]) test(`ZH14: Space Invader ${width}×${height}: der Knopf verdeckt keine Anzeige`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await appStart(page);
    await oeffneSpiel(page, 'invader');
    const unten = await knopf(page).evaluate(el => el.getBoundingClientRect().bottom);
    const oberste = await page.evaluate(() => {
      const y = [], echt = ctx.fillText, rect = ctx.fillRect, schiff = window.drawPlayerShip;
      const oben = (t, x, yy) => y.push(yy - parseFloat(ctx.font.match(/([\d.]+)px/)[1]) * (ctx.textBaseline === 'middle' ? 0.5 : 0.75));
      ctx.fillText = oben;
      ctx.fillRect = (x, yy) => y.push(yy);
      window.drawPlayerShip = (x, yy, g) => y.push(yy - g);
      puShield = 5; boss = null; drawHUD(); drawPuHUD();
      spawnBoss(5); drawHUD(); drawPuHUD();
      Object.assign(boss, { x: W / 2, y: 0 }); const vorher = y.length; drawBoss(boss);
      const balken = y.slice(vorher).filter(v => v > 0);
      ctx.fillText = echt; ctx.fillRect = rect; window.drawPlayerShip = schiff; boss = null; puShield = 0;
      // Die Leinwand ist auf den Bildschirm skaliert; quer steht sie schmal in der Mitte, neben dem Knopf
      const c = ctx.canvas.getBoundingClientRect(), k = document.getElementById('invader-exit-btn').getBoundingClientRect();
      return c.left >= k.right ? Infinity : c.top + Math.min(...y.slice(0, vorher), ...balken) * c.height / H;
    });
    expect(oberste).toBeGreaterThanOrEqual(unten);
  });
});

test.describe('ZH4, ZH5: Lumo', () => {
  test.beforeEach(async ({ page }) => { await appStart(page); await oeffneSpiel(page, 'jnr'); });
  const menue = page => expect(spiel(page).locator('#menu')).toBeVisible();
  const pauseDa = page => expect(spiel(page).locator('#msg-title')).toHaveText('Pause');

  test('Level, Pause, Menü, Spiele; „Weiter“ setzt denselben Lauf fort', async ({ page }) => {
    await lumoLevel(page);
    await zurueck(page);
    await pauseDa(page);
    await spiel(page).getByRole('button', { name: 'Weiter' }).click();
    await expect.poll(() => page.evaluate(() => lumoAktiv.aktiv)).toBe(true);
    await zurueck(page);
    await pauseDa(page);
    await zurueck(page);
    await menue(page);
    await zurueck(page);
    await zuGenau(page, 'jnr');
  });
  test('Tutorial, Pause, Menü: es gilt nicht als gesehen', async ({ page }) => {
    await page.evaluate(() => { closeGame(); state.jnr.tutorialGesehen = false; saveState(); });
    await oeffneSpiel(page, 'jnr');
    await spiel(page).locator('#btn-tutorial').click();
    await expect(spiel(page).locator('#tut-box')).toBeVisible();
    await zurueck(page);
    await pauseDa(page);
    await zurueck(page);
    await menue(page);
    await expect(spiel(page).locator('#start-was')).toContainText('Erst kurz üben');
    expect(await page.evaluate(() => state.jnr.tutorialGesehen)).toBe(false);
  });
  test('Reihenwahl, Einstellungen und Hilfe schließen', async ({ page }) => {
    for (const [auf, da] of [['button[data-level="1-2"]', '#reihenwahl'], ['#btn-opt', '#optionen'], ['#btn-hilfe', '#msg']]) {
      await spiel(page).locator(auf).click();
      await expect(spiel(page).locator(da)).toBeVisible();
      await zurueck(page);
      await expect(spiel(page).locator(da)).toBeHidden();
      await menue(page);
    }
    await lumoLevel(page);
    await zurueck(page);
    await spiel(page).getByRole('button', { name: 'Hilfe' }).click();
    await expect(spiel(page).locator('#msg-title')).toHaveText('Hilfe');
    await zurueck(page);
    await pauseDa(page);
    await zurueck(page);
    await menue(page);
  });
});

test('ZH5: Lumo auf dem Telefon hochkant: der Knopf bleibt neben der Dreh-Anzeige bedienbar', async ({ browser }) => {
  test.skip(test.info().project.name === 'firefox', 'Firefox kann isMobile nicht nachstellen');
  const kontext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await kontext.newPage();
  await appStart(page);
  await oeffneSpiel(page, 'jnr').catch(() => {}); // das Menü liegt unter der Anzeige
  await expect(spiel(page).locator('#portrait-hint')).toBeVisible();
  await knopf(page).tap();
  await zuGenau(page, 'jnr');
  await kontext.close();
});

test.describe('ZH6, ZH59: Knobelwerkstatt', () => {
  test.beforeEach(async ({ page }) => { await hochkant(page); await appStart(page, {}, { klasse: 5 }); await oeffneSpiel(page, 'knobel'); });
  const menue = page => expect(spiel(page).locator('#menu')).toBeVisible();

  for (const art of ['plus', 'mauer', 'kaefige', 'ziel']) test(`${art}: ein Tipp ins Menü, das Rätsel wartet, noch einer zur Startseite`, async ({ page }) => {
    await starteRaetsel(spiel(page), page, art, 2);
    await spiel(page).locator(art === 'ziel' ? '#zl-tipp' : '#t-hint').click();
    const vorher = (await knobelStand(page)).laufend;
    for (const k of ['#back', '#zl-menue', '#s-menu']) await expect(spiel(page).locator(k)).toBeHidden();
    await zurueck(page);
    await menue(page);
    const { sek, ...jetzt } = (await knobelStand(page)).laufend, { sek: _, ...alt } = vorher;
    expect(jetzt).toEqual(alt);
    await expect(spiel(page).locator('#resume')).toContainText('Weiterknobeln');
    await zurueck(page);
    await zuGenau(page, 'knobel');
  });
  test('Hilfe und Tutorials führen dorthin, wo sie geöffnet wurden', async ({ page }) => {
    const s = spiel(page), raetsel = art => expect(s.locator(art === 'ziel' ? '#ziel' : '#game')).toBeVisible();
    await starteRaetsel(s, page, 'kaefige', 1);
    await s.locator('#hilfe-knopf').click();
    await zurueck(page);
    await expect(s.locator('#hilfe')).toBeHidden(); await raetsel('kaefige');
    await s.locator('#hilfe-knopf').click();
    await s.locator('#hilfe-tutorial').click();
    await expect(s.locator('#tutorial')).toBeVisible();
    await zurueck(page);
    await expect(s.locator('#tutorial')).toBeHidden(); await raetsel('kaefige');
    await zurueck(page);
    await starteRaetsel(s, page, 'ziel', 1);
    const ziel = await s.locator('#zl-ziel').textContent();
    await s.locator('#zl-hilfe').click();
    await expect(s.locator('#zl-ziel')).toHaveText('17');
    await zurueck(page);
    await raetsel('ziel');
    await expect(s.locator('#zl-ziel')).toHaveText(ziel);
  });
  test('Tutorial vor dem ersten Rätsel: zurück ins Menü, beim nächsten Mal kommt es wieder', async ({ page }) => {
    await page.evaluate(() => { closeGame(); localStorage.setItem('henry_knobel_ui', JSON.stringify({ tutorialGesehen: {} })); });
    await oeffneSpiel(page, 'knobel');
    for (const [art, da] of [['plus', '#tutorial'], ['ziel', '#ziel']]) for (let i = 0; i < 2; i++) {
      await spiel(page).locator(`#start-${art}`).click();
      await expect(spiel(page).locator(da)).toBeVisible();
      if (art === 'ziel') await expect(spiel(page).locator('#zl-ziel')).toHaveText('17');
      await zurueck(page);
      await expect(spiel(page).locator(da)).toBeHidden();
      await menue(page);
    }
  });
  for (const art of ['plus', 'ziel']) test(`${art}: aus dem Dialog nach dem Lösen ins Menü`, async ({ page }) => {
    await starteRaetsel(spiel(page), page, art, 1);
    await loeseRaetsel(spiel(page), page);
    await expect(spiel(page).locator('#s-menu')).toBeHidden();
    await zurueck(page);
    await menue(page);
    await expect(spiel(page).locator('#resume')).toBeHidden();
  });
  test('Titel nur in der Leiste, der Ton steht neben „Tagesrätsel“ und wirkt', async ({ page }) => {
    const s = spiel(page), ton = s.locator('#mute-menu');
    await expect(s.locator('h1')).toBeHidden();
    const [a, b] = [await s.locator('#daily').boundingBox(), await ton.boundingBox()];
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2)).toBeLessThan(2);
    await ton.click();
    await expect(ton).toHaveText('Ton aus');
    expect((await knobelStand(page)).stumm).toBe(true);
  });
});

test('ZH14: Aussparung am Bildschirmrand, hoch oben und quer links: Die Leiste liegt daneben', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Eine Aussparung lässt sich nur über CDP nachstellen, das gibt es nur in Chromium');
  await appStart(page);
  await oeffneSpiel(page, 'jnr');
  const cdp = await page.context().newCDPSession(page);
  for (const [width, height, top, left] of [[390, 844, 47, 0], [844, 390, 0, 47]]) {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, left } });
    await expect.poll(async () => { const k = await knopf(page).boundingBox(); return [k.x, k.y]; }).toEqual([12 + left, 6 + top]);
    expect((await page.locator('.game-overlay-bar').boundingBox()).height).toBe(56 + top);
  }
});

test('ZH60: direkt über /knobel/ bleiben Titel und „Menü“', async ({ page }) => {
  await hochkant(page);
  await appStart(page);
  await page.goto('/knobel/');
  await expect(page.locator('h1')).toBeVisible();
  for (const art of ['plus', 'mauer', 'kaefige', 'ziel']) {
    await starteRaetsel(page, page, art, 1);
    await page.locator(art === 'ziel' ? '#zl-menue' : '#back').click();
    await expect(page.locator('#menu')).toBeVisible();
  }
  await starteRaetsel(page, page, 'plus', 1);
  await page.locator('#hilfe-knopf').click();
  await page.locator('#hilfe-tutorial').click();
  await page.locator('#tut-ueberspringen').click();
  await page.locator('#back').click();
  await expect(page.locator('#menu')).toBeVisible();
});

test.describe('ZH7: Zahlenjagd', () => {
  test.beforeEach(async ({ page }) => { await appStart(page); await oeffneSpiel(page, 'jagd'); });
  const da = (page, id) => expect(spiel(page).locator('#' + id)).toBeVisible();
  const intern = (page, code) => page.evaluate(c => document.getElementById('game-frame').contentWindow.eval(c), code);

  test('Runde, Pause, Stufenwahl, Spiele; nach „Weiter“ läuft dieselbe Runde', async ({ page }) => {
    await jagdRunde(page);
    await intern(page, 'const z = runde.zahlen.find(z => J.passt(runde.regel, z.zahl)); if (z) tippe(z); window.__r = runde; window.__g = runde.gefangen.length');
    await zurueck(page);
    await da(page, 'pause');
    await page.waitForTimeout(100);
    await spiel(page).getByRole('button', { name: 'Weiter jagen' }).click();
    await expect(spiel(page).locator('#pause')).toBeHidden();
    expect(await intern(page, 'runde === window.__r && runde.gefangen.length === window.__g')).toBe(true);
    await zurueck(page);
    await da(page, 'pause');
    await zurueck(page);
    await da(page, 'stufen');
    await zurueck(page);
    await zuGenau(page, 'jagd');
  });
  test('neue Regel und Erklärung halten die Runde an', async ({ page }) => {
    await spiel(page).locator('[data-stufe="1"]').click();
    await da(page, 'neue-regel');
    await zurueck(page);
    await da(page, 'pause');
    await page.waitForTimeout(100);
    await spiel(page).getByRole('button', { name: 'Weiter jagen' }).click();
    await page.waitForTimeout(420);
    await expect.poll(() => intern(page, 'const z = runde.zahlen.find(z => !J.passt(runde.regel, z.zahl)); if (z) tippe(z); dialog')).toBe('erklaerung');
    await zurueck(page);
    await da(page, 'pause');
    expect(await intern(page, "[!!runde.falsche, $('feld').classList.contains('halt'), document.querySelectorAll('.falsch').length]")).toEqual([false, false, 0]);
  });
  test('direkt nach dem letzten Fang einer Welle: erst Pause, die neue Regel kommt nach „Weiter“', async ({ page }) => {
    await jagdRunde(page);
    await intern(page, 'runde.gefangen = [1,2,3,4,5].map(n => n * runde.regel.zahl); const p = J.passt; J.passt = () => true; gewechselt = -Infinity; fange(runde.zahlen[0]); J.passt = p; parent.document.getElementById("game-overlay-close").click()'); // im selben Zug: Auf einem langsamen Rechner wären die 700 ms bis zur neuen Regel sonst vorbei
    await da(page, 'pause');
    await page.waitForTimeout(900);
    await da(page, 'pause');
    await spiel(page).getByRole('button', { name: 'Weiter jagen' }).click();
    await da(page, 'neue-regel');
    expect(await intern(page, 'runde.nr')).toBe(1);
  });
  test('direkt nach dem letzten Fang der Runde: Das Ergebnis kommt sofort, der Rekord bleibt', async ({ page }) => {
    await jagdRunde(page);
    await intern(page, 'runde.nr = J.WELLEN - 1; runde.gefangen = [1,2,3,4,5].map(n => n * runde.regel.zahl); const p = J.passt; J.passt = () => true; gewechselt = -Infinity; fange(runde.zahlen[0]); J.passt = p; parent.document.getElementById("game-overlay-close").click()'); // im selben Zug, siehe oben
    await da(page, 'ende');
    expect(await intern(page, 'stand.rekorde[1].medaillen')).toBe(3);
    await zurueck(page);
    await da(page, 'stufen');
    await page.waitForTimeout(700); // der Rest der Wartezeit nach dem Fang
    await da(page, 'stufen');
  });
  test('Hilfe und Tutorial führen dorthin, wo sie geöffnet wurden, das Ergebnis zur Stufenwahl', async ({ page }) => {
    await spiel(page).locator('#stufen .rund').click();
    await da(page, 'hilfe');
    await zurueck(page);
    await expect(spiel(page).locator('#hilfe')).toBeHidden();
    await intern(page, 'stand.tutorialGesehen = false');
    await spiel(page).locator('[data-stufe="1"]').click();
    await da(page, 'tutorial');
    await zurueck(page);
    await expect(spiel(page).locator('#tutorial')).toBeHidden();
    await da(page, 'stufen');
    expect(await intern(page, 'stand.tutorialGesehen')).toBe(false);
    await intern(page, 'stand.tutorialGesehen = true');
    await jagdRunde(page);
    await zurueck(page);
    await page.waitForTimeout(100);
    await spiel(page).locator('#pause').getByRole('button', { name: 'Hilfe' }).click();
    await da(page, 'hilfe');
    await zurueck(page);
    await da(page, 'pause');
    await intern(page, 'zeigeEnde()');
    await zurueck(page);
    await da(page, 'stufen');
  });
});

test.describe('ZH8: Space Invader', () => {
  test.beforeEach(async ({ page }) => { await appStart(page); await oeffneSpiel(page, 'invader'); });
  const zustand = page => page.evaluate(() => invState);

  test('Spiel, Pause, Startbild, Spiele; in der Pause bewegt sich nichts', async ({ page }) => {
    await page.evaluate(() => { score = 120; lives = 2; });
    await zurueck(page);
    await expect(page.locator('#pauseOv')).toBeVisible();
    const bild = () => page.evaluate(() => JSON.stringify([score, lives, player.x, enemies.map(e => [e.x, e.y])]));
    const a = await bild();
    await page.waitForTimeout(200);
    expect(await bild()).toBe(a);
    await page.locator('#pauseResume').click();
    expect(await zustand(page)).toBe('playing');
    await zurueck(page);
    await zurueck(page);
    await expect(page.locator('#menuBtns')).toBeVisible();
    await zurueck(page);
    await zuGenau(page, 'invader');
    expect(await page.evaluate(() => loadHs(SETTINGS.diff).map(e => e.score))).toEqual([120]); // wie beim ✕ in 2.19
  });
  test('Einstellungen schließen, Spielende führt zum Startbild', async ({ page }) => {
    await zurueck(page);
    await page.locator('#pauseSettings').click();
    await zurueck(page);
    await expect(page.locator('#settOv')).toBeHidden();
    await expect(page.locator('#pauseOv')).toBeVisible();
    await page.evaluate(() => { rundeBeenden(); showHsOverlay(); });
    await page.locator('#hsSettings').click();
    await zurueck(page);
    await expect(page.locator('#hsOv')).toBeVisible();
    await zurueck(page);
    await expect(page.locator('#menuBtns')).toBeVisible();
    await page.evaluate(() => { invStartGame(); lives = 1; player.inv = 0; onHit(); });
    expect(await zustand(page)).toBe('dying');
    await zurueck(page);
    expect(await zustand(page)).toBe('menu');
  });
});

test.describe('ZH2: Tastatur', () => {
  const SCHRITTE = { jnr: 3, knobel: 2, jagd: 3, invader: 3 };
  const los = { jnr: lumoLevel, knobel: page => starteRaetsel(spiel(page), page, 'plus', 2), jagd: jagdRunde, invader: async () => {} };
  for (const id of SPIELE) for (const taste of ['Enter', 'Space']) test(`${id} mit ${taste} verlassen`, async ({ page }) => {
    await vorbereiten(page, id);
    await appStart(page);
    await oeffneSpiel(page, id);
    await los[id](page);
    await page.keyboard.press('Shift'); // letzte Eingabe war die Tastatur
    await knopf(page).focus();
    for (let i = 1; i <= SCHRITTE[id]; i++) {
      if (id === 'invader') await page.evaluate(() => { pBullets.length = 0; });
      await page.keyboard.press(taste);
      if (id === 'invader') expect(await page.evaluate(() => pBullets.length)).toBe(0);
      if (i < SCHRITTE[id]) {
        await page.waitForTimeout(SPERRE_MS + 30);
        await expect(knopf(page)).toBeFocused();
        // am Rahmen gemessen, nicht an :focus-visible: Safari setzt das nach einem focus() aus dem Skript nicht
        await expect(knopf(page)).toHaveCSS('outline-style', 'solid');
        await expect(knopf(page)).toHaveCSS('outline-width', '3px');
      }
    }
    await zuGenau(page, id);
    await expect(page.locator(id === 'knobel' ? '#kachel-knobeln' : `.game-card[data-game="${id}"] button`)).toBeFocused();
  });
  test('Wie Safari, ohne :focus-visible nach focus() aus dem Skript: Der Fokus bleibt auf dem Knopf, der Rahmen ist da', async ({ page }) => {
    await page.addInitScript(() => {
      const echt = Element.prototype.matches;
      Element.prototype.matches = function (s) { return s === ':focus-visible' ? false : echt.call(this, s); };
    });
    await vorbereiten(page, 'jnr');
    await appStart(page);
    await oeffneSpiel(page, 'jnr');
    await los.jnr(page);
    await page.addStyleTag({ content: '.spiel-zurueck:focus-visible { outline: none; }' });
    await knopf(page).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(SPERRE_MS + 30);
    await expect(knopf(page)).toBeFocused();
    await expect(knopf(page)).toHaveCSS('outline-style', 'solid');
    // Danach mit dem Finger oder der Maus: kein Rahmen
    await knopf(page).dispatchEvent('pointerdown');
    await expect(knopf(page)).toHaveCSS('outline-style', 'none');
  });
  test('Eine gehaltene Taste geht nur einen Schritt', async ({ page }) => {
    await appStart(page);
    await oeffneSpiel(page, 'invader');
    await knopf(page).focus();
    await page.keyboard.down('Enter');
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(50); await page.keyboard.down('Enter'); }
    await page.keyboard.up('Enter');
    expect(await page.evaluate(() => invState)).toBe('paused');
  });
  for (const id of SPIELE) for (const taste of ['Enter', 'Space']) test(`${id}: ${taste} doppelt oder gehalten öffnet das Spiel nicht wieder`, async ({ page }) => {
    await vorbereiten(page, id);
    await appStart(page);
    const zumLetztenSchritt = async () => {
      await oeffneSpiel(page, id);
      if (id === 'invader') await page.evaluate(() => invShowMenu());
      await knopf(page).focus();
    };
    const offen = () => page.evaluate(() => !!currentGame || document.getElementById('space-invader').classList.contains('active'));
    await zumLetztenSchritt();
    await page.keyboard.press(taste);
    await page.waitForTimeout(120);
    await page.keyboard.press(taste);
    await page.waitForTimeout(400);
    expect(await offen(), 'doppelt').toBe(false);
    await zumLetztenSchritt();
    await page.keyboard.down(taste);
    for (let i = 0; i < 12; i++) { await page.waitForTimeout(50); await page.keyboard.down(taste); }
    await page.keyboard.up(taste); // die Leertaste schließt erst hier, danach gilt noch die Sperre
    await page.waitForTimeout(SPERRE_MS + 30);
    expect(await offen(), 'gehalten').toBe(false);
    await page.keyboard.press(taste); // ein neuer Druck danach zählt wieder
    await expect.poll(offen).toBe(true);
  });
  test('Dialog „Stern einsetzen“: doppeltes Enter kostet keinen Stern', async ({ page }) => {
    await appStart(page, { stars: 3 });
    await oeffneSpiel(page, 'jnr');
    await page.evaluate(() => { state.gameSecondsLeft = 1; });
    await expect(page.locator('#star-expired-modal')).toBeVisible();
    await knopf(page).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await zuGenau(page, 'jnr');
    expect(await page.evaluate(() => state.stars)).toBe(3);
  });
  test('Space Invader: nach einem Mausklick auf „← Zurück“ beendet die Leertaste die Runde nicht', async ({ page }) => {
    await appStart(page);
    await oeffneSpiel(page, 'invader');
    await zurueck(page);
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => invState)).toBe('paused');
  });
  test('Space Invader: nach „Fortsetzen“ mit P schießt die Leertaste wieder', async ({ page }) => {
    await appStart(page);
    await oeffneSpiel(page, 'invader');
    await zurueck(page);
    await page.evaluate(() => resumeGame());
    await page.keyboard.down('Space');
    await expect.poll(() => page.evaluate(() => pBullets.length)).toBeGreaterThan(0);
    await page.keyboard.up('Space');
    expect(await page.evaluate(() => invState)).toBe('playing');
  });
});

test.describe('ZH9, ZH10: Stern-Zeit und Spielstände', () => {
  for (const id of ['jnr', 'invader']) test(`${id}: in der Pause und nach dem Schließen steht die Zeit`, async ({ page }) => {
    await appStart(page);
    await oeffneSpiel(page, id);
    if (id === 'jnr') await lumoLevel(page);
    const zeit = () => page.evaluate(() => state.gameSecondsLeft);
    await expect.poll(zeit, { timeout: 8000 }).toBeLessThan(599);
    await zurueck(page);
    const a = await zeit();
    await page.waitForTimeout(1500);
    expect(await zeit()).toBe(a);
    await zurueck(page); await zurueck(page);
    await zuGenau(page, id);
    const b = await zeit();
    await page.waitForTimeout(1300);
    expect(await zeit()).toBe(b);
    await page.reload();
    expect(await zeit()).toBe(b);
  });
  test('Ein wartender Marathon bleibt unverändert', async ({ page }) => {
    await appStart(page, { settings: { ...defaultState().settings, inputMode: 'tap' } });
    await zuModus(page, 'turnier');
    await page.click('#turnier-modal button:has-text("Los geht")');
    await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
    await page.evaluate(() => document.getElementById('choice-' + game.q.choices.indexOf(game.q.ans)).click());
    await expect.poll(() => page.evaluate(() => game.active && !game.answered)).toBe(true);
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    const marathon = () => page.evaluate(() => localStorage.getItem(marathonSchluessel('einmaleins')));
    const alt = await marathon();
    expect(alt).toBeTruthy();
    for (const id of SPIELE) { await oeffneSpiel(page, id); for (let i = 0; i < 3 && await knopf(page).isVisible(); i++) await zurueck(page); await zuGenau(page, id); }
    expect(await marathon()).toBe(alt);
  });
});

test.describe('ZH11: Doppeltipp', () => {
  for (const id of SPIELE) for (const art of ['Maus', 'Finger']) test(`${id} (${art}): genau ein Schritt, auch auf der Seite dahinter`, async ({ browser }) => {
    const kontext = await browser.newContext({ viewport: id === 'knobel' ? { width: 390, height: 844 } : { width: 844, height: 390 }, hasTouch: art === 'Finger' });
    const page = await kontext.newPage();
    await appStart(page);
    await oeffneSpiel(page, id);
    if (id === 'jnr') await lumoLevel(page);
    if (id === 'jagd') await jagdRunde(page);
    if (id === 'knobel') await starteRaetsel(spiel(page), page, 'plus', 2);
    const k = await knopf(page).boundingBox(), x = k.x + k.width / 2, y = k.y + k.height / 2;
    const tipp = () => (art === 'Finger' ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    const orte = { jnr: ['#msg', '#menu'], knobel: ['#menu'], jagd: ['#pause', '#stufen'], invader: ['#pauseOv', '#menuBtns'] }[id];
    for (const ort of orte) {
      await tipp(); await page.waitForTimeout(100); await tipp();
      await expect((id === 'invader' ? page : spiel(page)).locator(ort)).toBeVisible();
      await page.waitForTimeout(SPERRE_MS + 30);
      await expect((id === 'invader' ? page : spiel(page)).locator(ort)).toBeVisible();
    }
    await tipp(); await page.waitForTimeout(100); await tipp();
    await page.waitForTimeout(100);
    await zuGenau(page, id); // „← Zurück“ der Seite „Spiele“ liegt an derselben Stelle
    await kontext.close();
  });
});

test.describe('ZH12: Das Spiel antwortet nicht oder spät', () => {
  // Ein Spiel, das erst nach einer Weile (oder nie) antwortet
  const attrappe = (page, ms) => page.route('**/zahlenjagd/index.html*', r => r.fulfill({ contentType: 'text/html', body:
    `<body><p id="stufen">Attrappe</p><script>window.JagdLogic = {}; addEventListener('message', e => {
      if (e.data.type !== 'spiel:zurueck' || ${ms} === null) return;
      // In kurzen Schritten warten: Einen langen Timer legt Firefox mit dem der App (1 s) zusammen und meldet sich zu spät.
      const p = parent, ab = performance.now(), uhr = setInterval(() => { if (performance.now() - ab < ${ms}) return;
        clearInterval(uhr); p.postMessage({ type: 'spiel:zurueck', nr: e.data.nr, raus: false }, location.origin); }, 10); });</script>` }));
  test('keine Antwort: zu nach höchstens einer Sekunde, ohne Fehlermeldung', async ({ page }) => {
    await attrappe(page, null);
    await appStart(page); await oeffneSpiel(page, 'jagd');
    const ms = await page.evaluate(() => new Promise(fertig => {
      const t = performance.now(), o = document.getElementById('game-overlay');
      new MutationObserver(() => { if (!o.classList.contains('active')) fertig(performance.now() - t); }).observe(o, { attributes: true });
      document.getElementById('game-overlay-close').click();
    }));
    expect(ms).toBeGreaterThan(900); expect(ms).toBeLessThan(1100);
    await expect(page.locator('#toast.show')).toHaveCount(0);
  });
  test('Antwort nach 0,9 Sekunden gilt', async ({ page }) => {
    await attrappe(page, 900);
    await appStart(page); await oeffneSpiel(page, 'jagd');
    await knopf(page).click();
    await page.waitForTimeout(1400);
    await expect(page.locator('#game-overlay')).toBeVisible();
  });
  test('Die späte Antwort des alten Fensters schließt das neu geöffnete Spiel nicht, auch wenn dort ein Tipp wartet', async ({ page }) => {
    await attrappe(page, null);
    await appStart(page); await oeffneSpiel(page, 'jagd');
    await knopf(page).click();
    await zuGenau(page, 'jagd');
    await oeffneSpiel(page, 'jagd');
    await knopf(page).click();
    const alt = await page.evaluate(() => zurueckNr) - 1;
    await spiel(page).locator('body').evaluate((_, nr) => parent.postMessage({ type: 'spiel:zurueck', nr, raus: true }, location.origin), alt);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => [!!currentGame, !!zurueckWartet])).toEqual([true, true]);
  });
  test('Eine Antwort zu einem früheren Tipp ändert nichts am nächsten Spiel', async ({ page }) => {
    await appStart(page); await oeffneSpiel(page, 'jagd');
    await page.evaluate(() => { closeGame(); });
    await oeffneSpiel(page, 'jnr');
    for (const nr of [0, 1, 99, undefined]) await spiel(page).locator('body').evaluate((_, nr) => parent.postMessage({ type: 'spiel:zurueck', nr, raus: true }, location.origin), nr);
    await page.waitForTimeout(200);
    await expect(page.locator('#game-overlay')).toBeVisible();
  });
  test('noch nicht geladen: sofort zu, keine Fehlermeldung', async ({ page }) => {
    await appStart(page);
    await page.route('**/zahlenjagd/index.html*', () => {}); // hängt
    await page.evaluate(() => { SPIEL_LADE_TIMEOUT_MS = 700; showScreen('spiele'); openGame('jagd'); });
    await knopf(page).click();
    await expect(page.locator('#game-overlay')).toBeHidden({ timeout: 300 });
    await page.waitForTimeout(800);
    await expect(page.locator('#toast.show')).toHaveCount(0);
  });
});

test.describe('ZH61: Stern-Zeit läuft ab', () => {
  const zeitUm = page => page.evaluate(() => { state.gameSecondsLeft = 1; });
  test('ohne Sterne: ein Tipp führt zur Seite „Spiele“, Lumo in der Reihenwahl', async ({ page }) => {
    await appStart(page, { stars: 0 }); await oeffneSpiel(page, 'jnr');
    await spiel(page).locator('button[data-level="1-2"]').click();
    await zeitUm(page);
    await expect(spiel(page).locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei');
    await knopf(page).click();
    await zuGenau(page, 'jnr');
  });
  test('ohne Sterne: Space Invader', async ({ page }) => {
    await appStart(page, { stars: 0 }); await oeffneSpiel(page, 'invader');
    await zeitUm(page);
    // Tipp gleich nach dem Ablauf, im selben Bild: 1,5 Sekunden später schließt das Spiel von selbst
    const danach = await page.evaluate(() => new Promise(fertig => (function warte() {
      if (state.gameSecondsLeft > 0) return requestAnimationFrame(warte);
      const seite = document.getElementById('space-invader'), offen = seite.classList.contains('active');
      document.getElementById('invader-exit-btn').click();
      fertig([offen, seite.classList.contains('active')]);
    })()));
    expect(danach).toEqual([true, false]);
  });
  for (const id of ['jnr', 'invader']) test(`${id}: im Dialog „Stern einsetzen“ geht kein Stern verloren`, async ({ page }) => {
    await appStart(page, { stars: 2 }); await oeffneSpiel(page, id);
    await zeitUm(page);
    await expect(page.locator('#star-expired-modal')).toBeVisible();
    await knopf(page).evaluate(el => el.click()); // der Dialog liegt darüber, mit der Tastatur ist der Knopf erreichbar
    await expect(page.locator('#star-expired-modal')).toBeHidden();
    await zuGenau(page, id);
    expect(await page.evaluate(() => state.stars)).toBe(2);
  });
});
