// Lumos Tutorial: ein flacher Streifen, der den Weg frei lässt, und ein Ende ohne Dialog
// (Spec „Spiele einheitlich bedienen“, SB1 bis SB4a; Testfälle ZH26 bis ZH37). Wortlaut: tests/unit/jnr-tutorial.test.js.
const { test, expect } = require('./fixtures');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { nachrichtenRuhe } = require('./helfer/uhr-nachrichten');
const { lumo, allein, harness, senden, spieleTutorial, zumLeuchtturm } = require('./helfer/lumo');

const NEU = { tutorialGesehen: false };
const TUTORIAL = '/jumpnrun/index.html?jnrTutorial=1';
const FERTIG = 'Geschafft! Jetzt geht es richtig los.';
const text = seite => seite.locator('#tut-text');
test.use({ viewport: { width: 844, height: 390 } });

// Jeder Schritt mit jedem Hinweis, der dort vorkommen kann
const HINWEISE = { laufen: [null], springen: [null, 'schlucht'], zahlen: [null, 'schlucht', 'autsch', 'nochmal', 'grenze'],
  wicht: [null, 'autsch', 'seite', 'nochmal', 'grenze'], ziel: [null, 'autsch'] };
const SCHRITTE = Object.keys(HINWEISE);
// Kachel, an der Lumo in dem Schritt frühestens und spätestens steht (Spalten in core/tutorial.js)
const STELLEN = { laufen: [1, 4], springen: [4, 16], zahlen: [19, 33], wicht: [29, 48], ziel: [36, 53] };

// Alles in Bildschirmpunkten: Streifen, Anzeigen, Knöpfe und das Gezeichnete an Lumos jetziger Stelle
const vermessen = (page, sprung) => page.evaluate(hoch => {
  const T = 16, s = window.__jnr.state(), c = document.getElementById('c').getBoundingClientRect(), f = c.height / 144;
  const welt = (name, x, y, b, h) => ({ name, l: c.left + (x - s.cam) * f, o: c.top + y * f, r: c.left + (x - s.cam + b) * f, u: c.top + (y + h) * f });
  const dom = (name, id) => { const e = document.getElementById(id); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { name, l: r.left, o: r.top, r: r.right, u: r.bottom }; };
  const dinge = [welt('Lumo', s.x - 3, Math.min(s.y, hoch) - 4, 16, 16), welt('Boden', s.cam, 112, 256, 32), welt('Lücke', 17 * T, 112, 32, 32), welt('Laterne', 32 * T, 93, 16, 19)];
  window.__jnr.crystals().forEach(k => dinge.push(welt('Kristall ' + k.value, k.tx * T, k.ty * T - 2, 16, 18)));
  window.__jnr.enemies().forEach(e => dinge.push(welt('Wicht', e.x, e.y, 12, 16), welt('Tafel', e.x - 16, e.y - 12 - 18, 44, 32))); // nach dem Treffer steigt sie 17 px
  const g = window.__jnr.goal(); dinge.push(welt('Leuchtturm', g.tx * T, (g.ty - 1) * T, 16, 32));
  const z = window.JNR.tutorial.zeiger({ index: s.tutorial.index, fertig: false }, { crystals: window.__jnr.crystals().map(k => ({ ...k, state: 'da' })), enemies: window.__jnr.enemies(), level: { goal: g } });
  if (z) dinge.push(welt('Zeigepfeil', z.x - 5, z.y - 4 - 12 - 2, 11, 16));
  return {
    box: dom('Streifen', 'tut-box'), skip: dom('Überspringen', 'tut-skip'), text: dom('Text', 'tut-text'), dinge,
    knoepfe: ['btn-left', 'btn-right', 'btn-halt', 'btn-jump', 'btn-sound', 'btn-pause'].map(i => dom(i, i)).filter(Boolean),
    anzeigen: ['vital', 'ziel'].map(i => dom(i, i)).filter(Boolean),
    schrift: parseFloat(getComputedStyle(document.getElementById('tut-text')).fontSize), b: innerWidth, h: innerHeight
  };
}, sprung);
const trifft = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.o < b.u - 0.5 && b.o < a.u - 0.5;

for (const geraet of ['touch', 'tasten']) test.describe(geraet === 'touch' ? 'mit dem Finger' : 'mit der Tastatur', () => {
  test.use({ hasTouch: geraet === 'touch' });
  for (const einfach of [false, true]) for (const [b, h] of [[568, 264], [734, 287], [844, 334], [844, 390], [1024, 712], [1280, 720]]) {
    test(`ZH26, ZH28, ZH29: Streifen lässt alles frei, ${einfach ? 'Einfach' : 'Standard'}, ${b} × ${h}`, async ({ page }) => {
      await page.clock.install();
      await page.setViewportSize({ width: b, height: h });
      await allein(page, { ...NEU, options: { steuerung: einfach ? 'einfach' : 'standard' } }, TUTORIAL);
      await expect(page.locator('#tut-box')).toBeVisible();
      await uhrAnhalten(page);
      const befund = [];
      for (const [index, schritt] of SCHRITTE.entries()) for (const hinweis of HINWEISE[schritt]) for (const reihe of [2, 10]) for (const tx of STELLEN[schritt]) {
        await page.evaluate(([o, x]) => { window.__jnr.teleport(x, 6); window.__jnr.tutZeigen(o); },
          [{ index, hinweis, lob: index > 0, rechnung: index === 4 ? '10×10=100' : null, geraet, reihe }, tx]);
        const wo = `${schritt}/${hinweis}/${reihe}/${tx}`, m = await vermessen(page, 999);
        for (const d of [...m.dinge, ...m.knoepfe, ...m.anzeigen]) if (trifft(m.box, d)) befund.push(`${wo}: Streifen über ${d.name}`);
        if (m.schrift < 15) befund.push(`${wo}: Schrift ${m.schrift}`);
        if (m.skip.r - m.skip.l < 44 || m.skip.u - m.skip.o < 44) befund.push(`${wo}: Überspringen zu klein`);
        for (const t of [m.box, m.skip, m.text]) if (t.l < 0 || t.o < 0 || t.r > m.b || t.u > m.h) befund.push(`${wo}: ${t.name} ragt hinaus`);
        if (m.text.u > m.box.u || m.text.o < m.box.o || trifft(m.text, m.skip)) befund.push(`${wo}: Text ragt aus dem Streifen`);
      }
      expect(befund).toEqual([]);
    });
  }
});

test.describe('Fenster hochkant', () => {
  test.use({ isMobile: false, hasTouch: false }); // Handys zeigen hochkant den Drehhinweis
  for (const [b, h] of [[320, 568], [390, 844], [500, 800]]) {
    test(`Hochkant am Computer, ${b} × ${h}: jeder Hinweis ist lesbar und verdeckt nichts`, async ({ page }) => {
      await page.clock.install();
      await page.setViewportSize({ width: b, height: h });
      await allein(page, NEU, TUTORIAL);
      await expect(page.locator('#tut-box')).toBeVisible();
      await uhrAnhalten(page);
      const befund = [];
      for (const [index, schritt] of SCHRITTE.entries()) for (const hinweis of HINWEISE[schritt]) for (const tx of STELLEN[schritt]) {
        await page.evaluate(([o, x]) => { window.__jnr.teleport(x, 6); window.__jnr.tutZeigen(o); },
          [{ index, hinweis, lob: index > 0, rechnung: index === 4 ? '10×10=100' : null, geraet: 'tasten', reihe: 10 }, tx]);
        const wo = `${schritt}/${hinweis}/${tx}`, m = await vermessen(page, 999);
        for (const d of [...m.dinge, ...m.knoepfe, ...m.anzeigen]) if (trifft(m.box, d)) befund.push(`${wo}: Streifen über ${d.name}`);
        for (const a of m.anzeigen) for (const d of m.dinge) if (trifft(a, d)) befund.push(`${wo}: ${a.name} über ${d.name}`);
        if (m.text.r - m.text.l < 150) befund.push(`${wo}: Text nur ${Math.round(m.text.r - m.text.l)} px breit`);
        if (m.skip.r > m.box.r || m.text.u > m.box.u || trifft(m.text, m.skip)) befund.push(`${wo}: Text oder Knopf ragt hinaus`);
      }
      expect(befund).toEqual([]);
    });
  }
});

for (const [b, h] of [[568, 264], [734, 287], [844, 334], [1024, 712], [1280, 720]]) {
  test(`ZH27: Im höchsten Sprung bleibt Lumo frei, am Anfang und vor dem Wicht, ${b} × ${h}`, async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: b, height: h });
    await allein(page, NEU, TUTORIAL);
    await expect(page.locator('#tut-box')).toBeVisible();
    await uhrAnhalten(page);
    for (const [tx, index] of [[1, 0], [4, 1], [16, 1], [33, 3]]) {
      await page.evaluate(([x, i]) => { window.__jnr.teleport(x, 6); window.__jnr.tutZeigen({ index: i, lob: i > 0 }); }, [tx, index]);
      await page.clock.runFor(200);
      let hoch = 999;
      await page.keyboard.down('Space');
      for (let i = 0; i < 30; i++) { await page.clock.runFor(33); hoch = Math.min(hoch, (await lumo(page)).y); }
      await page.keyboard.up('Space');
      expect(hoch, 'Lumo ist gesprungen').toBeLessThan(75);
      const m = await vermessen(page, hoch);
      expect([m.box, ...m.anzeigen].filter(a => trifft(a, m.dinge[0])).map(a => a.name), `Kachel ${tx}`).toEqual([]);
    }
  });
}

for (const geraet of ['touch', 'tasten']) test.describe(`Durchspielen, ${geraet}`, () => {
  test.use({ hasTouch: geraet === 'touch' });
  for (const einfach of [false, true]) for (const [b, h] of [[568, 320], [734, 343]]) {
    test(`ZH30, ZH32: bis zum Leuchtturm, ${einfach ? 'Einfach' : 'Standard'}, ${b} × ${h}, danach läuft das Level von selbst`, async ({ page }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: b, height: h });
      await allein(page, { ...NEU, options: { steuerung: einfach ? 'einfach' : 'standard' } });
      const reihe = parseInt((await page.locator('#start-was').textContent()).match(/(\d+)er/)[1], 10);
      await page.locator('#btn-start').click();
      await spieleTutorial(page, { geraet, einfach });
      await expect.poll(() => lumo(page), { timeout: 5000 }).toMatchObject({ mode: 'play', level: '1-2', reihe, tutorial: null, tutorialGesehen: true, leben: 3 });
      await expect(page.locator('#msg')).toBeHidden();
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_jnr')).levels)).toEqual({});
    });
  }
});

test('ZH31: Der Streifen meldet jeden Schritt der Vorlesehilfe und zählt „1 von 5“', async ({ page }) => {
  await allein(page, NEU, TUTORIAL);
  await expect(text(page)).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('#tut-schritt')).toHaveText('1 von 5');
  await page.evaluate(() => window.__jnr.tutZeigen({ index: 1, hinweis: 'schlucht' }));
  await expect(text(page)).toHaveText('Hoppla, in die Schlucht! Im Level kostet das ein Leben ♥. Versuch es noch mal.');
  await expect(page.locator('#tut-schritt')).toHaveText('2 von 5');
});

// ---------- Ende ----------
const WEGE = {
  'Losspielen': page => page.locator('#btn-start').click(),
  'Tutorial im Menü': page => page.locator('#btn-tutorial').click(),
  'Tutorial in der Hilfe': async page => { await page.locator('#btn-hilfe').click(); await page.locator('#msg').getByRole('button', { name: 'Tutorial' }).click(); }
};
for (const [weg, start] of Object.entries(WEGE)) for (const ende of ['Leuchtturm', 'Überspringen']) {
  test(`ZH32: Tutorial über „${weg}“, Ende mit ${ende}: das Level aus der Zeile läuft, ohne Dialog`, async ({ page }) => {
    await page.clock.install();
    await allein(page, NEU);
    const reihe = parseInt((await page.locator('#start-was').textContent()).match(/(\d+)er/)[1], 10);
    await start(page);
    await expect(page.locator('#tut-box')).toBeVisible();
    await uhrAnhalten(page);
    if (ende === 'Überspringen') await page.locator('#tut-skip').click();
    else {
      await zumLeuchtturm(page);
      await page.clock.runFor(300);
      await expect(text(page)).toHaveText(FERTIG);
      await expect(page.locator('#tut-skip')).toBeHidden();
      await page.clock.runFor(700);
      await expect(text(page)).toHaveText(FERTIG); // lange genug zum Lesen
      await expect(page.locator('#msg')).toBeHidden();
      await page.clock.runFor(1000);
    }
    expect(await lumo(page)).toMatchObject({ mode: 'play', level: '1-2', reihe, tutorial: null });
    await expect(page.locator('#msg')).toBeHidden();
    await expect(page.locator('#reihenwahl')).toBeHidden();
    await expect(page.locator('#tut-box')).toBeHidden();
  });
}

for (const mathe of ['ziel', 'aus']) for (const ende of ['Leuchtturm', 'Überspringen']) {
  test(`ZH33: Tutorial über eine Kachel, Zahlen-Modus ${mathe}, Ende mit ${ende}: genau dieses Level`, async ({ page }) => {
    await allein(page, { ...NEU, options: { mathe }, levels: { '1-2': { medals: 1 } } });
    await page.locator('button.lvl[data-level="1-2"]').click(); // „Losspielen“ stünde auf 1-3
    await expect(page.locator('#tut-box')).toBeVisible();
    if (ende === 'Überspringen') await page.locator('#tut-skip').click(); else await zumLeuchtturm(page);
    if (mathe === 'aus') await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', reihe: null, tutorial: null });
    else {
      await expect(page.locator('#reihenwahl')).toBeVisible();
      expect(await page.evaluate(() => window.__jnr.reihenwahl().level)).toBe('1-2');
    }
  });
}

test.describe('ZH34: während „Geschafft!“ steht', () => {
  const bisFertig = async page => {
    await page.clock.install();
    await harness(page);
    await senden(page, { type: 'jnr:init', jnr: {} });
    const f = page.frameLocator('#f');
    await f.locator('#btn-start').click();
    await expect(f.locator('#tut-box')).toBeVisible();
    await uhrAnhalten(page);
    await zumLeuchtturm(page);
    await page.clock.runFor(300);
    await expect(text(f)).toHaveText(FERTIG);
    return f;
  };
  test('Stern-Zeit läuft ab: nur der Dialog zur Stern-Zeit', async ({ page }) => {
    const f = await bisFertig(page);
    await senden(page, { type: 'jnr:timeup' });
    await expect(f.locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei');
    await page.clock.runFor(3000);
    expect(await lumo(page)).toMatchObject({ mode: 'ended' });
    await expect(f.locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei');
  });
  for (const [name, tun] of [
    ['Taste P', async page => { await page.evaluate(() => document.getElementById('f').contentWindow.focus()); await page.keyboard.press('KeyP'); }],
    ['Escape', async page => { await page.evaluate(() => document.getElementById('f').contentWindow.focus()); await page.keyboard.press('Escape'); }],
    ['Pause-Knopf', async page => page.frameLocator('#f').locator('#btn-pause').click()],
    ['Pause vom Trainer', async page => senden(page, { type: 'jnr:pause' })],
    ['App im Hintergrund', async page => page.evaluate(() => {
      const d = document.getElementById('f').contentDocument;
      Object.defineProperty(d, 'hidden', { configurable: true, value: true });
      d.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(d, 'hidden', { configurable: true, value: false });
    })]
  ]) {
    test(`${name}: das Level beginnt in der Pause und meldet sich nie als aktiv`, async ({ page }) => {
      const f = await bisFertig(page);
      const vorher = await page.evaluate(() => window.__got.length);
      await tun(page);
      await nachrichtenRuhe(page); // die Meldung ist in Lumo angekommen, die Uhr steht noch
      await expect.poll(async () => { await page.clock.runFor(500); return (await lumo(page)).mode; }).toBe('pause');
      expect(await lumo(page)).toMatchObject({ mode: 'pause', level: '1-2', tutorial: null });
      await expect(f.locator('#msg-title')).toHaveText('Pause');
      expect(await page.evaluate(n => window.__got.slice(n).filter(m => m && m.type === 'jnr:aktiv' && m.aktiv), vorher)).toEqual([]);
      await f.getByRole('button', { name: 'Weiter' }).click();
      expect(await lumo(page)).toMatchObject({ mode: 'play', level: '1-2' });
      // die gemerkte Pause gilt nur einmal
      await f.locator('#btn-pause').click();
      await f.getByRole('button', { name: 'Nochmal' }).click();
      expect(await lumo(page)).toMatchObject({ mode: 'play', level: '1-2' });
    });
  }
  test.describe('Gerät hochkant', () => {
    test.use({ hasTouch: true, isMobile: true });
    test.skip(({ browserName }) => browserName === 'firefox', 'isMobile wird in Firefox nicht unterstützt');
    test('Hochkant gedreht: das Level wartet in der Pause, auch nach dem Zurückdrehen', async ({ page }) => {
      const f = await bisFertig(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(f.locator('#portrait-hint')).toBeVisible();
      await page.clock.runFor(2000);
      expect(await lumo(page)).toMatchObject({ mode: 'pause', level: '1-2' });
      await page.setViewportSize({ width: 844, height: 390 });
      await expect(f.locator('#msg-title')).toHaveText('Pause');
      expect(await lumo(page)).toMatchObject({ mode: 'pause', level: '1-2' });
    });
  });
});

test('„Weiter“ vom Trainer, bevor „Geschafft!“ vorbei ist, hebt die gemerkte Pause wieder auf', async ({ page }) => {
  await page.clock.install();
  await harness(page);
  await senden(page, { type: 'jnr:init', jnr: {} });
  const f = page.frameLocator('#f');
  await f.locator('#btn-start').click();
  await expect(f.locator('#tut-box')).toBeVisible();
  await uhrAnhalten(page);
  await zumLeuchtturm(page);
  await page.clock.runFor(300);
  await expect(text(f)).toHaveText(FERTIG);
  await senden(page, { type: 'jnr:pause' });
  await senden(page, { type: 'jnr:weiter' });
  await nachrichtenRuhe(page);
  await page.clock.runFor(2000);
  expect(await lumo(page)).toMatchObject({ mode: 'play', level: '1-2', tutorial: null });
});

// Die Reihenwahl erscheint hier von selbst, während das Kind noch läuft oder springt
for (const taste of ['ArrowRight', 'Space']) {
  test(`Am Leuchtturm noch gehaltene oder getippte Taste (${taste}) wählt in der Reihenwahl nichts`, async ({ page }) => {
    await page.clock.install();
    await allein(page, NEU);
    await page.locator('button.lvl[data-level="1-2"]').click();
    await expect(page.locator('#tut-box')).toBeVisible();
    await uhrAnhalten(page);
    await page.keyboard.down(taste);
    await zumLeuchtturm(page);
    await page.clock.runFor(2000);
    await expect(page.locator('#reihenwahl')).toBeVisible();
    const wahl = () => page.evaluate(() => ({ offen: window.__jnr.state().mode, sel: (window.__jnr.reihenwahl() || {}).sel }));
    for (let i = 0; i < 20; i++) { await page.keyboard.down(taste); await page.clock.runFor(33); } // Wiederholung beim Halten
    expect(await wahl()).toEqual({ offen: 'reihenwahl', sel: 2 });
    await page.keyboard.up(taste);
    await page.keyboard.press(taste); // danach wirkt die Taste wie immer
    expect(await wahl()).toEqual(taste === 'Space' ? { offen: 'play' } : { offen: 'reihenwahl', sel: 3 });
  });
}
test('Ein schneller Tipp auf die Leertaste gleich nach dem Öffnen startet kein Level', async ({ page }) => {
  await page.clock.install();
  await allein(page, NEU);
  await page.locator('button.lvl[data-level="1-2"]').click();
  await expect(page.locator('#tut-box')).toBeVisible();
  await uhrAnhalten(page);
  await zumLeuchtturm(page);
  await page.clock.runFor(200);
  await expect(text(page)).toHaveText(FERTIG);
  for (let i = 0; i < 80 && (await lumo(page)).mode !== 'reihenwahl'; i++) await page.clock.runFor(33);
  await page.clock.runFor(200);
  await page.keyboard.press('Space');
  expect((await lumo(page)).mode).toBe('reihenwahl');
  await page.clock.runFor(500);
  await page.keyboard.press('Space');
  expect((await lumo(page)).mode).toBe('play');
});

test('Fenster während der Pause im Tutorial verkleinert: Leben und Zähler stehen danach unter dem Streifen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Handys zeigen hochkant den Drehhinweis');
  await allein(page, NEU, TUTORIAL);
  await expect(page.locator('#tut-box')).toBeVisible();
  await page.locator('#btn-pause').click();
  await page.setViewportSize({ width: 360, height: 640 });
  await page.locator('#msg').getByRole('button', { name: 'Weiter' }).click();
  const [s, l] = [await page.locator('#tut-box').boundingBox(), await page.locator('#vital').boundingBox()];
  expect(l.y).toBeGreaterThanOrEqual(s.y + s.height);
});

for (const [weg, start, ziel] of [
  ['Losspielen', page => page.locator('#btn-start').click(), { mode: 'play', level: '1-3', tutorial: null }],
  ['Kachel', page => page.locator('button.lvl[data-level="1-2"]').click(), { mode: 'reihenwahl' }]
]) {
  test(`ZH35: Pause im Tutorial über ${weg}: „Weiter“, „Nochmal“ und „Überspringen“ behalten das Ziel`, async ({ page }) => {
    await allein(page, { ...NEU, levels: { '1-2': { medals: 1 } } });
    await start(page);
    const pause = async name => {
      await page.locator('#btn-pause').click();
      await expect(page.locator('#msg-buttons button')).toHaveText(['Weiter', 'Nochmal', 'Überspringen']);
      await page.locator('#msg').getByRole('button', { name }).click();
    };
    await pause('Weiter');
    await expect(page.locator('#tut-box')).toBeVisible();
    await page.evaluate(() => window.__jnr.tutZeigen({ index: 2 }));
    await pause('Nochmal');
    await expect(page.locator('#tut-schritt')).toHaveText('1 von 5');
    await pause('Überspringen');
    await expect.poll(() => lumo(page)).toMatchObject(ziel);
    if (weg === 'Kachel') expect(await page.evaluate(() => window.__jnr.reihenwahl().level)).toBe('1-2');
  });
}

test('ZH36: jnr:tutorial geht genau einmal an den Trainer, nie ein jnr:result', async ({ page }) => {
  await harness(page);
  await senden(page, { type: 'jnr:init', jnr: {} });
  const f = page.frameLocator('#f');
  await f.locator('#btn-start').click();
  await zumLeuchtturm(page);
  await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', tutorial: null });
  await page.evaluate(() => document.getElementById('f').contentWindow.__jnr.startTutorial());
  await f.locator('#tut-skip').click();
  await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', tutorial: null });
  expect(await page.evaluate(() => window.__got.filter(m => m && /^jnr:(tutorial|result)$/.test(m.type)))).toEqual([{ type: 'jnr:tutorial', gesehen: true }]);
});

test.describe('ZH37: schneller Doppeltipp auf „Überspringen“', () => {
  test.use({ hasTouch: true });
  for (const [weg, start, ziel] of [
    ['Losspielen', page => page.locator('#btn-start').tap(), { mode: 'play', level: '1-2' }],
    ['Kachel', page => page.locator('button.lvl[data-level="1-2"]').tap(), { mode: 'reihenwahl' }]
  ]) {
    test(`Start über ${weg}`, async ({ page }) => {
      await allein(page, NEU);
      await start(page);
      await expect(page.locator('#tut-skip')).toBeVisible();
      await page.waitForTimeout(400); // die Sperre gilt 350 ms
      const r = await page.locator('#tut-skip').boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      await page.touchscreen.tap(x, y);
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(500);
      expect(await lumo(page)).toMatchObject(ziel);
      await expect(page.locator('#msg')).toBeHidden();
    });
  }
});
