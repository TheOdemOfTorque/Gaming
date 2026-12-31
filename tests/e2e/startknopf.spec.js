// Startknopf in den Auswahlblättern: immer ganz zu sehen, nichts scheint durch, alles bleibt erreichbar.
// Spec „Befunde der UI-Prüfung beheben Design“, UB10 bis UB13, Testfälle SK1 bis SK8 und SK10.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./fixtures');

test.use({ serviceWorkers: 'block' });

const GROESSEN = [[320, 568], [390, 664], [568, 320], [734, 343]];
const PM = ['plus', 'minus', 'quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche'];
// Blatt → [Selektor des Blatts, Startknopf, öffnet es (läuft in der Seite)]
const BLAETTER = {
  Training: ['#training-modal', '#start-training-btn', () => showTrainingPicker()],
  Blitz: ['#blitz-modal', '#blitz-start-btn', () => showBlitzPicker()],
  Marathon: ['#turnier-modal', '#turnier-start-btn', () => showTurnierPicker()],
};
for (const b of PM) for (const m of ['training', 'blitz', 'turnier']) {
  BLAETTER[`${b} ${m}`] = ['#pm-modal', '#pm-start', new Function(`oeffnePM('${b}'); zeigePMPicker('${m}');`)];
}

// voll: großes Einmaleins, alle Zusätze, alle Klappen offen, wartender Marathon
async function app(page, { voll = false, thema = 'tag' } = {}) {
  await page.route('**/api/**', r => r.fulfill({ status: 501, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(([voll, thema]) => {
    const heute = new Date();
    const s = Object.assign(defaultState(), { name: 'Mia', lastPlayDate: heute.toDateString(), changelogSeenVersion: '999.0', state_version: STATE_VERSION,
      profil: { klasse: 5, schuljahr: heute.getMonth() >= 7 ? heute.getFullYear() : heute.getFullYear() - 1, zusatz: [] } });
    Object.values(s.pm).forEach(b => { b.erklaert = true; }); // sonst liegt die Erklärung über dem Blatt
    s.settings.inputMode = 'tap'; s.settings.hintergrund = thema; s.settings.grosses1x1 = voll;
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, [voll, thema]);
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  await page.addStyleTag({ content: '.modal-sheet { animation: none !important; }' });
}
async function oeffne(page, name, voll = false) {
  const [blatt, , oeffnen] = BLAETTER[name];
  await page.evaluate(oeffnen);
  await expect(page.locator(blatt)).toHaveClass(/active/);
  if (voll) await page.evaluate(blatt => {
    document.querySelectorAll(blatt + ' details').forEach(d => { d.open = true; });
    document.querySelectorAll(blatt + ' .turnier-wartet').forEach(w => { if (document.querySelector('#pm-start').textContent.includes('Marathon') || blatt === '#turnier-modal') w.style.display = ''; });
  }, blatt);
  await page.evaluate(() => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)))); // die App misst die Leiste nach dem Zeichnen
}
// Was am Startknopf nicht stimmt: nicht ganz im Fenster oder etwas liegt darüber
const pruefe = (page, start) => page.evaluate(start => {
  const k = document.querySelector(start), r = k.getBoundingClientRect(), f = [];
  if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) f.push(`liegt bei ${Math.round(r.top)} bis ${Math.round(r.bottom)} von ${innerHeight}`);
  if (k.scrollWidth > k.clientWidth || k.scrollHeight > k.clientHeight) f.push('Text ragt heraus');
  const x = [r.left + 8, r.right - 8], y = [r.top + 8, r.bottom - 8];
  for (const [a, b] of [[x[0], y[0]], [x[1], y[0]], [x[0], y[1]], [x[1], y[1]], [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]]) {
    const oben = document.elementFromPoint(a, b);
    if (oben !== k && !k.contains(oben)) f.push(`verdeckt bei ${Math.round(a)}, ${Math.round(b)}`);
  }
  return f;
}, start);

for (const [b, h] of GROESSEN) for (const voll of [false, true]) test(`SK1, SK2: alle Blätter${voll ? ', voll' : ''}, bei ${b}×${h}: Startknopf ganz zu sehen, auch beim Rollen`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await app(page, { voll });
  const fehler = [];
  for (const [name, [blatt, start]] of Object.entries(BLAETTER)) {
    await oeffne(page, name, voll);
    const sheet = page.locator(blatt + ' .modal-sheet');
    const max = await sheet.evaluate(e => { e.scrollTop = 0; return e.scrollHeight - e.clientHeight; });
    for (const y of [...Array(Math.ceil(max / 60) + 1).keys()].map(i => Math.min(i * 60, max))) {
      await sheet.evaluate((e, y) => { e.scrollTop = y; }, y);
      const f = await pruefe(page, start);
      if (f.length) fehler.push(`${name}, gerollt ${Math.round(y)}: ${f}`);
    }
    await page.evaluate(blatt => document.querySelector(blatt).classList.remove('active'), blatt);
  }
  expect(fehler).toEqual([]);
});

for (const [b, h] of GROESSEN) test(`SK3: bei ${b}×${h} passt die längste Beschriftung`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await app(page, { voll: true });
  await oeffne(page, 'Training');
  await page.evaluate(() => { state.trainingConfig.alleReihen = false; state.trainingConfig.reihen = [...Array(19).keys()].map(i => i + 2); updateTrainingStartBtn(); });
  await expect(page.locator('#start-training-btn')).toContainText('19er, 20er üben!');
  expect(await pruefe(page, '#start-training-btn')).toEqual([]);
  await page.evaluate(() => closeTrainingModal());
  await oeffne(page, 'Blitz');
  await page.evaluate(() => { Object.assign(state.blitzConfig, { alleReihen: false, reihen: [17, 18, 19, 20], rechenart: 'gemischt' }); updateBlitzStartBtn(); });
  expect(await pruefe(page, '#blitz-start-btn')).toEqual([]);
});

for (const [b, h] of GROESSEN) for (const name of ['Training', 'Blitz', 'Marathon', 'bruchrechnen blitz', 'plus turnier']) {
  test(`SK4: ${name} bei ${b}×${h}: alles lässt sich neben dem Startknopf zeigen und antippen`, async ({ page }) => {
    await page.setViewportSize({ width: b, height: h });
    await app(page, { voll: true });
    await oeffne(page, name, true);
    const [blatt, start] = BLAETTER[name];
    const fehler = await page.evaluate(([blatt, start]) => {
      const sheet = document.querySelector(blatt + ' .modal-sheet'), k = document.querySelector(start), f = [];
      // Mitte aller vier Kanten und, innerhalb der Rundung, die vier Ecken
      const frei = e => { const r = e.getBoundingClientRect(), mx = (r.left + r.right) / 2, my = (r.top + r.bottom) / 2;
        return [[mx, r.top + 2], [mx, r.bottom - 2], [r.left + 2, my], [r.right - 2, my], [r.left + 8, r.top + 8], [r.right - 8, r.top + 8], [r.left + 8, r.bottom - 8], [r.right - 8, r.bottom - 8]]
          .every(([x, y]) => { const o = document.elementFromPoint(x, y); return o === e || e.contains(o); }); };
      for (const e of sheet.querySelectorAll('button, summary')) {
        if (e === k || !e.getClientRects().length) continue;
        let gezeigt = false;
        for (let y = 0; !gezeigt; y += 40) { sheet.scrollTop = y; gezeigt = frei(e); if (y > sheet.scrollHeight - sheet.clientHeight) break; }
        if (!gezeigt) f.push(e.textContent.trim().slice(0, 30));
      }
      sheet.scrollTop = 1e6;
      const ende = k.getBoundingClientRect().bottom, nachher = k.closest('.start-leiste, .modal-sheet > *').nextElementSibling;
      if (nachher && nachher.getBoundingClientRect().top < ende) f.push('ganz unten liegt etwas unter dem Startknopf');
      return f;
    }, [blatt, start]);
    expect(fehler).toEqual([]);
    await page.locator(blatt).getByRole('button', { name: 'Abbrechen' }).click();
    await expect(page.locator(blatt)).not.toHaveClass(/active/);
  });
}

test('SK4: ganz unten reagieren Reihe, „Aufgabe verdecken“ und Paket', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await app(page, { voll: true });
  await oeffne(page, 'Blitz');
  await page.locator('#blitz-reihe-grid button').last().click();
  await page.locator('#blitz-verdecken-toggle [data-ms="2000"]').click();
  expect(await page.evaluate(() => [state.blitzConfig.reihen, state.blitzConfig.verdecken])).toEqual([[20], 2000]);
  await page.evaluate(() => closeBlitzModal());
  await oeffne(page, 'bruchrechnen blitz');
  const vorher = await page.evaluate(() => [..._pmAuswahl]);
  await page.locator('#pm-pakete button:visible').last().click();
  expect(await page.evaluate(() => [..._pmAuswahl])).not.toEqual(vorher);
  await page.evaluate(() => schliessePMPicker());
  await oeffne(page, 'Training');
  await page.locator('#reihe-grid button').last().click();
  await page.locator('#start-training-btn').click();
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
});

test('SK5: bei 568×320 ist über dem Startknopf Platz für eine ganze Reihe Kacheln', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await app(page, { voll: true });
  for (const [name, kachel, lang] of [['Training', '#reihe-grid button'], ['Training', '#reihe-grid button', true], ['Blitz', '#blitz-reihe-grid button'], ['bruchrechnen blitz', '#pm-pakete button'], ['plus training', '#pm-pakete button']]) {
    await oeffne(page, name);
    if (lang) { // längste Beschriftung, der Knopf hat dann mehrere Zeilen
      await page.evaluate(() => { state.trainingConfig.alleReihen = false; state.trainingConfig.reihen = [...Array(19).keys()].map(i => i + 2); updateTrainingStartBtn(); });
      await page.evaluate(() => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))));
    }
    const [blatt, start] = BLAETTER[name];
    const m = await page.evaluate(([blatt, start, kachel]) => {
      const sheet = document.querySelector(blatt + ' .modal-sheet'), k = document.querySelector(kachel);
      k.scrollIntoView({ block: 'nearest' });
      const r = k.getBoundingClientRect(), oben = sheet.getBoundingClientRect().top, leiste = document.querySelector(start).parentElement.getBoundingClientRect().top;
      return { kachel: r.height, frei: leiste - oben, sichtbar: r.top >= oben && r.bottom <= leiste };
    }, [blatt, start, kachel]);
    expect(m.sichtbar, name).toBe(true);
    expect(m.frei, name).toBeGreaterThanOrEqual(m.kachel + 8);
    await page.evaluate(blatt => document.querySelector(blatt).classList.remove('active'), blatt);
  }
});

for (const [b, h] of [[320, 568], [568, 320]]) for (const name of ['Training', 'Blitz', 'bruchrechnen blitz']) test(`SK6: ${name} bei ${b}×${h}: Tab führt nie unter den Startknopf`, async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari erreicht Knöpfe mit Option+Tab, nicht mit Tab');
  await page.setViewportSize({ width: b, height: h });
  await app(page, { voll: true });
  await oeffne(page, name, true);
  const [blatt, start] = BLAETTER[name];
  // Viele Reihen: Der Startknopf hat dann mehrere Zeilen
  if (name === 'Training') await page.evaluate(() => { state.trainingConfig.alleReihen = false; state.trainingConfig.reihen = [...Array(19).keys()].map(i => i + 2); updateTrainingStartBtn(); });
  await page.evaluate(() => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))));
  await page.evaluate(([blatt, start]) => { document.querySelector(start).disabled = false; [...document.querySelectorAll(blatt + ' button')].find(e => e.offsetParent).focus(); }, [blatt, start]);
  const zahl = await page.locator(`${blatt} button:visible, ${blatt} summary:visible`).count();
  const fehler = [];
  for (const taste of ['Tab', 'Shift+Tab']) for (let i = 1; i < zahl; i++) {
    await page.keyboard.press(taste);
    const f = await page.evaluate(([blatt, start]) => {
      const e = document.activeElement, k = document.querySelector(start), l = k.closest('.start-leiste') || k;
      if (!e.closest(blatt)) return 'Fokus hat das Blatt verlassen';
      if (e === k) return null;
      const r = e.getBoundingClientRect(), s = l.getBoundingClientRect();
      return r.top < s.bottom && s.top < r.bottom || r.bottom > innerHeight || r.top < 0 ? `${e.textContent.trim().slice(0, 20)} ${Math.round(r.top)} bis ${Math.round(r.bottom)}, Knopf ab ${Math.round(s.top)}` : null;
    }, [blatt, start]);
    if (f) fehler.push(`${taste} ${i}: ${f}`);
  }
  expect(fehler).toEqual([]);
});

// Kachel so rollen, dass der Startknopf ihre untere Hälfte verdeckt
const halbVerdeckt = page => page.evaluate(() => {
  const sheet = document.querySelector('#training-modal .modal-sheet'), k = document.querySelectorAll('#reihe-grid button')[8], l = sheet.querySelector('.start-leiste');
  sheet.scrollTop += k.getBoundingClientRect().top + k.offsetHeight / 2 - l.getBoundingClientRect().top;
  const r = k.getBoundingClientRect();
  return { x: r.left + r.width / 2, oben: r.top + 12, unten: r.bottom, leiste: l.getBoundingClientRect().top };
});

// Firefox rollt bei Tab nur, wenn das Element gar nicht zu sehen ist. preventScroll stellt das in jedem Browser nach.
test('SK6: Fokus per Tastatur auf einer halb verdeckten Kachel rollt sie neben den Startknopf', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await app(page, { voll: true });
  await oeffne(page, 'Training');
  const vorher = await halbVerdeckt(page);
  expect(vorher.unten).toBeGreaterThan(vorher.leiste + 20);
  await page.keyboard.press('Shift');
  const m = await page.evaluate(() => {
    const k = document.querySelectorAll('#reihe-grid button')[8];
    k.focus({ preventScroll: true, focusVisible: true });
    return { sichtbar: k.matches(':focus-visible'), unten: k.getBoundingClientRect().bottom, leiste: document.querySelector('#training-modal .start-leiste').getBoundingClientRect().top };
  });
  expect(m.sichtbar).toBe(true);
  expect(m.unten).toBeLessThanOrEqual(m.leiste - 8);
});

test('SK4: Tipp auf eine halb verdeckte Kachel wählt sie, das Blatt rollt nicht', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await app(page, { voll: true });
  await oeffne(page, 'Training');
  const { x, oben } = await halbVerdeckt(page);
  const reihe = await page.locator('#reihe-grid button').nth(8).evaluate(e => parseInt(e.textContent.match(/\d+/)[0], 10));
  await page.mouse.click(x, oben);
  expect(await page.evaluate(() => state.trainingConfig.reihen)).toEqual([reihe]);
  // Gemessen an der Kachel: Ändert sich darüber die Höhe eines Hinweises, gleicht der Browser das beim Rollen aus
  const nachher = await page.locator('#reihe-grid button').nth(8).evaluate(e => e.getBoundingClientRect().top + 12);
  expect(Math.abs(nachher - oben)).toBeLessThanOrEqual(8);
});

for (const thema of ['tag', 'nacht', 'dino', 'sterne']) test(`SK7: ${thema}: nichts scheint durch den gesperrten Startknopf und seine Leiste`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await app(page, { voll: true, thema });
  await oeffne(page, 'Training');
  await page.evaluate(() => { state.trainingConfig.alleReihen = false; state.trainingConfig.reihen = []; updateTrainingStartBtn(); });
  const knopf = page.locator('#start-training-btn');
  await expect(knopf).toBeDisabled();
  expect(await knopf.evaluate(e => +getComputedStyle(e).opacity)).toBeLessThan(0.6);
  const sheet = page.locator('#training-modal .modal-sheet'), bilder = [];
  for (const y of [0, 100, 131, 170]) {
    await sheet.evaluate((e, y) => { e.scrollTop = y; }, y);
    const r = await knopf.boundingBox();
    // bis zum unteren Fensterrand, über die ganze Breite des Blatts
    bilder.push((await page.screenshot({ clip: { x: 0, y: r.y - 4, width: 320, height: 568 - r.y + 4 } })).toString('base64'));
  }
  expect(new Set(bilder).size).toBe(1);
});

test('SK7: auch bei Plus ohne gewähltes Paket sieht der Startknopf gesperrt aus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await app(page);
  await oeffne(page, 'plus training');
  const start = page.locator('#pm-start'), farbe = () => start.evaluate(e => getComputedStyle(e).backgroundImage + getComputedStyle(e).backgroundColor);
  await expect(start).toBeEnabled();
  const frei = await farbe();
  await page.evaluate(() => { _pmAuswahl = []; renderPMPakete(); });
  await expect(start).toBeDisabled();
  expect(await farbe()).not.toBe(frei);
});

test('SK8: mit Balken am iPhone steht der Knopf darüber, und Tab rollt Kacheln ganz über die Leiste', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'nur Chromium kann den Balken nachstellen (CDP)');
  await page.setViewportSize({ width: 390, height: 664 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34, bottomMax: 34 } });
  await app(page, { voll: true });
  await oeffne(page, 'Training');
  const m = () => page.evaluate(() => { const e = document.activeElement.getBoundingClientRect(), k = document.querySelector('#start-training-btn').getBoundingClientRect(); return { fokusUnten: e.bottom, knopfOben: k.top, knopfUnten: k.bottom }; });
  expect((await m()).knopfUnten).toBeLessThanOrEqual(664 - 34);
  await page.locator('#training-modal button:visible').first().focus();
  const zahl = await page.locator('#reihe-grid button').count();
  for (let i = 0; i < zahl; i++) {
    await page.keyboard.press('Tab');
    const { fokusUnten, knopfOben } = await m();
    expect(fokusUnten, `Tab ${i + 1}`).toBeLessThanOrEqual(knopfOben - 8); // 8px deckt die Leiste über dem Knopf ab
  }
});

test('SK8: der Startknopf bleibt über dem Balken am iPhone (Regel im CSS)', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8');
  expect(css).toMatch(/\.start-leiste \{[^}]*bottom: max\(\d+px, env\(safe-area-inset-bottom\)\)/);
});

for (const [name, modus] of [['Training', 'training'], ['Blitz', 'blitz'], ['Marathon', 'turnier'], ['plus training', 'training'], ['quadrat turnier', 'turnier']]) test(`SK10: ${name} startet und lässt sich abbrechen`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await app(page);
  const [blatt, start] = BLAETTER[name];
  await oeffne(page, name);
  await page.locator(blatt).getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.locator(blatt)).not.toHaveClass(/active/);
  await oeffne(page, name);
  if (name === 'Training') await page.locator('#reihe-grid button').nth(1).click();
  await page.locator(start).click();
  await expect.poll(() => page.evaluate(() => (document.querySelector('#screen-game.active') || document.querySelector('#erklaer-modal.active')) ? game && game.mode || 'erklärt' : null)).toMatch(new RegExp(modus + '|erklärt'));
});
