// Reine Touch-Wege im Trainer, die die übrigen Specs nur über Maus oder Tastatur erreichen:
// Space Invader startet im Menü per Antippen der Spielfläche (touchstart auf #c), Pause-Knopf,
// Feuerknopf und Joystick (touchstart/touchmove/touchend). Nur im Projekt iphone.
//
// Antippen geht über page.touchscreen bzw. locator.tap(). Halten und Ziehen kann Playwright im
// mobilen WebKit nicht (nur tap); dafür löst der Test Touch-Ereignisse mit echten Touch-Objekten
// (document.createTouch, wie in Safari) direkt am Element aus und prüft das sichtbare Ergebnis.
//
// Lumo (jumpnrun) ist hier nicht dabei: jumpnrun.spec.js prüft die Touch-Steuerung mit
// pointerType 'touch' bereits in WebKit mit iPhone-Emulation. Ein Playwright-tap ist kürzer als ein
// Bild in Lumos Spielschleife und bildet ein Halten des Daumens nicht ab. Der Zweig
// setGeraet('touch') bei pointerType 'touch' ändert im Projekt iphone nichts, weil pointer: coarse
// das Gerät schon beim Start auf 'touch' setzt; er greift nur bei Geräten mit Maus und Touchscreen.
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { profilFuer, aktuellesSchuljahr, heuteDerSeite, zuSpiel } = require('./helfer/start');

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, 'Touch-Wege nur im Projekt iphone; die Desktop-Projekte haben keinen Touchscreen');
});

async function invaderSpielt(page) {
  await page.goto('/1x1-trainer/');
  const heute = await heuteDerSeite(page);
  const seeded = Object.assign({}, migrateState(defaultState()), {
    name: 'TestKind', profil: profilFuer(5, aktuellesSchuljahr(heute)), streak: 5, stars: 0, gameSecondsLeft: 600,
    lastRoundDate: heute.toDateString(), changelogSeenVersion: '9.9',
  });
  await page.evaluate((s) => localStorage.setItem('henry_einmaleins', JSON.stringify(s)), seeded);
  await page.reload();
  await zuSpiel(page, 'invader');
  await expect(page.locator('#space-invader')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => invState)).toBe('playing');
}

// Ein Finger (identifier 1) an der Mitte des Elements, um dx nach rechts verschoben.
// Beim Aufsetzen (touchstart) muss der Finger das Element selbst treffen und nicht etwas, das darüber
// liegt; sonst käme die Berührung auf dem Gerät gar nicht an. touchmove und touchend gehen wie in
// Safari an das Element, auf dem der Finger aufgesetzt hat, auch wenn er inzwischen daneben liegt.
async function finger(locator, typ, dx = 0) {
  const getroffen = await locator.evaluate((el, [typ, dx]) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2 + dx, y = r.top + r.height / 2;
    if (typ === 'touchstart') {
      const ziel = document.elementFromPoint(x, y);
      if (!ziel || !el.contains(ziel)) {
        return ziel ? `${ziel.tagName.toLowerCase()}${ziel.id ? '#' + ziel.id : ''}${ziel.className ? '.' + String(ziel.className).trim().replace(/\s+/g, '.') : ''}` : 'nichts';
      }
    }
    const t = document.createTouch(window, el, 1, x + scrollX, y + scrollY, x, y);
    const aufDemGlas = typ === 'touchend' ? document.createTouchList() : document.createTouchList(t);
    el.dispatchEvent(new TouchEvent(typ, {
      bubbles: true, cancelable: true, touches: aufDemGlas, targetTouches: aufDemGlas, changedTouches: document.createTouchList(t),
    }));
    return null;
  }, [typ, dx]);
  expect(getroffen, `Finger trifft ${locator} und nicht ein Element darüber`).toBeNull();
}

// Der Pause-Knopf hört auf touchstart und auf click. Schon das Aufsetzen des Fingers pausiert (touchstart);
// ein echtes Antippen (tap, mit nachfolgendem click) darf nicht doppelt umschalten.
test('Space Invader: Pause-Knopf mit dem Finger pausiert, „Weiter“ antippen spielt weiter, erneut antippen pausiert', async ({ page }) => {
  await invaderSpielt(page);
  // Jede Änderung des Pause-Dialogs mitschreiben: ein doppelter Wechsel (Pause und sofort wieder weg)
  // fiele sonst zwischen zwei Abfragen durch.
  await page.evaluate(() => {
    window.__pauseWechsel = [];
    new MutationObserver(() => window.__pauseWechsel.push(document.getElementById('pauseOv').classList.contains('show')))
      .observe(document.getElementById('pauseOv'), { attributes: true, attributeFilter: ['class'] });
  });
  const pause = page.locator('#bPause');
  await expect(pause).toBeInViewport();
  await finger(pause, 'touchstart');
  await expect(page.locator('#pauseOv')).toBeVisible();
  expect(await page.evaluate(() => invState)).toBe('paused');
  await finger(pause, 'touchend');
  await page.locator('#pauseResume').tap();
  await expect(page.locator('#pauseOv')).toBeHidden();
  expect(await page.evaluate(() => invState)).toBe('playing');
  await pause.tap();
  await expect(page.locator('#pauseOv')).toBeVisible();
  expect(await page.evaluate(() => invState)).toBe('paused');
  expect(await page.evaluate(() => window.__pauseWechsel)).toEqual([true, false, true]);
});

test('Space Invader: im Menü startet Antippen der Spielfläche das Spiel', async ({ page }) => {
  await invaderSpielt(page);
  // Ins Menü wie ein Kind: Pause, dann „Menü“
  await page.locator('#bPause').tap();
  await page.locator('#pauseRestart').tap();
  await expect(page.locator('#menuBtns')).toBeVisible();
  expect(await page.evaluate(() => invState)).toBe('menu');
  // Eine Stelle der Spielfläche, die kein Menüknopf verdeckt
  const punkt = await page.locator('#c').evaluate((c) => {
    const r = c.getBoundingClientRect();
    for (let fy = 0.1; fy < 1; fy += 0.1) {
      for (let fx = 0.1; fx < 1; fx += 0.1) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (y >= 0 && y < innerHeight && document.elementFromPoint(x, y) === c) return { x, y };
      }
    }
    return null;
  });
  expect(punkt, 'freie Stelle auf der Spielfläche').not.toBeNull();
  await page.touchscreen.tap(punkt.x, punkt.y);
  await expect.poll(() => page.evaluate(() => invState)).toBe('playing');
  await expect(page.locator('#menuBtns')).toBeHidden();
});

test('Space Invader: Feuerknopf mit dem Finger halten feuert, Loslassen hört auf', async ({ page }) => {
  await invaderSpielt(page);
  const feuer = page.locator('#bFire');
  await expect(feuer).toBeInViewport();
  expect(await page.evaluate(() => pBullets.length)).toBe(0);
  await finger(feuer, 'touchstart');
  await expect(feuer).toHaveClass(/pressed/);
  await expect.poll(() => page.evaluate(() => pBullets.length)).toBeGreaterThan(0);
  await finger(feuer, 'touchend');
  await expect(feuer).not.toHaveClass(/pressed/);
  expect(await page.evaluate(() => isFire())).toBe(false);
});

test('Space Invader: Joystick mit dem Finger nach rechts ziehen fährt die Figur, Loslassen hält an', async ({ page }) => {
  await invaderSpielt(page);
  const joy = page.locator('#joystick');
  await expect(joy).toBeInViewport();
  const x0 = await page.evaluate(() => player.x);
  await finger(joy, 'touchstart');
  await finger(joy, 'touchmove', 40);
  await expect(page.locator('#joy-knob')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 38, 0)');
  await expect.poll(() => page.evaluate(() => player.x)).toBeGreaterThan(x0 + 5);
  await finger(joy, 'touchend', 40);
  await expect(page.locator('#joy-knob')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  expect(await page.evaluate(() => [isLeft(), isRight()])).toEqual([false, false]);
});
