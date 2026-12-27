const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');

// Plus- und Minus-Trainer (#37, Spec Abschnitt 5.5 und 6.5).

async function warteAufFrage(page) {
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}
async function antworte(page, richtig) {
  await warteAufFrage(page);
  const idx = await page.evaluate((r) => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex((c) => c !== game.q.ans)), richtig);
  await page.locator('#choice-' + idx).click();
}
async function pmTraining(page, bereich) {
  await page.locator('#kachel-' + bereich).click();
  await expect(page.locator('#screen-pm')).toBeVisible();
  await page.locator('#screen-pm .mode-card.pm-training').click();
  await expect(page.locator('#pm-modal')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // Antippen erzwingen, damit kein Antwortart-Dialog dazwischenkommt
  await frischerStart(page, { klasse: 1 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
});

test('Plus-Seite: Training und Blitz in Grün', async ({ page }) => {
  await page.locator('#kachel-plus').click();
  await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', 'plus');
  await expect(page.locator('#pm-titel')).toHaveText('Plus');
  await expect(page.locator('#screen-pm .mode-card.pm-training')).toBeVisible();
  await expect(page.locator('#screen-pm .mode-card.pm-blitz')).toBeVisible();
});

test('Klasse 1: Pakete P1 bis P4 vorausgewählt, P5 unter „Mehr Aufgaben“', async ({ page }) => {
  await pmTraining(page, 'plus');
  const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
  expect(gewaehlt).toEqual(['P1', 'P2', 'P3', 'P4']);
  await expect(page.locator('#pm-modal .paket-btn[data-paket="P5"]')).toBeHidden();
  await page.locator('#pm-mehr summary').click();
  await expect(page.locator('#pm-modal .paket-btn[data-paket="P5"]')).toBeVisible();
  await expect(page.locator('#pm-modal .paket-btn[data-paket="P6"]')).toHaveCount(0);
});

test('Plus-Training durchspielen: Ergebnis, XP, Tage-Serie, Statistik', async ({ page }) => {
  await pmTraining(page, 'plus');
  const xpVorher = await page.evaluate(() => state.xp);
  await page.locator('#pm-start').click();
  await expect(page.locator('#screen-game')).toBeVisible();
  await expect(page.locator('#spiel-kopf')).toContainText('Plus');
  // Die angezeigten Aufgaben mitschreiben: „3 + 4 = ?“ hat den Schlüssel 3+4, „3 + _ = 7“ den Schlüssel 3+_=7.
  const erwartet = {};
  for (let i = 0; i < 10; i++) {
    await warteAufFrage(page);
    const text = (await page.locator('#question-text').textContent()).trim();
    expect(text, 'angezeigte Plus-Aufgabe').toMatch(/^\d+ \+ (\d+ = \?|[_□] = \d+)$/);
    const key = text.replace(/ /g, '').replace(/=\?$/, '').replace('□', '_');
    erwartet[key] = (erwartet[key] || 0) + 1;
    await antworte(page, true);
  }
  await expect(page.locator('#screen-results')).toBeVisible();
  await expect(page.locator('#res-correct')).toHaveText('10');
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')));
  // Gutgeschrieben ist genau, was das Ergebnis anzeigt, und es ist mehr als nichts.
  expect(s.xp).toBeGreaterThan(xpVorher);
  await expect(page.locator('#xp-gained')).toHaveText(`+${s.xp - xpVorher} XP`);
  expect(s.streak).toBe(1);
  // Statistik genau für die gezeigten Aufgaben (frischer Stand), alle richtig beantwortet
  const stats = Object.fromEntries(Object.entries(s.pm.plus.stats).map(([k, v]) => [k, v.correct]));
  expect(stats).toEqual(erwartet);
  expect(Object.values(s.pm.plus.stats).every((v) => v.wrong === 0)).toBe(true);
  expect(s.questionStats).toEqual({});
  expect(s.pm.plus.pakete).toEqual(['P1', 'P2', 'P3', 'P4']);
});

test('Auswahl gilt für die Runde und ist nach dem Neuladen wieder gewählt', async ({ page }) => {
  await pmTraining(page, 'plus');
  await page.locator('#pm-modal .paket-btn[data-paket="P1"]').click();
  await page.locator('#pm-modal .paket-btn[data-paket="P2"]').click();
  await page.locator('#pm-modal .paket-btn[data-paket="P3"]').click();
  await page.locator('#pm-start').click();
  await warteAufFrage(page);
  const pakete = await page.evaluate(() => game.sequence.map((q) => q.paket));
  expect(new Set(pakete)).toEqual(new Set(['P4']));
  await page.locator('#runde-beenden-btn').click();
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
  await pmTraining(page, 'plus');
  const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
  expect(gewaehlt).toEqual(['P4']);
});

test('ohne Paket ist Start gesperrt', async ({ page }) => {
  await pmTraining(page, 'plus');
  for (const p of ['P1', 'P2', 'P3', 'P4']) await page.locator(`#pm-modal .paket-btn[data-paket="${p}"]`).click();
  await expect(page.locator('#pm-start')).toBeDisabled();
});

test('falsche Antwort bis 20: Lösung grün und Zwanzigerfeld', async ({ page }) => {
  await pmTraining(page, 'plus');
  for (const p of ['P1', 'P2', 'P3']) await page.locator(`#pm-modal .paket-btn[data-paket="${p}"]`).click();
  await page.locator('#pm-start').click();
  await antworte(page, false);
  await expect(page.locator('#question-text')).toHaveClass(/loesung/);
  await expect(page.locator('#zwanzigerfeld')).toBeVisible();
  expect(await page.locator('#zwanzigerfeld .zf-punkt').count()).toBe(20);
  await expect(page.locator('#zwanzigerfeld .zf-weg')).toContainText('+');
  // nächste Aufgabe: Feld wieder weg
  await warteAufFrage(page);
  await expect(page.locator('#zwanzigerfeld')).toBeHidden();
});

test('Minus: Lückenaufgabe zeigt Kästchen, nie negative Zahlen', async ({ page }) => {
  await pmTraining(page, 'minus');
  for (const p of ['P1', 'P3', 'P4']) await page.locator(`#pm-modal .paket-btn[data-paket="${p}"]`).click();
  await page.locator('#pm-start').click();
  await warteAufFrage(page);
  await expect(page.locator('#question-text')).toContainText('□');
  for (let i = 0; i < 10; i++) {
    await warteAufFrage(page);
    const q = await page.evaluate(() => ({ choices: game.q.choices, ans: game.q.ans }));
    q.choices.forEach((c) => expect(c).toBeGreaterThanOrEqual(0));
    await antworte(page, true);
  }
  await expect(page.locator('#screen-results')).toBeVisible();
});

test('Blitz Plus: eigener Rekord, keine Einmaleins-Rekorde', async ({ page }) => {
  await page.locator('#kachel-plus').click();
  await page.locator('#screen-pm .mode-card.pm-blitz').click();
  await expect(page.locator('#pm-modal')).toBeVisible();
  await expect(page.locator('#pm-start')).toHaveText(/Blitz/);
  await page.locator('#pm-start').click();
  for (let i = 0; i < 3; i++) await antworte(page, true);
  // Zeit ablaufen lassen, ohne 60 Sekunden zu warten
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect(page.locator('#screen-results')).toBeVisible();
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')));
  expect(s.pm.plus.blitzRekord).toBe(3);
  expect(s.highScores.blitz).toBe(0);
  await page.locator('#screen-results .zurueck-oben').click();
  await expect(page.locator('#screen-pm')).toHaveClass(/active/);
  await expect(page.locator('#pm-rekord')).toContainText('3');
});

test('Runde beenden führt zurück zur Plus-Seite', async ({ page }) => {
  await pmTraining(page, 'plus');
  await page.locator('#pm-start').click();
  await warteAufFrage(page);
  await page.locator('#runde-beenden-btn').click();
  await expect(page.locator('#screen-pm')).toBeVisible();
  await expect(page.locator('#screen-pm')).toHaveAttribute('data-bereich', 'plus');
});

// Fehler (Marco, 08.12.2026): Klasse 5+ zeigte oben P9 und P10 ohne Haken, die gewählten Typen
// lagen unter dem zugeklappten „Mehr Aufgaben“. Regel: Jeder gewählte Typ ist sichtbar, und
// unter dem zugeklappten „Mehr“ ist nichts gewählt.
async function sichtbarGewaehlt(page) {
  return page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => [x.dataset.paket, x.checkVisibility()]));
}

test('Klasse 5+ mit Auswahl aus Klasse 1: alle gewählten Typen stehen oberhalb von „Mehr“', async ({ page }) => {
  await page.evaluate(() => { state.pm.plus.pakete = ['P1', 'P2', 'P3', 'P4']; state.profil.klasse = 5; saveState(); });
  await page.reload();
  await pmTraining(page, 'plus');
  await page.evaluate(() => { document.getElementById('pm-mehr').open = false; });
  const gewaehlt = await sichtbarGewaehlt(page);
  expect(gewaehlt.map(([p]) => p)).toEqual(['P1', 'P2', 'P3', 'P4']);
  expect(gewaehlt.every(([, sichtbar]) => sichtbar)).toBe(true);
  const imMehr = await page.locator('#pm-pakete-mehr .paket-btn.selected').count();
  expect(imMehr).toBe(0);
});

test('Ein unter „Mehr“ gewählter Typ bleibt nach dem Zuklappen sichtbar', async ({ page }) => {
  await pmTraining(page, 'plus');
  await page.locator('#pm-mehr summary').click();
  await page.locator('#pm-modal .paket-btn[data-paket="P5"]').click();
  await page.locator('#pm-mehr summary').click();
  await expect(page.locator('#pm-modal .paket-btn[data-paket="P5"]')).toBeVisible();
  await expect(page.locator('#pm-modal .paket-btn[data-paket="P5"]')).toHaveClass(/selected/);
});

for (const klasse of [1, 2, 3, 4, 5]) {
  test(`Klasse ${klasse}: frisch geöffnet ist jeder gewählte Typ sichtbar, „Mehr“ zugeklappt`, async ({ page }) => {
    await page.evaluate((k) => { state.profil.klasse = k; saveState(); }, klasse);
    await page.reload();
    for (const bereich of ['plus', 'minus']) {
      await page.evaluate(() => showScreen('home'));
      await pmTraining(page, bereich);
      await expect(page.locator('#pm-mehr')).not.toHaveAttribute('open', '');
      const gewaehlt = await sichtbarGewaehlt(page);
      expect(gewaehlt.length).toBeGreaterThan(0);
      expect(gewaehlt.every(([, sichtbar]) => sichtbar)).toBe(true);
      await page.evaluate(() => schliessePMPicker());
    }
  });
}

test('Schuljahreswechsel von Klasse 1 nach 2: die neuen Plus-Typen sind automatisch mit ausgewählt', async ({ page }) => {
  await pmTraining(page, 'plus');
  await page.locator('#pm-start').click();
  await expect(page.locator('#screen-game')).toBeVisible();
  await page.evaluate(() => { game.active = false; state.profil.klasse = 2; saveState(); });
  await page.reload();
  await pmTraining(page, 'plus');
  const gewaehlt = await sichtbarGewaehlt(page);
  expect(gewaehlt.map(([p]) => p)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);
  expect(gewaehlt.every(([, sichtbar]) => sichtbar)).toBe(true);
});
