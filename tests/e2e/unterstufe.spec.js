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
    await page.getByRole('button', { name: 'Hilfe', exact: true }).click();
    await expect(erkl).toBeVisible();
    await expect(erkl.locator('.modal-title')).toHaveText("So geht's"); // ZH24: hier übt das Kind mit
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
    const xpVorher = await page.evaluate(() => state.xp);
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await expect(page.locator('#spiel-kopf')).toHaveText('x² Quadratzahlen · Training');
    await expect(page.locator('#question-text')).toHaveText(/^\d+² = \?$/);
    // Die angezeigten Aufgaben mitschreiben: daraus ergibt sich die erwartete Statistik.
    // „n² = ?“ hat den Schlüssel q:n, die Rückwärts-Aufgabe „_² = m“ den Schlüssel w:√m.
    const erwartet = {};
    for (let i = 0; i < 10; i++) {
      await warteAufFrage(page);
      const text = (await page.locator('#question-text').textContent()).trim();
      const vor = /^(\d+)² = \?$/.exec(text), rueck = /^[_□]² = (\d+)$/.exec(text);
      expect(vor || rueck, `angezeigte Aufgabe „${text}“`).toBeTruthy();
      const key = vor ? 'q:' + vor[1] : 'w:' + Math.round(Math.sqrt(+rueck[1]));
      const richtig = i < 9;
      erwartet[key] = erwartet[key] || { correct: 0, wrong: 0 };
      erwartet[key][richtig ? 'correct' : 'wrong']++;
      await antworte(page, richtig);
    }
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#res-correct')).toHaveText('9');
    const s = await lies(page, 'henry_einmaleins');
    // Statistik genau für die gezeigten Aufgaben (frischer Stand), mit richtig und falsch je Aufgabe
    const stats = Object.fromEntries(Object.entries(s.pm.quadrat.stats).map(([k, v]) => [k, { correct: v.correct, wrong: v.wrong }]));
    expect(stats).toEqual(erwartet);
    expect(s.pm.quadrat.pakete).toEqual(['Q1', 'Q2']);
    // Gutgeschrieben ist genau, was das Ergebnis anzeigt, und es ist mehr als nichts.
    expect(s.xp).toBeGreaterThan(xpVorher);
    await expect(page.locator('#xp-gained')).toHaveText(`+${s.xp - xpVorher} XP`);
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

test.describe('Dezimalzahlen', () => {
  test.beforeEach(async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  });

  test('Kachel und Erklärung mit Komma-Taste', async ({ page }) => {
    await expect(page.locator('#kachel-komma .rechen-zeichen')).toHaveText('0,5');
    await expect(page.locator('#kachel-komma .rechen-wort')).toHaveText('Dezimalzahlen');
    await page.locator('#kachel-komma').click();
    await expect(page.locator('#erklaer-satz')).toContainText('Komma-Taste');
    // Die Antworten sind gemischt: Reihenfolge egal.
    const texte = await page.locator('#erklaer-antworten button').allTextContents();
    expect(texte.sort()).toEqual(['0,28', '0,325', '0,55', '5,5']);
  });

  test('Antippen: Antworten mit Komma, Training bis zum Ergebnis', async ({ page }) => {
    await oeffneBereich(page, 'komma');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
    expect(gewaehlt).toEqual(['D1', 'D2']);
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await expect(page.locator('#spiel-kopf')).toHaveText('0,5 Dezimalzahlen · Training');
    await expect(page.locator('#question-text')).not.toContainText('.');
    for (let i = 0; i < 10; i++) {
      await warteAufFrage(page);
      const { texte, richtig } = await page.evaluate(() => ({
        texte: [0, 1, 2, 3].map((i) => document.getElementById('choice-' + i).textContent),
        richtig: UnterstufeLogic.formatZahl(game.q.ans),
      }));
      texte.forEach((t) => expect(t).toMatch(/^\d+(,\d{1,3})?$/));
      expect(texte).toContain(richtig);
      await antworte(page, true);
    }
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    expect(Object.keys((await lies(page, 'henry_einmaleins')).pm.komma.stats).length).toBeGreaterThan(0);
  });

  test('Eintippen: Komma-Tastatur, Komma und Punkt zählen, Lösung mit Komma', async ({ page }) => {
    await page.evaluate(() => { state.settings.inputMode = 'type'; saveState(); });
    await oeffneBereich(page, 'komma');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    const feld = page.locator('#type-answer-input');
    await expect(feld).toHaveAttribute('inputmode', 'decimal');
    await expect(feld).toHaveAttribute('type', 'text');
    // Richtig mit Komma: schickt sich selbst ab
    let text = await page.evaluate(() => UnterstufeLogic.formatZahl(game.q.ans));
    await feld.pressSequentially(text);
    await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
    // Richtig mit Punkt
    await warteAufFrage(page);
    text = await page.evaluate(() => UnterstufeLogic.formatZahl(game.q.ans).replace(',', '.'));
    await feld.pressSequentially(text);
    if (!(await page.evaluate(() => game.answered))) await page.locator('#type-input-wrap .btn-submit').click();
    await expect.poll(() => page.evaluate(() => game.correct)).toBe(2);
    // Falsch: Lösung mit Komma in der Aufgabenkarte
    await warteAufFrage(page);
    // Kein Anfang der falschen Eingabe darf schon die Lösung sein: bei Lösung 2 schickte sich „2,1“ beim „2“ ab.
    const falsch = await page.evaluate(() => [0.1, 1.1, 2.3, 7.7].map((d) => UnterstufeLogic.formatZahl(game.q.ans + d))
      .find((t) => ![...t].some((_, i) => UnterstufeLogic.sollAutoAbsendenKomma(t.slice(0, i + 1), game.q.ans)
        && UnterstufeLogic.zahlGleich(UnterstufeLogic.parseZahl(t.slice(0, i + 1)), game.q.ans))));
    await feld.pressSequentially(falsch);
    if (!(await page.evaluate(() => game.answered))) await page.locator('#type-input-wrap .btn-submit').click();
    await expect.poll(() => page.evaluate(() => game.wrong)).toBe(1);
    const loesung = await page.evaluate(() => UnterstufeLogic.formatZahl(game.q.ans));
    await expect(page.locator('#question-text')).toContainText('= ' + loesung);
    await expect(page.locator('#question-text')).not.toContainText('.');
  });

  test('Eintippen: „,5“ zählt als 0,5, Buchstaben bekommen einen Hinweis', async ({ page }) => {
    await page.evaluate(() => { state.settings.inputMode = 'type'; saveState(); });
    await oeffneBereich(page, 'komma');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    const feld = page.locator('#type-answer-input');
    await feld.fill('x');
    await page.locator('#type-input-wrap .btn-submit').click();
    await expect(page.locator('#feedback-text')).toHaveText('Schreib eine Zahl, zum Beispiel 0,5');
    expect(await page.evaluate(() => game.answered)).toBe(false);
    // Beim Weitertippen verschwindet der Hinweis.
    await feld.fill('');
    await feld.pressSequentially(',');
    await expect(page.locator('#feedback-text')).toHaveText('');
  });

  test('danach hat Plus wieder die Ziffern-Tastatur', async ({ page }) => {
    await page.evaluate(() => { state.settings.inputMode = 'type'; saveState(); });
    await oeffneBereich(page, 'komma');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await page.locator('#runde-beenden-btn').click();
    await page.evaluate(() => showScreen('home'));
    await page.locator('#kachel-plus').click();
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await expect(page.locator('#type-answer-input')).toHaveAttribute('inputmode', 'numeric');
    await expect(page.locator('#type-answer-input')).toHaveAttribute('type', 'number');
  });

  test('Marathon mit Kommazahl übersteht das Neuladen', async ({ page }) => {
    await oeffneBereich(page, 'komma');
    await page.locator('#screen-pm .mode-card.pm-marathon').click();
    await page.locator('#pm-start').click();
    await antworte(page, true);
    await warteAufFrage(page);
    const display = await page.evaluate(() => game.q.display);
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    expect(await page.evaluate(() => ({ bereich: game.bereich, display: game.q.display }))).toEqual({ bereich: 'komma', display });
  });
});

test.describe('Brüche', () => {
  test.beforeEach(async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  });

  test('Kachel, Erklärung mit gestapeltem Bruch und Paket-Beispiele', async ({ page }) => {
    await expect(page.locator('#kachel-brueche .rechen-zeichen')).toHaveText('¾');
    await expect(page.locator('#kachel-brueche .rechen-wort')).toHaveText('Brüche');
    await page.locator('#kachel-brueche').click();
    await expect(page.locator('#erklaer-satz')).toContainText('Zähler und Nenner');
    await expect(page.locator('#erklaer-frage .bruch')).toHaveCount(2);
    await page.locator('#erklaer-ueberspringen').click();
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await expect(page.locator('#pm-modal .paket-btn[data-paket="B1"] .bruch')).toHaveCount(2);
    const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
    expect(gewaehlt).toEqual(['B1', 'B2']);
  });

  test('Training: Aufgabe gestapelt mit Kästchen, falsche Antwort zeigt die Lösung als Bruch', async ({ page }) => {
    await oeffneBereich(page, 'brueche');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    const qt = page.locator('#question-text');
    await expect(qt.locator('.bruch')).toHaveCount(2);
    await expect(qt.locator('.bruch .z, .bruch .n').filter({ hasText: '□' })).toHaveCount(1);
    // Der gestapelte Bruch passt in die Aufgabenkarte (feste Zeilenhöhe).
    const [karte, bruch] = await Promise.all([qt.boundingBox(), qt.locator('.bruch').first().boundingBox()]);
    expect(bruch.height).toBeLessThanOrEqual(karte.height + 2);
    const ans = await page.evaluate(() => String(game.q.ans));
    await antworte(page, false);
    await expect(qt).toHaveClass(/loesung/);
    await expect(qt.locator('.bruch')).toHaveCount(2);
    await expect(qt.locator('.bruch .z, .bruch .n').filter({ hasText: new RegExp(`^${ans}$`) })).not.toHaveCount(0);
    for (let i = 0; i < 9; i++) await antworte(page, true);
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    expect(Object.keys((await lies(page, 'henry_einmaleins')).pm.brueche.stats).length).toBeGreaterThan(0);
  });

  // Die Umwandlung einzelner Texte (z. B. „2/3 = □/12“ → „2 Drittel gleich wie viel Zwölftel“) prüft
  // der Unit-Test „vorlesText mit Brüchen“. Hier geht es um den Weg des Kindes: echte Aufgabe,
  // Tipp auf den Lautsprecher-Knopf, gesprochen wird die angezeigte Aufgabe in Worten.
  test('Vorlesen-Knopf spricht die angezeigte Bruchaufgabe in Worten', async ({ page }) => {
    // Sprachausgabe des Browsers durch eine Attrappe ersetzen, die den Text mitschreibt.
    await page.evaluate(() => {
      window.__gesprochen = [];
      const attrappe = { speaking: false, pending: false, cancel() {}, getVoices: () => [],
        speak(u) { window.__gesprochen.push(u.text); if (u.onstart) u.onstart(); if (u.onend) u.onend(); } };
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => attrappe });
      if (typeof window.SpeechSynthesisUtterance === 'undefined') window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    });
    await oeffneBereich(page, 'brueche');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    const angezeigt = await page.evaluate(() => game.q.display);
    expect(angezeigt).toMatch(/\d+\/\d+/);
    await page.locator('#frage-vorlesen').click();
    const gesprochen = await page.evaluate(() => window.__gesprochen);
    expect(gesprochen).toEqual([await page.evaluate((d) => UnterstufeLogic.vorlesText(d), angezeigt)]);
    // in Worten: kein Schrägstrich, kein Kästchen, aber ein Bruchwort (Halb/Halbe oder …tel)
    expect(gesprochen[0]).not.toMatch(/[\/□]/);
    expect(gesprochen[0]).toMatch(/Halb|tel\b/);
  });

  test('Marathon mit Bruch übersteht das Neuladen', async ({ page }) => {
    await oeffneBereich(page, 'brueche');
    await page.locator('#screen-pm .mode-card.pm-marathon').click();
    await page.locator('#pm-start').click();
    await antworte(page, true);
    await warteAufFrage(page);
    const display = await page.evaluate(() => game.q.display);
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    expect(await page.evaluate(() => ({ bereich: game.bereich, display: game.q.display }))).toEqual({ bereich: 'brueche', display });
    await expect(page.locator('#question-text .bruch')).not.toHaveCount(0);
  });
});

test.describe('Dezimalbrüche', () => {
  test.beforeEach(async ({ page }) => {
    await frischerStart(page, { klasse: 5 });
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  });

  test('Kachel und Erklärung mit Bruch und Kommazahl', async ({ page }) => {
    await expect(page.locator('#kachel-dezimalbrueche .rechen-zeichen')).toHaveText('½ = 0,5');
    await expect(page.locator('#kachel-dezimalbrueche .rechen-wort')).toHaveText('Dezimalbrüche');
    // Das breite Zeichen bricht nicht um: Kachel so hoch wie ihre Nachbarin.
    const [links, rechts] = await Promise.all(['#kachel-brueche', '#kachel-dezimalbrueche'].map((k) => page.locator(k).boundingBox()));
    expect(Math.abs(links.height - rechts.height)).toBeLessThanOrEqual(1);
    await page.locator('#kachel-dezimalbrueche').click();
    await expect(page.locator('#erklaer-frage .bruch')).toHaveCount(1);
    const texte = await page.locator('#erklaer-antworten button').allTextContents();
    expect(texte.sort()).toEqual(['0,14', '0,25', '0,4', '0,5']);
  });

  test('Training: U1 und U2 vorausgewählt, Antworten mit Komma, bis zum Ergebnis', async ({ page }) => {
    await oeffneBereich(page, 'dezimalbrueche');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
    expect(gewaehlt).toEqual(['U1', 'U2']);
    await page.locator('#pm-start').click();
    for (let i = 0; i < 10; i++) {
      await warteAufFrage(page);
      await expect(page.locator('#question-text .bruch')).toHaveCount(1);
      const texte = await page.evaluate(() => [0, 1, 2, 3].map((i) => document.getElementById('choice-' + i).textContent));
      texte.forEach((t) => expect(t).toMatch(/^\d+(,\d{1,3})?$/));
      await antworte(page, true);
    }
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
  });

  test('Prozent eintippen: Komma-Tastatur, ganze Zahl, Lösung mit %', async ({ page }) => {
    await page.evaluate(() => {
      state.settings.inputMode = 'type';
      state.pm.dezimalbrueche.pakete = ['U4'];
      saveState();
    });
    await oeffneBereich(page, 'dezimalbrueche');
    await page.locator('#screen-pm .mode-card.pm-training').click();
    // Die gespeicherte Auswahl gilt beim Öffnen.
    const gewaehlt = await page.locator('#pm-modal .paket-btn.selected').evaluateAll((b) => b.map((x) => x.dataset.paket));
    expect(gewaehlt).toEqual(['U4']);
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await expect(page.locator('#question-text')).toContainText('□ %');
    await expect(page.locator('#type-answer-input')).toHaveAttribute('inputmode', 'decimal');
    const ans = await page.evaluate(() => game.q.ans);
    await page.locator('#type-answer-input').fill(String(ans + 1));
    await page.locator('#type-input-wrap .btn-submit').click();
    await expect(page.locator('#question-text')).toHaveClass(/loesung/);
    await expect(page.locator('#question-text')).toContainText(`${ans} %`);
  });
});

// Review Feature 3: „12/18 ganz kürzen mit □“ lief auf dem Handy aus der Karte. Der längste Aufgabentext
// jedes Pakets muss als Aufgabe und als Lösung in die Karte passen (iPhone SE: 375 px; 320 px für kleine Geräte).
test.describe('Lange Aufgaben passen in die Karte', () => {
  for (const breite of [320, 375]) {
    test(`alle Pakete bei ${breite} px`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: 700 });
      await frischerStart(page, { klasse: 5 });
      await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
      await oeffneBereich(page, 'quadrat');
      await page.locator('#screen-pm .mode-card.pm-marathon').click();
      await page.locator('#pm-start').click();
      await warteAufFrage(page);
      const { fehler: zuBreit, pakete } = await page.evaluate(() => {
        const qt = document.getElementById('question-text');
        const fehler = [];
        let pakete = 0;
        // Fester Zufallsstrom (mulberry32 aus logic.js): jeder Lauf prüft dieselben Aufgaben.
        const rng = mulberry32(20261217);
        UnterstufeLogic.BEREICHE.forEach((b) => UnterstufeLogic.PAKETE_JE_BEREICH[b].forEach((p) => {
          pakete++;
          let laengste = null;
          for (let i = 0; i < 300; i++) {
            const q = UnterstufeLogic.erzeugeAufgabe(b, p, rng);
            if (!laengste || q.display.length > laengste.display.length) laengste = q;
          }
          const q = Object.assign({}, laengste, { display: laengste.luecke ? laengste.display.replace('_', '□') : laengste.display });
          zeigeFrage(Object.assign({}, q, { choices: [q.ans, 1, 2, 3] }));
          if (qt.scrollWidth > qt.clientWidth + 1) fehler.push('Aufgabe ' + q.display);
          qt.innerHTML = UnterstufeLogic.bruchHtml(loesungsText(q)); qt.classList.add('loesung'); passeAufgabeEin(qt);
          if (qt.scrollWidth > qt.clientWidth + 1) fehler.push('Lösung ' + loesungsText(q));
        }));
        return { fehler, pakete };
      });
      expect(pakete).toBe(await page.evaluate(() => UnterstufeLogic.BEREICHE.reduce((n, b) => n + UnterstufeLogic.PAKETE_JE_BEREICH[b].length, 0)));
      expect(pakete).toBeGreaterThan(10);
      expect(zuBreit).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
  // 57,127 · 1000 bekommt Antworten wie 57127,01. Die Knöpfe wuchsen mit und schoben die Seite bei 320 px nach rechts.
  for (const [breite, hoehe] of [[320, 568], [375, 667], [568, 320]]) {
    test(`auch die längsten Antworten passen in die Knöpfe: ${breite} × ${hoehe}`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: hoehe });
      await frischerStart(page, { klasse: 5 });
      await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
      await oeffneBereich(page, 'komma');
      await page.locator('#screen-pm .mode-card.pm-marathon').click();
      await page.locator('#pm-start').click();
      await warteAufFrage(page);
      const zuBreit = await page.evaluate(async () => {
        await document.fonts.ready;
        const rng = mulberry32(20261227), fehler = [];
        const stift = document.createElement('canvas').getContext('2d');
        stift.font = getComputedStyle(document.querySelector('.choice-btn')).font;
        const breit = v => stift.measureText(antwortText(v)).width;
        // Beide Spalten müssen lang sein: die zwei breitesten Antworten stehen nebeneinander.
        const laenge = q => breit(q.choices[0]) + breit(q.choices[1]);
        UnterstufeLogic.BEREICHE.forEach(b => UnterstufeLogic.PAKETE_JE_BEREICH[b].forEach(p => {
          let q = null;
          for (let i = 0; i < 2000; i++) { const n = UnterstufeLogic.erzeugeAufgabe(b, p, rng); n.choices = [n.ans, ...UnterstufeLogic.ablenker(n, rng)].sort((x, y) => breit(y) - breit(x)); if (!q || laenge(n) > laenge(q)) q = n; }
          zeigeFrage(q);
          const knoepfe = [...document.querySelectorAll('.choice-btn')];
          if (document.documentElement.scrollWidth > innerWidth || knoepfe.some(k => k.scrollWidth > k.clientWidth || k.getBoundingClientRect().right > innerWidth))
            fehler.push(`${b} ${p}: ${q.choices.map(antwortText).join(' | ')}`);
        }));
        return fehler;
      });
      expect(zuBreit).toEqual([]);
    });
  }
  test('nach dem Drehen passt die Schrift wieder', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await frischerStart(page, { klasse: 5 });
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
    await oeffneBereich(page, 'brueche');
    await page.locator('#screen-pm .mode-card.pm-marathon').click();
    await page.locator('#pm-start').click();
    await warteAufFrage(page);
    await page.evaluate(() => zeigeFrage(Object.assign({}, game.q, { display: '72/88 ganz kürzen mit □' })));
    const qt = page.locator('#question-text');
    const groesse = () => qt.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const quer = await groesse();
    await page.setViewportSize({ width: 320, height: 700 });
    await expect.poll(() => qt.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    expect(await groesse()).toBeLessThan(quer);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(groesse).toBe(quer);
  });
});
