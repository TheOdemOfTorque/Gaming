/**
 * Eintippen-Modus: Sofortfokus (F1 bis F7) und Auto-Absenden (A2 bis A5).
 *
 * Entworfen allein aus der Spec „Eintippen-Modus Sofortfokus und Auto-Absenden Design“
 * (Vier-Augen-Prinzip, Tests vor dem Code). A1 (reine Funktion) deckt Jest ab.
 *
 * Grundsätze dieser Datei:
 * - Eingaben kommen über page.keyboard, also dorthin, wo der Fokus wirklich liegt. Die Tests
 *   rufen nie selbst focus() auf und klicken nie in das Antwortfeld.
 * - Wo die Spec „synchron“ oder „sofort“ verlangt, wird ohne Wartezeit einmal abgefragt
 *   (kein toBeFocused mit Auto-Warten, das den alten 80-ms-Timer durchließe).
 * - `game` ist eine let-Variable des klassischen Skripts und in page.evaluate erreichbar.
 * - Kein echter Netzverkehr: alle /api/-Aufrufe sind gemockt.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');
const { ohneNull } = require('./helfer/ohne-null');
const { ersteAufgabe } = require('./helfer/mp-erste-aufgabe');

const FELD = 'type-answer-input';
const HALTER = 'tastatur-halter';

const MODI = [
  { id: 'training', name: 'Training', karte: '.mode-card.training', start: '#start-training-btn' },
  { id: 'blitz',    name: 'Blitz',    karte: '.mode-card.blitz',    start: '#blitz-start-btn' },
  { id: 'turnier',  name: 'Marathon', karte: '.mode-card.turnier',  start: '#turnier-modal button:has-text("Los geht")' },
];
const TRAINING = MODI[0], BLITZ = MODI[1], MARATHON = MODI[2];

test.beforeEach(async ({ page }) => {
  // Sicherung: kein Aufruf erreicht ein echtes Backend (F6-Tests legen eigene Routen darüber).
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
  await page.reload();
  const nameInput = page.locator('#name-input');
  // Nach reload() ist das Start-Skript durchgelaufen, die Abfrage braucht kein Warten.
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
});

// ── Helfer ───────────────────────────────────────────────────────────────────

// Eingabeart setzen. Training läuft mit der 10er-Reihe (Multiplikation): alle Ergebnisse
// haben dann mindestens zwei Stellen (ohne die 0 aus #48, siehe helfer/ohne-null.js), eine einzelne
// Ziffer ist also immer „zu kurz“.
async function einstellen(page, inputMode) {
  await page.evaluate((m) => {
    state.settings.inputMode = m;
    state.trainingConfig.reihen = [10];
    state.trainingConfig.alleReihen = false;
    state.trainingConfig.rechenart = 'mult';
    saveState();
  }, inputMode);
  await ohneNull(page);
}

// Öffnet den Start-Dialog des Modus, der Start-Knopf ist danach sichtbar.
async function oeffneStartDialog(page, modus) {
  await zuKarte(page, modus.karte);
  await expect(page.locator(modus.start)).toBeVisible();
}

// Klickt im Seitenkontext und liest im selben Aufruf das fokussierte Element aus.
// So ist zwischen Klick-Handler und Abfrage kein Timer und kein Netz-Callback gelaufen.
function klickUndFokus(locator) {
  return locator.evaluate(el => {
    el.click();
    return document.activeElement ? document.activeElement.id : null;
  });
}

function fokusId(page) {
  return page.evaluate(() => (document.activeElement ? document.activeElement.id : null));
}

function feld(page) { return page.locator('#' + FELD); }

// Startet eine Runde im fest eingestellten Eintippen-Modus und wartet auf die erste Frage.
async function starteEintippen(page, modus) {
  await einstellen(page, 'type');
  await oeffneStartDialog(page, modus);
  await page.click(modus.start);
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  await expect(feld(page)).toBeFocused();
}

function stand(page) {
  return page.evaluate(() => ({
    ans: game.q.ans, display: game.q.display, qCount: game.qCount, correct: game.correct, wrong: game.wrong,
    answered: game.answered, active: game.active,
  }));
}

// Lösungszeile nach #44: "7 × 8 = ?" → "7 × 8 = 56".
function loesung(display, ans) { return display.replace(/\?\s*$/, String(ans)); }

// Falscher Wert mit gleicher Stellenzahl wie das Ergebnis.
function falscherWert(ans) {
  return String(ans + 1).length === String(ans).length ? ans + 1 : ans - 1;
}

// Wartet, bis Frage Nr. `gewertet` + 1 offen ist (Rückmeldephase vorbei; nach einem Fehler im
// Training dauert sie 4 s, siehe rueckmeldeZeit in logic.js).
async function warteAufOffeneFrage(page, gewertet) {
  await expect.poll(
    () => page.evaluate(() => (game.active && !game.answered ? game.qCount : -1)),
    { timeout: 7000 }
  ).toBe(gewertet);
}

// Tippt eine Zahl ins fokussierte Feld. Enter sendet nach heutigem Stand ab; mit Auto-Absenden
// trifft Enter in die Rückmeldephase und bleibt ohne Wirkung (A4). Liefert den getippten Wert.
async function antworte(page, richtig) {
  await expect(feld(page)).toBeFocused();
  const { ans } = await stand(page);
  const wert = richtig ? ans : falscherWert(ans);
  await page.keyboard.type(String(wert));
  await page.keyboard.press('Enter');
  return wert;
}

// Tippt `text` und schreibt in der Seite bei jedem input-Ereignis den Zustand mit. Der Listener
// wird nach denen der Seite angemeldet und läuft deshalb nach ihnen, im selben Ereignis („sofort“
// im Sinn von A2). Die Auswertung hängt damit weder am 600-ms-Timer von nextQuestion noch daran,
// wie schnell der nächste Playwright-Aufruf ankommt. Liefert je getippter Ziffer einen Eintrag.
async function tippeMitProtokoll(page, text) {
  await page.evaluate((id) => {
    const inp = document.getElementById(id);
    window.__eingaben = [];
    inp.addEventListener('input', () => window.__eingaben.push({
      wert: inp.value, klassen: inp.className.split(/\s+/).filter(Boolean).sort(),
      answered: game.answered, correct: game.correct, wrong: game.wrong, qCount: game.qCount,
    }));
  }, FELD);
  await page.keyboard.type(text);
  await expect.poll(() => page.evaluate(() => window.__eingaben.length)).toBe(text.length);
  return page.evaluate(() => window.__eingaben);
}

// F5: hält bei jedem blur des Antwortfelds fest, ob der Spielbildschirm noch sichtbar war.
function merkeBlur(page) {
  return page.evaluate((id) => {
    window.__blurMitSpiel = [];
    document.getElementById(id).addEventListener('blur', () => {
      window.__blurMitSpiel.push(document.getElementById('screen-game').classList.contains('active'));
    });
  }, FELD);
}
function blurProtokoll(page) { return page.evaluate(() => window.__blurMitSpiel); }

// Mehrspieler-Gruppe im Zustand eintragen (ohne Netz).
function gruppeEinrichten(page, lastSeed = null) {
  return page.evaluate((seed) => {
    Object.assign(state.mp, { enabled: true, groupCode: 'MOCK-GROUP', nickname: 'TestUser',
                              token: 'mock-token', pinHash: 'mock-hash', lastSeed: seed });
    saveState();
  }, lastSeed);
}

// ── F1 Sofortfokus beim Start ────────────────────────────────────────────────

test.describe('F1 Sofortfokus beim Start', () => {
  for (const modus of MODI) {
    test(`F1: Start über den Modus-Knopf fokussiert das Antwortfeld synchron (${modus.name})`, async ({ page }) => {
      await einstellen(page, 'type');
      await oeffneStartDialog(page, modus);
      expect(await klickUndFokus(page.locator(modus.start))).toBe(FELD);
    });
  }

  test('F1: Auswahldialog „Eintippen“ fokussiert das Antwortfeld synchron', async ({ page }) => {
    await einstellen(page, 'both');
    await oeffneStartDialog(page, TRAINING);
    await page.click(TRAINING.start);
    const dialog = page.locator('#input-type-modal');
    await expect(dialog).toHaveClass(/active/);
    expect(await klickUndFokus(dialog.locator('button:has-text("Eintippen")'))).toBe(FELD);
  });

  test('F1: Auswahldialog „Zufall“ fokussiert das Antwortfeld synchron, wenn Eintippen gezogen wird', async ({ page }) => {
    await einstellen(page, 'both');
    await oeffneStartDialog(page, TRAINING);
    await page.click(TRAINING.start);
    const dialog = page.locator('#input-type-modal');
    await expect(dialog).toHaveClass(/active/);
    // Die Seite zieht mit `Math.random() < 0.5 ? 'tap' : 'type'`. Nur der erste Aufruf im Klick
    // wird auf 0.9 gestellt (Eintippen), alle weiteren (Aufgabenfolge) bleiben echt.
    const erg = await dialog.locator('button:has-text("Zufall")').evaluate(el => {
      const echt = Math.random;
      let ersterAufruf = true;
      Math.random = () => { if (ersterAufruf) { ersterAufruf = false; return 0.9; } return echt(); };
      try { el.click(); } finally { Math.random = echt; }
      return {
        fokus: document.activeElement ? document.activeElement.id : null,
        inputType: game.inputType,
        stubZurueck: Math.random === echt,
      };
    });
    expect(erg).toEqual({ fokus: FELD, inputType: 'type', stubZurueck: true });
  });

  test('F1: „Nochmal“ fokussiert das Antwortfeld synchron (Marathon)', async ({ page }) => {
    await starteEintippen(page, MARATHON);
    // Drei falsche Antworten beenden den Marathon und führen zum Ergebnis-Bildschirm.
    for (let i = 1; i <= 3; i++) {
      await antworte(page, false);
      if (i < 3) await warteAufOffeneFrage(page, i);
    }
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    expect(await klickUndFokus(page.locator('#results-again-btn'))).toBe(FELD);
  });

  test('F1: „Nochmal“ fokussiert das Antwortfeld synchron (Training)', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await page.evaluate(() => { game.sequence.length = 1; });
    await antworte(page, true);
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    expect(await klickUndFokus(page.locator('#results-again-btn'))).toBe(FELD);
    expect(await page.evaluate(() => ({ mode: game.mode, active: game.active, inputType: game.inputType })))
      .toEqual({ mode: 'training', active: true, inputType: 'type' });
  });
});

// ── F2 Fokus bleibt über die Runde ───────────────────────────────────────────

test.describe('F2 Fokus bleibt über die Runde', () => {
  for (const modus of MODI) {
    test(`F2: Antwortfeld wird von der Antwort bis zur nächsten Frage nie disabled (${modus.name})`, async ({ page }) => {
      await starteEintippen(page, modus);
      await page.evaluate((id) => {
        const inp = document.getElementById(id);
        window.__warDisabled = inp.disabled;
        new MutationObserver(() => { if (inp.disabled) window.__warDisabled = true; })
          .observe(inp, { attributes: true, attributeFilter: ['disabled'] });
      }, FELD);
      await antworte(page, true);
      await warteAufOffeneFrage(page, 1);
      expect(await page.evaluate(() => window.__warDisabled)).toBe(false);
    });

    test(`F2: Antwortfeld behält den Fokus durch die Rückmeldephase bis in die nächste Frage (${modus.name})`, async ({ page }) => {
      await starteEintippen(page, modus);
      // Fokus alle 40 ms mitschreiben und blur-Ereignisse zählen.
      await page.evaluate((id) => {
        const inp = document.getElementById(id);
        window.__proben = [];
        window.__blurs = 0;
        inp.addEventListener('blur', () => { window.__blurs++; });
        window.__probenTimer = setInterval(() => {
          window.__proben.push(document.activeElement ? document.activeElement.id : null);
        }, 40);
      }, FELD);
      await antworte(page, true);
      await warteAufOffeneFrage(page, 1);
      const erg = await page.evaluate(() => {
        clearInterval(window.__probenTimer);
        return { proben: window.__proben, blurs: window.__blurs,
                 fokus: document.activeElement ? document.activeElement.id : null };
      });
      expect(erg.proben.length).toBeGreaterThan(5);
      expect(erg.proben.filter(id => id !== FELD)).toEqual([]);
      expect(erg.blurs).toBe(0);
      expect(erg.fokus).toBe(FELD);
    });
  }

  test('F2: Antwortfeld ist auch nach falscher Antwort in der Rückmeldephase nicht disabled und fokussiert', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await antworte(page, false);
    const erg = await page.evaluate((id) => {
      const inp = document.getElementById(id);
      return { answered: game.answered, disabled: inp.disabled,
               fokus: document.activeElement ? document.activeElement.id : null };
    }, FELD);
    expect(erg).toEqual({ answered: true, disabled: false, fokus: FELD });
  });

  test('F2: Bei der nächsten Frage ist das Antwortfeld leer und fokussiert', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await antworte(page, true);
    await warteAufOffeneFrage(page, 1);
    // Einmal abfragen, ohne Auto-Warten: mit der neuen Frage muss beides schon gelten.
    const erg = await page.evaluate((id) => ({
      wert: document.getElementById(id).value,
      klasse: document.getElementById(id).className,
      fokus: document.activeElement ? document.activeElement.id : null,
    }), FELD);
    // Genau die Grundklasse: correct bzw. wrong der letzten Antwort sind wieder weg.
    expect(erg).toEqual({ wert: '', klasse: 'type-answer-input', fokus: FELD });
  });
});

// ── F3 Eingaben in der Rückmeldephase ────────────────────────────────────────

test.describe('F3 Eingaben in der Rückmeldephase werden verworfen', () => {
  // Gemeinsamer Anfang: falsche Antwort (Rückmeldephase im Training 4000 ms, rueckmeldeZeit in
  // logic.js), danach weitertippen.
  // Voraussetzung ist F2: Nur wenn das Feld den Fokus behält, kommen die Tasten überhaupt an.
  // Ohne diese Prüfung wäre der Test wirkungslos (Tasten gingen ins Leere).
  async function tippeInRueckmeldephase(page) {
    await starteEintippen(page, TRAINING);
    const wert = await antworte(page, false);
    // Firefox und WebKit führen ein disabled-Feld weiter als activeElement, deshalb beides prüfen.
    const vor = await page.evaluate((id) => ({
      fokus: document.activeElement ? document.activeElement.id : null,
      disabled: document.getElementById(id).disabled,
    }), FELD);
    expect(vor, 'Voraussetzung F2: Feld in der Rückmeldephase fokussiert und nicht disabled')
      .toEqual({ fokus: FELD, disabled: false });
    await page.keyboard.type('75');
    return wert;
  }

  test('F3: Weitertippen in der Rückmeldephase ändert den angezeigten Wert nicht', async ({ page }) => {
    const wert = await tippeInRueckmeldephase(page);
    const erg = await page.evaluate((id) => ({
      answered: game.answered, wert: document.getElementById(id).value,
    }), FELD);
    expect(erg).toEqual({ answered: true, wert: String(wert) });
  });

  test('F3: Weitertippen in der Rückmeldephase wertet keine zweite Antwort', async ({ page }) => {
    await tippeInRueckmeldephase(page);
    await warteAufOffeneFrage(page, 1);
    const s = await stand(page);
    expect({ qCount: s.qCount, gewertet: s.correct + s.wrong }).toEqual({ qCount: 1, gewertet: 1 });
  });

  test('F3: Nach Weitertippen in der Rückmeldephase beginnt die nächste Frage mit leerem Feld', async ({ page }) => {
    await tippeInRueckmeldephase(page);
    await warteAufOffeneFrage(page, 1);
    expect(await feld(page).inputValue()).toBe('');
  });
});

// ── F4 Fokus nach „Bestätigen“ ───────────────────────────────────────────────

test.describe('F4 Fokus nach „Bestätigen“', () => {
  test('F4: Nach „Bestätigen“ mit Eingabe liegt der Fokus auf dem Antwortfeld', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    // Eine Ziffer ist bei der 10er-Reihe immer kürzer als das Ergebnis: kein Auto-Absenden,
    // der Klick selbst sendet ab.
    await page.keyboard.type('1');
    await page.click('button:has-text("Bestätigen")');
    // Sofort abfragen: Die Rückmeldephase nach falscher Antwort (4000 ms im Training) läuft noch,
    // die nächste Frage ist nicht da.
    const erg = await page.evaluate(() => ({
      answered: game.answered, fokus: document.activeElement ? document.activeElement.id : null,
    }));
    expect(erg).toEqual({ answered: true, fokus: FELD });
  });

  test('F4: Nach „Bestätigen“ ohne Eingabe liegt der Fokus auf dem Antwortfeld', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await page.click('button:has-text("Bestätigen")');
    expect(await fokusId(page)).toBe(FELD);
  });
});

// ── F5 Fokus endet mit der Runde ─────────────────────────────────────────────

test.describe('F5 Fokus endet mit der Runde', () => {
  // Alle vier Wege prüfen den ausdrücklichen blur: Er muss kommen, solange #screen-game noch
  // `active` ist. Fehlt er, blendet erst der Bildschirmwechsel das Feld aus; ein blur käme dann
  // gar nicht oder erst bei schon inaktivem Spielbildschirm (Protokoll [] oder [false]).
  test('F5: „Runde beenden“ nimmt dem Antwortfeld den Fokus, solange der Spielbildschirm sichtbar ist', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await merkeBlur(page);
    // Klick im Seitenkontext: Ein echter Mausklick verschöbe den Fokus in manchen Engines
    // von selbst auf den Knopf, auf dem iPhone geschieht das nicht.
    const fokus = await klickUndFokus(page.locator('#runde-beenden-btn'));
    expect(fokus).not.toBe(FELD);
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    expect(await blurProtokoll(page)).toEqual([true]);
  });

  test('F5: Sind alle Trainingsfragen beantwortet, verliert das Antwortfeld den Fokus vor dem Ergebnis-Bildschirm', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    // Runde auf zwei Fragen kürzen, sonst dauert der Test 20 Fragen lang.
    await page.evaluate(() => { game.sequence.length = 2; });
    await merkeBlur(page);
    await antworte(page, true);
    await warteAufOffeneFrage(page, 1);
    await antworte(page, true);
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    expect(await blurProtokoll(page)).toEqual([true]);
    expect(await fokusId(page)).not.toBe(FELD);
  });

  test('F5: Läuft die Blitz-Zeit ab, verliert das Antwortfeld den Fokus vor dem Ergebnis-Bildschirm', async ({ page }) => {
    await starteEintippen(page, BLITZ);
    await merkeBlur(page);
    // Restzeit auf eine Sekunde setzen statt 60 Sekunden zu warten. Die Frage bleibt offen,
    // das Feld ist beim Zeitablauf also fokussiert.
    await page.evaluate(() => { game.timeLeft = 1; });
    await expect.poll(() => page.evaluate(() => game.active), { timeout: 5000 }).toBe(false);
    await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
    expect(await blurProtokoll(page)).toEqual([true]);
    expect(await fokusId(page)).not.toBe(FELD);
  });

  test('F5: Sind im Marathon alle Leben weg, verliert das Antwortfeld den Fokus vor dem Ergebnis-Bildschirm', async ({ page }) => {
    await starteEintippen(page, MARATHON);
    await merkeBlur(page);
    for (let i = 1; i <= 3; i++) {
      await antworte(page, false);
      if (i < 3) await warteAufOffeneFrage(page, i);
    }
    await expect.poll(() => page.evaluate(() => game.active), { timeout: 5000 }).toBe(false);
    await expect(page.locator('#screen-game')).not.toHaveClass(/active/);
    expect(await blurProtokoll(page)).toEqual([true]);
    expect(await fokusId(page)).not.toBe(FELD);
  });
});

// ── F6 Blitz in einer Gruppe ────────────────────────────────────────────────
// Seit 14.12.2026 holt der Blitz keine Tagesaufgabe mehr (jede Runde zufällige Aufgaben):
// Er startet in der Gruppe ohne Netzabfrage, also ohne Wartezeit.

// Zählt Abfragen der früheren Tagesaufgabe; es darf keine geben.
async function zaehleTagesaufgabe(page) {
  const abfragen = [];
  await page.route(/\/api\/challenge\/today/, route => { abfragen.push(1); return route.fulfill({
    contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ seed: 1, date: '2026-01-01', challengeId: 'x' }) }); });
  return () => abfragen.length;
}

test.describe('F6 Blitz in einer Gruppe', () => {
  test('F6: Eintippen: der Blitz startet sofort ohne Netzabfrage, Fokus auf dem Antwortfeld', async ({ page }) => {
    const abfragen = await zaehleTagesaufgabe(page);
    await einstellen(page, 'type');
    await gruppeEinrichten(page);
    await oeffneStartDialog(page, BLITZ);
    expect(await klickUndFokus(page.locator(BLITZ.start))).toBe(FELD);
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    expect(abfragen()).toBe(0);
  });

  test('F6: Das Hilfsfeld fordert dieselbe Tastaturart an wie das Antwortfeld', async ({ page }) => {
    const erg = await page.evaluate(([halter, feldId]) => {
      const h = document.getElementById(halter), f = document.getElementById(feldId);
      return { vorhanden: !!h, halter: h && h.getAttribute('inputmode'), feld: f.getAttribute('inputmode') };
    }, [HALTER, FELD]);
    expect(erg).toEqual({ vorhanden: true, halter: 'numeric', feld: 'numeric' });
  });

  for (const [inputMode, name] of [['tap', 'Antippen'], ['both', 'Beides']]) {
    test(`F6: Bei Eingabeart „${name}“ wird das Hilfsfeld nicht fokussiert`, async ({ page }) => {
      await einstellen(page, inputMode);
      await gruppeEinrichten(page);
      await oeffneStartDialog(page, BLITZ);
      expect(await klickUndFokus(page.locator(BLITZ.start))).not.toBe(HALTER);
      const ziel = inputMode === 'tap' ? '#screen-game' : '#input-type-modal';
      await expect(page.locator(ziel)).toHaveClass(/active/);
      expect(await fokusId(page)).not.toBe(HALTER);
    });
  }
});

// ── F6a Duell-Starts ─────────────────────────────────────────────────────────

test.describe('F6a Duell-Starts', () => {
  // Öffnet die Spielerliste („Herausfordern“) bzw. die Inbox („Annehmen“) mit gemockten Daten und
  // tippt den echten Knopf an; klickUndFokus liest im selben Seitenaufruf das fokussierte Element.
  // Die Runde beginnt erst nach einem kurzen Timer.
  const CORS = { 'access-control-allow-origin': '*' };
  const json = (body) => (route) => route.fulfill({ contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
  async function rufeUndFokus(page, weg) {
    if (weg === 'herausfordern') {
      await page.route(/\/api\/players(\?|$)/, json({ players: [{ nickname: 'Gegner' }] }));
      await page.evaluate(() => { showScreen('mp-challenge-send'); mpShowChallengeSend(); });
      const knopf = page.locator('#challenge-player-list button', { hasText: 'Gegner' });
      await expect(knopf).toBeVisible();
      return klickUndFokus(knopf);
    }
    await page.route(/\/api\/challenges\/pending$/, json({ challenges: [{ id: 'mock-duell', challenger_nickname: 'Gegner',
      challenger_score: 5, seed: 7654321, seed_date: '2026-01-01', reihen_config: { alleReihen: true, rechenart: 'mult' } }] }));
    await page.route(/\/api\/challenges\/outgoing$/, json({ challenges: [] }));
    await page.evaluate(() => { showScreen('mp-challenge-inbox'); mpShowChallengeInbox(); });
    const knopf = page.locator('#challenge-inbox-list button', { hasText: 'Annehmen' });
    await expect(knopf).toBeVisible();
    return klickUndFokus(knopf);
  }
  // Lässt die laufende Blitz-Runde ablaufen (Restzeit eine Sekunde statt 60).
  async function blitzAblaufen(page) {
    await page.evaluate(() => { game.timeLeft = 1; });
    await expect.poll(() => page.evaluate(() => game.active), { timeout: 5000 }).toBe(false);
  }
  const WEGE = [
    ['herausfordern', 'Knopf „Herausfordern“ in der Spielerliste'],
    ['annehmen', 'Knopf „Annehmen“ in der Inbox'],
  ];

  for (const [weg, name] of WEGE) {
    test(`F6a: ${name} fokussiert bei „Eintippen“ das Hilfsfeld synchron, die Runde beginnt mit Fokus auf dem Antwortfeld`, async ({ page }) => {
      const abfragen = await zaehleTagesaufgabe(page);
      await einstellen(page, 'type');
      await gruppeEinrichten(page, null);
      expect(await rufeUndFokus(page, weg)).toBe(HALTER);
      await expect(page.locator('#screen-game')).toHaveClass(/active/);
      await expect(feld(page)).toBeFocused();
      expect(await page.evaluate(() => ({ mode: game.mode, inputType: game.inputType })))
        .toEqual({ mode: 'blitz', inputType: 'type' });
      expect(abfragen()).toBe(0);
    });

    test(`F6a: ${name} fokussiert bei „Antippen“ das Hilfsfeld nicht`, async ({ page }) => {
      await einstellen(page, 'tap');
      await gruppeEinrichten(page, null);
      expect(await rufeUndFokus(page, weg)).not.toBe(HALTER);
      await expect(page.locator('#screen-game')).toHaveClass(/active/);
      expect(await fokusId(page)).not.toBe(HALTER);
    });
  }

  test('F6a: angenommenes Duell spielt mit dem Seed des Duells', async ({ page }) => {
    await einstellen(page, 'tap');
    await gruppeEinrichten(page, null);
    // Vor jedem Annehmen eine eigene Blitz-Runde: Sie zieht einen neuen Zufalls-Seed. Nutzte das
    // Duell nicht seinen eigenen Seed, begänne es mit der Aufgabe aus dieser Zufallsfolge.
    // Das dritte Duell hat einen anderen Seed bei gleichem Datum: Säte die App aus dem Datum oder
    // einer Konstante, begänne es wie die ersten beiden. 7654321 und 7654322 beginnen mit diesen
    // Einstellungen verschieden (deterministisch, im Lauf geprüft).
    const ersteAufgaben = [];
    for (const seed of [7654321, 7654321, 7654322]) {
      await page.evaluate(() => startBlitz());
      await expect.poll(() => page.evaluate(() => game.active && game.mode === 'blitz')).toBe(true);
      await blitzAblaufen(page);
      await page.evaluate((s) => mpAcceptChallenge('mock-duell', s, '2026-01-01', 5, null), seed);
      await expect.poll(() => page.evaluate(() => game.active && state.mp._activeChallengeId)).toBe('mock-duell');
      ersteAufgaben.push(await ersteAufgabe(page));
      expect(await page.evaluate(() => state.mp.lastSeed)).toBe(seed);
      await blitzAblaufen(page);
    }
    expect(ersteAufgaben[1]).toEqual(ersteAufgaben[0]);
    expect(ersteAufgaben[2]).not.toEqual(ersteAufgaben[0]);
  });

  test('F6a: „Herausfordern“ fokussiert das Hilfsfeld auch synchron, wenn der Seed schon bekannt ist (kein Netz, nur Timer)', async ({ page }) => {
    await einstellen(page, 'type');
    await gruppeEinrichten(page, 1234567);
    expect(await rufeUndFokus(page, 'herausfordern')).toBe(HALTER);
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(feld(page)).toBeFocused();
  });
});

// ── F6c Eigenschaften des Hilfsfelds ─────────────────────────────────────────

test.describe('F6c Eigenschaften des Hilfsfelds', () => {
  test('F6c: Hilfsfeld hat type, inputmode, tabindex und aria-label laut Spec und kein aria-hidden', async ({ page }) => {
    const erg = await page.evaluate(([halter, feldId]) => {
      const h = document.getElementById(halter), f = document.getElementById(feldId);
      return {
        tag: h.tagName, type: h.getAttribute('type'),
        inputmodeWieAntwortfeld: !!h.getAttribute('inputmode') && h.getAttribute('inputmode') === f.getAttribute('inputmode'),
        tabindex: h.getAttribute('tabindex'), ariaLabel: h.getAttribute('aria-label'),
        ariaHidden: h.getAttribute('aria-hidden'),
        // Auch kein Vorfahr darf das Feld vor Hilfstechnik verstecken.
        vorfahrVersteckt: !!h.closest('[aria-hidden="true"]'),
      };
    }, [HALTER, FELD]);
    expect(erg).toEqual({
      tag: 'INPUT', type: 'number', inputmodeWieAntwortfeld: true, tabindex: '-1',
      ariaLabel: 'Antwort', ariaHidden: null, vorfahrVersteckt: false,
    });
  });
});

// ── F7 Antippen-Modus unverändert ────────────────────────────────────────────

test.describe('F7 Antippen-Modus unverändert', () => {
  async function starteAntippen(page) {
    await einstellen(page, 'tap');
    // Jeden Fokus auf dem Antwortfeld mitzählen, vom Start an.
    await page.evaluate((id) => {
      window.__fokusse = 0;
      document.getElementById(id).addEventListener('focus', () => { window.__fokusse++; });
    }, FELD);
    await oeffneStartDialog(page, TRAINING);
    await page.click(TRAINING.start);
    await expect(page.locator('#screen-game')).toHaveClass(/active/);
    await expect(page.locator('#choice-0')).toBeVisible();
  }
  function richtigerKnopf(page) {
    return page.evaluate(() => game.q.choices.indexOf(game.q.ans));
  }

  test('F7: Im Antippen-Modus bekommt das Antwortfeld nie den Fokus', async ({ page }) => {
    await starteAntippen(page);
    await page.click('#choice-' + await richtigerKnopf(page));
    await warteAufOffeneFrage(page, 1);
    await page.click('#choice-' + ((await richtigerKnopf(page)) + 1) % 4);
    await warteAufOffeneFrage(page, 2);
    expect(await page.evaluate(() => window.__fokusse)).toBe(0);
    expect(await fokusId(page)).not.toBe(FELD);
    await expect(feld(page)).toBeHidden();
  });

  test('F7: Richtiger Antwortknopf wird als richtig gewertet und markiert', async ({ page }) => {
    await starteAntippen(page);
    const idx = await richtigerKnopf(page);
    await page.click('#choice-' + idx);
    await expect(page.locator('#choice-' + idx)).toHaveClass(/correct/);
    const s = await stand(page);
    expect({ correct: s.correct, wrong: s.wrong, qCount: s.qCount }).toEqual({ correct: 1, wrong: 0, qCount: 1 });
  });

  test('F7: Falscher Antwortknopf wird als falsch gewertet, der richtige wird gezeigt', async ({ page }) => {
    await starteAntippen(page);
    const idx = await richtigerKnopf(page);
    const falsch = (idx + 1) % 4;
    await page.click('#choice-' + falsch);
    await expect(page.locator('#choice-' + falsch)).toHaveClass(/wrong/);
    await expect(page.locator('#choice-' + idx)).toHaveClass(/correct/);
    const s = await stand(page);
    expect({ correct: s.correct, wrong: s.wrong, qCount: s.qCount }).toEqual({ correct: 0, wrong: 1, qCount: 1 });
  });

  test('F7: Nach der Rückmeldephase sind die vier Antwortknöpfe wieder bedienbar', async ({ page }) => {
    await starteAntippen(page);
    await page.click('#choice-' + await richtigerKnopf(page));
    await warteAufOffeneFrage(page, 1);
    for (let i = 0; i < 4; i++) await expect(page.locator('#choice-' + i)).toBeEnabled();
  });
});

// ── A2 Auslösung ─────────────────────────────────────────────────────────────

test.describe('A2 Auto-Absenden: Auslösung', () => {
  for (const modus of MODI) {
    test(`A2: Vollständig getipptes richtiges Ergebnis wird ohne Enter sofort als richtig gewertet (${modus.name})`, async ({ page }) => {
      await starteEintippen(page, modus);
      const { ans } = await stand(page);
      const s = (await tippeMitProtokoll(page, String(ans))).pop();
      expect({ answered: s.answered, correct: s.correct, wrong: s.wrong, qCount: s.qCount })
        .toEqual({ answered: true, correct: 1, wrong: 0, qCount: 1 });
    });
  }

  test('A2: Falsche Zahl mit voller Stellenzahl wird ohne Enter sofort als falsch gewertet', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    const s = (await tippeMitProtokoll(page, String(falscherWert(ans)))).pop();
    expect({ answered: s.answered, correct: s.correct, wrong: s.wrong, qCount: s.qCount })
      .toEqual({ answered: true, correct: 0, wrong: 1, qCount: 1 });
  });

  test('A2: Nach dem Auto-Absenden folgt die nächste Frage ohne weiteres Zutun', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    await page.keyboard.type(String(ans));
    await warteAufOffeneFrage(page, 1);
  });
});

// ── A3 Kürzere Eingaben ──────────────────────────────────────────────────────

test.describe('A3 Kürzere Eingaben', () => {
  // Training mit der 10er-Reihe: Ergebnis hat zwei oder drei Stellen, „1“ ist immer zu kurz.
  test('A3: Eine Eingabe mit weniger Stellen als das Ergebnis löst nichts aus', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    // Das Protokoll liest den Zustand im input-Ereignis nach den Listenern der Seite; danach
    // folgt eine zweite Abfrage über Playwright. Eine feste Wartezeit braucht es dafür nicht.
    const [s] = await tippeMitProtokoll(page, '1');
    expect({ answered: s.answered, qCount: s.qCount, wert: s.wert })
      .toEqual({ answered: false, qCount: 0, wert: '1' });
    expect((await stand(page)).answered).toBe(false);
  });

  test('A3: Eine zu kurze Eingabe lässt sich löschen, ohne dass gewertet wird', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await page.keyboard.type('1');
    await page.keyboard.press('Backspace');
    expect(await feld(page).inputValue()).toBe('');
    const s = await stand(page);
    expect({ answered: s.answered, qCount: s.qCount }).toEqual({ answered: false, qCount: 0 });
  });

  test('A3: Nach einer zu kurzen Eingabe kann das Kind weitertippen bis zum vollen Ergebnis', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    const text = String(ans);
    const protokoll = await tippeMitProtokoll(page, text);
    // Bis zur vorletzten Ziffer offen, mit der letzten gewertet.
    expect(protokoll.map(e => e.answered)).toEqual([...text].map((_, i) => i === text.length - 1));
    expect(protokoll.map(e => e.wert)).toEqual([...text].map((_, i) => text.slice(0, i + 1)));
    const s = protokoll.pop();
    expect({ correct: s.correct, wrong: s.wrong, qCount: s.qCount }).toEqual({ correct: 1, wrong: 0, qCount: 1 });
  });

  test('A3: Enter sendet eine zu kurze Eingabe ab', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await page.keyboard.type('1');
    const { ans, display } = await stand(page);
    await page.keyboard.press('Enter');
    const s = await stand(page);
    expect({ answered: s.answered, wrong: s.wrong, qCount: s.qCount }).toEqual({ answered: true, wrong: 1, qCount: 1 });
    // A5 gilt auch für diesen Weg; seit #44 als ganze Aufgabe. Die Lösung steht während der
    // Rückmeldephase (4000 ms im Training); die Zeitgrenze von 3000 ms liegt darunter und lässt Luft für Last.
    await expect(page.locator('#screen-game')).toContainText(loesung(display, ans), { timeout: 3000 });
  });

  test('A3: „Bestätigen“ sendet eine zu kurze Eingabe ab', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await page.keyboard.type('1');
    const { ans, display } = await stand(page);
    await page.click('button:has-text("Bestätigen")');
    const s = await stand(page);
    expect({ answered: s.answered, wrong: s.wrong, qCount: s.qCount }).toEqual({ answered: true, wrong: 1, qCount: 1 });
    await expect(page.locator('#screen-game')).toContainText(loesung(display, ans), { timeout: 3000 });
  });

  test('A3: Der Knopf „Bestätigen“ bleibt im Eintippen-Modus sichtbar', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await expect(page.locator('button:has-text("Bestätigen")')).toBeVisible();
    await page.keyboard.type('1');
    await expect(page.locator('button:has-text("Bestätigen")')).toBeVisible();
  });
});

// ── A4 Genau eine Wertung ────────────────────────────────────────────────────

test.describe('A4 Genau eine Wertung', () => {
  test('A4: Auto-Absenden, Enter und „Bestätigen“ kurz hintereinander werten die Frage einmal', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    await page.keyboard.type(String(ans));
    await page.keyboard.press('Enter');
    await page.locator('button:has-text("Bestätigen")').evaluate(el => { el.click(); el.click(); });
    await page.keyboard.press('Enter');
    await warteAufOffeneFrage(page, 1);
    const s = await stand(page);
    expect({ qCount: s.qCount, correct: s.correct, wrong: s.wrong }).toEqual({ qCount: 1, correct: 1, wrong: 0 });
  });

  test('A4: Enter und „Bestätigen“ kurz hintereinander werten eine zu kurze Eingabe einmal', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    await page.locator('button:has-text("Bestätigen")').evaluate(el => { el.click(); el.click(); });
    await warteAufOffeneFrage(page, 1);
    const s = await stand(page);
    expect({ qCount: s.qCount, correct: s.correct, wrong: s.wrong }).toEqual({ qCount: 1, correct: 0, wrong: 1 });
  });
});

// ── A5 Anzeige ───────────────────────────────────────────────────────────────

test.describe('A5 Anzeige nach dem Absenden', () => {
  // Nach richtiger Antwort (600 ms Rückmeldephase) liest ein Protokoll in der Seite den Zustand,
  // nach falscher (4000 ms im Training, rueckmeldeZeit in logic.js) genügen Zeitgrenzen von 3000 ms.
  test('A5: Nach richtigem Auto-Absenden bekommt das Feld die Klasse correct', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    const s = (await tippeMitProtokoll(page, String(ans))).pop();
    expect(s.klassen).toEqual(['correct', 'type-answer-input']);
  });

  test('A5: Nach richtigem Auto-Absenden zeigt das Feld weiter die getippte Zahl', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    const s = (await tippeMitProtokoll(page, String(ans))).pop();
    expect({ answered: s.answered, wert: s.wert }).toEqual({ answered: true, wert: String(ans) });
  });

  test('A5: Nach falschem Auto-Absenden bekommt das Feld die Klasse wrong', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    await page.keyboard.type(String(falscherWert(ans)));
    await expect(feld(page)).toHaveClass(/\bwrong\b/, { timeout: 3000 });
  });

  test('A5: Nach falschem Auto-Absenden zeigt das Feld weiter die getippte Zahl', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans } = await stand(page);
    const falsch = falscherWert(ans);
    await page.keyboard.type(String(falsch));
    const erg = await page.evaluate((id) => ({
      answered: game.answered, wert: document.getElementById(id).value,
    }), FELD);
    expect(erg).toEqual({ answered: true, wert: String(falsch) });
  });

  test('A5: Nach falschem Auto-Absenden erscheint die ganze Aufgabe mit Lösung (#44)', async ({ page }) => {
    await starteEintippen(page, TRAINING);
    const { ans, display } = await stand(page);
    await page.keyboard.type(String(falscherWert(ans)));
    await expect(page.locator('#screen-game')).toContainText(loesung(display, ans), { timeout: 3000 });
  });
});
