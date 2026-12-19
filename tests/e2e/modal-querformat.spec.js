const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');

// Modal-Sheets (Training, Blitz) im Querformat: Das Sheet war höher als der Viewport
// und ließ sich nicht scrollen (Overlay ist position:fixed). Headless Chromium schneidet
// dabei oben ab (Titel und erste Reihen weg), Marcos iPhone unten (letzte Reihen und
// Startknopf weg). Beides löst eine Höhenkappe am Sheet plus overflow-y:auto.
// Hochformat (390x844) bleibt unverändert: dort passt alles ohne Scrollen.

async function frischStarten(page) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible({ timeout: 1000 }).catch(() => false)) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
}

async function animationAbwarten(locator) {
  await locator.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
}

// Scrollen wie ein Nutzer (Mausrad über dem Sheet) statt scrollIntoView: Letzteres
// scrollt auch overflow:hidden-Container und würde ein nicht scrollbares Sheet
// durchwinken (Review-Befund 28.10.).
// Mehrere kleine Rad-Schritte bis zum Anschlag, wie ein Kind, das mehrmals wischt: Chromium
// und Firefox binden das Rad nach einem Ruck kurz an das bisherige Ziel (Wheel Latching).
// Ein einzelner großer Ruck kurz nach dem Gegenruck kam deshalb unter Last nicht am Sheet an.
async function radScrollen(page, sheet, deltaY, isMobile) {
  if (isMobile) return wischScrollen(sheet, deltaY);
  const box = await sheet.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const amAnschlag = () => sheet.evaluate((el, runter) =>
    runter ? el.scrollTop >= el.scrollHeight - el.clientHeight - 1 : el.scrollTop <= 0, deltaY > 0);
  for (let i = 0; i < 40 && !(await amAnschlag()); i++) {
    await page.mouse.wheel(0, Math.sign(deltaY) * 100);
    await page.waitForTimeout(50);
  }
}

// Auf dem iPhone (mobiles WebKit) gibt es kein Mausrad, und Playwright kann dort nicht wischen.
// Deshalb prüft der Test, was ein Finger zum Scrollen braucht: Er landet in der Mitte auf dem
// Sheet, das Sheet scrollt selbst (overflow-y auto/scroll), und kein Element vom getroffenen bis
// einschließlich Sheet verbietet senkrechtes Wischen (touch-action none oder ohne pan-y).
// Erst dann scrollt er in kleinen Schritten wie mehrmaliges Wischen.
async function wischScrollen(sheet, deltaY) {
  const finger = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const ziel = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const kette = [];
    for (let n = ziel; n && el.contains(n); n = n.parentElement) {
      kette.push(`${n.tagName.toLowerCase()}${n.id ? '#' + n.id : ''}: ${getComputedStyle(n).touchAction}`);
    }
    return { trifftSheet: !!ziel && el.contains(ziel), overflowY: getComputedStyle(el).overflowY, kette };
  });
  expect(finger.trifftSheet, 'Finger landet auf dem Sheet').toBe(true);
  expect(['auto', 'scroll'], 'Sheet scrollt selbst').toContain(finger.overflowY);
  const sperrend = finger.kette.filter(e => !/: (auto|manipulation)$|pan-y/.test(e));
  expect(sperrend, 'senkrechtes Wischen erlaubt vom Finger bis zum Sheet').toEqual([]);
  await sheet.evaluate(async (el, runter) => {
    for (let i = 0; i < 40; i++) {
      const vorher = el.scrollTop;
      el.scrollBy(0, runter ? 100 : -100);
      await new Promise(requestAnimationFrame);
      if (el.scrollTop === vorher) break;
    }
  }, deltaY > 0);
}

const MODALE = [
  {
    name: 'Training',
    karte: '.mode-card.training',
    modal: '#training-modal',
    start: '#start-training-btn',
    // Startknopf ist disabled, bis eine Reihe gewählt ist. Die erste und die letzte
    // Kachel liegen je nach Browser oben oder unten außerhalb des Viewports; beide
    // müssen nach Scrollen per echtem Klick wählbar sein (Review-Befund 28.10.).
    vorbereiten: async (page, sheet, isMobile) => {
      for (const [pos, deltaY] of [['first', -3000], ['last', 3000]]) {
        const kachel = page.locator('#reihe-grid .training-reihe-btn')[pos]();
        await radScrollen(page, sheet, deltaY, isMobile);
        await expect(kachel).toBeInViewport();
        await kachel.click();
      }
      // toggleTrainingReihe rendert das Raster neu, deshalb frisch nachsehen
      await expect(page.locator('#reihe-grid .training-reihe-btn').first()).toHaveClass(/selected/);
      await expect(page.locator('#reihe-grid .training-reihe-btn').last()).toHaveClass(/selected/);
    },
  },
  {
    name: 'Blitz',
    karte: '.mode-card.blitz',
    modal: '#blitz-modal',
    start: '#blitz-start-btn',
    vorbereiten: async () => {},
  },
];

// Sheet passt in den Viewport; Titel und Startknopf sind nach Scrollen erreichbar und bedienbar.
async function sheetErreichbar(page, m, vp, isMobile) {
  await frischStarten(page);
  await zuKarte(page, m.karte);
  const sheet = page.locator(`${m.modal} .modal-sheet`);
  await expect(sheet).toBeVisible();
  await animationAbwarten(sheet);

  const box = await sheet.boundingBox();
  expect(box.height).toBeLessThanOrEqual(vp.height);
  expect(box.y).toBeGreaterThanOrEqual(0);

  // Titel: nach oben scrollen, dann sichtbar
  const titel = page.locator(`${m.modal} .modal-title`);
  await radScrollen(page, sheet, -3000, isMobile);
  await expect(titel).toBeInViewport();

  // Startknopf: nach unten scrollen, dann sichtbar und klickbar
  await m.vorbereiten(page, sheet, isMobile);
  const start = page.locator(m.start);
  await radScrollen(page, sheet, 3000, isMobile);
  await expect(start).toBeInViewport();
  // Die Position kommt erst kurz nach dem Rad-Scrollen im Layout an, deshalb pollen.
  await expect.poll(async () => {
    const b = await start.boundingBox();
    return b.y >= 0 && b.y + b.height <= vp.height;
  }, { message: 'Startknopf ganz im Bild' }).toBe(true);
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.locator(m.modal)).not.toHaveClass(/active/);
}

for (const vp of [{ width: 844, height: 390 }, { width: 667, height: 375 }]) {
  test.describe(`Querformat ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    for (const m of MODALE) {
      test(`${m.name}-Modal: Sheet passt in den Viewport, Titel und Startknopf erreichbar`, async ({ page, isMobile }) => {
        await sheetErreichbar(page, m, vp, isMobile);
      });
    }
  });
}

// Sichtbare Fläche in Safari auf dem iPhone 15 (devices['iPhone 15'] und devices['iPhone 15 landscape'],
// Bildschirm abzüglich der Safari-Leisten). Nur im Projekt iphone; die Werte oben stammen aus
// Bildschirmgrößen ohne Browserleisten.
for (const vp of [{ width: 393, height: 659, lage: 'hochkant' }, { width: 734, height: 343, lage: 'quer' }]) {
  test.describe(`iPhone 15 ${vp.lage} ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    test.beforeEach(({ isMobile }) => {
      test.skip(!isMobile, 'sichtbare iPhone-Fläche nur im Projekt iphone');
    });

    for (const m of MODALE) {
      test(`${m.name}-Modal: Sheet passt in den Viewport, Titel und Startknopf erreichbar`, async ({ page, isMobile }) => {
        await sheetErreichbar(page, m, vp, isMobile);
      });
    }
  });
}

test.describe('Hochformat 390x844 bleibt unverändert', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const m of MODALE) {
    test(`${m.name}-Modal: Startknopf ohne Scrollen sichtbar, Sheet scrollt nicht`, async ({ page }) => {
      await frischStarten(page);
      await zuKarte(page, m.karte);
      const sheet = page.locator(`${m.modal} .modal-sheet`);
      await expect(sheet).toBeVisible();
      await animationAbwarten(sheet);
      await expect(page.locator(m.start)).toBeInViewport();
      await expect(page.locator(`${m.modal} .modal-title`)).toBeInViewport();
      const masse = await sheet.evaluate(el => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
      expect(masse.scrollHeight).toBeLessThanOrEqual(masse.clientHeight);
    });
  }
});
