const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

// Einstellungen „Meine Klasse“ (#37, Spec 5.7) und Einmaleins nach Klasse (Spec 3.2).

test('Klasse wechseln: Startseite passt sich an', async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => showScreen('settings'));
  await expect(page.locator('#meine-klasse .klasse-seg[data-klasse="3"]')).toHaveClass(/aktiv/);
  await page.locator('#meine-klasse .klasse-seg[data-klasse="1"]').click();
  await page.evaluate(() => showScreen('home'));
  await expect(page.locator('#home-klasse')).toHaveText('Klasse 1');
  await expect(page.locator('#kachel-einmaleins')).toBeHidden();
});

test('Schalter „Einmaleins“ in Klasse 1 zeigt die ×÷-Kachel', async ({ page }) => {
  await frischerStart(page, { klasse: 1 });
  await page.evaluate(() => showScreen('settings'));
  const schalter = page.locator('#meine-klasse input[data-zusatz="einmaleins"]');
  await expect(schalter).not.toBeChecked();
  await expect(page.locator('#meine-klasse input[data-zusatz="grosses1x1"]')).toHaveCount(0);
  await page.locator('#meine-klasse label.toggle:has(input[data-zusatz="einmaleins"])').click();
  await expect(schalter).toBeChecked();
  await page.evaluate(() => showScreen('home'));
  await expect(page.locator('#kachel-einmaleins')).toBeVisible();
  const zusatz = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).profil.zusatz);
  expect(zusatz).toEqual(['einmaleins']);
});

test('Klasse 5+: keine Zusatz-Schalter, Großes 1×1 im Abschnitt', async ({ page }) => {
  await frischerStart(page, { klasse: 5 });
  await page.evaluate(() => showScreen('settings'));
  await expect(page.locator('#meine-klasse input[data-zusatz]')).toHaveCount(0);
  await expect(page.locator('#grosses1x1-toggle')).toBeVisible();
});

test('Klasse 3: Großes 1×1 erst nach Freischalten', async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => showScreen('settings'));
  await expect(page.locator('#grosses1x1-toggle')).toBeHidden();
  await page.locator('#meine-klasse label.toggle:has(input[data-zusatz="grosses1x1"])').click();
  await expect(page.locator('#grosses1x1-toggle')).toBeVisible();
});

test('Klasse 2, erstes Halbjahr: Einmaleins nur Reihen 1, 2, 5, 10 und nur Mal', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-01T10:00:00'));
  await frischerStart(page, { klasse: 2 });
  await page.locator('#kachel-einmaleins').click();
  await page.locator('#screen-einmaleins .mode-card.training').click();
  const reihen = await page.locator('#reihe-grid .training-reihe-btn').evaluateAll((b) => b.map((x) => +x.dataset.reihe));
  expect(reihen).toEqual([1, 2, 5, 10]);
  await expect(page.locator('#training-rechenart-wrap')).toBeHidden();
});

test('Klasse 2, zweites Halbjahr: alle Reihen, nur Mal', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-01T10:00:00'));
  await frischerStart(page, { klasse: 2 });
  await page.locator('#kachel-einmaleins').click();
  await page.locator('#screen-einmaleins .mode-card.blitz').click();
  await expect(page.locator('#blitz-reihe-grid .blitz-reihe-btn')).toHaveCount(10);
  await expect(page.locator('#blitz-rechenart-wrap')).toBeHidden();
});

const SEED_KLASSE2 = 10; // Probe 17.12.2026: Gegenproben werden schon bei Aufgabe 1 rot
test('Klasse 2 Blitz mit „Alle Reihen“ zeigt beim Spielen nur Mal-Aufgaben aus erlaubten Reihen', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-01T10:00:00'));
  await frischerStart(page, { klasse: 2 });
  // Verdecken und Überspringen aus: sonst zeigt die App nach 1 s „🙈“ statt der Aufgabe
  // und springt nach 8 s weiter, und unter Last liest der Test die verdeckte Aufgabe.
  await page.evaluate(() => { state.settings.inputMode = 'tap'; state.settings.rechenart = 'both'; state.blitzConfig.rechenart = 'div'; state.blitzConfig.alleReihen = true; state.blitzConfig.verdecken = 0; state.blitzConfig.ueberspringen = 0; saveState(); });
  await page.locator('#kachel-einmaleins').click();
  await page.locator('#screen-einmaleins .mode-card.blitz').click();
  // Fester Seed: der Startweg ohne Mehrspieler setzt den Zufall nicht zurück, die 15 Aufgaben
  // sind also in jedem Lauf gleich. Mit diesem Seed werden beide Gegenproben sicher rot
  // (Klassengrenze aus, Faktoren bis 12).
  await page.evaluate((seed) => initSeededRNG(seed), SEED_KLASSE2);
  await page.locator('#blitz-start-btn').click();
  // 15 Aufgaben so spielen, wie das Kind sie sieht: Aufgabentext lesen, richtige Antwort antippen.
  // Erlaubt ist nur „Reihe × Faktor“ oder seit #48 auch „0 × Reihe“, Faktoren 0 bis 10.
  const gesehen = [];
  for (let i = 0; i < 15; i++) {
    await expect(page.locator('#question-progress')).toHaveText(`${i} richtig`);
    const text = (await page.locator('#question-text').textContent()).trim();
    gesehen.push(text);
    const m = /^(\d+) × (\d+) = \?$/.exec(text);
    expect(m, `Mal-Aufgabe statt „${text}“`).not.toBeNull();
    const [x, y] = [+m[1], +m[2]];
    const reihe = x === 0 ? y : x, faktor = x === 0 ? 0 : y;
    expect([1, 2, 5, 10], `Reihe in „${text}“`).toContain(reihe);
    expect(faktor, `Faktor in „${text}“`).toBeLessThanOrEqual(10);
    await page.locator('#choices-grid .choice-btn').filter({ hasText: new RegExp(`^${x * y}$`) }).click();
  }
  await expect(page.locator('#question-progress')).toHaveText('15 richtig');
  expect(gesehen).toHaveLength(15);
});

// Review W2: gespeicherte Auswahl außerhalb der Klasse darf den Start nicht blockieren.
test('Klasse 2, gespeicherte 7er-Auswahl: Training zeigt nur erlaubte Auswahl und startet', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-01T10:00:00'));
  await frischerStart(page, { klasse: 2 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; state.trainingConfig.alleReihen = false; state.trainingConfig.reihen = [7]; saveState(); });
  await page.locator('#kachel-einmaleins').click();
  await page.locator('#screen-einmaleins .mode-card.training').click();
  await expect(page.locator('#training-modal')).toBeVisible();
  await expect(page.locator('#training-modal')).not.toContainText('7er');
  await page.locator('#start-training-btn').click();
  await expect(page.locator('#training-modal')).toBeHidden();
  const a = await page.evaluate(() => game.q && game.q.a);
  expect([1, 2, 5, 10]).toContain(a);
});
