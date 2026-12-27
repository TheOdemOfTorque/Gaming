// Zahlenjagd mit dem Finger, dazu Fokus und Maus (Spec T9, T13, T15). Der Finger löst andere Ereignisse
// aus als die Maus: Diese Tests tippen deshalb mit page.touchscreen auf Orte, nie auf gemerkte Elemente.
const { test, expect } = require('./fixtures');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const J = require('../../zahlenjagd/jagd-logic.js');

const knopf = (page, name) => page.getByRole('button', { name, exact: true });
const mitte = async ort => { const b = await ort.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const tipp = (page, o) => page.touchscreen.tap(o.x, o.y);
const tippKnopf = async (page, name) => tipp(page, await mitte(knopf(page, name)));
const gefangen = page => page.evaluate(() => runde.gefangen.length);
const fehler = page => page.evaluate(() => runde.fehler.length);

async function oeffne(page) {
  await page.clock.install();
  await page.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [J.SPEICHER, JSON.stringify({ tutorialGesehen: true, rekorde: {} })]);
  await page.goto('/zahlenjagd/');
  await uhrAnhalten(page);
}
async function starte(page) {
  await page.getByRole('button', { name: /^Stufe 2/ }).click();
  await page.clock.runFor(500);
  await knopf(page, 'Los').click();
  await page.clock.runFor(500);
}
// Lässt die Uhr laufen, bis eine passende oder falsche Zahl ganz im Feld ist; unten: nur in der unteren Hälfte.
async function finde(page, passend, unten = false) {
  for (let i = 0; i < 200; i++) {
    const o = await page.evaluate(([passend, unten]) => {
      const f = document.getElementById('feld').getBoundingClientRect();
      for (const z of runde.zahlen) {
        const r = z.el.getBoundingClientRect();
        if (JagdLogic.passt(runde.regel, z.zahl) === passend && r.top >= f.top + (unten ? f.height * 0.6 : 0) && r.bottom <= f.bottom) return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }
      return null;
    }, [passend, unten]);
    if (o) return o;
    await page.clock.runFor(200);
  }
  throw new Error('keine Zahl erschienen');
}

test.describe('Finger', () => {
  test.use({ hasTouch: true });

  test('nach einem Fang wirkt der erste Tipp auf „Pause“, nach der Welle der erste auf „Los“', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    await tipp(page, await finde(page, true));
    expect(await gefangen(page)).toBe(1);
    await tippKnopf(page, 'Pause');
    await expect(page.locator('#pause')).toBeVisible();
    await page.clock.runFor(500);
    await tippKnopf(page, 'Weiter jagen');
    await page.clock.runFor(500);
    for (let i = 2; i <= 6; i++) { await tipp(page, await finde(page, true)); expect(await gefangen(page)).toBe(i); }
    await page.clock.runFor(1500);
    await tippKnopf(page, 'Los');
    await expect(page.locator('#neue-regel')).toBeHidden();
  });

  test('falsche Zahl, dann „Weiter“ mit je einem Tipp', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    await tipp(page, await finde(page, false));
    await expect(page.locator('#erklaerung')).toBeVisible();
    await page.clock.runFor(500);
    await tippKnopf(page, 'Weiter');
    await expect(page.locator('#erklaerung')).toBeHidden();
    expect(await fehler(page)).toBe(1);
  });

  test('Querformat: ein Doppeltipp auf eine falsche Zahl lässt die Erklärung stehen', async ({ page }) => {
    await page.setViewportSize({ width: 734, height: 343 });
    await oeffne(page);
    await starte(page);
    const o = await finde(page, false, true);
    await tipp(page, o);
    await page.clock.runFor(150);
    // Ungünstigster Fall: „Weiter“ liegt genau unter dem Finger
    await tippKnopf(page, 'Weiter');
    await expect(page.locator('#erklaerung')).toBeVisible();
    await page.clock.runFor(400);
    await tippKnopf(page, 'Weiter');
    await expect(page.locator('#erklaerung')).toBeHidden();
    // Und der zweite Tipp auf „Weiter“ trifft keine Zahl, die dahinter schwebt
    const vorher = [await gefangen(page), await fehler(page)];
    await page.clock.runFor(150);
    for (const z of await page.evaluate(() => runde.zahlen.map(z => { const r = z.el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }))) await tipp(page, z);
    expect([await gefangen(page), await fehler(page)]).toEqual(vorher);
  });

  test('Bewegung reduzieren: ein Doppeltipp auf eine richtige Zahl zählt nur einmal', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await oeffne(page);
    await starte(page);
    for (let i = 1; i <= 5; i++) {
      const o = await finde(page, true);
      await tipp(page, o);
      await page.clock.runFor(150);
      expect(await page.evaluate(o => !!document.elementFromPoint(o.x, o.y).closest('button'), o), 'neue Zahl unter dem Finger').toBe(false);
      await tipp(page, o);
      expect([await gefangen(page), await fehler(page)]).toEqual([i, 0]);
      await page.clock.runFor(1500);
    }
  });
});

test('T15: der Fokus geht beim Wechsel zur Stufenwahl nicht verloren', async ({ page }) => {
  const fokus = () => page.evaluate(() => { const a = document.activeElement; return a === document.body ? 'body' : a.closest('#stufen') ? 'stufen' : a.id; });
  await oeffne(page);
  await knopf(page, "So geht's").click();
  await knopf(page, 'Alles klar').click();
  expect(await fokus()).toBe('stufen');
  await starte(page);
  await knopf(page, 'Pause').click();
  await knopf(page, 'Runde beenden').click();
  expect(await fokus()).toBe('stufen');
});

test('Maus: Rechtsklick zählt nicht, nach einer falschen Zahl schließt Enter die Erklärung', async ({ page }) => {
  await oeffne(page);
  await starte(page);
  let o = await finde(page, false);
  await page.mouse.click(o.x, o.y, { button: 'right' });
  expect(await fehler(page)).toBe(0);
  o = await finde(page, false);
  await page.mouse.click(o.x, o.y);
  await expect(knopf(page, 'Weiter')).toBeFocused();
  await page.clock.runFor(500);
  await page.keyboard.press('Enter');
  await expect(page.locator('#erklaerung')).toBeHidden();
});

test('Fokus auf eine Zahl am unteren Rand verschiebt das Spielfeld nicht', async ({ page }) => {
  await oeffne(page);
  await starte(page);
  await page.evaluate(() => { const z = runde.zahlen[0]; z.y = document.getElementById('feld').clientHeight - 5; });
  await page.clock.runFor(32);
  await page.evaluate(() => runde.zahlen[0].el.focus());
  await expect.poll(() => page.evaluate(() => document.getElementById('feld').scrollTop)).toBe(0);
});

test('eine kleine Größenänderung lässt jede Zahl in ihrer Spalte', async ({ page }) => {
  await oeffne(page);
  await starte(page);
  await page.clock.runFor(4000);
  const spalten = () => page.evaluate(() => runde.zahlen.map(z => [z.zahl, z.spalte]));
  const vorher = await spalten();
  const { width, height } = page.viewportSize();
  await page.setViewportSize({ width, height: height - 10 });
  await page.clock.runFor(32);
  expect(await spalten()).toEqual(vorher);
});

for (const [width, height] of [[320, 512], [734, 287]]) test(`Ende bei ${width} × ${height}: beide Knöpfe ohne Scrollen sichtbar`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await oeffne(page);
  await starte(page);
  await page.evaluate(() => { runde.fehler = [55, 36, 44].map((zahl, i) => ({ regel: { art: 'reihe', zahl: 8 - i }, zahl })); zeigeEnde(); });
  await expect(page.locator('#knifflig li')).toHaveCount(3);
  await page.clock.runFor(2000);
  for (const name of ['Nochmal', 'Andere Stufe']) {
    const b = await knopf(page, name).boundingBox();
    expect(b.y, name).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, name).toBeLessThanOrEqual(height);
    expect(b.height, name).toBeGreaterThanOrEqual(44);
  }
  // Die Liste bleibt durch Scrollen vollständig lesbar
  await page.evaluate(() => { const e = document.getElementById('ende'); e.scrollTop = e.scrollHeight; });
  const letzte = await page.locator('#knifflig li').last().boundingBox();
  expect(letzte.y + letzte.height).toBeLessThanOrEqual((await knopf(page, 'Nochmal').boundingBox()).y);
});
