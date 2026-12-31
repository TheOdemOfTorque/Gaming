// Klare Duelle, die Runde und das Nachsenden (Spec „Klare Duelle Design“, Testfälle KR und KW).
// Tom fordert heraus, Mia wurde herausgefordert. Die Seiten davor und danach: klare-duelle-seiten.spec.js.
const { test, expect } = require('./fixtures');
const { STAND, antwort, gruppe, oeffne, neuLaden, zeige, einblendung, dialog, knopf, aktiv, laufe, laufeBis, verdecke, einladung, seiteDuell,
  verbinde, zumSpielen, nimmAn, fordereHeraus, antworte, tippe, naechste, bisEnde, beenden, ruhig, wartende, mp } = require('./helfer/duell');
const S = require('../../1x1-trainer/sicherung-logic.js');
const { STAND_2_19 } = require('../unit/helfer/worker-d1');

test.use({ serviceWorkers: 'block' });

const RESPOND = '/respond', NEU = 'POST /api/challenges';
const neue = w => w.anfragen.filter(a => a === NEU).length;
const duelle = w => w.db.prepare('SELECT * FROM direct_challenges ORDER BY created_at').all().map(z => ({ ...z }));
const ausgang = page => page.locator('#duell-ausgang');
const spielen = page => page.locator('#screen-mp-join').getByRole('button', { name: 'Spielen', exact: true });
const imWarten = page => page.locator('#duell-wartend .dl');
async function alsMia(page, { richtig = 12, punkte = 180 } = {}) {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia', richtig, punkte);
  await oeffne(page, w, 'Mia');
  return { w, id };
}
async function alsTom(page) {
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  return { w };
}
const beidesmal = [['Mia', alsMia, p => nimmAn(p, 'Tom')], ['Tom', alsTom, p => fordereHeraus(p, 'Mia')]];
// Date und performance.now der Seite getrennt verstellen
const verstelle = (page, { date = 0, perf = 0 }) => page.evaluate(v => {
  if (!window._versatz) {
    window._versatz = { date: 0, perf: 0 };
    const d = Date.now.bind(Date), p = performance.now.bind(performance);
    Date.now = () => d() + window._versatz.date;
    performance.now = () => p() + window._versatz.perf;
  }
  window._versatz.date += v.date; window._versatz.perf += v.perf;
}, { date, perf });

// ── KR1: echte Zeit ──
for (const [name, tu, soll] of [
  ['normal', async () => {}, 60],
  ['Takt 40 s ausgesetzt', async page => { await verstelle(page, { date: 40000, perf: 40000 }); }, 20],
  ['Gerät schläft, nur Date läuft', async page => { await verstelle(page, { date: 40000 }); }, 20],
  ['Geräteuhr eine Stunde zurück', async page => { await verstelle(page, { date: -3600000 }); }, 60],
  ['drei Fehler mit Pause', async page => { for (let i = 0; i < 3; i++) { await tippe(page, false); await naechste(page); } }, null],
]) {
  test(`KR1: ${name}`, async ({ page }) => {
    await alsMia(page);
    await nimmAn(page, 'Tom');
    const t0 = await page.evaluate(() => performance.now());
    await tu(page);
    if (soll === 20) {
      await page.clock.runFor(300);
      await expect(page.locator('#game-timer')).toHaveText('20');
    }
    const s = await bisEnde(page);
    if (soll) expect(Math.abs(s - soll)).toBeLessThanOrEqual(1);
    else expect(Math.abs(await page.evaluate(() => performance.now()) - t0 - 60000)).toBeLessThanOrEqual(1250);
    await expect(seiteDuell(page)).toBeVisible();
  });
}
test('KR1: Rückfrage 40 s offen, die Uhr läuft sichtbar weiter', async ({ page }) => {
  await alsMia(page);
  await nimmAn(page, 'Tom');
  await page.locator('#runde-beenden-btn').click();
  await laufe(page, 40000, 1000);
  await expect(page.locator('#game-timer')).toHaveText('20');
  await knopf(dialog(page), 'Weiterspielen').click();
  expect(Math.abs(await bisEnde(page) - 20)).toBeLessThanOrEqual(1);
});

// ── KR2: genau eine Wertung ──
for (const [wer, als, starte] of beidesmal) {
  test(`KR2: ${wer}: Zeit läuft bei offener Rückfrage ab`, async ({ page }) => {
    const { w } = await als(page);
    await starte(page);
    await antworte(page, 2);
    const xp = await page.evaluate(() => state.xp);
    await page.locator('#runde-beenden-btn').click();
    await bisEnde(page);
    await expect(dialog(page)).toBeHidden();
    await expect(seiteDuell(page)).toBeVisible();
    await ruhig(page);
    expect(wer === 'Mia' ? w.zahl(RESPOND) : neue(w)).toBe(1);
    expect(w.db.prepare('SELECT COUNT(*) n FROM blitz_runden').get().n).toBe(1);
    expect(await page.evaluate(x => state.xp - x === game.xpEarned, xp)).toBe(true);
  });
  test(`KR2: ${wer}: „Beenden“, wenn die Zeit gerade um ist, der Takt sie aber noch nicht bemerkt hat`, async ({ page }) => {
    const { w } = await als(page);
    await starte(page);
    await antworte(page, 1);
    await page.locator('#runde-beenden-btn').click();
    await page.clock.runFor(600);
    await verstelle(page, { date: 60000 });
    await page.evaluate(() => { const k = document.getElementById('sicherung-ja'); k.click(); k.click(); });
    await expect(seiteDuell(page)).toBeVisible();
    await ruhig(page);
    expect(wer === 'Mia' ? w.zahl(RESPOND) : neue(w)).toBe(1);
    expect(w.db.prepare('SELECT COUNT(*) n FROM blitz_runden').get().n).toBe(1);
  });
}
test('KR2: „Beenden“ während der Pause nach einem Fehler', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  await tippe(page, false);
  await beenden(page);
  await expect(seiteDuell(page)).toBeVisible();
  await laufe(page, 8000, 1000);
  await ruhig(page);
  expect(w.zahl(RESPOND)).toBe(1);
  expect(duelle(w).find(d => d.id === id).challenged_correct).toBe(1);
});

// ── KR3: Mia beendet ──
for (const n of [0, 1, 5]) {
  test(`KR3: Mia beendet nach ${n} richtigen`, async ({ page }) => {
    const { w, id } = await alsMia(page);
    await nimmAn(page, 'Tom');
    await antworte(page, n);
    await beenden(page);
    await expect(seiteDuell(page)).toBeVisible();
    await expect(ausgang(page)).toContainText('Tom war diesmal besser.');
    const d = duelle(w).find(x => x.id === id);
    expect([d.status, d.challenged_correct]).toEqual(['completed', n]);
    expect(await page.evaluate(() => state.highScores.blitz)).toBe(n);
    await ruhig(page);
    expect(w.zahl(RESPOND)).toBe(1);
    // Tom sieht nichts vom Abbruch
    const stand = (await w.ruf('Tom', 'GET', STAND)).body.ergebnisse[0];
    expect(Object.keys(stand).sort()).toEqual(['challenged_nickname', 'id', 'myCorrect', 'myScore', 'neu', 'responded_at', 'result', 'status', 'theirCorrect', 'theirScore']);
  });
}

// ── KR4, KR5: Mias App wird mitten in der Runde geschlossen ──
for (const [wann, tu, richtig] of [
  ['vor der ersten Antwort', async () => {}, 0],
  ['nach drei Antworten', async page => { await antworte(page, 2); await antworte(page, 1, false); }, 2],
  ['in der Pause nach einem Fehler', async page => { await antworte(page, 1); await tippe(page, false); }, 1],
]) {
  test(`KR4: neu geladen ${wann}`, async ({ page }) => {
    const { w, id } = await alsMia(page);
    await nimmAn(page, 'Tom');
    await tu(page);
    await neuLaden(page);
    await ruhig(page);
    expect(w.zahl(RESPOND)).toBe(1);
    const d = duelle(w).find(x => x.id === id);
    expect([d.status, d.challenged_correct]).toEqual(['completed', richtig]);
    await expect(page.locator('#mp-home-desc')).toHaveText('Dein Duell mit Tom ist fertig');
    await zeige(page, 'mp-join');
    await expect(page.locator('#duell-ergebnisse .du-neu')).toHaveCount(1);
    await expect(spielen(page)).toHaveCount(0);
    expect(w.db.prepare('SELECT COUNT(*) n FROM blitz_runden').get().n).toBe(0); // KD28
  });
}
test('KR5: ohne Netz geschlossen: nie wieder spielbar, danach genau ein Ergebnis', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  w.stoerung = p => (p === STAND ? undefined : 'netz'); // die Einladung steht weiter im Stand
  // Jedes Einzelbild: „Spielen“ oder „fordert dich heraus“ darf nie zu sehen sein.
  await page.addInitScript(() => {
    window._gesehen = [];
    new MutationObserver(() => { const t = document.querySelector('.screen.active')?.innerText || ''; if (/fordert dich heraus|Spielen$/m.test(t)) window._gesehen.push(t); })
      .observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  for (let i = 0; i < 3; i++) {
    await neuLaden(page);
    await ruhig(page);
    await expect(page.locator('#mp-home-desc')).toHaveText('Fordere jemanden heraus');
    await zeige(page, 'mp-join');
    await ruhig(page);
    await expect(spielen(page)).toHaveCount(0);
    await expect(imWarten(page)).toContainText('Gespielt, wird noch gesendet');
    expect(await page.evaluate(() => window._gesehen)).toEqual([]);
    expect(await wartende(page)).toEqual([`challenges/${id}/respond`]);
  }
  w.stoerung = null;
  await neuLaden(page);
  await ruhig(page);
  const d = duelle(w).find(x => x.id === id);
  expect([d.status, d.challenged_correct]).toEqual(['completed', 1]);
  expect(await wartende(page)).toEqual([]);
});

// ── KR6: Tom bricht ab ──
for (const n of [0, 5]) {
  for (const [wie, tu] of [['beendet', beenden], ['lädt neu', neuLaden]]) {
    test(`KR6: Tom ${wie} bei ${n} richtigen`, async ({ page }) => {
      const { w } = await alsTom(page);
      await fordereHeraus(page, 'Mia');
      const seed = await page.evaluate(() => state.mp.lastSeed);
      await antworte(page, n);
      await tu(page);
      await ruhig(page);
      expect(await aktiv(page)).toBe(wie === 'beendet' ? 'screen-mp-join' : 'screen-home');
      expect(neue(w)).toBe(0);
      expect(await wartende(page)).toEqual([]);
      await expect(einblendung(page)).toBeEmpty();
      await fordereHeraus(page, 'Mia');
      expect(await page.evaluate(() => state.mp.lastSeed)).not.toBe(seed);
    });
  }
}

// ── KR7: App im Hintergrund ──
for (const [wer, als, starte, richtig] of [[...beidesmal[0], 1], [...beidesmal[1], 0], [...beidesmal[1], 1]]) {
  test(`KR7: ${wer} mit ${richtig} richtigen kommt aus dem Hintergrund zurück`, async ({ page }) => {
    const { w } = await als(page);
    await starte(page);
    await antworte(page, richtig);
    await laufeBis(page, () => page.evaluate(() => game.timeLeft <= 40), 60000);
    await verdecke(page, true);
    await verstelle(page, { date: 20000 });
    await verdecke(page, false);
    await expect(page.locator('#game-timer')).toHaveText('20');
    await verdecke(page, true);
    await verstelle(page, { date: 50000 });
    await verdecke(page, false);
    await expect(seiteDuell(page)).toBeVisible();
    await ruhig(page);
    if (wer === 'Mia') expect(w.zahl(RESPOND)).toBe(1);
    else {
      expect(neue(w)).toBe(richtig);
      if (!richtig) await expect(knopf(seiteDuell(page), 'Nochmal versuchen')).toBeVisible();
    }
  });
}

// ── KR8: Pause nach einem Fehler ──
test('KR8: falsche Antwort im Duell: 3 Sekunden Lösung, Tippen zählt nicht', async ({ page }) => {
  await alsMia(page);
  await nimmAn(page, 'Tom');
  await tippe(page, false);
  await expect(page.locator('#feedback-text')).toHaveText('Schau dir die Lösung an');
  await page.clock.runFor(2800);
  await page.evaluate(() => [0, 1, 2, 3].forEach(selectAnswer));
  expect(await page.evaluate(() => [game.answered, game.correct + game.wrong])).toEqual([true, 1]);
  await page.clock.runFor(300);
  expect(await page.evaluate(() => [game.answered, game.correct + game.wrong])).toEqual([false, 1]);
});
test('KR8: Fehler kurz vor Schluss hält die Runde nicht auf, „Zu langsam“ behält seine Pause', async ({ page }) => {
  await alsMia(page);
  await nimmAn(page, 'Tom');
  await page.clock.runFor(5100);
  await expect(page.locator('#feedback-text')).toHaveText('⏱️ Zu langsam');
  await page.clock.runFor(1600);
  expect(await page.evaluate(() => game.answered)).toBe(false);
  await laufeBis(page, () => page.evaluate(() => game.timeLeft <= 2 && !game.answered), 70000);
  await tippe(page, false);
  expect(await bisEnde(page)).toBeLessThanOrEqual(3);
});
test('KR8: gewöhnlicher Blitz behält 1,5 Sekunden', async ({ page }) => {
  await alsMia(page);
  await nimmAn(page, 'Tom');
  await beenden(page);
  await page.evaluate(() => startBlitz());
  await naechste(page);
  await tippe(page, false);
  await expect(page.locator('#feedback-text')).not.toHaveText('Schau dir die Lösung an');
  await page.clock.runFor(1600);
  expect(await page.evaluate(() => game.answered)).toBe(false);
});

// ── KR9: Rückfrage ──
for (const [wer, als, starte] of beidesmal) {
  test(`KR9: Rückfrage bei ${wer}: Text, verdeckte Aufgabe, keine Taste zählt`, async ({ page }) => {
    await als(page);
    await starte(page);
    const aufgabe = await page.evaluate(() => game.q.display);
    await page.locator('#runde-beenden-btn').click();
    await expect(page.locator('#sicherung-titel')).toHaveText('Runde beenden?');
    await expect(page.locator('#sicherung-zeilen')).toHaveText('Die Uhr läuft weiter. Wenn du beendest, ' +
      (wer === 'Mia' ? 'zählt, was du bis jetzt geschafft hast.' : 'bekommt Mia keine Herausforderung.'));
    await expect(knopf(dialog(page), 'Weiterspielen')).toBeFocused();
    for (const ort of ['#question-text', '#choice-0', '#choice-3', '#feedback-text']) await expect(page.locator(ort)).toBeHidden();
    await expect(page.locator('#game-timer')).toBeVisible();
    const baum = await page.locator('#screen-game').ariaSnapshot();
    expect(baum).not.toContain(aufgabe.replace(/\s*=.*/, ''));
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    for (const t of ['1', '2', '3', '4', '7']) await page.keyboard.press(t);
    await page.evaluate(() => [0, 1, 2, 3].forEach(selectAnswer));
    expect(await page.evaluate(() => game.correct + game.wrong)).toBe(0);
    await page.clock.runFor(8000); // länger als die Zeit bis „Zu langsam“
    expect(await page.evaluate(() => game.wrong)).toBe(0);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    expect(await page.evaluate(() => game.q.display)).toBe(aufgabe);
    await expect(page.locator('#question-text')).toBeVisible();
    expect(await page.evaluate(() => document.getElementById('screen-game').contains(document.activeElement))).toBe(true);
    await tippe(page);
    expect(await page.evaluate(() => game.correct)).toBe(1);
  });
}
for (const [name, ms, vorbei] of [['noch nicht vorbei', 1000, false], ['vorbei', 4000, true]]) {
  test(`KR9: Rückfrage in der Pause nach einem Fehler, Pause ${name}`, async ({ page }) => {
    await alsMia(page);
    await nimmAn(page, 'Tom');
    await tippe(page, false);
    await page.clock.runFor(500);
    await page.locator('#runde-beenden-btn').click();
    await page.clock.runFor(ms);
    await expect(page.locator('#question-text')).toBeHidden();
    await knopf(dialog(page), 'Weiterspielen').click();
    expect(await page.evaluate(() => game.answered)).toBe(!vorbei);
    await expect(page.locator('#question-text')).toHaveClass(vorbei ? /^(?!.*loesung)/ : /loesung/);
    if (!vorbei) { await page.clock.runFor(1600); expect(await page.evaluate(() => game.answered)).toBe(false); }
    expect(await page.evaluate(() => game.wrong)).toBe(1);
  });
}

// ── KR10 bis KR14 ──
for (const art of ['type', 'tap', 'ask', 'random']) {
  test(`KR10: Einstellung „${art}“ bleibt, im Duell wird angetippt`, async ({ page }) => {
    const { w } = await alsMia(page);
    await page.evaluate(a => { state.settings.inputMode = a; saveState(); }, art);
    await nimmAn(page, 'Tom');
    await expect(page.locator('#input-type-modal')).toBeHidden();
    await expect(page.locator('#choices-grid')).toBeVisible();
    await neuLaden(page);
    expect(await page.evaluate(() => state.settings.inputMode)).toBe(art);
    await ruhig(page);
    await fordereHeraus(page, 'Tom');
    expect(await page.evaluate(() => game.inputType)).toBe('tap');
    expect(w.zahl(RESPOND)).toBe(1);
  });
}
test('KR11: gleiche Aufgaben und Antworten auf zwei Geräten, Gegenüber steht oben', async ({ page, browser }) => {
  const w = await gruppe();
  const andere = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  await oeffne(page, w, 'Tom');
  await oeffne(andere, w, 'Mia');
  await andere.evaluate(() => { state.settings.inputMode = 'type'; state.profil.klasse = 3; saveState(); });
  const folge = async (p, fehlerBei) => {
    const l = [];
    for (let i = 0; i < 30; i++) {
      l.push(await p.evaluate(() => [game.q.display, game.q.choices]));
      await antworte(p, 1, i !== fehlerBei);
    }
    return l;
  };
  await fordereHeraus(page, 'Mia');
  await expect(page.locator('#spiel-kopf')).toHaveText('Duell gegen Mia');
  const tom = await folge(page, 2);
  await bisEnde(page);
  await ruhig(page);
  await zeige(andere, 'mp-join');
  await nimmAn(andere, 'Tom');
  await expect(andere.locator('#spiel-kopf')).toHaveText('Duell gegen Tom');
  expect(await folge(andere, 5)).toEqual(tom);
  await andere.context().close();
});
test('KR13: Speicher gesperrt: Runde spielbar, Ergebnis kommt an', async ({ page }) => {
  const { w, id } = await alsMia(page);
  const fehler = [];
  page.on('pageerror', e => fehler.push(e.message));
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  await bisEnde(page);
  await ruhig(page);
  expect(duelle(w).find(d => d.id === id).challenged_correct).toBe(1);
  expect(fehler).toEqual([]);
});
for (const [wie, tu] of [['durchgespielt', bisEnde], ['beendet', beenden], ['neu geladen', neuLaden]]) {
  test(`KR14: gewöhnlicher Blitz nach einem Duell (${wie})`, async ({ page }) => {
    const { w } = await alsMia(page);
    await nimmAn(page, 'Tom');
    await tu(page);
    await ruhig(page);
    await page.evaluate(() => startBlitz());
    await naechste(page);
    await expect(page.locator('#spiel-kopf')).toHaveText(/Einmaleins · Blitz/);
    await tippe(page);
    await bisEnde(page);
    await expect(page.locator('#screen-results')).toBeVisible();
    await expect(page.locator('#results-again-btn')).toBeVisible();
    await laufeBis(page, async () => (await aktiv(page)) === 'screen-mp-leaderboard');
    await expect(page.locator('#mp-rangliste-nochmal')).toBeVisible();
    expect(w.zahl(RESPOND)).toBe(1);
    await page.evaluate(() => startBlitz());
    await naechste(page);
    await page.locator('#runde-beenden-btn').click();
    await expect(dialog(page)).toBeHidden();
    expect(await aktiv(page)).toBe('screen-einmaleins');
  });
}

for (const modus of ['training', 'turnier', 'plus']) {
  test(`KR14: erste Runde nach einem abgebrochenen Duell: ${modus}`, async ({ page }) => {
    await alsMia(page);
    await nimmAn(page, 'Tom');
    await beenden(page);
    await ruhig(page);
    await page.evaluate(m => (m === 'plus' ? startGame('blitz', null, 'plus') : startGame(m, m === 'training' ? [3] : null)), modus);
    await naechste(page);
    expect(await page.evaluate(() => game.duell)).toBeNull();
    await expect(page.locator('#spiel-kopf')).not.toContainText('Duell');
    await expect(page.locator('#screen-game')).not.toHaveClass(/duell/);
    await tippe(page, false);
    await expect(page.locator('.du-pause')).toHaveCount(0);
    await page.locator('#runde-beenden-btn').click();
    await expect(dialog(page)).toBeHidden();
    expect(await aktiv(page)).toBe(modus === 'plus' ? 'screen-pm' : 'screen-einmaleins');
  });
}

// ── KR12: neue App-Version während der Runde ──
for (const frage of [false, true]) {
  test(`KR12: neue Version ${frage ? 'bei offener Rückfrage' : 'bei laufender Aufgabe'}: Hinweis erst nach der Runde`, async ({ page }) => {
    // Der Browser meldet eine neue Version über dieses Ereignis. Hier löst es der Test aus.
    await page.addInitScript(() => {
      const sw = new EventTarget();
      Object.assign(sw, { controller: {}, register: async () => null, ready: new Promise(() => {}) });
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: sw });
    });
    await alsMia(page);
    await nimmAn(page, 'Tom');
    if (frage) await page.locator('#runde-beenden-btn').click();
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    await laufe(page, 5000);
    await expect(page.locator('#update-banner')).toHaveCount(0);
    await bisEnde(page);
    await laufe(page, 2000);
    await expect(page.locator('#update-banner')).toBeVisible();
    expect(await aktiv(page)).toBe('screen-mp-duell');
  });
}

// ── KW1, KW2: kommt nicht an ── (401: GB25 in gruppen-schuetzen.spec.js)
const ARTEN = [['kein Netz', () => 'netz'], ['keine Antwort', () => new Promise(() => {})],
  ...[500, 503, 429].map(s => [String(s), () => antwort(s, { error: 'x' })])];
for (const [name, stoerung] of ARTEN) {
  test(`KW1: Mias Ergebnis: ${name}`, async ({ page }) => {
    const { w, id } = await alsMia(page);
    await nimmAn(page, 'Tom');
    await antworte(page, 1);
    w.stoerung = p => (p.endsWith(RESPOND) ? stoerung() : undefined);
    await bisEnde(page);
    if (name === 'keine Antwort') await laufe(page, 21000, 1000);
    await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet. Dein Ergebnis wird später gesendet, dann siehst du, wie es ausging.');
    const prüfe = async () => {
      await zeige(page, 'home');
      await expect(page.locator('#mp-home-desc')).toHaveText('Fordere jemanden heraus');
      await expect(page.locator('#mp-home-zahl')).toBeHidden();
      await zeige(page, 'mp-join');
      await expect(imWarten(page)).toHaveText(/Dein Duell mit Tom\s*Gespielt, wird noch gesendet/);
      await expect(einladung(page, 'Tom')).toHaveCount(0);
    };
    await prüfe();
    await neuLaden(page);
    await prüfe();
    w.stoerung = null;
    await neuLaden(page);
    await ruhig(page);
    expect(duelle(w).find(d => d.id === id).status).toBe('completed');
    await zeige(page, 'mp-join');
    await expect(page.locator('#duell-ergebnisse .du-neu')).toHaveCount(1); // KW7
    await expect(einblendung(page)).toBeEmpty();
  });
  test(`KW2: Toms Herausforderung: ${name}`, async ({ page }) => {
    const { w } = await alsTom(page);
    await fordereHeraus(page, 'Mia');
    await antworte(page, 1);
    w.stoerung = (p, m) => (p === '/api/challenges' && m === 'POST' ? stoerung() : undefined);
    await bisEnde(page);
    if (name === 'keine Antwort') await laufe(page, 21000, 1000);
    await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet. Mia bekommt deine Herausforderung später.');
    await neuLaden(page);
    await zeige(page, 'mp-join');
    await expect(imWarten(page)).toHaveText(/Dein Duell mit Mia\s*Gespielt, wird noch gesendet/);
    w.stoerung = null;
    await neuLaden(page);
    await ruhig(page);
    expect(duelle(w).map(d => [d.status, d.challenger_correct])).toEqual([['pending', 1]]);
    await zeige(page, 'mp-join');
    await expect(imWarten(page)).toContainText('Mia hat noch nicht gespielt');
  });
}
// Der Server verarbeitet die Anfrage, aber seine Antwort geht verloren.
const verliere = (w, passt) => { w.stoerung = null; w.verliere = passt; };
test('KW2: Antwort verloren, Mia spielt, dann nachgesendet: genau ein Duell mit Ergebnis', async ({ page }) => {
  const { w } = await alsTom(page);
  await fordereHeraus(page, 'Mia');
  await antworte(page, 1);
  verliere(w, a => a === NEU);
  await bisEnde(page);
  await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet.');
  expect(duelle(w)).toHaveLength(1);
  await w.spiele('Mia', duelle(w)[0].id);
  w.verliere = null;
  await neuLaden(page);
  await ruhig(page);
  expect(duelle(w)).toHaveLength(1);
  await zeige(page, 'mp-join');
  await expect(imWarten(page)).toHaveCount(0);
  await expect(page.locator('#duell-ergebnisse')).toContainText('Mia war diesmal besser.');
});
test('KW3: Antwort auf Mias Ergebnis verloren: beim zweiten Mal der richtige Ausgang', async ({ page }) => {
  const { w } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  verliere(w, a => a.endsWith(RESPOND));
  await bisEnde(page);
  await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet.');
  w.verliere = null;
  await neuLaden(page);
  await ruhig(page);
  await expect(page.locator('#mp-home-desc')).toHaveText('Dein Duell mit Tom ist fertig');
  await expect(einblendung(page)).toBeEmpty();
  await zeige(page, 'mp-join');
  await expect(page.locator('#duell-ergebnisse')).toContainText('Du 1 richtig · Tom 12 richtig');
});
for (const [wie, tu, ergebnis] of [
  ['gespielt', (w, id) => w.spiele('Mia', id, 9, 130), 'Du 9 richtig'], ['abgelehnt', (w, id) => w.lehneAb('Mia', id), null],
]) {
  test(`KW4: inzwischen auf einem anderen Gerät ${wie}`, async ({ page }) => {
    const { w, id } = await alsMia(page);
    await nimmAn(page, 'Tom');
    await antworte(page, 1);
    w.stoerung = () => 'netz';
    await bisEnde(page);
    await expect(ausgang(page)).toContainText('Gerade gibt es kein Internet.');
    await tu(w, id);
    w.stoerung = null;
    await neuLaden(page);
    await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
    await expect(einblendung(page)).toHaveText('Dieses Duell ist schon beendet.');
    expect(await wartende(page)).not.toContain(`challenges/${id}/respond`);
    await zeige(page, 'mp-join');
    if (ergebnis) await expect(page.locator('#duell-ergebnisse')).toContainText(ergebnis);
    else await expect(page.locator('#duell-ergebnisse .dl')).toHaveCount(0);
    await neuLaden(page);
    await laufe(page, 3000, 500);
    await expect(einblendung(page)).toBeEmpty();
  });
}

// ── KW5, KW6: endgültig oder nicht ──
const eintragNeu = page => page.evaluate(() => {
  const id = crypto.randomUUID();
  state.mp.pendingUploads.push(DuellLogic.wartendesNeu({ id, name: 'Mia', richtig: 2, punkte: 20, jetzt: Date.now(),
    payload: { challengedNickname: 'Mia', seed: 1, seedDate: '2026-12-27', score: 23, correctCount: 2, reihenConfig: { alleReihen: true, rechenart: 'mult' } } }));
  saveState();
});
for (const [status, code, meldung] of [
  [409, undefined, 'Nicht abgeschickt: Warte, bis Mia gespielt hat.'],
  [404, 'kind_fehlt', 'Nicht abgeschickt: Mia ist nicht mehr in der Gruppe.'],
  [400, undefined, 'Nicht abgeschickt: Die Herausforderung an Mia hat nicht geklappt.'],
]) {
  test(`KW5: ${status} meldet sich einmal, erst nach Runde und Dialog`, async ({ page }) => {
    const { w } = await alsTom(page);
    await eintragNeu(page);
    w.stoerung = (p, m) => (p === '/api/challenges' && m === 'POST' ? antwort(status, { error: 'x', code }) : undefined);
    await page.evaluate(() => startBlitz());
    await naechste(page);
    await page.evaluate(() => mpSyncPending());
    await expect.poll(() => neue(w)).toBe(1);
    await ruhig(page);
    await laufe(page, 2000);
    await expect(einblendung(page)).toBeEmpty();
    await page.evaluate(() => { quitGame(); showBlitzPicker(); });
    await laufe(page, 1000);
    await expect(einblendung(page)).toBeEmpty();
    await page.evaluate(() => closeBlitzModal());
    await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
    await expect(einblendung(page)).toHaveText(meldung);
    expect(await wartende(page)).toEqual([]);
    await neuLaden(page);
    for (let i = 0; i < 3; i++) { await verdecke(page, true); await verdecke(page, false); await laufe(page, 1000); }
    await expect(einblendung(page)).toBeEmpty();
    expect(neue(w)).toBe(1);
  });
}
test('KW5: Meldung noch nicht gezeigt, App neu geladen: Sie kommt danach', async ({ page }) => {
  const { w } = await alsTom(page);
  await eintragNeu(page);
  w.stoerung = (p, m) => (p === '/api/challenges' && m === 'POST' ? antwort(409, { error: 'x' }) : undefined);
  await page.evaluate(() => startBlitz());
  await naechste(page);
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  await neuLaden(page);
  await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
  await expect(einblendung(page)).toHaveText('Nicht abgeschickt: Warte, bis Mia gespielt hat.');
});
test('KW5: 400, aber die Herausforderung steht beim Server: angekommen, keine Meldung', async ({ page }) => {
  const { w } = await alsTom(page);
  await eintragNeu(page);
  const id = await page.evaluate(() => state.mp.pendingUploads[0].duell.id);
  verliere(w, a => a === NEU);
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  expect(duelle(w)).toHaveLength(1);
  w.verliere = null;
  // Mia heißt inzwischen anders: Der Server erkennt die Wiederholung nicht.
  w.db.prepare("UPDATE players SET nickname = 'Mila' WHERE nickname = 'Mia'").run();
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  expect(await wartende(page)).toEqual([]);
  await laufe(page, 2000);
  await expect(einblendung(page)).toBeEmpty();
  expect(duelle(w).map(d => d.id)).toEqual([id]);
});
const HTML = { status: 404, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/html', body: '<h1>404</h1>' };
for (const [name, neu, antw] of [
  ['ohne code', antwort(404, { error: 'x' }), antwort(404, { error: 'x' })],
  ['unbekannter code', antwort(404, { error: 'x', code: 'neu' }), antwort(404, { error: 'x', code: 'neu' })],
  ['HTML', HTML, HTML],
  ['Code der anderen Richtung', antwort(404, { error: 'x', code: 'duell_beendet' }), antwort(404, { error: 'x', code: 'kind_fehlt' })],
]) {
  test(`KW6: 404 ${name}: nichts verworfen, später genau einmal da`, async ({ page }) => {
    const { w, id } = await alsMia(page);
    await page.evaluate(i => {
      state.mp.pendingUploads.push(DuellLogic.wartendeAntwort({ id: i, name: 'Tom', richtig: 3, punkte: 36, jetzt: Date.now() }),
        DuellLogic.wartendesNeu({ id: crypto.randomUUID(), name: 'Ben', richtig: 2, punkte: 23, jetzt: Date.now(),
          payload: { challengedNickname: 'Ben', seed: 1, seedDate: '2026-12-27', score: 23, correctCount: 2, reihenConfig: { alleReihen: true, rechenart: 'mult' } } }));
      saveState();
    }, id);
    w.stoerung = (p, m) => (p.endsWith(RESPOND) ? antw : p === '/api/challenges' && m === 'POST' ? neu : undefined);
    await page.evaluate(() => mpSyncPending());
    await ruhig(page);
    await laufe(page, 2000);
    expect(await wartende(page)).toHaveLength(2);
    await expect(einblendung(page)).toBeEmpty();
    w.stoerung = null;
    await neuLaden(page);
    await ruhig(page);
    expect(await wartende(page)).toEqual([]);
    expect(duelle(w).map(d => d.status).sort()).toEqual(['completed', 'pending']);
  });
}

// ── KW8 bis KW11 ──
test('KW8: Rückfrage beim Verlassen zählt alles, unter einem anderen Kind geht nichts raus', async ({ page }) => {
  const { w, id } = await alsMia(page);
  const ben = await w.fordere('Ben', 'Mia');
  await eintragNeu(page);
  await page.evaluate(i => {
    state.mp.pendingUploads.push(DuellLogic.wartendeAntwort({ id: i, name: 'Tom', richtig: 3, punkte: 36, jetzt: Date.now() }),
      { type: 'blitz-runden', payload: {}, createdAt: Date.now() });
    saveState();
  }, id);
  w.stoerung = (p, m) => (m === 'POST' ? 'netz' : undefined);
  await nimmAn(page, 'Ben');
  await antworte(page, 1);
  await neuLaden(page);
  await ruhig(page);
  await zeige(page, 'mp-gruppe');
  await page.locator('#mp-verlassen').click();
  await page.clock.runFor(600); // Schutz vor dem Doppeltipp
  await page.locator('#verlassen-abmelden').click();
  await laufeBis(page, () => dialog(page).isVisible());
  await expect(page.locator('#sicherung-titel')).toHaveText('4 Ergebnisse sind noch nicht in der Gruppe angekommen.');
  await page.clock.runFor(600);
  await knopf(dialog(page), 'Trotzdem verlassen').click();
  w.stoerung = null;
  const n = w.anfragen.filter(a => a.startsWith('POST')).length;
  await page.evaluate(m => { Object.assign(state.mp, m); saveState(); }, mp(w, 'Tom'));
  await neuLaden(page);
  await ruhig(page);
  expect(w.anfragen.filter(a => a.startsWith('POST'))).toHaveLength(n);
  await page.evaluate(m => { mpLogout(); Object.assign(state.mp, m); saveState(); }, mp(w, 'Mia'));
  await neuLaden(page);
  await ruhig(page);
  expect(w.anfragen.filter(a => a.startsWith('POST'))).toHaveLength(n);
  expect(w.status(ben)).toBe('pending');
});
test('KW8: Anmeldung ist weg, während die Runde lief: die angefangene Runde eines anderen Kindes geht nie raus', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  // anderes Kind auf demselben Gerät (zweites Fenster), dann öffnet sich die App neu
  await page.evaluate(m => { const s = JSON.parse(localStorage.getItem('henry_einmaleins')); Object.assign(s.mp, m); localStorage.setItem('henry_einmaleins', JSON.stringify(s)); }, mp(w, 'Ben'));
  await neuLaden(page);
  await ruhig(page);
  expect(w.zahl(RESPOND)).toBe(0);
  expect(w.status(id)).toBe('pending');
  expect(await wartende(page)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('henry_einmaleins_duell'))).toBeNull();
});
test('KW9: weder wartende Duelle noch eine angefangene Runde stehen in der Sicherung', async ({ page }) => {
  await alsMia(page);
  await eintragNeu(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  const datei = await page.evaluate(() => JSON.stringify(SicherungLogic.baueSicherung(standZumSpeichern(), k => localStorage.getItem(k), { appVersion: APP_VERSION, jetzt: new Date() })));
  expect(await page.evaluate(() => localStorage.getItem('henry_einmaleins_duell'))).not.toBeNull();
  expect(S.pruefeSicherung(datei).fehler).toBeFalsy();
  expect(datei).not.toMatch(/challenges|"duell"|einmaleins_duell|pendingUploads":\[\{/);
});
test('KW10: ein Fehler hält die übrigen nicht auf, nie zwei Läufe, jedes kommt genau einmal an', async ({ page }) => {
  const { w } = await alsTom(page);
  await eintragNeu(page);
  await eintragNeu(page);
  await page.evaluate(() => {
    const payload = i => ({ ...buildBlitzRundePayload({ bereich: 'plus', correct: i, score: i * 10, wrong: 0 }, heuteUTC(), true) });
    for (const i of [1, 2]) state.mp.pendingUploads.push({ type: 'blitz-runden', payload: payload(i), createdAt: Date.now() });
    saveState();
  });
  let erste = true, offen = 0, hoechstens = 0;
  w.stoerung = async (p, m) => {
    if (m !== 'POST' || !/challenges$|blitz-runden/.test(p)) return undefined;
    hoechstens = Math.max(hoechstens, ++offen);
    await new Promise(r => setTimeout(r, 30));
    offen--;
    if (erste) { erste = false; return antwort(500, { error: 'x' }); }
    return undefined;
  };
  await page.evaluate(() => { mpSyncPending(); mpSyncPending(); });
  await verdecke(page, true); await verdecke(page, false);
  await expect.poll(() => wartende(page)).toEqual(['challenges']);
  expect(hoechstens).toBe(1);
  await verdecke(page, true); await verdecke(page, false);
  await expect.poll(() => wartende(page)).toEqual([]);
  expect(duelle(w)).toHaveLength(2);
  expect(w.db.prepare('SELECT COUNT(*) n FROM blitz_runden').get().n).toBe(2);
});
// ── KW11, KW17, KW18: endgültig abgelehnt, während Toms Seite „Duell“ offen ist (KD34a) ──
const ABGELEHNT = [
  [409, undefined, 'Warte, bis Mia gespielt hat.'],
  [404, 'kind_fehlt', 'Mia ist nicht mehr in der Gruppe.'],
  [400, undefined, 'Die Herausforderung an Mia hat nicht geklappt.'],
];
for (const [status, code, satz] of ABGELEHNT) for (const warten of [0, 5]) {
  test(`KW17: ${status} nach ${warten} Sekunden: Der Text steht auf der Seite und bleibt, ohne Einblendung`, async ({ page }) => {
    const { w } = await alsTom(page);
    let frei = () => {};
    const halt = new Promise(r => { frei = r; });
    w.stoerung = async (p, m) => {
      if (p !== '/api/challenges' || m !== 'POST') return undefined;
      if (warten) await halt;
      return antwort(status, { error: 'x', code });
    };
    await fordereHeraus(page, 'Mia');
    await antworte(page, 2);
    // Zählt, wie oft sich der vorgelesene Bereich auf den neuen Text ändert
    await page.evaluate(() => {
      window.__ansagen = [];
      new MutationObserver(() => window.__ansagen.push(document.getElementById('duell-ausgang').textContent))
        .observe(document.getElementById('duell-ausgang'), { childList: true });
    });
    await bisEnde(page);
    if (warten) {
      await expect(ausgang(page)).toHaveText('Geschafft!');
      await laufe(page, 5000);
      frei();
    }
    await ruhig(page);
    const seite = page.locator('#screen-mp-duell');
    await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Nicht abgeschickt');
    await expect(seite.locator('.du-s')).toHaveText(satz);
    await laufe(page, 30000);
    await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Nicht abgeschickt');
    await expect(einblendung(page)).toBeEmpty();
    expect((await page.evaluate(() => window.__ansagen)).filter(t => t.includes('Nicht abgeschickt'))).toEqual(['Nicht abgeschickt' + satz]);
    // Nur das eigene Ergebnis, in der Mitte
    await expect(page.locator('#duell-zahlen .du-k')).toHaveCount(1);
    await expect(page.locator('#duell-zahlen')).toHaveText(/Du\s*2\s*richtig/);
    await expect(page.locator('#duell-zahlen')).not.toContainText(/Mia|\?|gegen/);
    const mitte = await page.evaluate(() => ['#duell-zahlen', '#duell-zahlen .du-z'].map(q => { const b = document.querySelector(q).getBoundingClientRect(); return b.x + b.width / 2; }));
    expect(Math.abs(mitte[0] - mitte[1])).toBeLessThanOrEqual(1);
    await expect(page.locator('#duell-weiter')).toBeHidden();
    await expect(page.locator('#duell-lohn')).toContainText('Neuer Rekord: 2 richtig im Blitz!');
    await expect(page.locator('#duell-lohn')).toContainText('XP');
    expect(await wartende(page)).toEqual([]);
    await zeige(page, 'mp-gruppe');
    await laufe(page, 3000);
    await expect(einblendung(page)).toBeEmpty();
    await neuLaden(page);
    await laufe(page, 3000);
    await expect(einblendung(page)).toBeEmpty();
    expect(w.db.prepare('SELECT correct_count n FROM blitz_runden').all().map(z => z.n)).toEqual([2]);
  });
}
for (const [wohin, geh] of [
  ['zur Gruppe', page => zeige(page, 'mp-gruppe')],
  ['in eine neue Runde', page => page.evaluate(() => { showScreen('home'); startBlitz(); })],
  ['zur Seite eines anderen Duells', page => page.evaluate(() => oeffneDuellSeite({ id: 'anderes', richtung: 'neu', name: 'Ben', ich: 7, art: 'dran' }))],
]) {
  test(`KW18: Tom ist schon ${wohin}: Dort ändert sich nichts, die Einblendung kommt einmal`, async ({ page }) => {
    const { w } = await alsTom(page);
    let frei;
    const halt = new Promise(r => { frei = r; });
    w.stoerung = async (p, m) => { if (p !== '/api/challenges' || m !== 'POST') return undefined; await halt; return antwort(409, { error: 'x' }); };
    await fordereHeraus(page, 'Mia');
    await antworte(page, 1);
    await bisEnde(page);
    await geh(page);
    const bild = () => page.evaluate(() => [document.querySelector('.screen.active').id, document.getElementById('duell-ausgang').textContent, document.getElementById('duell-zahlen').textContent]);
    const vorher = await bild();
    frei();
    await expect.poll(() => wartende(page)).toEqual([]);
    expect(await bild()).toEqual(vorher);
    await page.evaluate(() => { if (document.getElementById('screen-game').classList.contains('active')) quitGame(); });
    await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
    await expect(einblendung(page)).toHaveText('Nicht abgeschickt: Warte, bis Mia gespielt hat.');
    await neuLaden(page);
    await laufe(page, 3000);
    await expect(einblendung(page)).toBeEmpty();
  });
}
for (const [danach, weiter] of [['wieder geöffnet', false], ['vom Gerät beendet', true]]) {
  test(`KD34a: Die Ablehnung kommt bei verdeckter App, danach wird sie ${danach}: Tom liest den Text genau einmal`, async ({ page }) => {
    const { w } = await alsTom(page);
    let frei;
    const halt = new Promise(r => { frei = r; });
    w.stoerung = async (p, m) => { if (p !== '/api/challenges' || m !== 'POST') return undefined; await halt; return antwort(409, { error: 'x' }); };
    await fordereHeraus(page, 'Mia');
    await antworte(page, 1);
    await bisEnde(page);
    await verdecke(page, true);
    frei();
    await expect.poll(() => wartende(page)).toEqual([]);
    if (weiter) {
      await neuLaden(page);
      await laufeBis(page, async () => (await einblendung(page).textContent()) !== '');
      await expect(einblendung(page)).toHaveText('Nicht abgeschickt: Warte, bis Mia gespielt hat.');
    } else {
      await verdecke(page, false);
      await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Nicht abgeschickt');
      await laufe(page, 5000);
      await expect(einblendung(page)).toBeEmpty();
    }
    await neuLaden(page);
    await laufe(page, 5000);
    await expect(einblendung(page)).toBeEmpty();
  });
}
test('KD34a: Erst kein Netz, dann abgelehnt: Der Text wechselt auf der offenen Seite. Das nächste Duell zeigt wieder beide Kinder', async ({ page }) => {
  const { w } = await alsTom(page);
  let status = 503;
  w.stoerung = async (p, m) => (p === '/api/challenges' && m === 'POST' && status ? antwort(status, { error: 'x' }) : undefined);
  await fordereHeraus(page, 'Mia');
  await antworte(page, 1);
  await bisEnde(page);
  await expect(page.locator('#screen-mp-duell .du-s')).toContainText('Gerade gibt es kein Internet.');
  status = 409;
  await verdecke(page, true); await verdecke(page, false);
  await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Nicht abgeschickt');
  await expect(page.locator('#duell-ausgang')).toHaveAttribute('aria-live', 'polite');
  await expect(einblendung(page)).toBeEmpty();
  status = 0;
  await fordereHeraus(page, 'Mia');
  await antworte(page, 1);
  await bisEnde(page);
  await expect(ausgang(page)).toContainText('Jetzt ist Mia dran.');
  await expect(page.locator('#duell-zahlen .du-k')).toHaveCount(2);
  const [ich, mia] = await page.locator('#duell-zahlen .du-k').evaluateAll(k => k.map(x => x.getBoundingClientRect().y));
  expect(ich).toBe(mia); // nebeneinander
});
test('KW11: Bei drei offenen Duellen zählt die Runde trotzdem genau einmal in der Rangliste', async ({ page }) => {
  const { w } = await alsTom(page);
  await fordereHeraus(page, 'Mia');
  for (let i = 0; i < 3; i++) await w.fordere('Tom', 'Mia');
  await antworte(page, 1);
  await bisEnde(page);
  await ruhig(page);
  await expect(page.locator('#duell-ausgang .du-t')).toHaveText('Nicht abgeschickt');
  await expect(page.locator('#screen-mp-duell .du-s')).toHaveText('Warte, bis Mia gespielt hat.');
  await expect(einblendung(page)).toBeEmpty();
  expect(w.db.prepare('SELECT correct_count n FROM blitz_runden').all().map(z => z.n)).toEqual([1]);
  expect(await wartende(page)).toEqual([]);
});

// ── Zwei Fenster, volle und unsichere Netze (Nachträge aus dem Review) ──
async function zweitesFenster(page, w, wer) {
  const b = await page.context().newPage();
  await verbinde(b, w);
  await b.clock.install({ time: new Date() });
  await b.goto(page.url());
  await expect(b.locator('#screen-home')).toBeVisible();
  expect(await b.evaluate(() => state.mp.nickname)).toBe(wer);
  return b;
}
const imSpeicher = page => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads.map(u => u.type));
for (const [wer, als, starte] of beidesmal) {
  test(`KD20: Ein zweites Fenster speichert, das wartende Ergebnis bleibt (${wer})`, async ({ page }) => {
    const { w } = await als(page);
    const b = await zweitesFenster(page, w, wer);
    w.stoerung = (p, m) => (m === 'POST' ? 'netz' : undefined);
    await starte(page);
    await antworte(page, 1);
    await bisEnde(page);
    await ruhig(page);
    const typ = (await imSpeicher(page)).filter(t => t.startsWith('challenges'));
    expect(typ).toHaveLength(1);
    // Mit dem Duell übernimmt es auch die Blitz-Runde.
    await expect.poll(async () => (await wartende(b)).sort()).toEqual([...typ, 'blitz-runden'].sort());
    await b.evaluate(() => saveState());
    expect((await imSpeicher(b)).filter(t => t.startsWith('challenges'))).toEqual(typ);
    await page.close();
    await zeige(b, 'mp-join');
    await expect(spielen(b)).toHaveCount(0);
    w.stoerung = null;
    await b.reload();
    await ruhig(b);
    expect(duelle(w).map(d => [d.status, wer === 'Mia' ? d.challenged_correct : d.challenger_correct])).toEqual([[wer === 'Mia' ? 'completed' : 'pending', 1]]);
    expect(await wartende(b)).toEqual([]);
    expect(w.db.prepare('SELECT correct_count n FROM blitz_runden').all().map(z => z.n)).toEqual([1]); // genau einmal
  });
}
test('KD20: Ein Fenster mit einem anderen Kind übernimmt nichts', async ({ page }) => {
  const { w } = await alsMia(page);
  const b = await zweitesFenster(page, w, 'Mia');
  await b.evaluate(m => { mpLogout(); Object.assign(state.mp, m); }, mp(w, 'Ben')); // nicht gespeichert
  await eintragNeu(page);
  await b.waitForTimeout(300);
  expect(await wartende(b)).toEqual([]);
});
test('KW10: Ein Fehler, dann bleibt die App offen: Die nächste Nachfrage sendet nach', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  w.stoerung = p => (p.endsWith(RESPOND) ? antwort(503, { error: 'x' }) : undefined);
  await bisEnde(page);
  await ruhig(page);
  await zeige(page, 'mp-join');
  await expect(imWarten(page)).toHaveCount(1);
  w.stoerung = null;
  await laufe(page, 65000, 1000);
  await ruhig(page);
  expect(duelle(w).find(d => d.id === id).status).toBe('completed');
  await expect(imWarten(page)).toHaveCount(0);
});
test('KD10: Wartende sperren das Kind schon, bevor der Stand geladen ist', async ({ page }) => {
  const { w } = await alsTom(page);
  for (let i = 0; i < 3; i++) await eintragNeu(page);
  w.stoerung = (p, m) => (p === STAND || m === 'POST' ? new Promise(() => {}) : undefined);
  await zeige(page, 'mp-challenge-send');
  await expect(page.locator('#challenge-player-list button', { hasText: 'Mia' })).toBeDisabled();
  await expect(page.locator('#challenge-player-list button', { hasText: 'Ben' })).toBeEnabled();
});
test('„Alle Daten löschen“ vergisst auch die Duelle', async ({ page }) => {
  await alsMia(page);
  await expect(page.locator('#mp-home-desc')).toHaveText('Tom fordert dich heraus!');
  page.on('dialog', d => d.accept());
  await page.evaluate(() => resetAll());
  expect(await page.evaluate(() => _pendingChallenges)).toEqual([]);
});

// ── Gegenproben ──
test('KR1: Ein Tipp nach Ablauf der Zeit zählt nicht, auch wenn der Takt noch aussteht', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  await verstelle(page, { date: 61000, perf: 61000 });
  await page.evaluate(() => selectAnswer(game.q.choices.indexOf(game.q.ans)));
  await ruhig(page);
  expect(duelle(w).find(d => d.id === id).challenged_correct).toBe(1);
});
test('KW2: Antwort 200 ohne JSON (Anmeldeseite eines WLANs) gilt als nicht angekommen', async ({ page }) => {
  const { w } = await alsTom(page);
  await eintragNeu(page);
  w.stoerung = (p, m) => (m === 'POST' ? { ...HTML, status: 200 } : undefined);
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  expect(await wartende(page)).toEqual(['challenges']);
  w.stoerung = null;
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  expect(duelle(w)).toHaveLength(1);
});
test('KW5: 400 und auch der Stand fehlt: Die Herausforderung wartet weiter', async ({ page }) => {
  const { w } = await alsTom(page);
  await eintragNeu(page);
  w.stoerung = (p, m) => (m === 'POST' ? antwort(400, { error: 'x' }) : p === STAND ? 'netz' : undefined);
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  await laufe(page, 2000);
  expect(await wartende(page)).toEqual(['challenges']);
  await expect(einblendung(page)).toBeEmpty();
});
test('KR13: Der Stand passt nicht mehr auf das Gerät: Die angefangene Runde bleibt liegen', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  w.stoerung = (p, m) => (m === 'POST' ? 'netz' : undefined);
  await page.evaluate(() => {
    const setze = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'henry_einmaleins') throw new DOMException('voll', 'QuotaExceededError'); setze.call(this, k, v); };
  });
  await bisEnde(page);
  await ruhig(page);
  await neuLaden(page);
  await zeige(page, 'mp-join');
  await expect(spielen(page)).toHaveCount(0);
  expect((await wartende(page))[0]).toBe(`challenges/${id}/respond`);
});
test('KW8: Am Rundenende ist ein anderes Kind angemeldet: Das Ergebnis geht nicht unter seinem Namen raus', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  await page.evaluate(m => { Object.assign(state.mp, m); }, mp(w, 'Ben'));
  await bisEnde(page);
  await ruhig(page);
  expect(w.zahl(RESPOND)).toBe(0);
  expect(w.status(id)).toBe('pending');
});
test('KD21: Ergebnis angekommen, danach kein Stand: nicht mehr spielbar, Ausgang in der Liste', async ({ page }) => {
  const { w } = await alsMia(page);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  w.stoerung = p => (p === STAND ? 'netz' : undefined);
  await bisEnde(page);
  await ruhig(page);
  await zeige(page, 'mp-join');
  await expect(spielen(page)).toHaveCount(0);
  await expect(page.locator('#duell-ergebnisse .dl')).toContainText('Tom war diesmal besser.');
});
for (const [sek, da] of [[15, true], [21, false]]) {
  test(`KW1: Die Antwort des Servers kommt nach ${sek} Sekunden`, async ({ page }) => {
    const { w } = await alsMia(page);
    await nimmAn(page, 'Tom');
    await antworte(page, 1);
    let frei;
    const halt = new Promise(r => { frei = r; });
    w.stoerung = async p => { if (p.endsWith(RESPOND)) await halt; };
    await bisEnde(page);
    await laufe(page, sek * 1000, 1000);
    if (da) frei();
    await expect(ausgang(page)).toContainText(da ? 'Tom war diesmal besser.' : 'Gerade gibt es kein Internet.');
    frei();
  });
}

// ── KW12, KW13: ältere Stände und älterer Server ──
test('KW12: Stand von 2.19 mit offenem Duell und wartender Blitz-Runde', async ({ page }) => {
  const { w, id } = await alsMia(page);
  await page.evaluate(i => {
    Object.assign(state.mp, { _activeChallengeId: i, _activeChallengeName: 'Tom', _outgoingChallengeTo: null, lastChallengeId: i });
    delete state.mp.duelleNeu; delete state.mp.duellMeldungen;
    state.mp.pendingUploads = [{ type: 'blitz-runden', payload: buildBlitzRundePayload({ bereich: 'plus', correct: 4, score: 40, wrong: 0 }, heuteUTC(), true), createdAt: Date.now() }];
    saveState();
  }, id);
  await neuLaden(page);
  await ruhig(page);
  expect(w.db.prepare('SELECT correct_count n FROM blitz_runden').all().map(z => z.n)).toEqual([4]);
  await nimmAn(page, 'Tom');
  await antworte(page, 1);
  await bisEnde(page);
  await ruhig(page);
  expect(duelle(w).map(d => [d.status, d.challenged_correct])).toEqual([['completed', 1]]);
});
test('KW13: Neue App am Server von 2.19: herausfordern, nachsenden, spielen, ablehnen', async ({ page }) => {
  const w = await gruppe(STAND_2_19);
  const id = await w.fordere('Mia', 'Tom');
  await w.fordere('Ben', 'Tom');
  await oeffne(page, w, 'Tom');
  await nimmAn(page, 'Mia');
  await antworte(page, 1);
  await bisEnde(page);
  await expect(ausgang(page)).toContainText('Mia war diesmal besser.');
  await ruhig(page);
  expect(w.status(id)).toBe('completed');
  await zeige(page, 'mp-join');
  await knopf(einladung(page, 'Ben'), 'Ablehnen').click();
  await laufeBis(page, () => dialog(page).isVisible());
  await page.clock.runFor(600);
  await knopf(dialog(page), 'Ablehnen').click();
  await expect(page.locator('#duell-einladungen .dl')).toHaveCount(0);
  await eintragNeu(page);
  await page.evaluate(() => mpSyncPending());
  await ruhig(page);
  expect(await wartende(page)).toEqual([]);
  await expect(imWarten(page)).toContainText('Mia hat noch nicht gespielt');
  await laufe(page, 1500);
  await expect(einblendung(page)).toBeEmpty();
});
