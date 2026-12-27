const { test, expect } = require('./fixtures');
const { defaultState, migrateState, LUMO_BEENDEN_FALLBACK_MS } = require('../../1x1-trainer/logic.js');
const { profilFuer, aktuellesSchuljahr, heuteDerSeite, zuSpiel } = require('./helfer/start');
const { nachrichtenRuhe } = require('./helfer/uhr-nachrichten');
const { uhrAnhalten, uhrBis, blitzMinuteAblaufen } = require('./helfer/uhr-schritte');


// Bis die Spielseite da ist, steht im iframe about:blank. Dessen Herkunft ist 'null', postMessage scheitert dann.
async function spielGeladen(page) {
  await expect.poll(() => page.frameLocator('#game-frame').locator('body').evaluate(() => location.origin !== 'null' && document.readyState === 'complete')).toBe(true);
}

// Spielzeit in Takten des Stern-Timers (200 ms) vergehen lassen. fastForward zeichnet je Takt nur ein Bild
// statt zwölf: WebKit auf GitHub kommt mit runFor oder in echter Zeit beim Invader nicht nach.
async function sternTakte(page, takte) {
  for (let i = 0; i < takte; i++) await page.clock.fastForward(200);
}

// Vollständiger State (über migrateState(defaultState()) statt eines handgebauten
// Teil-Objekts — ein Teil-Objekt ohne z.B. `achievements` lässt updateHomeUI crashen,
// ein vorbestehender Bug unabhängig von dieser Integration, siehe BERICHT.md).
// Streak reicht für Invader/Lumo, 0 Sterne aber wenige Sekunden Stern-Zeit übrig —
// lässt den Timer in Tests schnell ablaufen statt 10 Minuten abzuwarten.
// „Heute“ und das Schuljahr kommen aus der Seite (heuteDerSeite), damit Vorbedingung und App denselben
// Tag sehen, auch mit page.clock und um Mitternacht. over darf eine Funktion (heute) => ({ ... }) sein.
async function seedState(page, over) {
  await page.goto('/1x1-trainer/');
  const heute = await heuteDerSeite(page);
  const base = migrateState(defaultState());
  const seeded = Object.assign({}, base, {
    name: 'TestKind', profil: profilFuer(5, aktuellesSchuljahr(heute)), streak: 5, stars: 0, gameSecondsLeft: 3,
    lastRoundDate: heute.toDateString(), // Runde heute gespielt -> Knobelwerkstatt frei
    changelogSeenVersion: '9.9',
  }, typeof over === 'function' ? over(heute.toDateString()) : over);
  await page.evaluate((state) => {
    localStorage.setItem('henry_einmaleins', JSON.stringify(state));
  }, seeded);
  await page.reload();
  await page.waitForLoadState('networkidle');
}

// Die Spielzeit läuft schon in Lumos Menü. Wer vor dem Ablauf noch etwas anklicken muss, stellt sie erst danach
// knapp, sonst liegt der Dialog auf einem langsamen Rechner schon über dem Knopf.
const zeitFastUm = page => page.evaluate(() => { state.gameSecondsLeft = 2; });

test.describe('Spiele-Integration (Knobelwerkstatt + Lumo)', () => {
  test('Knobelwerkstatt ist ohne Runde am selben Tag gesperrt, auch per openGame', async ({ page }) => {
    await seedState(page, (heute) => ({ lastRoundDate: 'Sat Oct 24 2026', lastPlayDate: heute }));
    const card = page.locator('.game-card[data-game="knobel"]');
    await expect(card.locator('.game-card-sub')).toHaveText('🔒 Erst ein Training durchspielen');
    await expect(card).toBeDisabled();
    await page.evaluate(() => openGame('knobel'));
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  });

  test('Knobelwerkstatt schaltet nach einer echten Trainingsrunde ohne Reload frei', async ({ page }) => {
    await seedState(page, { lastRoundDate: null, lastPlayDate: null, streak: 0 });
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
    const card = page.locator('.game-card[data-game="knobel"]');
    await expect(card).toBeDisabled();
    // Plus-Training über die Oberfläche bis zum Ergebnis durchspielen (10 Aufgaben)
    await page.locator('#kachel-plus').click();
    const erkl = page.locator('#erklaer-modal');
    if (await erkl.isVisible({ timeout: 1500 }).catch(() => false)) await page.locator('#erklaer-ueberspringen').click();
    await page.locator('#screen-pm .mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    for (let i = 0; i < 10; i++) {
      await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
      const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
      await page.locator('#choice-' + idx).click();
    }
    await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
    await page.locator('#screen-results .zurueck-oben').click();
    await page.evaluate(() => showScreen('home'));
    await expect(card.locator('.game-card-sub')).toHaveText('heute offen');
    await expect(card).toBeEnabled();
    await card.click();
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
  });

  // Echter Einmaleins-Blitz über die Oberfläche: Karte, Start-Knopf, Antworten antippen, dann Zeit ablaufen lassen.
  async function blitzSpielen(page, richtige) {
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
    await page.locator('#kachel-einmaleins').click();
    await page.locator('#screen-einmaleins .mode-card.blitz').click();
    await page.locator('#blitz-start-btn').click();
    for (let i = 0; i < richtige; i++) {
      await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
      const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
      await page.locator('#choice-' + idx).click();
      await expect.poll(() => page.evaluate(() => game.correct)).toBe(i + 1);
    }
    await expect.poll(() => page.evaluate(() => !!game.active)).toBe(true);
    await blitzMinuteAblaufen(page);
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    // zurück zur Startseite wie das Kind: Ergebnis → Einmaleins-Seite → Startseite
    await page.locator('#screen-results .zurueck-oben').click();
    await page.locator('#screen-einmaleins .zurueck-btn').click();
    await expect(page.locator('#screen-home')).toBeVisible();
  }

  test('Blitz-Runde ohne eine einzige Antwort (Timeout) schaltet die Knobelwerkstatt nicht frei', async ({ page }) => {
    await page.clock.install(); // vor dem ersten Laden: der Blitz-Timer läuft dann über die Uhr
    await seedState(page, { lastRoundDate: null, lastPlayDate: null, streak: 0 });
    const card = page.locator('.game-card[data-game="knobel"]');
    await blitzSpielen(page, 0);
    expect(await page.evaluate(() => state.lastRoundDate)).toBe(null);
    await expect(card.locator('.game-card-sub')).toHaveText('🔒 Erst ein Training durchspielen');
    await expect(card).toBeDisabled();
    // Seit #50 zählt eine Runde ohne jede Antwort auch nicht für die Tage-Serie
    expect(await page.evaluate(() => [state.streak, state.lastPlayDate])).toEqual([0, null]);
  });

  test('Blitz mit richtigen Antworten schaltet die Knobelwerkstatt nicht frei (zählt aber für die Tage-Serie)', async ({ page }) => {
    await page.clock.install(); // vor dem ersten Laden: der Blitz-Timer läuft dann über die Uhr
    await seedState(page, { lastRoundDate: null, lastPlayDate: null, streak: 0 });
    const card = page.locator('.game-card[data-game="knobel"]');
    await blitzSpielen(page, 3);
    expect(await page.evaluate(() => [state.lastRoundDate, state.streak])).toEqual([null, 1]);
    await expect(card.locator('.game-card-sub')).toHaveText('🔒 Erst ein Training durchspielen');
    await expect(card).toBeDisabled();
  });

  test('Streak-Schutz (lastPlayDate heute ohne Runde) schaltet Knobelwerkstatt nicht frei', async ({ page }) => {
    await seedState(page, (heute) => ({ lastRoundDate: null, lastPlayDate: heute }));
    await expect(page.locator('#kachel-knobeln')).toBeDisabled();
  });

  test('Knobelwerkstatt nach Runde heute: Untertitel "heute offen", keine Stern-Zeit', async ({ page }) => {
    await seedState(page, {});
    const card = page.locator('.game-card[data-game="knobel"]');
    await expect(card.locator('.game-card-sub')).toHaveText('heute offen');
    await expect(card).toBeEnabled();
  });

  test('Knobelwerkstatt im iframe: Ergebnis kommt an, XP steigt, kostet keine Stern-Zeit', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 0 });
    await page.locator('#kachel-knobeln').click();

    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    await expect(page.locator('#game-frame')).toHaveAttribute('src', /knobel\/index\.html/);

    await spielGeladen(page);
    await page.frameLocator('#game-frame').locator('body').evaluate(() => {
      window.parent.postMessage(
        { type: 'knobel:result', mode: 'mauer', stufe: 1, tipps: 0, xp: 30, seed: 1 },
        location.origin
      );
    });

    await expect.poll(() => page.evaluate(() => state.xp)).toBe(30); // Stufe 1: 30 XP (Marco 30.10.2026)
    const secondsLeft = await page.evaluate(() => state.gameSecondsLeft);
    expect(secondsLeft).toBe(0); // Knobel kostet keine Stern-Zeit

    await page.locator('#game-overlay-close').click();
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  });

  // Lumo gibt keine XP (Marco 30.10.2026): auch ein altes Lumo aus dem Cache, das noch xp meldet,
  // bekommt im Trainer nichts gutgeschrieben. Medaillen und Funken kommen an.
  test('Lumo im iframe: Ergebnis kommt an, Medaillen ja, XP nein (auch wenn ein altes Lumo XP meldet)', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 600 });
    await zuSpiel(page, 'jnr');

    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    await expect(page.locator('#game-frame')).toHaveAttribute('src', /jumpnrun\/index\.html/);

    await spielGeladen(page);
    await page.frameLocator('#game-frame').locator('body').evaluate(() => {
      window.parent.postMessage(
        { type: 'jnr:result', level: '1-2', medaillen: 2, funken: 10, xp: 60 },
        location.origin
      );
    });

    await expect.poll(() => page.evaluate(() => state.jnr.levels['1-2'] && state.jnr.levels['1-2'].medals)).toBe(2);
    expect(await page.evaluate(() => [state.xp, state.jnr.funkenTotal])).toEqual([0, 10]);

    await page.locator('#game-overlay-close').click();
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  });

  test('Lumo-Fortschritt übersteht ein Neuladen des Trainers', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 600 });
    await zuSpiel(page, 'jnr');
    await spielGeladen(page);
    await page.frameLocator('#game-frame').locator('body').evaluate(() => {
      window.parent.postMessage(
        { type: 'jnr:result', level: '1-2', medaillen: 2, funken: 10, xp: 60 },
        location.origin
      );
    });
    await expect.poll(() => page.evaluate(() => state.jnr.levels['1-2'] && state.jnr.levels['1-2'].medals)).toBe(2);
    await page.locator('#game-overlay-close').click();

    await page.reload();
    await page.waitForLoadState('networkidle');

    const [xp, medals] = await page.evaluate(() => [state.xp, state.jnr.levels['1-2'].medals]);
    expect(xp).toBe(0);
    expect(medals).toBe(2);
  });

  test('Alter Trainer-Spielstand mit der gestrichenen Stufe 1-1: Lumo zeigt nur die Zahlenwiese, offen', async ({ page }) => {
    const base = migrateState(defaultState());
    const jnr = Object.assign({}, base.jnr, { levels: { '1-1': { medals: 3, bestTimeMs: 1000, bestFunken: 5 } },
      xpAwarded: { '1-1': true }, lastLevel: '1-1', tutorialGesehen: true });
    await seedState(page, { gameSecondsLeft: 600, xp: 50, jnr });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await expect(frame.locator('#levellist button')).toHaveCount(3);
    await expect(frame.locator('button[data-level="1-2"]')).toBeEnabled();
    await expect(frame.locator('button[data-level="1-2"]')).toContainText('Zahlenwiese');
    await spielGeladen(page);
    await frame.locator('body').evaluate(() => {
      window.parent.postMessage({ type: 'jnr:result', level: '1-2', medaillen: 1, funken: 3, xp: 50 }, location.origin);
    });
    await expect.poll(() => page.evaluate(() => state.jnr.lastLevel)).toBe('1-2');
    expect(await page.evaluate(() => state.xp)).toBe(50); // alte XP bleiben, neue gibt es nicht
    expect(await page.evaluate(() => state.jnr.levels['1-1'].medals)).toBe(3);
  });

  // Stern-Zeit 0:00 (Vertrag jumpnrun/core/host.js): Trainer sendet jnr:timeup, Lumo zeigt
  // "Deine Stern-Zeit ist vorbei" mit "Zurück zum Trainer" (jnr:beenden), erst dann closeGame().
  // Die Uhr der Seite ist installiert (läuft in Echtzeit weiter): Tests können den 5-s-Fallback
  // per page.clock.runFor() überspringen statt ihn abzuwarten.
  async function lumoBisZeitablauf(page, over) {
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, Object.assign({ gameSecondsLeft: 2, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) }, over));
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    const frame = page.frameLocator('#game-frame');
    // Die Stern-Zeit läuft auch in Lumos Menü (gleiche Regel wie Space Invader): kein Level nötig
    await expect(frame.locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei', { timeout: 6000 });
    expect(await page.evaluate(() => state.gameSecondsLeft)).toBe(0);
    return frame;
  }

  test('Timer-Ablauf: Lumo zeigt „Deine Stern-Zeit ist vorbei“, das Overlay bleibt bis „Zurück zum Trainer“ offen', async ({ page }) => {
    const frame = await lumoBisZeitablauf(page);
    await expect(frame.locator('#msg-buttons button')).toHaveText(['Zurück zum Trainer']);
    // Lumo hat jnr:zeitende gemeldet: der Trainer hat seinen Fallback gelöscht
    await nachrichtenRuhe(page);
    expect(await page.evaluate(() => lumoBeendenFallback)).toBeNull();
    await page.clock.runFor(LUMO_BEENDEN_FALLBACK_MS + 2000); // deutlich länger als der Fallback
    await expect(page.locator('#game-overlay')).toHaveClass(/active/); // kein Rauswurf ohne Erklärung (B1)
    // der Dialog liegt jetzt über dem Menü, das hat einen eigenen Knopf „Zurück zum Trainer“
    await frame.locator('#msg-buttons').getByRole('button', { name: 'Zurück zum Trainer' }).click();
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/, { timeout: 2000 });
    await expect(page.locator('#game-frame')).toHaveAttribute('src', 'about:blank');
  });

  // Altes Lumo simulieren: eine Seite, die weder jnr:aktiv noch jnr:zeitende noch jnr:beenden sendet.
  // window.JNR.host muss da sein, sonst wertet der Trainer die Seite als Ladefehler (spielGeladen).
  const ALTES_LUMO = '<!DOCTYPE html><html><body><script>window.JNR={host:{}};</script>altes Lumo ohne Dialog-Knopf</body></html>';

  test('Timer-Ablauf ohne Antwort von Lumo (altes Lumo im Cache): der Trainer schließt nach dem Fallback von 5 s', async ({ page }) => {
    await page.route('**/jumpnrun/index.html*', route => route.fulfill({ contentType: 'text/html', body: ALTES_LUMO }));
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 2, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await uhrAnhalten(page); // vor dem Öffnen: der Ablauf kann nur noch in uhrBis kommen
    await zuSpiel(page, 'jnr');
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    // Timer läuft ohne jnr:aktiv durch; in 200-ms-Schritten, also ist der Fallback höchstens 200 ms alt
    expect(await uhrBis(page, () => state.gameSecondsLeft === 0 && lumoBeendenFallback !== null)).toBeGreaterThan(0);
    await page.clock.runFor(LUMO_BEENDEN_FALLBACK_MS - 300);
    await expect(page.locator('#game-overlay')).toHaveClass(/active/); // Fallback noch nicht abgelaufen
    await page.clock.runFor(400);
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
    await expect(page.locator('#game-frame')).toHaveAttribute('src', 'about:blank');
  });

  test('Altes Lumo ohne Zeitende-Meldung: ✕ nach Zeitablauf, der Fallback verfällt und ein sofort neu geöffnetes Lumo bleibt offen', async ({ page }) => {
    // Zuerst ein altes Lumo ohne Bestätigung: nur dann läuft der Fallback noch, wenn das Kind ✕ tippt.
    // Ein aktuelles Lumo meldet sofort jnr:zeitende, und der Trainer löscht den Fallback schon dabei.
    let altesLumo = true;
    await page.route('**/jumpnrun/index.html*', route => (altesLumo
      ? route.fulfill({ contentType: 'text/html', body: ALTES_LUMO }) : route.continue()));
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 2, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    await expect.poll(() => page.evaluate(() => [state.gameSecondsLeft, lumoBeendenFallback !== null]), { timeout: 6000 })
      .toEqual([0, true]); // Zeit um, der Fallback läuft
    altesLumo = false; // ab jetzt kommt das echte Lumo
    await page.locator('#game-overlay-close').click();
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
    await page.evaluate(() => { state.stars = 1; renderHubKacheln(); renderSpieleSeite(); }); // neuer Stern, z.B. aus dem Training
    await zuSpiel(page, 'jnr'); // Stern: 10 Minuten
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    await expect(page.frameLocator('#game-frame').locator('#menu')).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!starTimerInterval)).toBe(true); // Lumo hat das Menü gemeldet
    await page.clock.runFor(LUMO_BEENDEN_FALLBACK_MS + 1000);
    await expect(page.locator('#game-overlay')).toHaveClass(/active/); // der alte Fallback schließt nichts mehr
    const sek = await page.evaluate(() => state.gameSecondsLeft);
    expect(sek).toBeLessThan(600); // im Menü läuft die Zeit
    expect(sek).toBeGreaterThan(590);
  });

  // Gleiche Regel wie Space Invader (Marco 30.10.2026): bei 0:00 mit Sternen „Stern einsetzen &
  // weiterspielen“. Lumo pausiert, der Trainer zieht den Stern ab, danach läuft das Spiel weiter.
  test('Timer-Ablauf mit Stern im Level: Stern-Dialog, Lumo pausiert, nach dem Einsetzen geht das Level weiter', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, stars: 2, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await frame.locator('#rw-los').click();
    await expect(frame.locator('#hud')).toBeVisible();
    await zeitFastUm(page);
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 6000 });
    await expect(page.locator('#star-expired-modal')).toBeVisible(); // liegt über dem Lumo-Overlay
    await expect(page.locator('#star-count-in-modal')).toHaveText('2 Sterne');
    await expect(frame.locator('#msg-title')).toHaveText('Pause'); // Lumo hält an
    await expect(frame.locator('#msg-title')).not.toHaveText('Deine Stern-Zeit ist vorbei');
    expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft])).toEqual([2, 0]);
    await expect(page.locator('#star-expired-modal .modal-title')).toHaveText('Deine Spielzeit ist um!');
    // Review B1: unter dem Dialog kann das Kind nicht weiterspielen. Der Fokus ist nicht mehr im
    // iframe, Tasten erreichen Lumo nicht, und selbst ein „Weiter“ in Lumo wird sofort wieder pausiert.
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).not.toBe('game-frame');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await nachrichtenRuhe(page); // was die Tasten ausgelöst hätten, ist verarbeitet
    await expect(frame.locator('#msg-title')).toHaveText('Pause');
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/);
    await frame.locator('#msg-buttons button', { hasText: 'Weiter' }).evaluate(b => b.click()); // erzwungen
    await expect(frame.locator('#msg-title')).toHaveText('Pause'); // der Trainer pausiert gleich wieder
    await expect(frame.locator('#msg')).toBeVisible();
    await nachrichtenRuhe(page); // jnr:aktiv und jnr:pause sind hin und her, danach kommt nichts mehr
    await expect(frame.locator('#msg')).toBeVisible();
    expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft, starTimerInterval])).toEqual([2, 0, null]);

    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    await expect(page.locator('#star-expired-modal')).not.toHaveClass(/active/);
    expect(await page.evaluate(() => state.stars)).toBe(1);
    await expect(frame.locator('#msg')).toBeHidden(); // Lumo spielt weiter (jnr:weiter)
    await expect(frame.locator('#hud')).toBeVisible();
    await expect.poll(() => page.evaluate(() => state.gameSecondsLeft), { timeout: 5000 }).toBeLessThan(600);
    expect(await page.evaluate(() => state.gameSecondsLeft)).toBeGreaterThan(590);
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
  });

  // Review B1 im Menü: Zeit läuft im Menü ab, das Kind startet unter dem Dialog ein Level. Lumo darf
  // dann nicht mit 0 Sekunden spielen, es landet in der Pause und hängt nicht.
  test('Timer-Ablauf im Lumo-Menü: ein unter dem Dialog gestartetes Level wird sofort pausiert', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, stars: 1, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await expect(frame.locator('#menu')).toBeVisible();
    await frame.locator('#menu').click({ position: { x: 5, y: 5 } }); // Fokus ins iframe
    await zeitFastUm(page);
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 6000 });
    expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).not.toBe('game-frame');
    await page.keyboard.press('Enter');
    await nachrichtenRuhe(page);
    await expect(frame.locator('#menu')).toBeVisible(); // Tasten erreichen Lumo nicht
    // erzwungener Start unter dem Dialog (z. B. Tastatur, die doch noch im iframe hing)
    await frame.locator('button[data-level="1-2"]').evaluate(b => b.click());
    await frame.locator('#rw-los').evaluate(b => b.click());
    await expect(frame.locator('#msg-title')).toHaveText('Pause');
    await nachrichtenRuhe(page);
    await expect(frame.locator('#msg')).toBeVisible();
    expect(await page.evaluate(() => [state.gameSecondsLeft, starTimerInterval])).toEqual([0, null]);
    // nach dem Einsetzen geht das Level weiter, nichts hängt
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    await expect(frame.locator('#msg')).toBeHidden();
    await expect(frame.locator('#hud')).toBeVisible();
    // Über 0: der Stern ist eingelöst (vorher stand die Zeit auf 0); unter 600: die Zeit läuft.
    await expect.poll(() => page.evaluate(() => state.gameSecondsLeft > 0 && state.gameSecondsLeft < 600), { timeout: 5000 }).toBe(true);
  });

  test('„Stern einsetzen“ im Lumo-Menü: Lumo bleibt im Menü, genau ein Timer läuft', async ({ page }) => {
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 2, stars: 1, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    // aktive 200-ms-Intervalle mitzählen (setzt auf die Uhr der Seite auf, die page.clock schon ersetzt hat)
    await page.evaluate(() => {
      const setI = window.setInterval, clearI = window.clearInterval;
      window.__sternTakte = new Set();
      window.setInterval = (fn, ms, ...r) => { const id = setI(fn, ms, ...r); if (ms === 200) window.__sternTakte.add(id); return id; };
      window.clearInterval = (id) => { window.__sternTakte.delete(id); return clearI(id); };
    });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 6000 });
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    await expect(frame.locator('#menu')).toBeVisible();
    expect(await page.evaluate(() => state.stars)).toBe(0);
    await expect.poll(() => page.evaluate(() => state.gameSecondsLeft), { timeout: 3000 }).toBeLessThan(600);
    // genau ein Stern-Intervall aktiv (200-ms-Takt; andere Zeitgeber der App haben andere Takte)
    expect(await page.evaluate(() => window.__sternTakte.size)).toBe(1);
    // angehaltene Uhr: in 4 s läuft genau so viel ab, wie die gesammelte Zeit plus 4000 ms ergibt
    await uhrAnhalten(page);
    const [a, sammel] = await page.evaluate(() => [state.gameSecondsLeft, starTimerSammelMs]);
    await page.clock.runFor(4000);
    expect(a - await page.evaluate(() => state.gameSecondsLeft)).toBe(Math.floor((sammel + 4000) / 1000));
    expect(await page.evaluate(() => window.__sternTakte.size)).toBe(1);
  });

  test('Timer-Ablauf mit Stern im Menü: „Aufhören“ schließt Lumo, der Stern bleibt', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 2, stars: 1, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 6000 });
    await expect(page.locator('#star-count-in-modal')).toHaveText('1 Stern');
    await page.getByRole('button', { name: /Aufhören/ }).click();
    await expect(page.locator('#star-expired-modal')).not.toHaveClass(/active/);
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
    expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft, currentGame])).toEqual([1, 0, null]);
  });

  test('Lumo-Zeitanzeige wird ab 2 Minuten rot', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 122, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const timer = page.locator('#game-overlay-timer');
    await expect(timer).toHaveText(/⏱ 2:0[12]/);
    await expect(timer).not.toHaveClass(/warning/);
    // „2:00“ steht nur eine Sekunde da, ein langsamer Rechner sieht vielleicht erst 1:58
    await expect(timer).toHaveText(/⏱ (2:00|1:5\d)/, { timeout: 10000 });
    await expect(timer).toHaveClass(/warning/);
    // Die Grenze selbst, ohne Uhr: 2:01 noch nicht, 2:00 schon
    expect(await page.evaluate(() => [121, 120].map(s => {
      state.gameSecondsLeft = s; updateLumoTimerDisplay();
      const t = document.getElementById('game-overlay-timer');
      return [t.textContent, t.classList.contains('warning')];
    }))).toEqual([['⏱ 2:01', false], ['⏱ 2:00', true]]);
    const farbe = await timer.evaluate(el => getComputedStyle(el).color);
    expect(farbe).toBe('rgb(239, 68, 68)');
  });

  test('✕ im laufenden Level pausiert Lumo zuerst (Pause-Dialog), das zweite ✕ schließt; im Menü schließt ✕ sofort', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await frame.locator('#rw-los').click();
    await expect(frame.locator('#hud')).toBeVisible();
    await expect.poll(() => page.evaluate(() => lumoAktiv.aktiv)).toBe(true);
    await page.locator('#game-overlay-close').click();
    await expect(page.locator('#game-overlay')).toHaveClass(/active/); // kein Rauswurf mitten im Sprung (B6)
    await expect(frame.locator('#msg-title')).toHaveText('Pause');
    await expect(frame.locator('#msg-buttons button')).toHaveText(['Weiter', 'Nochmal', '? So spielst du', 'Zum Menü']);
    await expect.poll(() => page.evaluate(() => lumoAktiv.aktiv)).toBe(false);
    await page.locator('#game-overlay-close').click(); // Notausgang aus der Pause
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
    await expect(page.locator('#game-frame')).toHaveAttribute('src', 'about:blank');

    await zuSpiel(page, 'jnr');
    await expect(frame.locator('#menu')).toBeVisible();
    await page.locator('#game-overlay-close').click();
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  });

  test('„Zurück zum Trainer“ im Lumo-Menü schließt das Overlay', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await expect(frame.locator('#btn-trainer')).toBeVisible();
    await frame.locator('#btn-trainer').click();
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
    await expect(page.locator('#game-frame')).toHaveAttribute('src', 'about:blank');
    expect(await page.evaluate(() => currentGame)).toBeNull();
  });

  // K1: Im Trainer bleiben Lumo bei 844×390 nur rund 340 px unter der Schließen-Leiste. Mit Maus
  // (pointer: fine, Desktop-Projekte) darf der Tastatur-Hinweis „Zurück zum Trainer“ nicht unter
  // den Rand des iframes schieben. Im Projekt iphone (pointer: coarse) gilt dasselbe Layout für
  // den Finger, auf der sichtbaren Fläche in Safari quer (devices['iPhone 15 landscape'], 734×343):
  // beide Knöpfe ohne Scrollen im Bild, kein Tastatur-Hinweis.
  test('Lumo-Menü quer im Trainer mit Maus und Touch: Tastatur-Hinweis weg, „Zurück zum Trainer“ und „Tutorial“ ohne Scrollen im Bild', async ({ page, isMobile }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    const vp = isMobile ? { width: 734, height: 343 } : { width: 844, height: 390 };
    await page.setViewportSize(vp);
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await expect(frame.locator('#btn-trainer')).toBeVisible();
    // Voraussetzung: Maus auf dem Desktop, Finger auf dem iPhone
    expect(await page.evaluate(() => matchMedia('(pointer: fine)').matches)).toBe(!isMobile);
    const fb = await page.locator('#game-frame').boundingBox();
    expect(fb.height).toBeLessThanOrEqual(vp.height - 45); // Fläche unter der Schließen-Leiste
    const trainer = await frame.locator('#btn-trainer').boundingBox();
    expect(trainer.y + trainer.height).toBeLessThanOrEqual(fb.y + fb.height); // Knopf nicht unter dem Rand
    const tutorial = await frame.locator('#btn-tutorial').boundingBox();
    expect(tutorial.y + tutorial.height).toBeLessThanOrEqual(fb.y + fb.height);
    expect(tutorial.y).toBeGreaterThanOrEqual(fb.y);
    // Beide Knöpfe liegen innerhalb der ungescrollten Karte (die Spalten ragen auf diesem Stand noch
    // rund 17 px in den unteren Innenabstand der Karte, das war mit Touch genauso und ist kein K1-Thema)
    const card = await frame.locator('#menu .card').boundingBox();
    expect(trainer.y + trainer.height).toBeLessThanOrEqual(card.y + card.height);
    expect(tutorial.y + tutorial.height).toBeLessThanOrEqual(card.y + card.height);
    expect(await frame.locator('#menu .card').evaluate(c => c.scrollTop)).toBe(0);
    for (const b of [trainer, tutorial]) { // auch seitlich ganz im Rahmen, und groß genug für den Finger
      expect(b.x).toBeGreaterThanOrEqual(fb.x);
      expect(b.x + b.width).toBeLessThanOrEqual(fb.x + fb.width);
      expect(b.height, 'Tippfläche mindestens 44 px hoch').toBeGreaterThanOrEqual(44);
    }
    await expect(frame.locator('#tasten-hinweis')).toBeHidden();
  });

  // Gleiche Regel wie Space Invader (Marco 30.10.2026): die Zeit läuft, solange Lumo offen ist, auch
  // in Menü und Reihenwahl; sie steht in der Pause und in der Hilfe daraus.
  test('Stern-Zeit läuft in Lumos Menü, Reihenwahl und Spiel, steht im Pause-Dialog', async ({ page }) => {
    const base = migrateState(defaultState());
    const jnr = Object.assign({}, base.jnr, { levels: { '1-1': { medals: 2, bestTimeMs: 1000, bestFunken: 5 } }, tutorialGesehen: true });
    await page.clock.install(); // läuft in Echtzeit; stehtFuer spult per runFor vor
    await seedState(page, { gameSecondsLeft: 600, jnr });
    await page.setViewportSize({ width: 844, height: 390 });
    const sekunden = () => page.evaluate(() => state.gameSecondsLeft);
    const stehtFuer = async (ms) => {
      await nachrichtenRuhe(page); // Lumos Meldung ist verarbeitet, die angefangene Sekunde verbucht
      const vorher = await sekunden();
      await page.clock.runFor(ms);
      expect(await sekunden()).toBe(vorher);
      return vorher;
    };
    const laeuft = async () => {
      const vorher = await sekunden();
      await expect.poll(sekunden, { timeout: 5000 }).toBeLessThan(vorher);
    };
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await expect(frame.locator('#menu')).toBeVisible();
    // Der Trainer reicht keine Debug-Parameter durch: im iframe gibt es kein window.__jnr
    expect(await page.evaluate(() => typeof document.getElementById('game-frame').contentWindow.__jnr)).toBe('undefined');
    await expect.poll(() => page.evaluate(() => lumoAktiv)).toEqual({ meldet: true, aktiv: false, zeit: true });
    await laeuft(); // Menü: läuft

    await frame.locator('button[data-level="1-2"]').click();
    await expect(frame.locator('#reihenwahl')).toBeVisible();
    await laeuft(); // Reihenwahl: läuft
    // App-Wechsel zurück (visibilitychange, sichtbar) startet keinen zweiten Timer
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const a = await sekunden();
    await page.clock.runFor(2200);
    expect(a - await sekunden()).toBeLessThanOrEqual(3);

    await frame.locator('#rw-los').click();
    await laeuft(); // im Spiel läuft sie

    await frame.locator('#btn-pause').click();
    await expect(frame.locator('#msg-title')).toHaveText('Pause');
    await expect.poll(() => page.evaluate(() => lumoAktiv.zeit)).toBe(false);
    await stehtFuer(2300); // Pause-Dialog: steht
    await frame.getByRole('button', { name: '? So spielst du' }).click();
    await stehtFuer(1500); // Hilfe aus der Pause: steht

    await frame.getByRole('button', { name: 'Verstanden' }).click();
    await frame.getByRole('button', { name: 'Weiter' }).click();
    await laeuft(); // nach "Weiter" läuft sie wieder
  });

  // Review B3: viele kurze Pausen dürfen die angefangenen Sekunden nicht verschlucken.
  // Angehaltene Uhr: gespielt wird genau 8 × 800 ms. Mit der angefangenen Sekunde vom Start
  // (starTimerSammelMs) ist der Verbrauch exakt bekannt.
  const timerLaeuft = (page) => page.evaluate(() => !!starTimerInterval);
  test('Lumo: kurze Pausen im Wechsel verbrauchen trotzdem die gespielte Zeit', async ({ page }) => {
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await frame.locator('#rw-los').click();
    await expect(frame.locator('#hud')).toBeVisible();
    await frame.locator('#btn-pause').click();
    await expect(frame.locator('#msg-title')).toHaveText('Pause');
    await expect.poll(() => timerLaeuft(page)).toBe(false); // Trainer hat die Pause verbucht
    await uhrAnhalten(page);
    const [vorher, sammel] = await page.evaluate(() => [state.gameSecondsLeft, starTimerSammelMs]);
    for (let i = 0; i < 8; i++) {
      await frame.getByRole('button', { name: 'Weiter' }).click();
      await expect(frame.locator('#msg')).toBeHidden();
      await expect.poll(() => timerLaeuft(page)).toBe(true);
      await page.clock.runFor(800);
      await frame.locator('#btn-pause').click();
      await expect(frame.locator('#msg-title')).toHaveText('Pause');
      await expect.poll(() => timerLaeuft(page)).toBe(false);
    }
    const verbraucht = vorher - await page.evaluate(() => state.gameSecondsLeft);
    expect(verbraucht).toBe(Math.floor((sammel + 8 * 800) / 1000)); // 6,4 s gespielt
  });

  test('Space Invader: kurze Pausen im Wechsel verbrauchen trotzdem die gespielte Zeit', async ({ page }) => {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600 });
    await zuSpiel(page, 'invader');
    await expect(page.locator('#space-invader')).toHaveClass(/active/);
    await page.evaluate(() => { lives = 99; }); // kein Game Over durch Feindfeuer
    await page.locator('#bPause').click(); // Pause verbucht sofort
    await expect(page.locator('#pauseOv')).toHaveClass(/show/);
    await uhrAnhalten(page);
    const [vorher, sammel] = await page.evaluate(() => [state.gameSecondsLeft, starTimerSammelMs]);
    for (let i = 0; i < 8; i++) {
      await page.locator('#pauseResume').click();
      await expect.poll(() => page.evaluate(() => invState)).toBe('playing');
      await page.clock.runFor(800);
      await page.locator('#bPause').click();
      await expect(page.locator('#pauseOv')).toHaveClass(/show/);
      await page.clock.runFor(500);
    }
    const verbraucht = vorher - await page.evaluate(() => state.gameSecondsLeft);
    expect(verbraucht).toBe(Math.floor((sammel + 8 * 800) / 1000)); // 6,4 s gespielt, 4 s Pause zählen nicht
  });

  // Review Runde 2: Verbuchen beim Stoppen oder beim Wechsel in die Pause löst nie den Ablauf aus.
  // Der Ablauf kommt nur im laufenden Takt, also beim nächsten Start bzw. nach „Weiter“.
  const tr = (page) => page.evaluate(() => ({ sek: state.gameSecondsLeft, stars: state.stars, dialog: sternDialogFuer,
    timer: !!starTimerInterval, modal: document.getElementById('star-expired-modal').classList.contains('active') }));

  // Letzte Sekunde ohne Timing-Rennen: Der Stern-Timer tickt alle 200 ms und würde die Sekunde
  // schon zwischen zwei Playwright-Aufrufen verbuchen (Dialog fängt dann den Klick ab). Deshalb wartet
  // dies auf einen frischen Takt (der nächste ist 200 ms weg), setzt die Werte und löst die Aktion im
  // selben Task aus. starTimerLetzterMs liegt 100 ms zurück, damit das Verbuchen der Aktion die
  // Sekunde sicher vollmacht. Beim Wechsel/Stopp (Aktion) kommt der Ablauf also nur von ihr, nie vom Takt.
  // Die Aktion läuft als Quelltext im Browser (new Function): sie darf keine Variablen aus dem Test
  // (Closures) nutzen, nur Globals der Seite und feste Werte.
  const inDerLetztenSekunde = (page, sammelMs, aktion) => page.evaluate(async ({ sammelMs, src }) => {
    const vorher = starTimerLetzterMs;
    await new Promise((fertig) => {
      const t = setInterval(() => { if (starTimerLetzterMs !== vorher) { clearInterval(t); fertig(); } }, 2);
    });
    state.gameSecondsLeft = 1; starTimerSammelMs = sammelMs; starTimerLetzterMs = performance.now() - 100;
    new Function('return (' + src + ')()')();
  }, { sammelMs, src: String(aktion) });

  test('Space Invader in der letzten Sekunde verlassen: kein Stern-Dialog auf der Spiele-Seite', async ({ page }) => {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600, stars: 1 });
    await zuSpiel(page, 'invader');
    await expect.poll(() => timerLaeuft(page)).toBe(true);
    await inDerLetztenSekunde(page, 990, () => exitInvaderScreen());
    await page.clock.runFor(1500); // ein verspäteter Ablauf hätte jetzt einen Dialog geöffnet
    await expect(page.locator('#screen-spiele')).toHaveClass(/active/); // zurück auf die Spiele-Seite
    expect(await tr(page)).toEqual({ sek: 0, stars: 1, dialog: null, timer: false, modal: false });
    // beim nächsten Start kostet es wie immer einen Stern
    await zuSpiel(page, 'invader');
    await expect(page.locator('#space-invader')).toHaveClass(/active/);
    expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft <= 600 && state.gameSecondsLeft > 590])).toEqual([0, true]);
  });

  test('Space Invader: Pause in der letzten Sekunde, der Stern-Dialog kommt erst nach „Weiter“', async ({ page }) => {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600, stars: 1 });
    await zuSpiel(page, 'invader');
    await expect.poll(() => timerLaeuft(page)).toBe(true);
    await inDerLetztenSekunde(page, 990, () => showPause());
    await page.clock.runFor(2000); // zehn Takte in der Pause: kein Ablauf
    expect(await tr(page)).toMatchObject({ sek: 0, stars: 1, dialog: null, modal: false });
    expect(await page.evaluate(() => invState)).toBe('paused');
    await expect(page.locator('#pauseOv')).toHaveClass(/show/);
    await page.locator('#pauseResume').click();
    await page.clock.runFor(500); // nächster Takt des Stern-Timers (200 ms)
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 2000 }); // nicht gratis
    expect(await page.evaluate(() => invState)).toBe('paused');
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    expect(await page.evaluate(() => [invState, state.stars])).toEqual(['playing', 0]);
    await expect(page.locator('#pauseOv')).not.toHaveClass(/show/); // das Spiel läuft nicht hinter der Pause
    await sternTakte(page, 7);
    expect(await page.evaluate(() => state.gameSecondsLeft)).toBeLessThan(600);
  });

  test('Lumo in der letzten Sekunde schließen: kein Dialog, kein Timer, Stern bleibt', async ({ page }) => {
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, stars: 1, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    await expect(page.frameLocator('#game-frame').locator('#menu')).toBeVisible();
    await expect.poll(() => timerLaeuft(page)).toBe(true);
    await inDerLetztenSekunde(page, 990, () => closeGame());
    await page.clock.runFor(1500);
    expect(await tr(page)).toEqual({ sek: 0, stars: 1, dialog: null, timer: false, modal: false });
    expect(await page.evaluate(() => currentGame)).toBeNull();
  });

  test('Lumo: Pause in der letzten Sekunde, nach „Weiter“ kommt der Stern-Dialog statt Gratiszeit', async ({ page }) => {
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, stars: 1, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await frame.locator('#rw-los').click();
    await expect(frame.locator('#hud')).toBeVisible();
    await expect.poll(() => page.evaluate(() => lumoAktiv.aktiv)).toBe(true);
    // Lumo meldet die Pause per Nachricht. Kommt vorher noch ein Takt, ist die Zeit zu Recht um. Deshalb steht die Uhr,
    // bis die Nachricht angekommen ist.
    await uhrAnhalten(page);
    await page.evaluate(() => {
      state.gameSecondsLeft = 1; starTimerSammelMs = 990; starTimerLetzterMs = performance.now() - 100;
      document.getElementById('game-frame').contentDocument.getElementById('btn-pause').click();
    });
    await expect(frame.locator('#msg-title')).toHaveText('Pause');
    await nachrichtenRuhe(page); // Lumos jnr:aktiv (Pause) ist beim Trainer angekommen
    await page.clock.runFor(2000); // auch ein verspäteter Ablauf käme nicht
    expect(await tr(page)).toMatchObject({ sek: 0, stars: 1, dialog: null, timer: false, modal: false });
    await page.clock.resume();
    await frame.getByRole('button', { name: 'Weiter' }).click();
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 2000 });
    await expect(frame.locator('#msg-title')).toHaveText('Pause'); // Lumo hält wieder an
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    await expect(frame.locator('#msg')).toBeHidden();
    expect(await page.evaluate(() => state.stars)).toBe(0);
    await expect.poll(() => page.evaluate(() => state.gameSecondsLeft), { timeout: 3000 }).toBeLessThan(600);
  });

  // Marco 31.10.2026: bei beiden Spielen steht die Zeit in Gewonnen, Game Over, Namenseingabe und
  // Bestenliste. Sie darf dort nicht ablaufen, und kein Stern-Dialog geht darüber auf.
  // Diese Tests installieren page.clock vor dem Laden; stehtFuer und keinAblaufHier spulen damit vor.
  const sekundenVon = (page) => page.evaluate(() => state.gameSecondsLeft);
  const stehtFuer = async (page, ms) => {
    await nachrichtenRuhe(page); // Lumos Meldung ist verarbeitet, die angefangene Sekunde verbucht
    const vorher = await sekundenVon(page);
    await page.clock.runFor(ms);
    expect(await sekundenVon(page)).toBe(vorher);
  };
  const laeuft = async (page) => {
    const vorher = await sekundenVon(page);
    await expect.poll(() => sekundenVon(page), { timeout: 5000 }).toBeLessThan(vorher);
  };
  // Eine Sekunde vor dem Ablauf: würde die Zeit zählen, wäre sie nach 1,5 s um und der Dialog offen.
  const keinAblaufHier = async (page) => {
    await page.evaluate(() => { state.gameSecondsLeft = 1; starTimerSammelMs = 990; });
    await page.clock.runFor(1500);
    expect(await tr(page)).toMatchObject({ sek: 1, dialog: null, modal: false });
    await page.evaluate(() => { state.gameSecondsLeft = 600; starTimerSammelMs = 0; });
  };

  test('Space Invader: Zeit steht in Game Over, Namenseingabe, Bestenliste und Einstellungen daraus, nach „Nochmal“ läuft sie', async ({ page }) => {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600, stars: 1 });
    await zuSpiel(page, 'invader');
    await laeuft(page);
    await page.evaluate(() => { lives = 1; puShield = 0; onHit(); }); // letztes Leben weg
    expect(await page.evaluate(() => invState)).toBe('dying');
    await stehtFuer(page, 1000); // Game-Over-Einblendung
    await expect(page.locator('#goOv')).toHaveClass(/show/, { timeout: 4000 });
    expect(await page.evaluate(() => invState)).toBe('entering');
    await stehtFuer(page, 1500); // Namenseingabe
    await keinAblaufHier(page);
    await page.locator('#goSkip').click();
    await expect(page.locator('#hsOv')).toHaveClass(/show/);
    await stehtFuer(page, 1500); // Bestenliste
    await keinAblaufHier(page);
    await page.locator('#hsSettings').click();
    await expect(page.locator('#settOv')).toHaveClass(/show/);
    await stehtFuer(page, 1500); // Einstellungen aus der Bestenliste
    await page.locator('#settBack').click();
    await expect(page.locator('#hsOv')).toHaveClass(/show/);
    await page.locator('#playAgain').click();
    expect(await page.evaluate(() => invState)).toBe('playing');
    await laeuft(page); // nach dem Neustart läuft sie wieder
  });

  test('Space Invader: letzte Sekunde beim Game Over, kein Dialog darüber, erst „Nochmal“ bringt ihn', async ({ page }) => {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600, stars: 1 });
    await zuSpiel(page, 'invader');
    await expect.poll(() => timerLaeuft(page)).toBe(true);
    await inDerLetztenSekunde(page, 999, () => { lives = 1; puShield = 0; onHit(); });
    // Die Einblendung dauert 2 s Spielzeit. Das Spiel zählt je Bild höchstens 50 ms; zeichnet der
    // Rechner langsam (WebKit ohne Grafikkarte), dauert sie in echter Zeit länger. Deshalb Uhr der Seite,
    // mit einem Bild je 50 ms: runFor zeichnet dreimal so viele und brauchte dort eine halbe Minute.
    for (let i = 0; i < 50; i++) await page.clock.fastForward(50);
    await expect(page.locator('#goOv')).toHaveClass(/show/);
    expect(await tr(page)).toMatchObject({ sek: 0, stars: 1, dialog: null, modal: false });
    await page.locator('#goSkip').click();
    await sternTakte(page, 10);
    expect(await tr(page)).toMatchObject({ dialog: null, modal: false });
    await page.locator('#playAgain').click();
    await sternTakte(page, 3); // nächster Takt des Stern-Timers (200 ms)
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 2000 }); // nichts gratis
    expect(await page.evaluate(() => invState)).toBe('paused');
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    expect(await page.evaluate(() => [invState, state.stars])).toEqual(['playing', 0]);
    await sternTakte(page, 7);
    expect(await sekundenVon(page)).toBeLessThan(600);
  });

  // Lumo hat das schon: hier mit echtem Lumo im Trainer belegt. GAME_SRC mit Debug-Parameter, damit
  // das Level im iframe per window.__jnr endet.
  async function lumoLevelMitDebug(page) {
    await page.clock.install();
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, stars: 1, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => { GAME_SRC.jnr += '?jnrDebug=1&jnrSeed=1'; });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await frame.locator('#rw-los').click();
    await expect(frame.locator('#hud')).toBeVisible();
    await laeuft(page);
    return frame;
  }

  test('Lumo: Zeit steht im Gewonnen-Dialog, „Nochmal“ lässt sie wieder laufen', async ({ page }) => {
    const frame = await lumoLevelMitDebug(page);
    await page.evaluate(() => { const w = document.getElementById('game-frame').contentWindow; w.__jnr.teleport(w.__jnr.goal().tx, w.__jnr.goal().ty - 1); });
    await expect(frame.locator('#msg-title')).toHaveText('Geschafft!', { timeout: 5000 });
    await stehtFuer(page, 1500);
    await keinAblaufHier(page);
    await frame.locator('#msg').getByRole('button', { name: 'Nochmal' }).click();
    await expect(frame.locator('#msg')).toBeHidden();
    await laeuft(page);
  });

  test('Lumo: Zeit steht bei „Alle Leben verbraucht“, „Zum Menü“ lässt sie wieder laufen', async ({ page }) => {
    const frame = await lumoLevelMitDebug(page);
    await page.evaluate(() => { const j = document.getElementById('game-frame').contentWindow.__jnr; j.debugSet({ leben: 1 }); j.debugFall(); });
    await expect(frame.locator('#msg-title')).toHaveText('Alle Leben verbraucht', { timeout: 5000 });
    await stehtFuer(page, 1500);
    await keinAblaufHier(page);
    await frame.locator('#msg').getByRole('button', { name: 'Zum Menü' }).click();
    await expect(frame.locator('#menu')).toBeVisible();
    await laeuft(page);
  });

  test('Knobelwerkstatt im iframe: "Zum Trainer"-Link ist nicht sichtbar/klickbar (würde den Trainer im iframe verschachteln)', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 0 });
    await page.locator('#kachel-knobeln').click();
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);

    const backlink = page.frameLocator('#game-frame').locator('#backlink');
    await expect(backlink).toBeHidden();
  });

  test('Querformat: Schließen-Button des Hosts überlappt Lumos eigenes HUD nicht', async ({ page }) => {
    const base = migrateState(defaultState());
    await seedState(page, { gameSecondsLeft: 600, jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }) });
    await page.setViewportSize({ width: 844, height: 390 }); // iPhone 13 Querformat
    await zuSpiel(page, 'jnr');
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);

    const frame = page.frameLocator('#game-frame');
    await frame.locator('#levellist button[data-level="1-2"]').click();
    await frame.locator('#rw-los').click();
    const missionText = frame.locator('#ziel');
    await expect(missionText).toBeVisible();

    const closeBox = await page.locator('#game-overlay-close').boundingBox();
    const missionBox = await missionText.boundingBox();
    const overlap = !(
      closeBox.x + closeBox.width <= missionBox.x ||
      missionBox.x + missionBox.width <= closeBox.x ||
      closeBox.y + closeBox.height <= missionBox.y ||
      missionBox.y + missionBox.height <= closeBox.y
    );
    expect(overlap).toBe(false);
  });

  test('Lumo bekommt den Lernstand aus den Leitner-Serien und empfiehlt die schwächste geübte Reihe', async ({ page }) => {
    const qs = (cc, correct, wrong) => ({ correct, wrong, consecutiveCorrect: cc });
    const questionStats = { 3: {}, 8: { 1: qs(1, 1, 2), 2: qs(0, 0, 1), 3: qs(0, 1, 1) } };
    for (let f = 1; f <= 10; f++) questionStats[3][f] = qs(5, 5, 0);
    const base = migrateState(defaultState());
    const jnr = Object.assign({}, base.jnr, { levels: { '1-1': { medals: 2, bestTimeMs: 1000, bestFunken: 5 } }, tutorialGesehen: true });
    await seedState(page, { gameSecondsLeft: 600, questionStats, jnr });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    const frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await expect(frame.locator('#reihenwahl')).toBeVisible();
    const emp = await frame.locator('#rw-grid .rw:has(.emp)').evaluateAll(bs => bs.map(b => b.getAttribute('data-reihe')));
    expect(emp).toEqual(['3', '8']); // Raster-Reihenfolge; vorgewählt ist die schwächste (8)
    await expect(frame.locator('#rw-grid .rw.sel')).toHaveAttribute('data-reihe', '8');
    await frame.locator('#rw-los').click();
    await expect(frame.locator('#ziel .z-reihe')).toHaveText('8er-Reihe');
  });

  test('Lumo-Tutorial: erster Start zeigt es, Überspringen merkt sich der Trainer, beim nächsten Öffnen kommt es nicht mehr', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 600 });
    await page.setViewportSize({ width: 844, height: 390 });
    await zuSpiel(page, 'jnr');
    let frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await expect(frame.locator('#tut-box')).toBeVisible();
    await frame.locator('#tut-skip').click();
    await expect(frame.locator('#tut-box')).toBeHidden();
    await expect.poll(() => page.evaluate(() => state.jnr.tutorialGesehen)).toBe(true);
    const gespeichert = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).jnr.tutorialGesehen);
    expect(gespeichert).toBe(true);
    expect(await page.evaluate(() => state.xp)).toBe(0); // das Tutorial bringt keine XP

    await page.locator('#game-overlay-close').click();
    await zuSpiel(page, 'jnr');
    frame = page.frameLocator('#game-frame');
    await frame.locator('button[data-level="1-2"]').click();
    await expect(frame.locator('#reihenwahl')).toBeVisible(); // direkt zur Reihenwahl, kein Tutorial mehr
    await expect(frame.locator('#tut-box')).toBeHidden();
  });

  test('Space Invader spielbar: Figur fährt und schießt, Stern-Zeit läuft, ✕ führt zur Spiele-Seite', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 600 });
    await zuSpiel(page, 'invader');
    await expect(page.locator('#space-invader')).toHaveClass(/active/);
    expect(await page.evaluate(() => [invState, enemies.length > 0])).toEqual(['playing', true]);
    // Pfeiltaste rechts halten: die Figur fährt nach rechts
    const x0 = await page.evaluate(() => player.x);
    await page.keyboard.down('ArrowRight');
    await expect.poll(() => page.evaluate(() => player.x)).toBeGreaterThan(x0);
    await page.keyboard.up('ArrowRight');
    // Leertaste: ein Schuss fliegt
    await page.keyboard.down('Space');
    await expect.poll(() => page.evaluate(() => pBullets.length)).toBeGreaterThan(0);
    await page.keyboard.up('Space');
    // Stern-Zeit läuft sichtbar herunter (Start 10:00)
    await expect(page.locator('#invader-timer')).not.toHaveText('⏱ 10:00', { timeout: 5000 });
    await expect(page.locator('#invader-timer')).toHaveText(/^⏱ 9:\d\d$/);
    await page.locator('#invader-exit-btn').click();
    await expect(page.locator('#screen-spiele')).toHaveClass(/active/);
    expect(await page.evaluate(() => invState)).toBe('menu');
  });

  // Gleiche Regel wie Lumo (Marco 30.10.2026): bei Space Invader hält jetzt auch die Pause die Zeit an.
  test('Space Invader: Zeit läuft im Spiel und im Menü, steht in der Pause und in den Einstellungen daraus', async ({ page }) => {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600 });
    const sekunden = () => page.evaluate(() => state.gameSecondsLeft);
    const laeuft = async () => {
      const vorher = await sekunden();
      await expect.poll(sekunden, { timeout: 5000 }).toBeLessThan(vorher);
    };
    // Invader verbucht beim Wechsel in Pause und Einstellungen sofort (starTimerZwischenstand)
    const stehtFuer = async (ms) => {
      const vorher = await sekunden();
      await page.clock.runFor(ms);
      expect(await sekunden()).toBe(vorher);
    };
    await zuSpiel(page, 'invader');
    await expect(page.locator('#space-invader')).toHaveClass(/active/);
    expect(await page.evaluate(() => invState)).toBe('playing');
    await laeuft();
    await page.locator('#bPause').click();
    await expect(page.locator('#pauseOv')).toHaveClass(/show/);
    await stehtFuer(2300); // Pause: steht
    await page.locator('#pauseSettings').click();
    await expect(page.locator('#settOv')).toHaveClass(/show/);
    await stehtFuer(1500); // Einstellungen aus der Pause: steht
    await page.locator('#settBack').click();
    await expect(page.locator('#pauseOv')).toHaveClass(/show/);
    await page.locator('#pauseResume').click();
    await laeuft(); // weiter: läuft
    await page.locator('#bPause').click();
    await page.locator('#pauseRestart').click(); // „Zum Menü“
    expect(await page.evaluate(() => invState)).toBe('menu');
    await laeuft(); // Menü: läuft
  });

  // Review B2: läuft die Zeit im Invader-Menü ab, startet Leertaste oder Enter unter dem Dialog kein Spiel.
  async function invaderAblaufImMenue(page) {
    await page.clock.install();
    await seedState(page, { gameSecondsLeft: 600, stars: 1 });
    await zuSpiel(page, 'invader');
    await page.locator('#bPause').click();
    await page.locator('#pauseRestart').click(); // „Zum Menü“
    expect(await page.evaluate(() => invState)).toBe('menu');
    await page.evaluate(() => { state.gameSecondsLeft = 2; });
    await sternTakte(page, 13); // 2 s Spielzeit und ein Takt
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#star-expired-modal .modal-title')).toHaveText('Deine Spielzeit ist um!');
    // Taste 300 ms Spielzeit halten (die Invader-Schleife liest Tasten je Bild), dann Enter
    await page.keyboard.down('Space'); await page.clock.runFor(300); await page.keyboard.up('Space');
    await page.keyboard.press('Enter');
    await page.clock.runFor(300);
    expect(await page.evaluate(() => [invState, state.stars])).toEqual(['menu', 1]);
  }

  test('Space Invader: Ablauf im Menü, Tasten starten unter dem Dialog nichts, „Aufhören“ geht zum Trainer', async ({ page }) => {
    await invaderAblaufImMenue(page);
    await page.getByRole('button', { name: /Aufhören/ }).click();
    await expect(page.locator('#star-expired-modal')).not.toHaveClass(/active/);
    await expect(page.locator('#screen-spiele')).toHaveClass(/active/);
    await expect(page.locator('#space-invader')).not.toHaveClass(/active/);
    expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft, starTimerInterval])).toEqual([1, 0, null]);
  });

  test('Space Invader: Ablauf im Menü, „Stern einsetzen“ bleibt im Menü und die Zeit läuft', async ({ page }) => {
    await invaderAblaufImMenue(page);
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    expect(await page.evaluate(() => [invState, state.stars])).toEqual(['menu', 0]);
    await sternTakte(page, 7);
    expect(await page.evaluate(() => state.gameSecondsLeft)).toBeLessThan(600);
  });

  test('Space Invader: bei 0:00 mit Stern „Stern einsetzen & weiterspielen“, Zeitanzeige ab 2 Minuten rot', async ({ page }) => {
    await seedState(page, { gameSecondsLeft: 121, stars: 1 });
    await zuSpiel(page, 'invader');
    const timer = page.locator('#invader-timer');
    await expect(timer).not.toHaveClass(/warning/);
    await expect(timer).toHaveClass(/warning/, { timeout: 4000 });
    await page.evaluate(() => { state.gameSecondsLeft = 2; });
    await expect(page.locator('#star-expired-modal')).toHaveClass(/active/, { timeout: 5000 });
    expect(await page.evaluate(() => invState)).toBe('paused');
    await page.getByRole('button', { name: /Stern einsetzen/ }).click();
    expect(await page.evaluate(() => [state.stars, invState])).toEqual([0, 'playing']);
    await expect(timer).not.toHaveClass(/warning/);
    // Über 0: der Stern ist eingelöst (vorher stand die Zeit auf 0); unter 600: die Zeit läuft.
    await expect.poll(() => page.evaluate(() => state.gameSecondsLeft > 0 && state.gameSecondsLeft < 600), { timeout: 5000 }).toBe(true);
  });

  test('Lädt das Spiel nicht (Request hängt), schließt das Overlay nach dem Lade-Timeout ohne Stern-Abzug', async ({ page }) => {
    await seedState(page, { stars: 2, gameSecondsLeft: 0 });
    await page.route('**/jumpnrun/index.html', () => { /* nie beantworten */ });
    await page.evaluate(() => { SPIEL_LADE_TIMEOUT_MS = 500; openGame('jnr'); });
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/, { timeout: 5000 });
    await expect(page.getByText('Das Spiel konnte nicht laden. Bist du online?')).toBeVisible();
    expect(await page.evaluate(() => [state.stars, state.gameSecondsLeft])).toEqual([2, 0]);
  });
});
