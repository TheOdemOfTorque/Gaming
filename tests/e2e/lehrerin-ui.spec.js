/**
 * UI-Korrekturen aus dem Feedback einer Grundschullehrerin (Issues #41 bis #46).
 *
 * Tests vor dem Code: Jede Gruppe beschreibt das gewünschte Verhalten aus dem Issue.
 * Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt (501).
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { bildKontrastBereit } = require('./helfer/bild-kontrast');

// Uhr der Seite (page.clock) für einen Test: install muss vor dem Laden laufen (helfer/uhr-schritte.js),
// beforeEach hat die Seite aber schon geladen. Name und Klasse liegen in localStorage, das Neuladen
// führt also wieder auf die Startseite, jetzt mit der Uhr der Seite.
async function mitUhrNeuLaden(page) {
  await page.clock.install();
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
}

// Seit den Themen (08.12.2026) hängen die Farben vom Hintergrund ab. Die Spec legt ihn fest;
// PW_THEMA=tag prüft dieselben Kontrast- und Deckungs-Tests auf dem hellen Hintergrund.
const THEMA = process.env.PW_THEMA || 'tag';
const GRUEN = THEMA === 'nacht' ? 'rgb(94, 232, 176)' : 'rgb(11, 115, 80)'; // --gut-text

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
  await page.evaluate((thema) => { state.settings.hintergrund = thema; saveState(); themaAnwenden(); }, THEMA);
});

// ── Helfer ───────────────────────────────────────────────────────────────────

const MODI = {
  training: { karte: '.mode-card.training', start: '#start-training-btn' },
  blitz:    { karte: '.mode-card.blitz',    start: '#blitz-start-btn' },
  marathon: { karte: '.mode-card.turnier',  start: '#turnier-modal button:has-text("Los geht")' },
};

// Startet eine Runde. inputMode: 'tap' (Antippen) oder 'type' (Eintippen).
async function starte(page, modus, inputMode) {
  await page.evaluate((m) => {
    state.settings.inputMode = m;
    state.trainingConfig.reihen = [7];
    state.trainingConfig.alleReihen = false;
    state.trainingConfig.rechenart = 'mult';
    saveState();
  }, inputMode);
  await zuKarte(page, MODI[modus].karte);
  await expect(page.locator(MODI[modus].start)).toBeVisible();
  await page.click(MODI[modus].start);
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}

function frage(page) {
  return page.evaluate(() => ({
    display: game.q.display, ans: game.q.ans, qCount: game.qCount,
    answered: game.answered, lives: game.lives, wrong: game.wrong,
  }));
}

// Gibt eine falsche Antwort in der aktuellen Eingabeart. Liefert die Frage davor.
async function antworteFalsch(page) {
  const q = await frage(page);
  const tippen = await page.evaluate(() => game.inputType === 'type');
  if (tippen) {
    // Gleiche Stellenzahl wie das Ergebnis, dann sendet Auto-Absenden sofort.
    const falsch = String(q.ans + 1).length === String(q.ans).length ? q.ans + 1 : q.ans - 1;
    await page.keyboard.type(String(falsch));
    await page.keyboard.press('Enter');
  } else {
    const idx = await page.evaluate(() => game.q.choices.findIndex(c => c !== game.q.ans));
    await page.click('#choice-' + idx);
  }
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(true);
  return q;
}

function erwarteLoesung(q) {
  return q.display.replace(/\?\s*$/, String(q.ans));
}

// Tippt eine falsche Antwort an und misst in der Seite, wie lange die Lösung danach steht: bis
// sich der Aufgabentext ändert (nächste Frage) oder der Ergebnisbildschirm kommt. Klick und
// Messbeginn im selben Seitenaufruf, damit die Playwright-Latenz die Messung nicht verfälscht.
// Liefert die Frage davor; das Messergebnis holt loesungsDauer().
async function falschMitMessung(page) {
  const q = await frage(page);
  await page.evaluate(() => {
    const qt = document.getElementById('question-text');
    const ergebnis = document.getElementById('screen-results');
    const m = window.__loesung = { start: 0, text: null, ende: null, wodurch: null };
    const pruefe = () => {
      if (m.ende !== null || m.text === null) return;
      if (ergebnis.classList.contains('active')) { m.ende = performance.now(); m.wodurch = 'ergebnis'; }
      else if (qt.textContent !== m.text) { m.ende = performance.now(); m.wodurch = 'frage'; }
    };
    const beob = new MutationObserver(pruefe);
    beob.observe(qt, { childList: true, characterData: true, subtree: true });
    beob.observe(ergebnis, { attributes: true, attributeFilter: ['class'] });
    const idx = game.q.choices.findIndex(c => c !== game.q.ans);
    document.getElementById('choice-' + idx).click();
    // Die App setzt die Lösung synchron im Klick. Gemessen wird ab dem Ende des Klick-Handlers:
    // Der erste Ton legt dort einmalig den Audio-Kontext an (in Chromium bis zu 0,4 s), und erst
    // danach sieht das Kind die Lösung. Ab Klickbeginn gemessen fiele eine zu kurze Zeit nicht auf.
    m.text = qt.textContent;
    m.start = performance.now();
  });
  return q;
}
async function loesungsDauer(page) {
  await expect.poll(() => page.evaluate(() => window.__loesung.ende !== null), { timeout: 6000 }).toBe(true);
  return page.evaluate(() => { const m = window.__loesung; return { text: m.text, wodurch: m.wodurch, ms: m.ende - m.start }; });
}

// Alpha-Wert einer berechneten CSS-Farbe ("rgb(...)" = 1).
function alphaVon(farbe) {
  const m = farbe.match(/rgba?\(([^)]+)\)/);
  if (!m) return farbe === 'transparent' ? 0 : NaN;
  const teile = m[1].split(/[,\s/]+/).filter(Boolean);
  return teile.length >= 4 ? parseFloat(teile[3]) : 1;
}

// ── #41 „Aufgeben“ heißt „Runde beenden“ ───────────────────────────────────────

test.describe('#41 Runde beenden', () => {
  test('Der Spielbildschirm hat „Runde beenden“ und kein „Aufgeben“ mehr', async ({ page }) => {
    await starte(page, 'training', 'tap');
    const knopf = page.locator('#runde-beenden-btn');
    await expect(knopf).toBeVisible();
    await expect(knopf).toHaveText(/Runde beenden/);
    await expect(page.locator('#screen-game button', { hasText: 'Aufgeben' })).toHaveCount(0);
  });

  test('„Runde beenden“ führt zurück zur Einmaleins-Seite', async ({ page }) => {
    await starte(page, 'training', 'tap');
    await page.click('#runde-beenden-btn');
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
  });
});

// ── #42 Blitz-Restzeit ───────────────────────────────────────────────────────

test.describe('#42 Blitz-Restzeit', () => {
  async function imBild(page, sel, hoehe) {
    const box = await page.locator(sel).boundingBox();
    expect(box, sel).not.toBeNull();
    // ±1 px: Firefox rundet Bruchteile von Pixeln nach scrollIntoView anders als Chromium.
    expect(box.y, `${sel} oben im Bild`).toBeGreaterThanOrEqual(-1);
    expect(box.y + box.height, `${sel} unten im Bild`).toBeLessThanOrEqual(hoehe + 1);
  }

  test('Eintippen: Restzeit und Aufgabe bleiben sichtbar, wenn die Tastatur den Bildschirm verkleinert', async ({ page }) => {
    await starte(page, 'blitz', 'type');
    // Geöffnete Bildschirmtastatur nachstellen (iPhone SE: rund 300 px bleiben sichtbar).
    // Der Browser rollt das fokussierte Antwortfeld an den unteren Rand.
    await page.setViewportSize({ width: 375, height: 300 });
    await page.locator('#type-answer-input').evaluate(el => el.scrollIntoView({ block: 'end' }));
    await imBild(page, '#type-answer-input', 300);
    await imBild(page, '#game-timer', 300);
    await imBild(page, '#question-text', 300);
  });

  test('Antippen: Restzeit, Aufgabe und Antwortknöpfe sind ohne Scrollen sichtbar', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    const hoehe = page.viewportSize().height;
    await imBild(page, '#game-timer', hoehe);
    await imBild(page, '#question-text', hoehe);
    await imBild(page, '#choices-grid', hoehe);
  });

  test('Die Restzeit ist deutlich größer als bisher (mindestens 40 px)', async ({ page }) => {
    await starte(page, 'blitz', 'type');
    const px = await page.locator('#game-timer').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(px).toBeGreaterThanOrEqual(40);
  });

  test('Ampel: grün zu Beginn, gelb ab 30 s, rot ab 10 s, jeweils in eigener Farbe', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    const uhr = page.locator('#game-timer');
    await expect(uhr).toHaveClass(/zeit-gruen/);
    const farbeGruen = await uhr.evaluate(el => getComputedStyle(el).color);

    await page.evaluate(() => { game.timeLeft = 31; });
    await expect(uhr).toHaveClass(/zeit-gelb/, { timeout: 2500 });
    await expect(uhr).not.toHaveClass(/zeit-gruen/);
    const farbeGelb = await uhr.evaluate(el => getComputedStyle(el).color);

    await page.evaluate(() => { game.timeLeft = 11; });
    await expect(uhr).toHaveClass(/zeit-rot/, { timeout: 2500 });
    await expect(uhr).not.toHaveClass(/zeit-gelb/);
    const farbeRot = await uhr.evaluate(el => getComputedStyle(el).color);

    expect(new Set([farbeGruen, farbeGelb, farbeRot]).size).toBe(3);
  });

  test('Rot ist nicht nur Farbe: die Restzeit pulsiert zusätzlich', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    await page.evaluate(() => { game.timeLeft = 11; });
    const uhr = page.locator('#game-timer');
    await expect(uhr).toHaveClass(/zeit-rot/, { timeout: 2500 });
    const anim = await uhr.evaluate(el => getComputedStyle(el).animationName);
    expect(anim).not.toBe('none');
  });

  test('Neue Blitz-Runde beginnt wieder grün', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    await page.evaluate(() => { game.timeLeft = 11; });
    await expect(page.locator('#game-timer')).toHaveClass(/zeit-rot/, { timeout: 2500 });
    await page.click('#runde-beenden-btn');
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    await starte(page, 'blitz', 'tap');
    await expect(page.locator('#game-timer')).toHaveClass(/zeit-gruen/);
    await expect(page.locator('#game-timer')).not.toHaveClass(/zeit-rot/);
  });
});

// ── #43 Marathon-Pause ───────────────────────────────────────────────────────

test.describe('#43 Marathon-Pause', () => {
  test('Pause-Knopf gibt es im Marathon, nicht im Blitz und nicht im Training', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await expect(page.locator('#pause-btn')).toBeVisible();
    await page.click('#runde-beenden-btn');
    await starte(page, 'blitz', 'tap');
    await expect(page.locator('#pause-btn')).toBeHidden();
    await page.click('#runde-beenden-btn');
    await starte(page, 'training', 'tap');
    await expect(page.locator('#pause-btn')).toBeHidden();
  });

  test('In der Pause ist die Aufgabe verdeckt und „Weiter“ sichtbar', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await expect(page.locator('#question-text')).toBeHidden();
    await expect(page.locator('#choices-grid')).toBeHidden();
    await expect(page.locator('#weiter-btn')).toBeVisible();
  });

  test('Die Pause zeigt nur „Pause“ und die Knöpfe, ohne Erklärsatz', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await expect(page.locator('#pause-panel')).toBeVisible();
    await expect(page.locator('#pause-text')).toBeHidden();
    await expect(page.locator('#pause-panel')).not.toContainText('versteckt');
  });

  test('In der Pause zählt keine Antwort', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const vorher = await frage(page);
    await page.click('#pause-btn');
    await page.evaluate(() => { selectAnswer(0); });
    const nachher = await frage(page);
    expect({ qCount: nachher.qCount, answered: nachher.answered }).toEqual({ qCount: vorher.qCount, answered: false });
  });

  test('„Weiter“ zeigt dieselbe Aufgabe wieder, die Leben bleiben gleich', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const vorher = await frage(page);
    await page.click('#pause-btn');
    await page.click('#weiter-btn');
    await expect(page.locator('#question-text')).toBeVisible();
    await expect(page.locator('#question-text')).toHaveText(vorher.display);
    await expect(page.locator('#choices-grid')).toBeVisible();
    await expect(page.locator('#weiter-btn')).toBeHidden();
    const nachher = await frage(page);
    expect(nachher.lives).toBe(vorher.lives);
  });

  test('Pause während der Rückmeldung: die nächste Aufgabe erscheint erst nach „Weiter“', async ({ page }) => {
    await mitUhrNeuLaden(page);
    await starte(page, 'marathon', 'tap');
    await uhrAnhalten(page);
    const q = await antworteFalsch(page);
    await page.click('#pause-btn');
    await page.clock.runFor(2600); // länger als die Rückmeldephase im Marathon (2 s, rueckmeldeZeit in logic.js)
    await expect(page.locator('#question-text')).toBeHidden();
    // Die nächste Frage darf in der Pause nicht geladen sein (sofort lesen, ohne Auto-Warten).
    const inDerPause = await page.evaluate(() => ({ answered: game.answered, display: game.q.display }));
    expect(inDerPause).toEqual({ answered: true, display: q.display });
    await page.clock.resume();
    await page.click('#weiter-btn');
    await expect(page.locator('#question-text')).toBeVisible();
    await expect.poll(() => page.evaluate(() => game.active && !game.answered)).toBe(true);
    expect((await frage(page)).qCount).toBe(1);
  });

  test('Eintippen: nach „Weiter“ hat das Antwortfeld wieder den Fokus', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    await page.click('#pause-btn');
    await expect(page.locator('#type-answer-input')).toBeHidden();
    await page.click('#weiter-btn');
    await expect(page.locator('#type-answer-input')).toBeFocused();
  });

  test('Geht die App in den Hintergrund, pausiert der Marathon von selbst', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('#question-text')).toBeHidden();
    await expect(page.locator('#weiter-btn')).toBeVisible();
  });
});

// ── #44 Richtige Lösung in Grün ──────────────────────────────────────────────

test.describe('#44 Richtige Lösung bei falscher Antwort', () => {
  for (const inputMode of ['tap', 'type']) {
    test(`Falsche Antwort zeigt die ganze Aufgabe mit Ergebnis in Grün (${inputMode})`, async ({ page }) => {
      await starte(page, 'training', inputMode);
      const q = await antworteFalsch(page);
      // Die Lösung steht in der Aufgabenkarte, wo das Kind hinschaut (auch bei offener Tastatur).
      const aufgabe = page.locator('#question-text');
      await expect(aufgabe).toHaveText(erwarteLoesung(q));
      await expect(aufgabe).toHaveCSS('color', GRUEN);
    });
  }

  test('Im Eintippen-Modus steht kein rotes „Richtig wäre“ mehr da', async ({ page }) => {
    await starte(page, 'training', 'type');
    const q = await antworteFalsch(page);
    // Sofort lesen (ohne Auto-Warten), solange die Rückmeldung steht.
    const text = await page.locator('#screen-game').evaluate(el => el.textContent);
    expect(text).not.toContain('Richtig wäre');
    expect(text).toContain(erwarteLoesung(q));
  });

  // Sollwert Training 4 s (rueckmeldeZeit in logic.js), also weit über den 1,5 s, die ein Kind zum Lesen braucht.
  test('Training: Die Lösung steht 4 s, lange genug zum Lesen', async ({ page }) => {
    await starte(page, 'training', 'tap');
    const q = await falschMitMessung(page);
    const d = await loesungsDauer(page);
    expect(d.text).toBe(erwarteLoesung(q));
    expect(d.wodurch).toBe('frage');
    expect(d.ms, JSON.stringify(d)).toBeGreaterThanOrEqual(3950);
    expect(d.ms, JSON.stringify(d)).toBeLessThan(5500);
  });

  // Sollwerte der App: rueckmeldeZeit in logic.js (Blitz 1,5 s, Marathon 2 s) und das Spielende
  // 2 s nach dem letzten Leben. Untergrenze 50 ms unter dem Sollwert, Obergrenze großzügig für Last.
  test('Blitz: Die Lösung steht 1,5 s, obwohl die Uhr weiterläuft', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    const q = await falschMitMessung(page);
    const d = await loesungsDauer(page);
    expect(d.text).toBe(erwarteLoesung(q));
    expect(d.wodurch).toBe('frage');
    expect(d.ms, JSON.stringify(d)).toBeGreaterThanOrEqual(1450);
    expect(d.ms, JSON.stringify(d)).toBeLessThan(3000);
  });

  test('Richtige Antwort zeigt keine Lösungszeile', async ({ page }) => {
    await starte(page, 'training', 'tap');
    const q = await frage(page);
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    // Klick und Ablesen im selben Seitenaufruf: Nach 600 ms käme schon die nächste Frage,
    // unter Last braucht Firefox zwischen zwei Playwright-Aufrufen länger.
    const nachKlick = await page.locator('#choice-' + idx).evaluate(el => {
      el.click();
      return { fb: document.getElementById('feedback-text').textContent,
               aufgabe: document.getElementById('question-text').textContent };
    });
    expect(nachKlick.fb.length).toBeGreaterThan(0); // Lob steht schon da
    expect(nachKlick.aufgabe).toBe(q.display);
  });
});

// Zurück steht über dem Titel oder, seit der Design-Angleichung (08.12.2026), links daneben in derselben Zeile.
function zurueckVorTitel(k, h) {
  const darueber = k.y + k.height <= h.y + 1;
  const daneben = k.x + k.width <= h.x + 1 && Math.abs((k.y + k.height / 2) - (h.y + h.height / 2)) < 12;
  return darueber || daneben;
}

// ── #45 „Zurück“ oben ────────────────────────────────────────────────────────

test.describe('#45 Zurück-Knopf oben', () => {
  for (const screen of ['trophies', 'blitz-highscores', 'stats']) {
    test(`${screen}: „Zurück“ steht über der Überschrift und ist ohne Scrollen erreichbar`, async ({ page }) => {
      // Rekorde und Trophäen merken sich, woher man kam (14.12.2026); hier: von der Einmaleins-Seite.
      await page.evaluate((s) => s === 'stats' ? showScreen(s) : zeigeFortschritt(s, 'einmaleins'), screen);
      const root = page.locator('#screen-' + screen);
      const zurueck = root.locator('.zurueck-oben');
      await expect(zurueck).toHaveCount(1);
      await expect(zurueck).toBeVisible();
      await expect(zurueck).toHaveText(/Zurück/);
      const kBox = await zurueck.boundingBox();
      const hBox = await root.locator('h1').first().boundingBox();
      expect(zurueckVorTitel(kBox, hBox)).toBe(true);
      expect(kBox.y).toBeGreaterThanOrEqual(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await zurueck.click();
      // Seit der Design-Angleichung liegen diese Seiten unter „Einmaleins“ und führen dorthin zurück.
      await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    });
  }
});

// ── #46 Sternenhintergrund ───────────────────────────────────────────────────

test.describe('#46 Lesbarkeit vor dem Sternenhintergrund', () => {
  const KACHELN = {
    home: ['.mode-card', '.rechen-kachel', '.btn-icon'],
    trophies: ['.trophy-card'],
    settings: ['.settings-row', '.btn-secondary', '.seg-btn'],
    stats: ['.stats-card'],
  };
  for (const [screen, selektoren] of Object.entries(KACHELN)) {
    test(`${screen}: Kacheln sind nicht durchsichtig`, async ({ page }) => {
      await page.evaluate((s) => showScreen(s), screen);
      for (const sel of selektoren) {
        const farben = await page.locator(`#screen-${screen} ${sel}`).evaluateAll(
          els => els.filter(e => e.offsetParent !== null).map(e => getComputedStyle(e).backgroundColor));
        expect(farben.length, `${sel} vorhanden`).toBeGreaterThan(0);
        for (const f of farben) expect(alphaVon(f), `${sel}: ${f}`).toBe(1);
      }
    });
  }

  test('Spiel: Aufgabenkarte und Antwortknöpfe sind nicht durchsichtig', async ({ page }) => {
    await starte(page, 'training', 'tap');
    for (const [sel, anzahl] of [['.question-card', 1], ['.choice-btn', 4]]) {
      const farben = await page.locator(`#screen-game ${sel}`).evaluateAll(
        els => els.map(e => getComputedStyle(e).backgroundColor));
      expect(farben.length, `${sel} vorhanden`).toBe(anzahl);
      for (const f of farben) expect(alphaVon(f), `${sel}: ${f}`).toBe(1);
    }
  });

  test('Spiel: auch die Rückmeldung richtig/falsch auf Knöpfen ist nicht durchsichtig', async ({ page }) => {
    await starte(page, 'training', 'tap');
    await antworteFalsch(page);
    const farben = await page.locator('#screen-game .choice-btn.correct, #screen-game .choice-btn.wrong')
      .evaluateAll(els => els.map(e => getComputedStyle(e).backgroundColor));
    expect(farben.length).toBe(2);
    for (const f of farben) expect(alphaVon(f), f).toBe(1);
  });
});

test.describe('#46 Weniger Bewegung', () => {
  // Zwei Bilder der Leinwand im Abstand von 600 ms Seitenzeit (page.clock treibt auch requestAnimationFrame).
  async function canvasBilder(page) {
    await uhrAnhalten(page);
    await page.clock.runFor(200);
    const a = await page.evaluate(() => document.getElementById('bg-canvas').toDataURL());
    await page.clock.runFor(600);
    const b = await page.evaluate(() => document.getElementById('bg-canvas').toDataURL());
    return [a, b];
  }

  test('Mit „Bewegung reduzieren“ stehen die Sterne still, sind aber da', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Sterne gibt es nur im Nacht-Thema.
    await page.evaluate(() => { state.settings.hintergrund = 'nacht'; saveState(); });
    await mitUhrNeuLaden(page);
    const [a, b] = await canvasBilder(page);
    expect(a).toBe(b);
    const sichtbar = await page.evaluate(() => {
      const cv = document.getElementById('bg-canvas');
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
      return false;
    });
    expect(sichtbar).toBe(true);
  });

  test('Ohne die Einstellung funkeln die Sterne weiter', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Sterne gibt es nur im Nacht-Thema.
    await page.evaluate(() => { state.settings.hintergrund = 'nacht'; saveState(); });
    await mitUhrNeuLaden(page);
    const [a, b] = await canvasBilder(page);
    expect(a).not.toBe(b);
  });
});

// ── Ergänzungen nach dem Test-Review ─────────────────────────────────────────

const HANDY_HOCH = { width: 375, height: 667 };
const HANDY_QUER = { width: 667, height: 375 };

async function ganzImBild(page, sel) {
  const vp = page.viewportSize();
  const box = await page.locator(sel).boundingBox();
  expect(box, sel).not.toBeNull();
  expect(box.y, `${sel} oben im Bild`).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, `${sel} unten im Bild`).toBeLessThanOrEqual(vp.height + 1);
}

test.describe('#44 Lösung bei offener Tastatur', () => {
  test('Eintippen: die grüne Lösung ist sichtbar, wenn die Tastatur den Bildschirm verkleinert', async ({ page }) => {
    await starte(page, 'training', 'type');
    await page.setViewportSize({ width: 375, height: 300 });
    await page.locator('#type-answer-input').evaluate(el => el.scrollIntoView({ block: 'end' }));
    const q = await antworteFalsch(page);
    // Sofort messen, solange die Rückmeldung steht.
    const sichtbar = await page.evaluate((text) => {
      const kandidaten = [...document.querySelectorAll('#screen-game *')]
        .filter(el => el.children.length === 0 && el.textContent.includes(text));
      return kandidaten.map(el => {
        const r = el.getBoundingClientRect();
        return { farbe: getComputedStyle(el).color, oben: r.top, unten: r.bottom, h: innerHeight,
                 sichtbar: el.offsetParent !== null };
      });
    }, erwarteLoesung(q));
    const imBild = sichtbar.filter(k => k.sichtbar && k.oben >= 0 && k.unten <= k.h);
    expect(imBild.length, JSON.stringify(sichtbar)).toBeGreaterThan(0);
    expect(imBild.some(k => k.farbe === GRUEN)).toBe(true);
  });
});

test.describe('#43/#44 Marathon: letztes Leben und Anzeigedauer', () => {
  // Sollwerte siehe „Blitz: Die Lösung steht 1,5 s“: Marathon 2 s, Spielende nach dem letzten Leben 2 s.
  test('Marathon: die Lösung steht nach einer falschen Antwort 2 s', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const q = await falschMitMessung(page);
    const d = await loesungsDauer(page);
    expect(d.text).toBe(erwarteLoesung(q));
    expect(d.wodurch).toBe('frage');
    expect(d.ms, JSON.stringify(d)).toBeGreaterThanOrEqual(1950);
    expect(d.ms, JSON.stringify(d)).toBeLessThan(3500);
  });

  test('Letztes Leben: die Lösung ist 2 s lesbar, bevor das Ergebnis kommt', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    const q = await falschMitMessung(page);
    const d = await loesungsDauer(page);
    expect(d.text).toBe(erwarteLoesung(q));
    expect(d.wodurch).toBe('ergebnis');
    expect(d.ms, JSON.stringify(d)).toBeGreaterThanOrEqual(1950);
    expect(d.ms, JSON.stringify(d)).toBeLessThan(3500);
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
  });

  test('Letztes Leben: nach der falschen Antwort lässt sich nicht mehr pausieren', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    await antworteFalsch(page);
    await expect(page.locator('#pause-btn')).toBeHidden();
    // Der einzige Weg zur Pause ohne Knopf: die App geht in den Hintergrund (index.html, visibilitychange).
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 3000 });
    await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
  });

  test('„Runde beenden“ in der Pause, danach startet ein neuer Marathon ohne Pause', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await page.click('#runde-beenden-btn');
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    await starte(page, 'marathon', 'tap');
    await expect(page.locator('#question-text')).toBeVisible();
    await expect(page.locator('#weiter-btn')).toBeHidden();
    await expect(page.locator('#pause-btn')).toBeVisible();
  });

  test('Eintippen: in der Pause werten Absenden (Enter, „Bestätigen“) und Auto-Absenden nichts', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    // Vor der Pause sind Feld und „Bestätigen“ da und sichtbar, das toBeHidden danach beweist also etwas.
    await expect(page.locator('#type-answer-input')).toBeVisible();
    await expect(page.locator('#screen-game .btn-submit')).toHaveCount(1);
    await expect(page.locator('#screen-game .btn-submit')).toBeVisible();
    await page.click('#pause-btn');
    // Feld und „Bestätigen“ sind in der Pause versteckt: das Kind kann sie nicht erreichen.
    await expect(page.locator('#type-answer-input')).toBeHidden();
    await expect(page.locator('#screen-game .btn-submit')).toBeHidden();
    // Ziffern über die Tastatur kommen nicht an. Enter fehlt hier mit Absicht: in der Pause liegt der Fokus
    // auf „Weiter“ (pauseMarathon, index.html), Enter setzt also gewollt fort, statt abzusenden.
    await expect(page.locator('#weiter-btn')).toBeFocused();
    await page.keyboard.type(String(await page.evaluate(() => game.q.ans)));
    expect(await page.evaluate(() => ({ answered: game.answered, qCount: game.qCount })))
      .toEqual({ answered: false, qCount: 0 });
    // Das Feld ist in der Pause versteckt, Tasten kommen dort nicht an. Geprüft wird deshalb die Sperre
    // in beiden Absende-Wegen der App: submitTypedAnswer (Enter und „Bestätigen“) und onTypedInput
    // (Auto-Absenden). Richtiges Ergebnis im Feld: ohne Pause-Sperre würde jeder der beiden Wege absenden.
    await page.evaluate(() => {
      document.getElementById('type-answer-input').value = String(game.q.ans);
      submitTypedAnswer(); onTypedInput();
    });
    expect(await page.evaluate(() => ({ answered: game.answered, qCount: game.qCount })))
      .toEqual({ answered: false, qCount: 0 });
  });

  test('Rückkehr in die App: der Marathon bleibt pausiert, bis „Weiter“ getippt wird', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const setze = (versteckt) => page.evaluate((v) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, versteckt);
    await setze(true);
    await setze(false);
    await expect(page.locator('#question-text')).toBeHidden();
    await expect(page.locator('#weiter-btn')).toBeVisible();
  });
});

test.describe('Handygrößen hoch und quer', () => {
  for (const [name, vp] of [['hoch', HANDY_HOCH], ['quer', HANDY_QUER]]) {
    test(`${name}: Blitz zeigt Restzeit und Aufgabe ohne Scrollen`, async ({ page }) => {
      await page.setViewportSize(vp);
      await starte(page, 'blitz', 'tap');
      await ganzImBild(page, '#game-timer');
      await ganzImBild(page, '#question-text');
    });

    test(`${name}: Marathon-Pause und „Weiter“ ohne Scrollen erreichbar`, async ({ page }) => {
      await page.setViewportSize(vp);
      await starte(page, 'marathon', 'tap');
      await ganzImBild(page, '#pause-btn');
      await page.click('#pause-btn');
      await ganzImBild(page, '#weiter-btn');
    });

    test(`${name}: „Zurück“ bei den Trophäen ohne Scrollen erreichbar`, async ({ page }) => {
      await page.setViewportSize(vp);
      // Startseite ganz nach unten gerollt, wie nach dem Tippen auf eine untere Kachel.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await page.evaluate(() => showScreen('trophies'));
      await ganzImBild(page, '#screen-trophies .zurueck-oben');
    });
  }

  test('hoch: Antwortknöpfe im Blitz ohne Scrollen sichtbar', async ({ page }) => {
    await page.setViewportSize(HANDY_HOCH);
    await starte(page, 'blitz', 'tap');
    await ganzImBild(page, '#choices-grid');
  });
});

test.describe('#46 weitere Kacheln', () => {
  test('Ergebnisbildschirm: Kacheln sind nicht durchsichtig', async ({ page }) => {
    await starte(page, 'training', 'tap');
    await page.evaluate(() => { game.sequence.length = 1; });
    await antworteFalsch(page);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 7000 });
    const farben = await page.locator('#screen-results .result-stat')
      .evaluateAll(els => els.map(e => getComputedStyle(e).backgroundColor));
    expect(farben.length).toBeGreaterThan(0);
    for (const f of farben) expect(alphaVon(f), f).toBe(1);
  });

  test('Eintippen: Antwortfeld auch bei falsch nicht durchsichtig', async ({ page }) => {
    await starte(page, 'training', 'type');
    await antworteFalsch(page);
    const f = await page.locator('#type-answer-input').evaluate(e => getComputedStyle(e).backgroundColor);
    expect(alphaVon(f), f).toBe(1);
  });
});

// ── Ergänzungen nach dem Code-Review ─────────────────────────────────────────

// Deckend heißt: keine durchsichtige Hintergrundfarbe, kein durchsichtiger Verlauf, volle Deckkraft.
async function deckend(locator) {
  return locator.evaluateAll(els => els.filter(e => e.offsetParent !== null).map(e => {
    const cs = getComputedStyle(e);
    return { farbe: cs.backgroundColor, bild: cs.backgroundImage, opacity: cs.opacity };
  }));
}
function erwarteDeckend(liste, name) {
  expect(liste.length, `${name} vorhanden`).toBeGreaterThan(0);
  for (const k of liste) {
    const transparentImBild = (k.bild.match(/rgba\([^)]*\)/g) || [])
      .some(f => alphaVon(f) < 1);
    const hatBild = k.bild && k.bild !== 'none';
    // Entweder deckende Farbe oder ein Verlauf ohne durchsichtige Stopps.
    const ok = hatBild ? !transparentImBild : alphaVon(k.farbe) === 1;
    expect(ok, `${name}: ${JSON.stringify(k)}`).toBe(true);
    expect(k.opacity, `${name} opacity`).toBe('1');
  }
}

test.describe('#46 Spiele-Leiste und Blitz-Rekorde', () => {
  test('Startseite: Spielkarten sind deckend, auch gesperrte', async ({ page }) => {
    const karten = page.locator('#screen-home .game-card');
    await expect(karten.first()).toBeVisible();
    erwarteDeckend(await deckend(karten), '.game-card');
  });

  test('Blitz-Rekorde: die Einträge sind deckend', async ({ page }) => {
    await page.evaluate(() => {
      state.highScores.blitzListe = [
        { score: 120, correct: 12, datum: '28.11.', reihen: [7], alleReihen: false, rechenart: 'mult', inputMode: 'tap' },
        { score: 90, correct: 9, datum: '27.11.', reihen: [7], alleReihen: false, rechenart: 'mult', inputMode: 'tap' },
      ];
      saveState();
      showScreen('blitz-highscores');
    });
    const zeilen = page.locator('#blitz-highscores-list > div');
    await expect(zeilen).toHaveCount(2);
    erwarteDeckend(await deckend(zeilen), 'Rekord-Zeile');
  });
});

test.describe('Pause: Fokus', () => {
  test('Eintippen: „Weiter“ direkt nach einer falschen Antwort gibt dem Antwortfeld den Fokus', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    await antworteFalsch(page);
    await page.click('#pause-btn');
    await page.click('#weiter-btn'); // noch in der Rückmeldephase
    const fokus = await page.evaluate(() => document.activeElement && document.activeElement.id);
    expect(fokus).toBe('type-answer-input');
  });

  test('Antippen: nach „Pause“ liegt der Fokus auf „Weiter“', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await expect(page.locator('#weiter-btn')).toBeFocused();
  });
});

test.describe('#42 Rot ohne Bewegung', () => {
  test('Rot ist auch größer als Grün (zweites Signal ohne Animation)', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    const uhr = page.locator('#game-timer');
    const gruen = await uhr.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    await page.evaluate(() => { game.timeLeft = 11; });
    await expect(uhr).toHaveClass(/zeit-rot/, { timeout: 2500 });
    const rot = await uhr.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(rot).toBeGreaterThan(gruen);
  });

  test('Mit „Bewegung reduzieren“ pulsiert die rote Uhr nicht', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await starte(page, 'blitz', 'tap');
    await page.evaluate(() => { game.timeLeft = 11; });
    const uhr = page.locator('#game-timer');
    await expect(uhr).toHaveClass(/zeit-rot/, { timeout: 2500 });
    expect(await uhr.evaluate(el => getComputedStyle(el).animationName)).toBe('none');
  });
});

test.describe('#46 Kontrast der kleinen Texte im Spiel', () => {
  // Kontrast nach WCAG 1.4.3 mit dem Messwerkzeug helfer/bild-kontrast.js: Deckkraft aller Vorfahren,
  // Verläufe und das Hintergrundmotiv zählen mit.
  async function kontrast(page, sel) {
    await bildKontrastBereit(page);
    return page.locator(sel).evaluate((el) => window.__bildKontrast.messe(el));
  }
  // „Punkte“ oben links ist seit dem 01.12. entfernt (Marcos Entscheidung).
  for (const sel of ['#spiel-kopf', '#question-progress']) {
    test(`${sel}: Kontrast mindestens 4,5:1`, async ({ page }) => {
      await starte(page, 'blitz', 'tap');
      const m = await kontrast(page, sel);
      expect(m.uebersprungen, `${sel} messbar`).toBeUndefined();
      expect(m.grenze).toBe(4.5); // kleiner Text
      expect(m.kontrast, JSON.stringify(m)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

// ── Ergänzungen nach dem zweiten Code-Review ─────────────────────────────────

test.describe('Layout bleibt ruhig', () => {
  for (const breite of [320, 375]) {
    test(`${breite} px: lange Lösung (20 × 20 = 400) bricht nicht um, die Karte springt nicht`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: 700 });
      await starte(page, 'training', 'tap');
      await page.evaluate(() => {
        // Über die Anzeige der App (zeigeFrage), damit ihre Schriftanpassung mitläuft.
        game.q = { ...game.q, a: 20, b: 20, display: '20 × 20 = ?', ans: 400, choices: [400, 380, 420, 399] };
        zeigeFrage(game.q);
      });
      const karte = page.locator('#screen-game .question-card');
      const vorher = (await karte.boundingBox()).height;
      await antworteFalsch(page);
      await expect(page.locator('#question-text')).toHaveText('20 × 20 = 400');
      const nachher = (await karte.boundingBox()).height;
      expect(Math.abs(nachher - vorher)).toBeLessThanOrEqual(1);
      // Eine Zeile, und sie passt in die Karte (nicht abgeschnitten).
      const lage = await page.locator('#question-text').evaluate(el => {
        const r = document.createRange(); r.selectNodeContents(el);
        const oben = new Set([...r.getClientRects()].map(x => Math.round(x.top)));
        const karte = el.closest('.question-card').getBoundingClientRect();
        const text = r.getBoundingClientRect();
        return { zeilen: oben.size, links: text.left - karte.left, rechts: karte.right - text.right };
      });
      expect(lage.zeilen).toBe(1);
      expect(lage.links).toBeGreaterThanOrEqual(0);
      expect(lage.rechts).toBeGreaterThanOrEqual(0);
    });
  }

  test('Blitz: der Wechsel auf Rot verschiebt die Antwortknöpfe nicht', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    const y = async () => (await page.locator('#choices-grid').boundingBox()).y;
    const vorher = await y();
    await page.evaluate(() => { game.timeLeft = 11; });
    await expect(page.locator('#game-timer')).toHaveClass(/zeit-rot/, { timeout: 2500 });
    expect(Math.abs((await y()) - vorher)).toBeLessThanOrEqual(1);
  });
});

test('Gesperrte Spielkarte: der Knopf ist aus und deutlich gedämpft', async ({ page }) => {
  await page.evaluate(() => showScreen('spiele'));
  const knopf = page.locator('#spiele-karten .spiel-karte.locked .spielen-btn').first();
  await expect(knopf).toBeVisible();
  await expect(knopf).toBeDisabled();
  const hintergrund = await knopf.evaluate(el => getComputedStyle(el).backgroundColor);
  expect(hintergrund).not.toBe('rgb(251, 191, 36)'); // nicht das Bernstein des freien Knopfs
});

test('Marathon Eintippen: der Pause-Knopf bleibt bei offener Tastatur sichtbar', async ({ page }) => {
  await starte(page, 'marathon', 'type');
  await page.setViewportSize({ width: 375, height: 300 });
  await page.locator('#type-answer-input').evaluate(el => el.scrollIntoView({ block: 'end' }));
  const box = await page.locator('#pause-btn').boundingBox();
  expect(box).not.toBeNull();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(300);
});

test('320 px: auch eine lange unbeantwortete Aufgabe (400 ÷ 20 = ?) passt in die Karte', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await starte(page, 'training', 'tap');
  // Über die Anzeige der App (zeigeFrage mit passeAufgabeEin), nicht per textContent.
  await page.evaluate(() => { game.q = { ...game.q, display: '400 ÷ 20 = ?' }; zeigeFrage(game.q); });
  await expect(page.locator('#question-text')).toHaveText('400 ÷ 20 = ?');
  const lage = await page.locator('#question-text').evaluate(el => {
    const r = document.createRange(); r.selectNodeContents(el);
    const karte = el.closest('.question-card').getBoundingClientRect();
    const text = r.getBoundingClientRect();
    return { links: text.left - karte.left, rechts: karte.right - text.right };
  });
  expect(lage.links).toBeGreaterThanOrEqual(0);
  expect(lage.rechts).toBeGreaterThanOrEqual(0);
});

test('Pause-Knopf ist groß genug für Kinderfinger (mindestens 40 px hoch)', async ({ page }) => {
  await starte(page, 'marathon', 'tap');
  const box = await page.locator('#pause-btn').boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(40);
});

// ── #46 auch auf den Multiplayer-Bildschirmen (Marcos Entscheidung: Variante 1 überall) ──

// Findet sichtbare Elemente mit durchsichtigem Hintergrund, unter denen kein deckender Vorfahr
// liegt (bis hinauf zum Bildschirm). Nur dort scheinen die Sterne durch.
async function durchsichtigeStellen(page, wurzelSel) {
  return page.evaluate((sel) => {
    const alpha = (f) => {
      const m = f.match(/rgba?\(([^)]+)\)/); if (!m) return f === 'transparent' ? 0 : 1;
      const t = m[1].split(/[,\s/]+/).filter(Boolean); return t.length >= 4 ? parseFloat(t[3]) : 1;
    };
    const deckend = (el) => {
      const cs = getComputedStyle(el);
      const img = cs.backgroundImage;
      if (img && img !== 'none') return !(img.match(/rgba\([^)]*\)/g) || []).some(f => alpha(f) < 1);
      return alpha(cs.backgroundColor) === 1;
    };
    const hatHintergrund = (el) => {
      const cs = getComputedStyle(el);
      return (cs.backgroundImage && cs.backgroundImage !== 'none') || alpha(cs.backgroundColor) > 0;
    };
    const wurzel = document.querySelector(sel);
    const treffer = [];
    // Deckkraft entlang der Vorfahren: auch ein deckender Hintergrund lässt mit opacity < 1 durch.
    const deckkraft = (el) => { let o = 1; for (let p = el; p && p !== document.body; p = p.parentElement) o *= parseFloat(getComputedStyle(p).opacity); return o; };
    for (const el of wurzel.querySelectorAll('*')) {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
      if (hatHintergrund(el) && deckend(el) && deckkraft(el) < 1) {
        // Durchscheinend nur, wenn kein deckender, voll sichtbarer Vorfahr darunterliegt.
        let p = el.parentElement, geschuetzt = false;
        while (p && p !== wurzel.parentElement) { if (hatHintergrund(p) && deckend(p) && deckkraft(p) === 1) { geschuetzt = true; break; } p = p.parentElement; }
        if (!geschuetzt) treffer.push((el.id ? '#' + el.id : el.tagName.toLowerCase()) + ' opacity ' + deckkraft(el));
        continue;
      }
      if (!hatHintergrund(el) || deckend(el)) continue;
      let p = el.parentElement, geschuetzt = false;
      while (p && p !== wurzel.parentElement) { if (hatHintergrund(p) && deckend(p)) { geschuetzt = true; break; } p = p.parentElement; }
      if (!geschuetzt) treffer.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + [...el.classList].join('.')) + ' ' + getComputedStyle(el).backgroundColor);
    }
    return treffer;
  }, wurzelSel);
}

test.describe('#46 Multiplayer-Bildschirme deckend', () => {
  const HOST = 'https://1x1-api.marco-moebus.workers.dev';
  const json = (body) => (route) => route.fulfill({ contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

  async function einloggen(page) {
    await page.route(`${HOST}/api/leaderboard/**`, json({ entries: [
      { nickname: 'Test', score: 120, correct_count: 12 },
      { nickname: 'Lina', score: 90, correct_count: 9 },
    ] }));
    await page.route(`${HOST}/api/players`, json({ players: [{ nickname: 'Lina' }, { nickname: 'Ben' }] }));
    await page.route(`${HOST}/api/challenges/pending`, json({ challenges: [] }));
    await page.route(`${HOST}/api/challenges/outgoing`, json({ challenges: [
      { challenged_nickname: 'Lina', created_at: Math.floor(Date.now() / 1000) - 60, challenger_score: 80, challenger_correct: 8 },
    ] }));
    await page.evaluate(() => {
      state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
      saveState();
    });
  }

  test('Gruppe (nicht eingeloggt): Hinweis, Reiter und Felder deckend', async ({ page }) => {
    await page.evaluate(() => showScreen('mp-join'));
    await expect(page.locator('#mp-tab-join')).toBeVisible();
    expect(await durchsichtigeStellen(page, '#screen-mp-join')).toEqual([]);
    await page.click('#mp-tab-login');
    expect(await durchsichtigeStellen(page, '#screen-mp-join')).toEqual([]);
  });

  test('Gruppe (eingeloggt): Aktionsknöpfe deckend', async ({ page }) => {
    await einloggen(page);
    await page.evaluate(() => { showScreen('mp-join'); mpUpdateStatusPanel(); });
    await expect(page.locator('#mp-inbox-btn')).toBeVisible();
    expect(await durchsichtigeStellen(page, '#screen-mp-join')).toEqual([]);
  });

  test('Rangliste: eigene Zeile, eigener Rang und Knöpfe deckend', async ({ page }) => {
    await einloggen(page);
    await page.evaluate(() => mpShowLeaderboard(120));
    await expect(page.locator('#mp-leaderboard-body tr')).toHaveCount(2);
    expect(await durchsichtigeStellen(page, '#screen-mp-leaderboard')).toEqual([]);
  });

  test('Herausfordern: Spielerliste deckend', async ({ page }) => {
    await einloggen(page);
    await page.evaluate(() => { showScreen('mp-challenge-send'); mpShowChallengeSend(); });
    await expect(page.locator('#challenge-player-list button')).toHaveCount(2);
    await expect(page.locator('#challenge-player-list')).toContainText('Lina');
    expect(await durchsichtigeStellen(page, '#screen-mp-challenge-send')).toEqual([]);
  });

  test('Deine Herausforderungen: Einträge deckend', async ({ page }) => {
    await einloggen(page);
    await page.evaluate(() => { showScreen('mp-challenge-outgoing'); mpShowOutgoingChallenges(); });
    // Erst der echte Eintrag zählt, nicht der Platzhalter „Lade…“.
    await expect(page.locator('#challenge-outgoing-list')).toContainText('Du hast Lina herausgefordert');
    expect(await durchsichtigeStellen(page, '#screen-mp-challenge-outgoing')).toEqual([]);
  });

  // Absicherung: Die Abzeichen liegen in der deckenden „Gruppe“-Kachel und bleiben dort.
  test('Startseite: Gruppen- und Challenge-Abzeichen liegen auf deckendem Grund', async ({ page }) => {
    await page.evaluate(() => {
      for (const id of ['mp-home-badge', 'mp-challenge-badge', 'mp-outgoing-badge']) {
        const b = document.getElementById(id); b.textContent = 'x'; b.style.display = 'block';
      }
    });
    expect(await durchsichtigeStellen(page, '#screen-home')).toEqual([]);
  });

  test('Einstellungen: nichts Durchsichtiges vor den Sternen', async ({ page }) => {
    await page.evaluate(() => showScreen('settings'));
    expect(await durchsichtigeStellen(page, '#screen-settings')).toEqual([]);
  });
});

test.describe('#46 Multiplayer: weitere Zustände', () => {
  const HOST = 'https://1x1-api.marco-moebus.workers.dev';
  const json = (body) => (route) => route.fulfill({ contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

  test('Challenge-Ergebnis: Ergebniszeilen deckend', async ({ page }) => {
    await page.evaluate(() => {
      state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
      showScreen('mp-leaderboard');
      mpShowChallengeResult({ result: 'won', myScore: 120, myCorrect: 12, theirScore: 90, theirCorrect: 9, theirNickname: 'Lina' });
    });
    await expect(page.locator('#mp-leaderboard-body tr')).toHaveCount(2);
    expect(await durchsichtigeStellen(page, '#screen-mp-leaderboard')).toEqual([]);
  });

  test('Inbox mit Einträgen: deckend', async ({ page }) => {
    await page.route(`${HOST}/api/challenges/pending`, json({ challenges: [
      { id: 'c1', challenger_nickname: 'Lina', challenger_score: 90, seed: 1, seed_date: '2026-11-28',
        reihen_config: { alleReihen: true, rechenart: 'mult' } },
    ] }));
    await page.route(`${HOST}/api/challenges/outgoing`, json({ challenges: [] }));
    await page.evaluate(() => {
      state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Test', token: 'mock', pendingUploads: [] };
      showScreen('mp-challenge-inbox'); mpShowChallengeInbox();
    });
    await expect(page.locator('#challenge-inbox-list')).toContainText('Lina fordert dich heraus');
    expect(await durchsichtigeStellen(page, '#screen-mp-challenge-inbox')).toEqual([]);
  });
});

// ── Zurück-Knöpfe einheitlich oben (Marcos Wunsch nach #45) ──────────────────

test.describe('Zurück-Knöpfe überall oben', () => {
  const BILDSCHIRME = [
    { screen: 'settings',              ziel: 'home',    text: 'Zurück' },
    { screen: 'mp-join',               ziel: 'home',    text: 'Zurück' },
    { screen: 'mp-leaderboard',        ziel: 'mp-join', text: 'Gruppe' },
    { screen: 'mp-challenge-send',     ziel: 'mp-join', text: 'Gruppe' },
    { screen: 'mp-challenge-inbox',    ziel: 'mp-join', text: 'Gruppe' },
    { screen: 'mp-challenge-outgoing', ziel: 'mp-join', text: 'Gruppe' },
  ];
  for (const b of BILDSCHIRME) {
    test(`${b.screen}: „← ${b.text}“ steht oben über der Überschrift, unten gibt es keinen zweiten`, async ({ page }) => {
      await page.route('**/api/**', route => route.fulfill({ contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' }, body: '{"entries":[],"players":[],"challenges":[]}' }));
      await page.evaluate((s) => showScreen(s), b.screen);
      const root = page.locator('#screen-' + b.screen);
      const oben = root.locator('.zurueck-oben');
      await expect(oben).toHaveCount(1);
      await expect(oben).toHaveText(new RegExp('← ' + b.text));
      const kBox = await oben.boundingBox();
      const hBox = await root.locator('h1').first().boundingBox();
      expect(zurueckVorTitel(kBox, hBox)).toBe(true);
      // Kein weiterer Knopf mit „←“ auf dem Bildschirm.
      await expect(root.locator('button', { hasText: '←' })).toHaveCount(1);
      await oben.click();
      await expect(page.locator('#screen-' + b.ziel)).toHaveClass(/active/);
    });
  }
});

// ── Menü nach der Runde oben (Marcos Wunsch, 29.11.) ────────────────────────

test.describe('Ergebnis und Rangliste: Menü-Knopf oben', () => {
  test('Ergebnis: „Zurück“ steht oben, „Nochmal spielen“ bleibt unten', async ({ page }) => {
    await starte(page, 'training', 'tap');
    await page.evaluate(() => { game.sequence.length = 1; });
    await antworteFalsch(page);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 7000 });
    const root = page.locator('#screen-results');
    const menue = root.locator('.zurueck-oben');
    await expect(menue).toHaveCount(1);
    await expect(menue).toHaveText(/Zurück/);
    await expect(root.locator('button', { hasText: 'Zurück' })).toHaveCount(1);
    const mBox = await menue.boundingBox();
    const heroBox = await root.locator('.results-hero').boundingBox();
    expect(mBox.y + mBox.height).toBeLessThanOrEqual(heroBox.y + 1);
    const nochmal = await root.locator('#results-again-btn').boundingBox();
    expect(nochmal.y).toBeGreaterThan(heroBox.y);
    await menue.click();
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
  });

  test('Rangliste: „Menü“ steht oben neben „← Gruppe“, unten nur noch Aktionen', async ({ page }) => {
    await page.route('**/api/**', route => route.fulfill({ contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' }, body: '{"entries":[]}' }));
    await page.evaluate(() => showScreen('mp-leaderboard'));
    const root = page.locator('#screen-mp-leaderboard');
    const hBox = await root.locator('h1').boundingBox();
    const menue = root.locator('button', { hasText: 'Menü' });
    await expect(menue).toHaveCount(1);
    const mBox = await menue.boundingBox();
    expect(mBox.y + mBox.height).toBeLessThanOrEqual(hBox.y + 1);
    await expect(root.locator('button', { hasText: 'Home' })).toHaveCount(0);
    const gBox = await root.locator('button', { hasText: '← Gruppe' }).boundingBox();
    expect(Math.abs(gBox.y - mBox.y)).toBeLessThanOrEqual(2); // in derselben Zeile
    await menue.click();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
  });
});

// ── Marathon nach dem Verlassen fortsetzen ───────────────────────────────────

test.describe('Marathon fortsetzen', () => {
  async function stand(page) {
    return page.evaluate(() => ({ lives: game.lives, correct: game.correct, wrong: game.wrong,
      qCount: game.qCount, score: game.score, display: game.q && game.q.display, active: game.active }));
  }
  async function antworteRichtig(page) {
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
  }
  async function appImHintergrund(page) {
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }

  test('App wird im Hintergrund beendet: nach dem Neuladen wartet der Marathon pausiert, „Weiter“ zeigt dieselbe Aufgabe', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await antworteRichtig(page);
    await antworteFalsch(page);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
    const vorher = await stand(page);
    await appImHintergrund(page);
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    await expect(page.locator('#weiter-btn')).toBeVisible();
    await page.click('#weiter-btn');
    await expect(page.locator('#question-text')).toHaveText(vorher.display);
    const nachher = await stand(page);
    expect(nachher).toEqual(vorher);
    await expect(page.locator('#life-3')).toHaveClass(/lost/);
    await expect(page.locator('#game-xp-live')).not.toHaveText('+0');
  });

  test('Neuladen ohne Pause (Absturz): der Stand nach der letzten Antwort ist da', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await antworteRichtig(page);
    const vorher = await stand(page);
    // Gesichert ist schon nach der Antwort, nicht erst beim Entladen der Seite.
    const gesichert = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_marathon')));
    expect({ correct: gesichert.correct, qCount: gesichert.qCount, display: gesichert.q && gesichert.q.display })
      .toEqual({ correct: vorher.correct, qCount: vorher.qCount, display: vorher.display });
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    await page.click('#weiter-btn');
    const nachher = await stand(page);
    expect({ lives: nachher.lives, correct: nachher.correct, qCount: nachher.qCount, score: nachher.score })
      .toEqual({ lives: vorher.lives, correct: vorher.correct, qCount: vorher.qCount, score: vorher.score });
  });

  test('Weitergespielt nach dem Fortsetzen: die Antwort zählt normal', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await antworteRichtig(page);
    await page.reload();
    await page.click('#weiter-btn');
    await antworteRichtig(page);
    expect((await stand(page)).correct).toBe(2);
  });

  test('Eintippen: nach „Weiter“ hat das Antwortfeld den Fokus', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    await page.click('#pause-btn');
    await page.reload();
    await page.click('#weiter-btn');
    await expect(page.locator('#type-answer-input')).toBeFocused();
  });

  test('„Runde beenden“ löscht den gespeicherten Lauf', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    // Vorher gesichert, sonst bewiese das null danach nichts.
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).not.toBeNull();
    await page.click('#runde-beenden-btn');
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).toBeNull();
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    // Auch nach „Später“ öffnet die Startseite; dann stünde dort aber die Karte „Dein Marathon wartet“.
    await expect(page.locator('#marathon-wartet')).toBeHidden();
  });

  test('Game Over löscht den gespeicherten Lauf', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    // Vorher gesichert (die App sichert den Lauf bei jeder neuen Aufgabe, sichereMarathon), sonst bewiese das null danach nichts.
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).not.toBeNull();
    await antworteFalsch(page);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).toBeNull();
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    await expect(page.locator('#marathon-wartet')).toBeHidden();
  });

  test('Blitz und Training werden nicht fortgesetzt', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    await starte(page, 'training', 'tap');
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
  });

  test('Ein neu gestarteter Marathon ersetzt den alten Stand', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await antworteRichtig(page);
    await page.click('#pause-btn');
    await page.click('#runde-beenden-btn');
    await starte(page, 'marathon', 'tap');
    await page.reload();
    await page.click('#weiter-btn');
    expect((await stand(page)).correct).toBe(0);
  });
});

test.describe('Marathon fortsetzen: Randfälle', () => {
  test('Neuladen in der Rückmeldephase: nach „Weiter“ kommt eine neue Aufgabe, der Stand bleibt', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await antworteFalsch(page);
    const vorher = await page.evaluate(() => ({ lives: game.lives, qCount: game.qCount, wrong: game.wrong }));
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    await page.click('#weiter-btn');
    await expect.poll(() => page.evaluate(() => game.active && !game.answered && !!game.q)).toBe(true);
    const nachher = await page.evaluate(() => ({ lives: game.lives, qCount: game.qCount, wrong: game.wrong }));
    expect(nachher).toEqual(vorher);
    await expect(page.locator('#question-text')).toHaveText(/= \?$/);
  });

  test('Letztes Leben verloren und App sofort beendet: beim Start kommt das Ergebnis mit den XP', async ({ page }) => {
    await mitUhrNeuLaden(page);
    await starte(page, 'marathon', 'tap');
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
    // Frischer Stand: 0 Sterne und wenige XP, die Runde bringt keinen neuen Stern. Der Stern-Zähler
    // wird mitgeprüft, damit ein Stern die XP-Rechnung nicht unbemerkt verschiebt.
    const vorher = await page.evaluate(() => ({ xp: state.xp, sterne: state.stars }));
    const xpRunde = await page.evaluate(() => game.xpEarned);
    expect(xpRunde).toBeGreaterThan(0);
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    // Uhr anhalten: das Ergebnis kommt erst 2 s nach der falschen Antwort, die Seite wird sicher vorher neu geladen.
    await uhrAnhalten(page);
    await antworteFalsch(page);
    await expect(page.locator('#screen-results')).not.toHaveClass(/active/);
    await page.reload();
    await page.clock.resume();
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    expect(await page.evaluate(() => ({ xp: state.xp, sterne: state.stars })))
      .toEqual({ xp: vorher.xp + xpRunde, sterne: vorher.sterne });
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
  });

  test('Kaputter Speicherinhalt: die App startet normal und räumt ihn weg', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('henry_marathon', '{kaputt'));
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).toBeNull();
  });

  test('Eintippen: ein halb getippter Wert wird nicht übernommen, das Feld ist nach „Weiter“ leer', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    await page.keyboard.type('1');
    await page.reload();
    await page.click('#weiter-btn');
    await expect(page.locator('#type-answer-input')).toHaveValue('');
    await expect(page.locator('#type-answer-input')).toBeFocused();
  });
});

test.describe('Marathon fortsetzen: nach dem Code-Review', () => {
  test('Beim Fortsetzen sagt die Pause, dass der Marathon wartet, mit Fragenzahl', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
    await page.reload();
    await expect(page.locator('#pause-panel')).toContainText('Dein Marathon wartet');
    await expect(page.locator('#pause-panel')).toContainText('Frage 2');
    await expect(page.locator('#pause-panel')).not.toContainText('Tippe');
  });

  test('Eintippen: vor „Weiter“ getippte Ziffern landen nicht im Antwortfeld', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    await page.reload();
    await expect(page.locator('#weiter-btn')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).not.toBe('type-answer-input');
    await page.keyboard.type('4');
    await page.click('#weiter-btn');
    await expect(page.locator('#type-answer-input')).toHaveValue('');
  });

  test('Fortgesetzter Lauf bringt beim Game Over seine XP mit', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
    const xpRunde = await page.evaluate(() => game.xpEarned);
    expect(xpRunde).toBeGreaterThan(0);
    await page.reload();
    // Frischer Stand: 0 Sterne und wenige XP, kein neuer Stern (siehe Test oben).
    const vorher = await page.evaluate(() => ({ xp: state.xp, sterne: state.stars }));
    await page.click('#weiter-btn');
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    await antworteFalsch(page);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
    expect(await page.evaluate(() => ({ xp: state.xp, sterne: state.stars })))
      .toEqual({ xp: vorher.xp + xpRunde, sterne: vorher.sterne });
  });

  test('„Alle Daten zurücksetzen“ löscht auch den gesicherten Marathon', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).not.toBeNull();
    // Wie das Kind: zur Startseite, Zahnrad, Knopf in den Einstellungen, Rückfrage bestätigen.
    const fragen = [];
    page.on('dialog', d => { fragen.push(d.message()); d.accept(); });
    await page.click('#screen-einmaleins .zurueck-oben');
    await page.locator('#screen-home .home-zahnrad').click();
    await page.locator('#screen-settings button', { hasText: 'Alle Daten zurücksetzen' }).click();
    expect(fragen).toEqual(['Alle Daten wirklich löschen? Das kannst du nicht rückgängig machen.']);
    await expect(page.locator('#screen-name')).toHaveClass(/active/);
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).toBeNull();
  });
});

// ── Marathon: „Später“ statt Zwang (Marcos Entscheidung, 29.11.) ────────────

test.describe('Marathon: Später', () => {
  async function laufMitEinerAntwort(page, inputMode = 'tap') {
    await starte(page, 'marathon', inputMode);
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    if (inputMode === 'tap') await page.click('#choice-' + idx);
    else { await page.keyboard.type(String(await page.evaluate(() => game.q.ans))); }
    await expect.poll(() => page.evaluate(() => game.active && !game.answered), { timeout: 4000 }).toBe(true);
    return page.evaluate(() => ({ display: game.q.display, correct: game.correct, qCount: game.qCount, lives: game.lives }));
  }
  const karte = (page) => page.locator('#marathon-wartet');

  test('Nach dem App-Start: „Später“ führt zur Einmaleins-Seite, dort wartet der Marathon', async ({ page }) => {
    await laufMitEinerAntwort(page);
    await page.reload();
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
    await page.click('#spaeter-btn');
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    await expect(karte(page)).toBeVisible();
    await expect(karte(page)).toContainText('Dein Marathon wartet');
    await expect(karte(page)).toContainText('Frage 2');
    expect(await page.evaluate(() => localStorage.getItem('henry_marathon'))).not.toBeNull();
  });

  test('„Weiterspielen“ auf der Startseite: dieselbe Aufgabe, gleicher Stand, sofort spielbar', async ({ page }) => {
    const vorher = await laufMitEinerAntwort(page);
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    await page.click('#marathon-weiter-btn');
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
    await expect(page.locator('#question-text')).toHaveText(vorher.display);
    const nachher = await page.evaluate(() => ({ display: game.q.display, correct: game.correct, qCount: game.qCount, lives: game.lives }));
    expect(nachher).toEqual(vorher);
    await expect(karte(page)).toBeHidden();
  });

  test('Eintippen: nach „Weiterspielen“ hat das Antwortfeld den Fokus', async ({ page }) => {
    await laufMitEinerAntwort(page, 'type');
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    await page.click('#marathon-weiter-btn');
    await expect(page.locator('#type-answer-input')).toBeFocused();
  });

  test('Nach „Später“ öffnet der nächste App-Start die Startseite mit der Karte, nicht die Pause', async ({ page }) => {
    await laufMitEinerAntwort(page);
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    await page.reload();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    await expect(karte(page)).toBeVisible();
  });

  test('Training oder Blitz dazwischen: der Marathon wartet weiter', async ({ page }) => {
    await laufMitEinerAntwort(page);
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    await starte(page, 'blitz', 'tap');
    await page.click('#runde-beenden-btn');
    await expect(karte(page)).toBeVisible();
    await page.reload();
    await expect(karte(page)).toBeVisible();
  });

  test('Ein neuer Marathon ersetzt den wartenden', async ({ page }) => {
    await laufMitEinerAntwort(page);
    await page.click('#pause-btn');
    await page.click('#spaeter-btn');
    await starte(page, 'marathon', 'tap');
    expect(await page.evaluate(() => ({ correct: game.correct, qCount: game.qCount }))).toEqual({ correct: 0, qCount: 0 });
    await page.click('#runde-beenden-btn');
    await expect(karte(page)).toBeHidden();
  });

  test('Ohne gespeicherten Marathon gibt es keine Karte', async ({ page }) => {
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    await expect(karte(page)).toBeHidden();
  });

  test('Auch die normale Pause hat „Später“', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await expect(page.locator('#spaeter-btn')).toBeVisible();
  });
});
