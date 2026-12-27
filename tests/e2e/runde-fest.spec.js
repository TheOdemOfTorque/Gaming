// Während einer Runde verrutscht die Seite nicht (Marco, 27.12.2026: „Während eines Blitzes kann man die App scrollen,
// das nervt, wenn man es aus Versehen macht“). Passt eine Aufgabe nicht ganz ins Bild, bleibt Scrollen möglich.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

const RUNDEN = [['blitz', 'einmaleins'], ['training', 'einmaleins'], ['turnier', 'einmaleins'], ['blitz', 'plus'], ['training', 'plus'], ['turnier', 'plus']];

async function start(page, breite, hoehe, klasse = 3) {
  // Als wäre die App schon installiert: Nur dann gibt es das Banner „Neue Version“.
  await page.addInitScript(() => { try { Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, get: () => ({}) }); } catch (e) { /* kein Service Worker */ } });
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
  await frischerStart(page, { klasse });
  await page.setViewportSize({ width: breite, height: hoehe });
}
async function runde(page, modus, bereich, eingabe) {
  await page.evaluate(([modus, bereich, eingabe]) => {
    state.settings.inputMode = eingabe;
    state.blitzConfig.verdecken = 0;
    PM_BEREICHE.forEach(b => { state.pm[b].erklaert = true; });
    startGame(modus, modus === 'training' && bereich === 'einmaleins' ? [7] : null, bereich);
  }, [modus, bereich, eingabe]);
  await expect(page.locator('#screen-game')).toBeVisible();
}
const FEST = ['pinch-zoom', 'pinch-zoom', 'none']; // Vergrößern mit zwei Fingern bleibt erlaubt
const neueVersion = page => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
// Rollt mit dem Mausrad so weit es geht und meldet, wo die Seite steht.
// Mobile WebKit kennt kein Mausrad. Dort zeigen amFinger und die Lage des letzten Knopfs, dass die Seite feststeht.
async function rolle(page) {
  if (test.info().project.use.isMobile) return page.evaluate(() => Math.round(scrollY));
  const { width, height } = page.viewportSize();
  await page.mouse.move(width / 2, height - 20);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 60); await page.waitForTimeout(40); }
  await page.waitForTimeout(150);
  return page.evaluate(() => Math.round(scrollY));
}
const amFinger = page => page.evaluate(() => {
  const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
  return [h.touchAction, b.touchAction, h.overscrollBehaviorY];
});

for (const [breite, hoehe] of [[390, 659], [375, 553], [320, 568], [734, 343], [820, 1106]]) {
  for (const eingabe of ['tap', 'type']) {
    test(`Runde steht fest bei ${breite} × ${hoehe}, Eingabe ${eingabe}, auch wenn eine neue Version kommt`, async ({ page, isMobile }) => {
      test.setTimeout(90000);
      await start(page, breite, hoehe);
      for (const [modus, bereich] of RUNDEN) {
        await runde(page, modus, bereich, eingabe);
        await neueVersion(page);
        expect(await rolle(page), `${modus} ${bereich}`).toBe(0);
        expect(await amFinger(page)).toEqual(FEST);
        const r = await page.locator('#runde-beenden-btn').boundingBox();
        expect(r.y + r.height).toBeLessThanOrEqual(hoehe);
        await expect(page.locator('#update-banner').first()).toBeHidden();
        await page.evaluate(() => { stoppeWeiterTimer?.(); game.active = false; clearInterval(game.timerInterval); loescheMarathon(game.bereich); showScreen('home'); });
      }
      await expect(page.locator('#update-banner').first()).toBeVisible();
      if (hoehe < 700 && !isMobile) expect(await rolle(page)).toBeGreaterThan(0);
      expect(await amFinger(page)).toEqual(['auto', 'auto', 'auto']);
    });
  }
}

test('Passt die Runde nicht ins Bild, bleibt „Runde beenden“ durch Scrollen erreichbar', async ({ page, isMobile }) => {
  test.skip(!!isMobile, 'Mobile WebKit kennt kein Mausrad');
  await start(page, 320, 440);
  await runde(page, 'blitz', 'plus', 'tap');
  expect(await rolle(page)).toBeGreaterThan(0);
  await expect(page.locator('#runde-beenden-btn')).toBeInViewport({ ratio: 1 });
  // Mehr Platz, zum Beispiel nach dem Drehen: Die Seite steht wieder oben und fest.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => amFinger(page)).toEqual(FEST);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await rolle(page)).toBe(0);
});

// In Klasse 1 zeigt eine falsche Antwort das Zwanzigerfeld, und die Karte wird höher als das Bild.
for (const modus of ['blitz', 'training', 'turnier']) {
  test(`Auch während der Lösung mit Zwanzigerfeld steht die Seite fest: ${modus}`, async ({ page }) => {
    await start(page, 390, 659, 1);
    await runde(page, modus, 'plus', 'tap');
    await page.evaluate(() => { selectAnswer(game.q.choices.findIndex(c => c !== game.q.ans)); });
    await expect(page.locator('#zwanzigerfeld')).toBeVisible();
    await page.waitForTimeout(100); // die Höhe ist gemessen
    // Safari meldet Größenänderungen auch verspätet und beim Ein- und Ausblenden seiner Leisten.
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); });
    const lage = await page.evaluate(() => JSON.stringify({ innerHeight, knopf: document.getElementById('runde-beenden-btn').getBoundingClientRect().bottom, beantwortet: game.answered, aktiv: game.active }));
    expect(await amFinger(page), lage).toEqual(FEST);
    expect(await rolle(page)).toBe(0);
  });
}

test('Wird das Bild während der Lösung zu klein, ist die nächste Aufgabe wieder verschiebbar', async ({ page }) => {
  await start(page, 390, 659);
  await runde(page, 'blitz', 'plus', 'tap');
  await expect.poll(() => amFinger(page)).toEqual(FEST);
  await page.evaluate(() => { selectAnswer(game.q.choices.indexOf(game.q.ans)); });
  await page.setViewportSize({ width: 320, height: 440 });
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(false);
  await expect.poll(() => amFinger(page)).toEqual(['auto', 'auto', 'auto']);
});

test('Beim allerersten Laden kommt kein Banner „Neue Version“', async ({ page }) => {
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
  await frischerStart(page, { klasse: 3 });
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  await neueVersion(page);
  await expect(page.locator('#update-banner')).toHaveCount(0);
  // Wechselt der Service Worker danach noch einmal, ist es eine neue Version.
  await neueVersion(page);
  await expect(page.locator('#update-banner')).toBeVisible();
});
