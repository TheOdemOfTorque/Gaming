// Der Tipp am Levelbeginn in Lumo: eine schmale Zeile, die nichts verdeckt und Lumo ausweicht
// (Spec „Spiele einheitlich bedienen“, SB4b; Testfälle ZH84 bis ZH90). ZH91 steht in lumo-tutorial.spec.js.
const { test, expect } = require('./fixtures');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { SPIEL, lumo, allein, harness, senden, zumLeuchtturm } = require('./helfer/lumo');

const TEXT = 'Fehler kosten einen Lichtpunkt ●. Die Schlucht kostet ein Leben ♥.';
const GROESSEN = [[568, 264], [734, 287], [844, 334], [844, 390], [1024, 712], [1280, 720]]; // wie ZH26
const level = (id, seed = 1, reihe = 7) => `/jumpnrun/index.html?jnrDebug=1&jnrLevel=${id}&jnrSeed=${seed}&jnrReihe=${reihe}`;
const knopf = (page, name) => page.locator('#msg').getByRole('button', { name, exact: true }).click();
test.use({ viewport: { width: 844, height: 390 } });

const stand = page => page.evaluate(() => {
  const da = id => { const e = document.getElementById(id); return !!e.getClientRects().length && getComputedStyle(e).opacity !== '0'; };
  return { tipp: da('tipp'), ansage: da('ziel-intro'), funken: da('funken') };
});
// Merkt sich in der Seite, wie oft der Tipp erschienen ist, auch zwischen zwei Abfragen
const zaehlen = page => page.addInitScript(() => {
  window.__tipps = 0;
  addEventListener('DOMContentLoaded', () => {
    const e = document.getElementById('tipp'); let da = !e.classList.contains('hidden');
    if (da) window.__tipps++;
    new MutationObserver(() => { const jetzt = !e.classList.contains('hidden'); if (jetzt && !da) window.__tipps++; da = jetzt; }).observe(e, { attributes: true, attributeFilter: ['class'] });
  });
});
const tipps = page => page.evaluate(() => window.__tipps);
async function uhrStart(page, url, spielstand = {}) {
  await page.clock.install();
  await allein(page, spielstand, url);
  await uhrAnhalten(page);
}

test.describe('ZH84: nach einem ganz gespielten Tutorial kommt kein Tipp', () => {
  const MEDAILLEN = { '1-2': { medals: 3 }, '1-3': { medals: 3 }, '2-1': { medals: 3 } };
  for (const [weg, start] of Object.entries({
    'Losspielen': page => page.locator('#btn-start').click(),
    'Kachel': page => page.locator('button.lvl[data-level="1-2"]').click(),
    'Tutorial im Menü': page => page.locator('#btn-tutorial').click()
  })) for (const mathe of ['ziel', 'aus']) test(`${weg}, Zahlen-Modus ${mathe}`, async ({ page }) => {
    test.setTimeout(120000); // rechnet gut 90 s Spielzeit Bild für Bild
    await zaehlen(page);
    await uhrStart(page, SPIEL, { tutorialGesehen: weg === 'Tutorial im Menü', levels: MEDAILLEN, options: { mathe } });
    await start(page);
    await expect(page.locator('#tut-box')).toBeVisible();
    await zumLeuchtturm(page);
    await page.clock.runFor(2500);
    const weiter = async () => {
      if (await page.locator('#reihenwahl').isVisible()) { await page.clock.runFor(1000); await page.keyboard.press('Enter'); }
      await page.clock.runFor(9000);
      expect((await lumo(page)).tutorial).toBe(null);
      expect(await stand(page)).toMatchObject({ tipp: false });
    };
    await weiter();
    await page.locator('#btn-pause').click(); await knopf(page, 'Weiter'); await weiter();
    await page.locator('#btn-pause').click(); await knopf(page, 'Nochmal'); await weiter();
    for (const id of ['1-2', '1-3', '2-1']) {
      await page.locator('#btn-pause').click(); await knopf(page, 'Zum Menü');
      await page.clock.runFor(1000);
      await page.locator(`button.lvl[data-level="${id}"]`).click(); await weiter();
    }
    await page.locator('#btn-pause').click(); await knopf(page, 'Zum Menü'); await page.clock.runFor(1000);
    await page.locator('button.lvl[data-level="1-2"]').click(); await weiter();
    await zumLeuchtturm(page); await page.clock.runFor(1500);
    await knopf(page, 'Nächstes Level'); await weiter();
    expect(await tipps(page)).toBe(0);
    // Neu geöffnet: wieder erlaubt
    await page.reload();
    await page.locator('button.lvl[data-level="1-2"]').click();
    if (mathe === 'ziel') { await page.clock.runFor(1000); await page.keyboard.press('Enter'); }
    await expect(page.locator('#tipp')).toBeVisible();
  });
});

for (const mathe of ['ziel', 'aus']) for (const weg of ['ohne Tutorial', 'Überspringen im ersten Schritt', 'Überspringen im letzten Schritt'])
  test(`ZH85, ZH88: ${weg}, Zahlen-Modus ${mathe}: der Tipp kommt einmal, mit der Zielansage, und bleibt 6 Sekunden länger`, async ({ page }) => {
    await zaehlen(page);
    await uhrStart(page, SPIEL, { tutorialGesehen: weg === 'ohne Tutorial', options: { mathe } });
    await page.locator('#btn-start').click();
    if (weg !== 'ohne Tutorial') {
      await expect(page.locator('#tut-box')).toBeVisible();
      if (weg.includes('letzten')) await page.evaluate(() => window.__jnr.tutZeigen({ index: 4 }));
      await page.locator('#tut-skip').click();
    }
    const ansage = mathe === 'ziel';
    await page.clock.runFor(500);
    expect(await stand(page)).toEqual({ tipp: true, ansage, funken: false });
    await expect(page.locator('#tipp')).toHaveText(TEXT);
    await page.clock.runFor(1700); // 2,2 s
    expect(await stand(page)).toEqual({ tipp: true, ansage: false, funken: false });
    const ende = ansage ? 8000 : 6000;
    await page.clock.runFor(ende - 2200 - 100);
    expect(await stand(page)).toMatchObject({ tipp: true, funken: false });
    await page.clock.runFor(900);
    expect(await stand(page)).toEqual({ tipp: false, ansage: false, funken: true });
    await page.locator('#btn-pause').click(); await knopf(page, 'Nochmal');
    await page.clock.runFor(3000);
    await page.locator('#btn-pause').click(); await knopf(page, 'Weiter');
    await page.clock.runFor(3000);
    expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
    expect(await tipps(page)).toBe(1);
  });

// Alles in Bildschirmpunkten, das Gezeichnete an seiner jetzigen Stelle
const vermessen = page => page.evaluate(() => {
  const T = 16, s = window.__jnr.state(), c = document.getElementById('c').getBoundingClientRect(), f = c.height / 144;
  const welt = (name, x, y, b, h) => ({ name, l: c.left + (x - s.cam) * f, o: c.top + y * f, r: c.left + (x - s.cam + b) * f, u: c.top + (y + h) * f });
  const dom = id => { const e = document.getElementById(id); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { name: id, l: r.left, o: r.top, r: r.right, u: r.bottom }; };
  const dinge = [welt('Lumo', s.x - 3, s.y - 4, 16, 16), welt('Boden', s.cam, 112, 256, 32)];
  window.__jnr.crystals().forEach(k => dinge.push(welt('Kristall ' + k.value, k.tx * T, k.ty * T - 2, 16, 18)));
  window.__jnr.enemies().forEach(e => dinge.push(welt('Wicht', e.x, e.y, 12, 16), welt('Tafel', e.x - 16, e.y - 30, 44, 32)));
  const g = window.__jnr.goal(); dinge.push(welt('Leuchtturm', g.tx * T, (g.ty - 1) * T, 16, 32));
  const t = document.getElementById('tipp'), r = document.createRange(); r.selectNodeContents(t);
  // Zeilen: verschiedene Unterkanten der Textstücke
  const zeilen = new Set([...r.getClientRects()].map(q => Math.round(q.bottom / 8))).size;
  return {
    tipp: dom('tipp'), ansage: dom('ziel-intro'), vital: dom('vital'), dinge, zeilen, schrift: parseFloat(getComputedStyle(t).fontSize),
    fest: ['vital', 'ziel', 'btn-sound', 'btn-pause', 'btn-left', 'btn-right', 'btn-halt', 'btn-jump'].map(dom).filter(Boolean), b: innerWidth, h: innerHeight
  };
});
const trifft = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.o < b.u - 0.5 && b.o < a.u - 0.5;
// Zielansage in ihrer größten Ausdehnung (die Animation zieht sie kurz auf das 1,06-Fache)
const voll = page => page.addStyleTag({ content: '#ziel-intro { animation: none !important; transform: translate(-50%, -50%) scale(1.06) !important; }' });
const lage = (m, zeilen) => {
  const aus = [];
  for (const d of [...m.fest, ...m.dinge]) if (trifft(m.tipp, d)) aus.push(`Tipp über ${d.name}`);
  if (m.ansage && trifft(m.tipp, m.ansage)) aus.push(`Tipp und Zielansage: ${m.tipp.u} > ${m.ansage.o}`);
  if (m.tipp.l < 0 || m.tipp.r > m.b || m.tipp.o < 0 || m.tipp.u > m.h) aus.push('Tipp ragt hinaus');
  if (m.schrift < 15) aus.push(`Schrift ${m.schrift}`);
  if (m.zeilen > zeilen) aus.push(`${m.zeilen} Zeilen`);
  return aus;
};

for (const geraet of ['touch', 'tasten']) test.describe(geraet, () => {
  test.use({ hasTouch: geraet === 'touch' });
  for (const [b, h] of GROESSEN) test(`ZH86: ${b} × ${h}: Der Tipp verdeckt nichts, auch nicht die Zielansage`, async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: b, height: h });
    for (const steuerung of ['standard', 'einfach']) for (const mathe of ['ziel', 'aus']) for (const reihe of [2, 10]) {
      await allein(page, { options: { steuerung, mathe } }, level('1-2', 1, reihe));
      await uhrAnhalten(page);
      await voll(page);
      await expect(page.locator('#tipp')).toBeVisible();
      await page.evaluate(() => {
        window.__jnr.debugSet({ funken: 88, richtig: 88, totalGood: 88 });
      });
      const m = await vermessen(page), wo = `${steuerung}/${mathe}/${reihe}`;
      expect(!!m.ansage, wo).toBe(mathe === 'ziel');
      expect(lage(m, 1), wo).toEqual([]);
      expect(m.tipp.o, wo).toBeCloseTo(b >= 1000 ? m.vital.u + 8 : 58, 0);
      expect((m.tipp.l + m.tipp.r) / 2, wo).toBeCloseTo(b / 2, 0);
    }
  });
});

test.describe('ZH90: hochkant am Computer', () => {
  test.use({ isMobile: false, hasTouch: false }); // Handys zeigen hochkant den Drehhinweis
  for (const [b, h] of [[320, 568], [390, 844], [500, 800]]) test(`${b} × ${h}: höchstens zwei Zeilen, nichts überlappt`, async ({ page }) => {
    await page.clock.install();
    await page.setViewportSize({ width: b, height: h });
    await allein(page, {}, level('1-2', 1, 10));
    await uhrAnhalten(page);
    await voll(page);
    await expect(page.locator('#tipp')).toBeVisible();
    await page.evaluate(() => window.__jnr.debugSet({ richtig: 88, totalGood: 88 }));
    const m = await vermessen(page);
    expect(m.ansage).toBeTruthy();
    expect(lage(m, 2)).toEqual([]);
    if (b === 320) expect(m.tipp.o).toBeCloseTo(98, 0);
  });
});
test('Sehr große Fenster: Der Tipp bleibt unter dem Ziel', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await uhrStart(page, level('1-2', 1, 10));
  await voll(page);
  const m = await vermessen(page);
  expect(m.ansage).toBeTruthy();
  expect(lage(m, 1)).toEqual([]);
});

// Kachel, auf der Lumo losspringt: Boden, Plattform in Zeile 5 und 4, Federpilz (Level 2-1, Landschaft 1)
const SPRUENGE = { Boden: [3, 6], 'Zeile 5': [33, 4], 'Zeile 4': [38, 3], Federpilz: [109, 4] };
for (const [b, h] of GROESSEN) for (const [von, [tx, ty]] of Object.entries(SPRUENGE))
  test(`ZH87, ZH88: ${b} × ${h}, Sprung von ${von}: Der Tipp ist weg, bevor er Lumo verdeckt`, async ({ page }) => {
    await page.setViewportSize({ width: b, height: h });
    await zaehlen(page);
    await uhrStart(page, level('2-1'));
    await page.clock.runFor(300);
    await page.evaluate(([x, y]) => { window.__jnr.debugSet({ funken: 3 }); window.__jnr.teleport(x, y); }, [tx, ty]);
    // Bild für Bild: Abstand zwischen Lumo und Tipp, solange er steht
    const bild = () => page.evaluate(() => {
      const s = window.__jnr.state(), c = document.getElementById('c').getBoundingClientRect(), f = c.height / 144;
      const t = document.getElementById('tipp'), da = !!t.getClientRects().length;
      if (da) window.__lage = t.getBoundingClientRect();
      const q = window.__lage, l = c.left + (s.x - 3 - s.cam) * f, o = c.top + (s.y - 4) * f;
      return { da, funken: !!document.getElementById('funken').getClientRects().length, y: s.y, mode: s.mode,
        nah: l < q.right + 8 && l + 16 * f > q.left - 8 && o < q.bottom + 8 && o + 16 * f > q.top - 8 };
    });
    let beruehrt = false, hoch = 999;
    const verlauf = async bilder => {
      for (let i = 0; i < bilder; i++) {
        await page.clock.runFor(17);
        const z = await bild();
        beruehrt = beruehrt || z.nah; hoch = Math.min(hoch, z.y);
        expect(z.da, `Bild ${i}, y ${z.y}, nah ${beruehrt}`).toBe(!beruehrt);
        expect(z.funken, `Bild ${i}: Funken-Zähler`).toBe(beruehrt);
      }
    };
    await verlauf(20); // fällt auf den Boden, auf dem Federpilz springt Lumo schon
    await page.keyboard.down('Space');
    await verlauf(60);
    await page.keyboard.up('Space');
    expect(hoch, 'Lumo ist gesprungen').toBeLessThan(ty * 16 - 20);
    // Aus der Messung des Test Engineers: Nur hier kommt Lumo überhaupt hin
    if (von === 'Zeile 4' && (b === 844 || b === 1280)) expect(beruehrt).toBe(true);
    if (von === 'Boden') expect(beruehrt).toBe(false);
    if (!beruehrt) return;
    await expect(page.locator('#funken')).toHaveText('✦ ' + await page.evaluate(() => window.__jnr.state().funken));
    await page.locator('#btn-pause').click(); await knopf(page, 'Weiter');
    await page.clock.runFor(500);
    expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
    await page.evaluate(() => window.__jnr.start('1-2', 7)); await page.clock.runFor(500);
    expect(await tipps(page)).toBe(1);
  });

test.describe('ZH88, ZH89: Unterbrechungen', () => {
  for (const [wann, ms] of [['während der Zielansage', 700], ['danach', 4000]]) {
    test(`Pause ${wann}: hinter dem Dialog ist er weg, nach „Weiter“ kommt er noch einmal`, async ({ page }) => {
      await uhrStart(page, level('1-2'));
      await page.clock.runFor(ms);
      expect(await stand(page)).toMatchObject({ tipp: true, funken: false });
      await page.evaluate(() => window.__jnr.debugSet({ funken: 5 }));
      await page.locator('#btn-pause').click();
      expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
      await expect(page.locator('#funken')).toHaveText('✦ 5');
      await page.clock.runFor(3000);
      expect(await stand(page)).toMatchObject({ tipp: false });
      await knopf(page, 'Weiter');
      await page.clock.runFor(5900);
      expect(await stand(page)).toMatchObject({ tipp: true, funken: false });
      await page.clock.runFor(900);
      expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
      await page.locator('#btn-pause').click(); await knopf(page, 'Weiter'); await page.clock.runFor(500);
      expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
    });
    test(`„Zum Menü“ ${wann}: im nächsten Level kommt er wieder`, async ({ page }) => {
      await uhrStart(page, level('1-2'));
      await page.clock.runFor(ms);
      await page.locator('#btn-pause').click(); await knopf(page, 'Zum Menü');
      await page.clock.runFor(9000);
      expect(await stand(page)).toMatchObject({ tipp: false });
      await page.evaluate(() => window.__jnr.start('1-2', 3)); await page.clock.runFor(500);
      expect(await stand(page)).toEqual({ tipp: true, ansage: true, funken: false });
      await page.clock.runFor(8300);
      expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
    });
  }
  test('Alle Leben weg und Leuchtturm erreicht: Tipp weg, Zähler da', async ({ page }) => {
    await uhrStart(page, level('1-2'));
    await page.clock.runFor(500);
    await page.evaluate(() => { window.__jnr.debugSet({ leben: 1, funken: 4 }); window.__jnr.debugFall(); });
    await page.clock.runFor(100);
    expect(await lumo(page)).toMatchObject({ mode: 'lost' });
    expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
    await expect(page.locator('#funken')).toHaveText('✦ 4');
    await page.clock.runFor(1000); await knopf(page, 'Nochmal'); await page.clock.runFor(500);
    expect(await stand(page)).toMatchObject({ tipp: true });
    await zumLeuchtturm(page); await page.clock.runFor(300);
    expect(await lumo(page)).toMatchObject({ mode: 'won' });
    expect(await stand(page)).toMatchObject({ tipp: false, funken: true });
  });
  test('Die Stern-Zeit endet, während der Tipp steht: Er ist weg und bleibt weg', async ({ page }) => {
    await page.clock.install();
    await harness(page, '&jnrLevel=1-2&jnrReihe=7');
    await senden(page, { type: 'jnr:init', jnr: { tutorialGesehen: true } });
    const f = page.frameLocator('#f');
    await page.evaluate(() => document.getElementById('f').contentWindow.__jnr.start('1-2', 7));
    await expect(f.locator('#tipp')).toBeVisible();
    await senden(page, { type: 'jnr:timeup' });
    await expect(f.locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei');
    await expect(f.locator('#tipp')).toBeHidden();
    expect(await f.locator('body').evaluate(e => e.classList.contains('tipp'))).toBe(false);
  });
});
