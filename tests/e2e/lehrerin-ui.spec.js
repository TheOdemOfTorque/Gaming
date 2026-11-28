/**
 * UI-Korrekturen aus dem Feedback einer Grundschullehrerin (Issues #41 bis #46).
 *
 * Tests vor dem Code: Jede Gruppe beschreibt das gewünschte Verhalten aus dem Issue.
 * Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt (501).
 */
const { test, expect } = require('@playwright/test');

const GRUEN = 'rgb(16, 185, 129)'; // #10B981, Grün der App für „richtig“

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
  }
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
  await page.click(MODI[modus].karte);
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

  test('„Runde beenden“ führt zurück ins Menü', async ({ page }) => {
    await starte(page, 'training', 'tap');
    await page.click('#runde-beenden-btn');
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
  });
});

// ── #42 Blitz-Restzeit ───────────────────────────────────────────────────────

test.describe('#42 Blitz-Restzeit', () => {
  async function imBild(page, sel, hoehe) {
    const box = await page.locator(sel).boundingBox();
    expect(box, sel).not.toBeNull();
    expect(box.y, `${sel} oben im Bild`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `${sel} unten im Bild`).toBeLessThanOrEqual(hoehe);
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
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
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
    await starte(page, 'marathon', 'tap');
    const q = await antworteFalsch(page);
    await page.click('#pause-btn');
    await page.waitForTimeout(2600); // länger als jede Rückmeldephase
    await expect(page.locator('#question-text')).toBeHidden();
    // Die nächste Frage darf in der Pause nicht geladen sein (sofort lesen, ohne Auto-Warten).
    const inDerPause = await page.evaluate(() => ({ answered: game.answered, display: game.q.display }));
    expect(inDerPause).toEqual({ answered: true, display: q.display });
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
      const fb = page.locator('#feedback-text');
      await expect(fb).toContainText(erwarteLoesung(q));
      await expect(fb).toHaveCSS('color', GRUEN);
    });
  }

  test('Im Eintippen-Modus steht kein rotes „Richtig wäre“ mehr da', async ({ page }) => {
    await starte(page, 'training', 'type');
    const q = await antworteFalsch(page);
    // Sofort lesen (ohne Auto-Warten), solange die Rückmeldung steht.
    const fb = await page.locator('#feedback-text').evaluate(el => el.textContent);
    expect(fb).not.toContain('Richtig wäre');
    expect(fb).toContain(erwarteLoesung(q));
  });

  test('Training: Die Lösung bleibt lange genug zum Lesen stehen (mindestens 1,5 s)', async ({ page }) => {
    await starte(page, 'training', 'tap');
    const q = await antworteFalsch(page);
    await page.waitForTimeout(1500);
    await expect(page.locator('#question-text')).toHaveText(q.display);
    await expect(page.locator('#feedback-text')).toContainText(erwarteLoesung(q));
  });

  test('Blitz: Die Lösung steht länger als 1 s, obwohl die Uhr weiterläuft', async ({ page }) => {
    await starte(page, 'blitz', 'tap');
    const q = await antworteFalsch(page);
    await page.waitForTimeout(1000);
    await expect(page.locator('#feedback-text')).toContainText(erwarteLoesung(q));
  });

  test('Richtige Antwort zeigt keine Lösungszeile', async ({ page }) => {
    await starte(page, 'training', 'tap');
    const q = await frage(page);
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.click('#choice-' + idx);
    const fb = await page.locator('#feedback-text').evaluate(el => el.textContent);
    expect(fb.length).toBeGreaterThan(0); // Lob steht schon da
    expect(fb).not.toContain(erwarteLoesung(q));
  });
});

// ── #45 „Zurück“ oben ────────────────────────────────────────────────────────

test.describe('#45 Zurück-Knopf oben', () => {
  for (const screen of ['trophies', 'blitz-highscores', 'stats']) {
    test(`${screen}: „Zurück“ steht über der Überschrift und ist ohne Scrollen erreichbar`, async ({ page }) => {
      await page.evaluate((s) => showScreen(s), screen);
      const root = page.locator('#screen-' + screen);
      const zurueck = root.locator('.zurueck-oben');
      await expect(zurueck).toHaveCount(1);
      await expect(zurueck).toBeVisible();
      await expect(zurueck).toHaveText(/Zurück/);
      const kBox = await zurueck.boundingBox();
      const hBox = await root.locator('h1').first().boundingBox();
      expect(kBox.y + kBox.height).toBeLessThanOrEqual(hBox.y + 1);
      expect(kBox.y).toBeGreaterThanOrEqual(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await zurueck.click();
      await expect(page.locator('#screen-home')).toHaveClass(/active/);
    });
  }
});

// ── #46 Sternenhintergrund ───────────────────────────────────────────────────

test.describe('#46 Lesbarkeit vor dem Sternenhintergrund', () => {
  const KACHELN = {
    home: ['.mode-card', '.stat-card', '.btn-icon'],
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
    for (const sel of ['.question-card', '.choice-btn']) {
      const farben = await page.locator(`#screen-game ${sel}`).evaluateAll(
        els => els.map(e => getComputedStyle(e).backgroundColor));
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
  async function canvasBilder(page) {
    const a = await page.evaluate(() => document.getElementById('bg-canvas').toDataURL());
    await page.waitForTimeout(600);
    const b = await page.evaluate(() => document.getElementById('bg-canvas').toDataURL());
    return [a, b];
  }

  test('Mit „Bewegung reduzieren“ stehen die Sterne still, sind aber da', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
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
    await page.reload();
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
  expect(box.y, `${sel} oben im Bild`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${sel} unten im Bild`).toBeLessThanOrEqual(vp.height);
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
  test('Marathon: die Lösung steht nach einer falschen Antwort länger als 1,5 s', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    const q = await antworteFalsch(page);
    await page.waitForTimeout(1500);
    await expect(page.locator('#screen-game')).toContainText(erwarteLoesung(q));
  });

  test('Letztes Leben: die Lösung ist lesbar, bevor das Ergebnis kommt', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    const q = await antworteFalsch(page);
    await page.waitForTimeout(1500);
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(page.locator('#screen-game')).toContainText(erwarteLoesung(q));
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 3000 });
  });

  test('Letztes Leben: nach der falschen Antwort lässt sich nicht mehr pausieren', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.evaluate(() => { game.lives = 1; renderLives(); });
    await antworteFalsch(page);
    await page.evaluate(() => pauseMarathon());
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 3000 });
    await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
  });

  test('„Runde beenden“ in der Pause, danach startet ein neuer Marathon ohne Pause', async ({ page }) => {
    await starte(page, 'marathon', 'tap');
    await page.click('#pause-btn');
    await page.click('#runde-beenden-btn');
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    await starte(page, 'marathon', 'tap');
    await expect(page.locator('#question-text')).toBeVisible();
    await expect(page.locator('#weiter-btn')).toBeHidden();
    await expect(page.locator('#pause-btn')).toBeVisible();
  });

  test('Eintippen: in der Pause sendet auch Enter keine Antwort ab', async ({ page }) => {
    await starte(page, 'marathon', 'type');
    await page.click('#pause-btn');
    await page.evaluate(() => { submitTypedAnswer(); onTypedInput(); });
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
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 4000 });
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
