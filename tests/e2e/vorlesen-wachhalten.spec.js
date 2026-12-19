const { test, expect } = require('./fixtures');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

// Vorlesen mit sichtbarer Rückmeldung und Hinweis, wenn nichts zu hören ist; Bildschirm wach halten;
// längere Lösung bei Fehlern im Training (Marco, 10.12.2026).

async function zurKlassenfrage(page) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.fill('#name-input', 'Test');
  await page.click('button:has-text("Los geht")');
  await expect(page.locator('#screen-klasse')).toBeVisible();
}

// Attrappe der Sprachausgabe: modus 'ok' (startet und endet nach 400 ms), 'manuell' (startet, endet erst
// mit __sprache.beende()), 'stumm' (passiert nichts), 'fehler'
function sprachAttrappe(modus) {
  return (modus) => {
    window.__sprache = { gesprochen: [], cancel: 0, beende: () => {} };
    class U { constructor(t) { this.text = t; } }
    window.SpeechSynthesisUtterance = U;
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speaking: false, pending: false,
      getVoices: () => [{ name: 'Anna', lang: 'de-DE' }],
      cancel() { window.__sprache.cancel++; },
      speak(u) {
        window.__sprache.gesprochen.push({ text: u.text, lang: u.lang });
        if (modus === 'ok') { setTimeout(() => u.onstart && u.onstart(), 50); setTimeout(() => u.onend && u.onend(), 400); }
        if (modus === 'manuell') {
          setTimeout(() => { u.onstart && u.onstart(); window.__sprache.gestartet = true; }, 50);
          window.__sprache.beende = () => u.onend && u.onend();
        }
        if (modus === 'fehler') setTimeout(() => u.onerror && u.onerror({ error: 'not-allowed' }), 50);
      },
    } });
  };
}

test.describe('Vorlesen', () => {
  test('Tippen zeigt sofort eine Reaktion, liest deutsch vor, danach wieder normal', async ({ page }) => {
    await page.addInitScript(sprachAttrappe(), 'manuell');
    await zurKlassenfrage(page);
    const knopf = page.locator('#screen-klasse .vorlesen-btn');
    await knopf.click();
    await expect(knopf).toHaveClass(/spricht/);
    expect(await page.evaluate(() => window.__sprache.gesprochen)).toEqual([{ text: 'In welche Klasse gehst du?', lang: 'de-DE' }]);
    // Leuchtet, solange die Ansage läuft (auch nachdem sie begonnen hat); erst ihr Ende schaltet zurück.
    await expect.poll(() => page.evaluate(() => window.__sprache.gestartet)).toBe(true);
    await expect(knopf).toHaveClass(/spricht/);
    await page.evaluate(() => window.__sprache.beende());
    await expect(knopf).not.toHaveClass(/spricht/);
    await expect(page.locator('#screen-klasse .vorlese-hinweis')).toBeHidden();
  });

  test('ohne laufende Ansage kein cancel() vor speak() (Safari verliert sonst die Ansage)', async ({ page }) => {
    await page.addInitScript(sprachAttrappe(), 'ok');
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    expect(await page.evaluate(() => window.__sprache.cancel)).toBe(0);
  });

  test('startet nichts: Hinweis auf den Lautlos-Schalter', async ({ page }) => {
    await page.addInitScript(sprachAttrappe(), 'stumm');
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    const hinweis = page.locator('#screen-klasse .vorlese-hinweis');
    await expect(hinweis).toBeVisible({ timeout: 4000 });
    await expect(hinweis).toHaveText('Nichts zu hören? Dreh lauter oder schalte den Lautlos-Schalter aus.');
    await expect(page.locator('#screen-klasse .vorlesen-btn')).not.toHaveClass(/spricht/);
  });

  test('Fehler der Sprachausgabe: derselbe Hinweis', async ({ page }) => {
    await page.addInitScript(sprachAttrappe(), 'fehler');
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    await expect(page.locator('#screen-klasse .vorlese-hinweis')).toBeVisible();
  });

  test('Gerät ohne Sprachausgabe: Hinweis statt nichts', async ({ page }) => {
    await page.addInitScript(() => { delete window.speechSynthesis; Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined }); });
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    await expect(page.locator('#screen-klasse .vorlese-hinweis')).toHaveText('Vorlesen geht auf diesem Gerät leider nicht.');
  });
});

test.describe('Bildschirm wach halten', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.__wach = { anfragen: 0, frei: 0, aktiv: false };
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
        request: async (typ) => {
          if (typ !== 'screen') throw new Error('typ');
          window.__wach.anfragen++; window.__wach.aktiv = true;
          const h = { listener: null, addEventListener(e, f) { this.listener = f; },
            release: async () => { if (!window.__wach.aktiv) return; window.__wach.aktiv = false; window.__wach.frei++; h.listener && h.listener(); } };
          return h;
        },
      } });
    });
  });

  test('nach dem Antippen bleibt der Bildschirm an, nach 2 Minuten ohne Tippen nicht mehr', async ({ page }) => {
    await page.clock.install();
    await zurKlassenfrage(page);
    // Uhr vor dem Antippen anhalten: die 2 Minuten zählen dann ab genau diesem Tipp, unabhängig von der Last.
    await uhrAnhalten(page);
    await page.locator('#klasse-titel').click();
    await expect.poll(() => page.evaluate(() => window.__wach.aktiv)).toBe(true);
    // fastForward springt (fällige Zeitgeber laufen je einmal); runFor über 2 Minuten wäre zu langsam.
    // Der Takt der App prüft dann jeweils zum Zielzeitpunkt.
    await page.clock.fastForward(119 * 1000);
    expect(await page.evaluate(() => window.__wach.aktiv)).toBe(true);
    await page.clock.fastForward(20 * 1000);
    await expect.poll(() => page.evaluate(() => window.__wach.aktiv)).toBe(false);
    await page.locator('#klasse-titel').click();
    await expect.poll(() => page.evaluate(() => window.__wach.aktiv)).toBe(true);
    expect(await page.evaluate(() => window.__wach.anfragen)).toBe(2);
  });

  test('App im Hintergrund: loslassen; zurück und Antippen: wieder an', async ({ page }) => {
    await zurKlassenfrage(page);
    await page.locator('#klasse-titel').click();
    await expect.poll(() => page.evaluate(() => window.__wach.aktiv)).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => page.evaluate(() => window.__wach.aktiv)).toBe(false);
    expect(await page.evaluate(() => window.__wach.frei)).toBe(1);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.locator('#klasse-titel').click();
    await expect.poll(() => page.evaluate(() => window.__wach.aktiv)).toBe(true);
    // Genau eine neue Anfrage: Rückkehr und Antippen fordern die Sperre nicht doppelt an.
    expect(await page.evaluate(() => ({ anfragen: window.__wach.anfragen, frei: window.__wach.frei })))
      .toEqual({ anfragen: 2, frei: 1 });
  });
});

test('Training: bei einem Fehler bleibt die Lösung 4 Sekunden stehen', async ({ page }) => {
  const { frischerStart, zuModus } = require('./helfer/start');
  await frischerStart(page, { klasse: 5 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  await page.clock.install();
  await zuModus(page, 'training');
  await page.click('#training-alle-btn');
  await page.click('#start-training-btn');
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  const vorher = await page.evaluate(() => game.qCount);
  const idx = await page.evaluate(() => game.q.choices.findIndex((c) => c !== game.q.ans));
  // Uhr anhalten: clock.install() lässt die Zeit sonst in Echtzeit weiterlaufen, und unter Last
  // wären die 4 s schon vor runFor(3500) um (zweimal in Folge flaky, 15.12.2026).
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 100);
  await page.click('#choice-' + idx);
  await expect(page.locator('#question-text')).toHaveClass(/loesung/);
  await page.clock.runFor(3500);
  await expect(page.locator('#question-text')).toHaveClass(/loesung/);
  expect(await page.evaluate(() => game.qCount)).toBe(vorher + 1);
  expect(await page.evaluate(() => game.answered)).toBe(true);
  await page.clock.runFor(700);
  await expect.poll(() => page.evaluate(() => game.answered)).toBe(false);
});

// Lautlos-Schalter (Marco, 10.12.2026): Während des Vorlesens audioSession.type = 'playback', damit das
// iPhone auch im Lautlos-Modus vorliest; danach zurück, damit die Klick-Töne lautlos bleiben.
test.describe('Vorlesen trotz Lautlos-Schalter', () => {
  test('beim Sprechen playback, danach wieder der alte Wert', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
    });
    await page.addInitScript(sprachAttrappe(), 'ok');
    await page.addInitScript(() => {
      const alt = window.speechSynthesis.speak;
      window.speechSynthesis.speak = (u) => { window.__typBeimSprechen = navigator.audioSession.type; alt(u); };
    });
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    expect(await page.evaluate(() => window.__typBeimSprechen)).toBe('playback');
    await expect(page.locator('#screen-klasse .vorlesen-btn')).not.toHaveClass(/spricht/);
    expect(await page.evaluate(() => navigator.audioSession.type)).toBe('auto');
  });

  test('auch nach einem Fehler zurück auf den alten Wert', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'ambient' } });
    });
    await page.addInitScript(sprachAttrappe(), 'fehler');
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    await expect(page.locator('#screen-klasse .vorlese-hinweis')).toBeVisible();
    expect(await page.evaluate(() => navigator.audioSession.type)).toBe('ambient');
  });

  test('Browser ohne audioSession: Vorlesen geht trotzdem', async ({ page }) => {
    await page.addInitScript(sprachAttrappe(), 'ok');
    await zurKlassenfrage(page);
    await page.locator('#screen-klasse .vorlesen-btn').click();
    expect(await page.evaluate(() => window.__sprache.gesprochen.length)).toBe(1);
  });
});

// Review 15.12.2026: zweimal schnell hintereinander tippen darf 'playback' nicht stehen lassen.
test('zweimal schnell tippen: danach wieder der alte Wert', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } });
  });
  await page.clock.install();
  await page.addInitScript(sprachAttrappe(), 'ok');
  // Die Attrappe meldet „spricht“, solange eine Ansage läuft. cancel() setzt nur speaking zurück; die
  // abgebrochene erste Ansage meldet ihr onend trotzdem nach 400 ms (so plant es die Attrappe 'ok').
  await page.addInitScript(() => {
    const ss = window.speechSynthesis, alt = ss.speak.bind(ss);
    ss.speak = (u) => { ss.speaking = true; const e = u.onend; u.onend = () => { ss.speaking = false; e && e(); }; alt(u); };
    ss.cancel = () => { ss.speaking = false; window.__sprache.cancel++; };
  });
  await zurKlassenfrage(page);
  await uhrAnhalten(page); // Zeitgeber der App und der Attrappe laufen nur noch mit runFor
  const knopf = page.locator('#screen-klasse .vorlesen-btn');
  await knopf.click();
  await page.clock.runFor(100); // erste Ansage hat begonnen (onstart nach 50 ms)
  await knopf.click();
  expect(await page.evaluate(() => [window.__sprache.gesprochen.length, window.__sprache.cancel])).toEqual([2, 1]);
  await page.clock.runFor(300); // das onend der abgebrochenen ersten Ansage kommt jetzt: die zweite läuft weiter
  await expect(knopf).toHaveClass(/spricht/);
  expect(await page.evaluate(() => navigator.audioSession.type)).toBe('playback');
  await page.clock.runFor(100); // zweite Ansage zu Ende
  await expect(knopf).not.toHaveClass(/spricht/);
  expect(await page.evaluate(() => navigator.audioSession.type)).toBe('auto');
  await page.clock.runFor(3000); // über die 2,5 s Stumm-Prüfung hinaus bleibt es dabei
  expect(await page.evaluate(() => navigator.audioSession.type)).toBe('auto');
  await expect(page.locator('#screen-klasse .vorlese-hinweis')).toBeHidden();
});

// Attrappe nach der Spezifikation (Web Speech API), so wie Chrome und Firefox: cancel() bricht die
// laufende Ansage ab und meldet an ihr onerror mit error 'interrupted'; sie bekommt kein onend.
// Die zweite Ansage startet nach 50 ms und endet erst, wenn der Test __sprache.beende() ruft.
// Prüft die Logik der App, nicht echten Ton.
function sprachAttrappeNachSpezifikation() {
  window.__sprache = { gesprochen: [], cancel: 0, fehler: [] };
  class U { constructor(t) { this.text = t; } }
  window.SpeechSynthesisUtterance = U;
  let aktuell = null;
  const ss = {
    speaking: false, pending: false,
    getVoices: () => [{ name: 'Anna', lang: 'de-DE' }],
    cancel() {
      window.__sprache.cancel++;
      const u = aktuell; aktuell = null; ss.speaking = false;
      if (u) setTimeout(() => { window.__sprache.fehler.push({ text: u.text, error: 'interrupted' }); u.onerror && u.onerror({ error: 'interrupted' }); }, 0);
    },
    speak(u) {
      window.__sprache.gesprochen.push({ text: u.text, lang: u.lang });
      aktuell = u; ss.speaking = true;
      setTimeout(() => { if (aktuell === u) u.onstart && u.onstart(); }, 50);
    },
  };
  window.__sprache.beende = () => { const u = aktuell; aktuell = null; ss.speaking = false; u && u.onend && u.onend(); };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: ss });
}

test('Attrappe nach Spezifikation (cancel meldet „interrupted“): zweimal schnell Vorlesen zeigt keinen Hinweis, der Knopf leuchtet für die zweite Ansage', async ({ page }) => {
  await page.addInitScript(sprachAttrappeNachSpezifikation);
  await zurKlassenfrage(page);
  const knopf = page.locator('#screen-klasse .vorlesen-btn');
  const hinweis = page.locator('#screen-klasse .vorlese-hinweis');
  await knopf.click();
  await expect(knopf).toHaveClass(/spricht/);
  await knopf.click();
  // Die erste Ansage ist abgebrochen und hat ihr 'interrupted' gemeldet, die zweite läuft.
  await expect.poll(() => page.evaluate(() => ({ n: window.__sprache.gesprochen.length, fehler: window.__sprache.fehler.length, cancel: window.__sprache.cancel })))
    .toEqual({ n: 2, fehler: 1, cancel: 1 });
  await expect(knopf).toHaveClass(/spricht/);
  await expect(hinweis).toBeHidden();
  // Die zweite Ansage endet regulär: Knopf aus, weiter kein Hinweis.
  await page.evaluate(() => window.__sprache.beende());
  await expect(knopf).not.toHaveClass(/spricht/);
  await expect(hinweis).toBeHidden();
});

// Review Gruppe B (17.12.2026): Ansage an Knopf A, dann eine neue an Knopf B, bevor A fertig ist.
// Die abgebrochene Ansage A darf ihren Knopf nicht dauerhaft leuchten lassen.
test('Attrappe nach Spezifikation: neue Ansage an einem anderen Knopf, der erste leuchtet nicht mehr (prüft die App-Logik, nicht den Ton)', async ({ page }) => {
  await page.addInitScript(sprachAttrappeNachSpezifikation);
  await zurKlassenfrage(page);
  const knopfA = page.locator('#screen-klasse .vorlesen-btn');
  await knopfA.click();
  await expect(knopfA).toHaveClass(/spricht/);
  // Klasse wählen und ein Training starten, während A noch vorliest.
  await page.locator('#screen-klasse .klasse-btn[data-klasse="5"]').click();
  await expect(page.locator('#screen-home')).toBeVisible();
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); oeffnePM('quadrat'); zeigePMPicker('training'); startePM(); });
  await page.locator('#erklaer-ueberspringen').click();
  const knopfB = page.locator('#screen-game .vorlesen-btn');
  await knopfB.click();
  await expect.poll(() => page.evaluate(() => ({ n: window.__sprache.gesprochen.length, fehler: window.__sprache.fehler.length })))
    .toEqual({ n: 2, fehler: 1 });
  await expect(knopfB).toHaveClass(/spricht/);
  await expect(knopfA).not.toHaveClass(/spricht/);
  await page.evaluate(() => window.__sprache.beende());
  await expect(knopfB).not.toHaveClass(/spricht/);
  await expect(knopfA).not.toHaveClass(/spricht/);
});

test('Klasse 5/6-Themen: Vorlesen leuchtet auch dort', async ({ page }) => {
  await page.addInitScript(sprachAttrappe(), 'manuell');
  const { frischerStart } = require('./helfer/start');
  await frischerStart(page, { klasse: 5 });
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); oeffnePM('quadrat'); zeigePMPicker('training'); startePM(); });
  // Beim ersten Mal erklärt ein Fenster die Quadratzahlen; das Kind kann es überspringen.
  await page.locator('#erklaer-ueberspringen').click();
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  const knopf = page.locator('#screen-game .vorlesen-btn');
  await knopf.click();
  await expect.poll(() => page.evaluate(() => window.__sprache.gestartet)).toBe(true);
  await expect(knopf).toHaveClass(/spricht/);
  expect(await page.evaluate(() => window.__sprache.gesprochen.length)).toBe(1);
  await page.evaluate(() => window.__sprache.beende());
  await expect(knopf).not.toHaveClass(/spricht/);
});
