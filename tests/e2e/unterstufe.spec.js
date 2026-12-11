const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

// Klasse 5 und 6: Quadratzahlen, Dezimalzahlen, Brüche, Dezimalbrüche.
// Spec: Vault dev/gaming/specs/Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design.md

async function warteAufFrage(page) {
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered && !game.pausiert))).toBe(true);
}
async function antworte(page, richtig) {
  await warteAufFrage(page);
  const idx = await page.evaluate((r) => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex((c) => c !== game.q.ans)), richtig);
  await page.locator('#choice-' + idx).click();
}
// Öffnet einen Bereich; die Erklärung beim ersten Öffnen wird übersprungen.
async function oeffneBereich(page, bereich) {
  await page.locator('#kachel-' + bereich).click();
  const erkl = page.locator('#erklaer-modal');
  if (await erkl.isVisible({ timeout: 1500 }).catch(() => false)) await page.locator('#erklaer-ueberspringen').click();
  await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', bereich);
}
const lies = (page, k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), k);

test.describe('Sichtbarkeit nach Klasse', () => {
  test('Klasse 2: keine Kacheln für Klasse 5 und 6', async ({ page }) => {
    await frischerStart(page, { klasse: 2 });
    await expect(page.locator('#kachel-quadrat')).toBeHidden();
    await expect(page.locator('#unterstufe-titel')).toBeHidden();
  });

  test('Klasse 4: erst nach dem Schalter „Klasse 5 und 6“ sichtbar', async ({ page }) => {
    await frischerStart(page, { klasse: 4 });
    await expect(page.locator('#kachel-quadrat')).toBeHidden();
    await page.evaluate(() => showScreen('settings'));
    await expect(page.locator('#zusatz-wrap')).toContainText('Klasse 5 und 6');
    await page.locator('#zusatz-wrap label.toggle:has(input[data-zusatz="unterstufe"])').click();
    await page.evaluate(() => showScreen('home'));
    await expect(page.locator('#unterstufe-titel')).toBeVisible();
    await expect(page.locator('#kachel-quadrat')).toBeVisible();
  });

  test('Klasse 5+: Überschrift und Kachel Quadratzahlen', async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await expect(page.locator('#unterstufe-titel')).toHaveText('Klasse 5 und 6');
    await expect(page.locator('#kachel-quadrat')).toBeVisible();
    await expect(page.locator('#kachel-quadrat .rechen-wort')).toHaveText('Quadratzahlen');
    await expect(page.locator('#kachel-quadrat .rechen-zeichen')).toHaveText('x²');
  });
});

test.describe('Quadratzahlen', () => {
  test.beforeEach(async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  });

  test('Erklärung zum Mitmachen beim ersten Öffnen, danach nur über „?“', async ({ page }) => {
    await page.locator('#kachel-quadrat').click();
    const erkl = page.locator('#erklaer-modal');
    await expect(erkl).toBeVisible();
    await expect(page.locator('#erklaer-satz')).toContainText('7 · 7');
    await expect(page.locator('#erklaer-frage')).toHaveText('6² = ?');
    // Falsch: rot, und der Rechenweg erscheint
    await page.locator('#erklaer-antworten button', { hasText: /^12$/ }).click();
    await expect(page.locator('#erklaer-antworten button', { hasText: /^12$/ })).toHaveClass(/wrong/);
    await expect(page.locator('#erklaer-weg')).toHaveText('6² = 6 · 6 = 36');
    // Richtig: grün, „Los geht's“ schließt
    await page.locator('#erklaer-antworten button', { hasText: /^36$/ }).click();
    await expect(page.locator('#erklaer-antworten button', { hasText: /^36$/ })).toHaveClass(/correct/);
    await page.locator('#erklaer-los').click();
    await expect(erkl).toBeHidden();
    await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', 'quadrat');
    await expect(page.locator('#pm-titel')).toHaveText('Quadratzahlen');
    expect((await lies(page, 'henry_einmaleins')).pm.quadrat.erklaert).toBe(true);
    // Zweites Öffnen: keine Erklärung, aber „?“ zeigt sie wieder
    await page.locator('#screen-pm .zurueck-btn').click();
    await page.locator('#kachel-quadrat').click();
    await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', 'quadrat');
    await expect(erkl).toBeHidden();
    await page.locator('#pm-hilfe').click();
    await expect(erkl).toBeVisible();
    await page.locator('#erklaer-ueberspringen').click();
    await expect(erkl).toBeHidden();
  });

  test('„?“ gibt es nur bei den neuen Bereichen, nicht bei Plus', async ({ page }) => {
    await page.locator('#kachel-plus').click();
    await expect(page.locator('#pm-hilfe')).toBeHidden();
  });

  test('Training: Q1 und Q2 vorausgewählt, zehn Aufgaben bis zum Ergebnis', async ({ page }) => {
    await oeffneBereich(page, 'quadrat');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await expect(page.locator('#pm-modal')).toBeVisible();
    const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
    expect(gewaehlt).toEqual(['Q1', 'Q2']);
    await expect(page.locator('#pm-modal .paket-btn[data-paket="Q3"]')).toBeHidden();
    await page.locator('#pm-mehr summary').click();
    await expect(page.locator('#pm-modal .paket-btn[data-paket="Q3"]')).toContainText('Rückwärts');
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await expect(page.locator('#spiel-kopf')).toHaveText('x² Quadratzahlen · Training');
    await expect(page.locator('#question-text')).toHaveText(/^\d+² = \?$/);
    for (let i = 0; i < 9; i++) await antworte(page, true);
    await antworte(page, false);
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    const s = await lies(page, 'henry_einmaleins');
    expect(Object.keys(s.pm.quadrat.stats).length).toBeGreaterThan(0);
    expect(s.pm.quadrat.pakete).toEqual(['Q1', 'Q2']);
    expect(s.xp).toBeGreaterThan(0);
  });

  test('falsche Antwort zeigt die Lösung in der Aufgabenkarte', async ({ page }) => {
    await oeffneBereich(page, 'quadrat');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await antworte(page, false);
    const { a, ans } = await page.evaluate(() => game.q);
    await expect(page.locator('#question-text')).toHaveText(`${a}² = ${ans}`);
  });

  test('Rückwärts: Lücke als Kästchen', async ({ page }) => {
    await oeffneBereich(page, 'quadrat');
    await page.evaluate(() => { state.pm.quadrat.pakete = ['Q3']; saveState(); });
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await expect(page.locator('#question-text')).toHaveText(/^□² = \d+$/);
  });

  test('Blitz: eigener Rekord je Bereich', async ({ page }) => {
    await oeffneBereich(page, 'quadrat');
    await page.locator('#screen-pm .mode-card.pm-blitz').click();
    await page.locator('#pm-start').click();
    await antworte(page, true);
    await antworte(page, true);
    await page.evaluate(() => { game.timeLeft = 1; });
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#results-subtitle')).toContainText('Quadratzahlen-Blitz');
    expect((await lies(page, 'henry_einmaleins')).pm.quadrat.blitzRekord).toBe(2);
  });

  test('Marathon: „Später“ sichert in eigenem Speicherplatz und läuft weiter', async ({ page }) => {
    await oeffneBereich(page, 'quadrat');
    await page.locator('#screen-pm .mode-card.pm-marathon').click();
    await page.locator('#pm-start').click();
    await antworte(page, true);
    await warteAufFrage(page);
    await page.locator('#pause-btn').click();
    await page.locator('#spaeter-btn').click();
    expect((await lies(page, 'henry_marathon_quadrat')).bereich).toBe('quadrat');
    await page.reload();
    await expect(page.locator('#marathon-wartet-stand')).toContainText('Quadratzahlen');
  });
});
