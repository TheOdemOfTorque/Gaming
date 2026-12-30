// Nach jedem Seitenwechsel machen Tastatur und Vorlesehilfe auf der neuen Seite weiter (FK1 bis FK13).
// Spec: Vault dev/gaming/specs/Fokus beim Seitenwechsel Design.md. „Stern einsetzen“: fokus-stern.spec.js.
const { test, expect } = require('./fixtures');
const D = require('./helfer/duell');
const { blitzStarten, pmBlitzStarten, trainingStarten, laeuft } = require('./helfer/runde-starten');
const { frischerStart, zuModus } = require('./helfer/start');
const { w } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });

const wo = page => page.evaluate(() => {
  const e = document.activeElement;
  return e === document.body ? 'BODY' : e.id || (e.tagName === 'H1' ? 'H1 ' + e.textContent.trim() : e.tagName + ' ' + e.textContent.trim().slice(0, 30));
});
const titel = page => page.locator('.screen.active h1');
async function aufTitel(page, text) {
  await expect(titel(page)).toHaveCount(1);
  await expect(titel(page)).toBeFocused();
  await expect(titel(page)).toHaveText(text || /\S/);
}
async function alsTom(page, vorher = async () => {}) {
  const w = await D.gruppe();
  await vorher(w);
  await D.oeffne(page, w, 'Tom');
  await D.standDa(page);
  return w;
}

// ── FK1: alle Seiten ──
// Jede Seite mit Daten, die zu ihr passen. Fehlt hier eine Seite der App, wird der Test rot.
const RUNDE = "game = { mode: 'training', bereich: 'plus', pakete: ['P1'], reihen: null, correct: 9, wrong: 1, perReihe: {}, score: 90, xpEarned: 20, maxCombo: 4, lives: 3, active: true, albumRunde: AlbumLogic.neueRunde() }";
const SEITEN = {
  name: "showScreen('name')", defekt: "showScreen('defekt')", klasse: 'zeigeKlassenfrage()', schuljahr: 'zeigeWechselfrage({ von: 3, nach: 4 })',
  einmaleins: "showScreen('einmaleins')", pm: "oeffnePM('minus')", album: "showScreen('album')", dinos: 'zeigeDinos()', spiele: "showScreen('spiele')",
  results: `${RUNDE}; endGame('complete')`, fortschritt: "showScreen('fortschritt')", stats: "showScreen('stats')", settings: "showScreen('settings')",
  'mp-join': "showScreen('mp-join')", 'mp-freunde': "geheFreunde('eltern')", 'mp-gruppe': "showScreen('mp-gruppe')",
  'mp-vor': "oeffneVorDuell({ richtung: 'neu', name: 'Mia' })", 'mp-duell': "oeffneErgebnis({ id: 'x', richtung: 'neu', name: 'Mia', result: 'win', myCorrect: 5, theirCorrect: 3, myScore: 50, theirScore: 30 })",
  'mp-leaderboard': 'mpShowLeaderboard()', 'mp-challenge-send': "showScreen('mp-challenge-send')",
};
test('FK1: jede Seite hat eine Überschrift und gibt ihr den Fokus, hin und zurück', async ({ page }) => {
  test.slow();
  await alsTom(page);
  const ids = await page.evaluate(() => [...document.querySelectorAll('.screen')].map(s => s.id.replace(/^screen-/, '')));
  // Startseite: unten bei jeder Rückkehr. Runde: FK6. Space Invader: zeichnet auf eine Fläche, FK17.
  expect(ids.filter(id => !['home', 'game', 'space-invader'].includes(id)).sort()).toEqual(Object.keys(SEITEN).sort());
  for (const [id, oeffne] of Object.entries(SEITEN)) await test.step(id, async () => {
    await page.evaluate(oeffne);
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(d => d.classList.remove('active')));
    expect(await D.aktiv(page)).toBe('screen-' + id);
    await aufTitel(page);
    expect(await titel(page).evaluate(h => h.getClientRects().length)).toBeGreaterThan(0);
    await page.evaluate(() => showScreen('home'));
    await aufTitel(page, 'Rechenheld');
  });
  // Auf der Startseite steht sie nur für die Vorlesehilfe da.
  const k = await titel(page).boundingBox();
  expect(k.width * k.height).toBeLessThanOrEqual(1);
  await expect(page.locator('#screen-home').getByRole('heading', { level: 1, name: 'Rechenheld' })).toHaveCount(1);
});
test('FK1: das Formular der Gruppe ist eine eigene Seite', async ({ page }) => {
  await frischerStart(page);
  await page.evaluate(() => showScreen('mp-join'));
  await aufTitel(page, 'Freunde und Gruppe');
  await page.locator('#mp-gruppe-karte').click();
  await aufTitel(page, 'Gruppe');
  await page.locator('#screen-mp-join .zurueck-oben').click();
  await aufTitel(page, 'Freunde und Gruppe');
});

// ── FK2 und FK3: Tab nach dem Wechsel ──
const druecke = { Enter: async k => { await k.focus(); await k.press('Enter'); }, Tippen: k => k.click() };
async function tabHinUndHer(page, nachher, davor, leiste) {
  await aufTitel(page);
  await page.keyboard.press('Tab');
  // Firefox hält mit Tab auch auf Leisten, die sich seitlich rollen lassen.
  const aufLeiste = !!leiste && test.info().project.name === 'firefox' && await leiste.evaluate(l => l === document.activeElement);
  if (aufLeiste) await page.keyboard.press('Tab');
  await expect(nachher).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  if (aufLeiste) await page.keyboard.press('Shift+Tab');
  await expect(davor).toBeFocused();
}
for (const [wie, tu] of Object.entries(druecke)) for (const wann of ['sofort', 'wenn die Liste fertig ist']) {
  test(`FK2: Mia auswählen, ${wie}, ${wann}: zehnmal findet Tab in die neue Seite`, async ({ page }) => {
    test.slow();
    await alsTom(page);
    for (let i = 0; i < 10; i++) {
      await page.evaluate(() => showScreen('mp-challenge-send'));
      const mia = page.locator('#challenge-player-list button', { hasText: 'Mia' });
      await expect(mia).toBeVisible();
      if (wann !== 'sofort') await D.standDa(page);
      await tu(mia);
      await tabHinUndHer(page, page.locator('#duell-los'), page.locator('#screen-mp-vor .zurueck-oben'));
      await page.waitForTimeout(400); // Schutz vor Doppeltipps
    }
  });
}
for (const [wie, tu] of Object.entries(druecke)) {
  test(`FK3: der Knopf ist nach dem Wechsel weg, ${wie}: Einladung, Rangliste, Klasse`, async ({ page }) => {
    await alsTom(page, w => w.fordere('Mia', 'Tom'));
    await page.evaluate(() => showScreen('mp-join'));
    await tu(D.knopf(D.einladung(page, 'Mia'), 'Spielen'));
    await tabHinUndHer(page, page.locator('#duell-los'), page.locator('#screen-mp-vor .zurueck-oben'));
    await page.evaluate(() => showScreen('mp-join'));
    await tu(page.locator('#screen-mp-join .zs-karte', { hasText: 'Rangliste' }));
    await tabHinUndHer(page, page.locator('#mp-rangliste-bereiche button').first(), page.locator('#screen-mp-leaderboard .zurueck-oben-menue'), page.locator('#mp-rangliste-bereiche'));
    await page.evaluate(() => zeigeKlassenfrage());
    await tu(page.locator('#screen-klasse .klasse-btn[data-klasse="4"]'));
    await aufTitel(page, 'Rechenheld');
    await page.keyboard.press('Tab');
    await expect(page.locator('#home-klasse')).toBeFocused();
  });
}

// ── FK4: kein Rahmen ──
for (const thema of ['tag', 'nacht', 'dino', 'auto']) {
  test(`FK4: ${thema}: die Überschrift hat keinen Rahmen und ist mit Tab nicht erreichbar`, async ({ page }) => {
    test.slow();
    await alsTom(page);
    await page.evaluate(t => { state.settings.hintergrund = t; themaAnwenden(); }, thema);
    await page.keyboard.press('Tab'); // die letzte Eingabe war eine Taste
    for (const [id, oeffne] of Object.entries(SEITEN)) await test.step(id, async () => {
      await page.evaluate(oeffne);
      await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(d => d.classList.remove('active')));
      await aufTitel(page);
      expect(await titel(page).evaluate(h => { const s = getComputedStyle(h); return [s.outlineStyle, s.boxShadow]; })).toEqual(['none', 'none']);
      const n = await page.evaluate(() => document.querySelectorAll('.screen.active :is(button, input, select, summary, a[href])').length);
      for (let i = 0; i < Math.min(n + 1, 25); i++) {
        await page.keyboard.press('Tab');
        const e = await page.evaluate(() => { const a = document.activeElement; return { h1: a.tagName === 'H1', knopf: a.tagName === 'BUTTON' && !!a.closest('.screen.active'), rahmen: getComputedStyle(a).outlineStyle }; });
        expect(e.h1).toBe(false);
        if (e.knopf) expect(e.rahmen).not.toBe('none');
      }
    });
  });
}

// ── FK5: dieselbe Seite neu gezeichnet ──
test('FK5: Einladung bleibt, eine zweite kommt dazu: Fokus auf dem Nachfolger; verschwindet sie, auf der Überschrift', async ({ page }) => {
  const w = await alsTom(page, w => w.fordere('Mia', 'Tom'));
  await page.evaluate(() => showScreen('mp-join'));
  const mia = D.knopf(D.einladung(page, 'Mia'), 'Spielen');
  await mia.focus();
  await w.fordere('Ben', 'Tom');
  await page.evaluate(() => mpCheckPendingChallenges());
  await expect(D.einladung(page, 'Ben')).toBeVisible();
  await expect(mia).toBeFocused();
  w.db.prepare("UPDATE direct_challenges SET status = 'declined'").run();
  await page.evaluate(() => mpCheckPendingChallenges());
  await expect(D.einladung(page, 'Mia')).toHaveCount(0);
  await aufTitel(page, 'Freunde und Gruppe');
});
test('FK5: Startseite, „Herausfordern“ und Rangliste behalten den Knopf', async ({ page }) => {
  const w = await alsTom(page);
  await page.evaluate(() => showScreen('home'));
  await page.locator('#mp-home-card').focus();
  await w.fordere('Mia', 'Tom');
  await page.evaluate(() => mpCheckPendingChallenges());
  await expect(page.locator('#mp-home-desc')).toHaveText('Mia fordert dich heraus!');
  await expect(page.locator('#mp-home-card')).toBeFocused();
  await page.evaluate(() => { updateHomeUI(); showScreen('home'); });
  await expect(page.locator('#mp-home-card')).toBeFocused();

  await page.evaluate(() => showScreen('mp-challenge-send'));
  const mia = page.locator('#challenge-player-list button', { hasText: 'Mia' });
  await mia.focus();
  await page.evaluate(() => fuelleWen(document.getElementById('wen-gruppe'), wenGruppe, mpCheckPendingChallenges()));
  await expect(mia).toBeFocused();
  await page.evaluate(() => { duellHinweis = () => ({ text: 'Heute nicht mehr', gesperrt: true }); return fuelleWen(document.getElementById('wen-gruppe'), wenGruppe, mpCheckPendingChallenges()); });
  await expect(mia).toBeDisabled();
  await aufTitel(page, 'Herausfordern');

  await page.evaluate(() => mpShowLeaderboard());
  const plus = page.locator('#mp-rangliste-bereiche [data-bereich="plus"]');
  await plus.focus();
  await plus.press('Enter');
  await expect(plus).toHaveAttribute('aria-pressed', 'true');
  await expect(plus).toBeFocused();
});
for (const taste of ['Enter', 'NumpadEnter']) test(`FK5: gehaltenes ${taste} auf einem Reiter der Rangliste fragt den Server nur einmal`, async ({ page }) => {
  await alsTom(page);
  await page.evaluate(() => mpShowLeaderboard());
  await D.ruhig(page);
  let fragen = 0;
  page.on('request', r => { if (r.url().includes('/leaderboard/') && r.method() === 'GET') fragen++; });
  const plus = page.locator('#mp-rangliste-bereiche [data-bereich="plus"]');
  await plus.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.down(taste); // ab dem zweiten Mal e.repeat
  await page.keyboard.up(taste);
  await expect(plus).toHaveAttribute('aria-pressed', 'true');
  await D.ruhig(page);
  expect(fragen).toBe(1);
});
test('FK5: Duell-Seite: verschwindet „Anmelden“ mit dem Fokus, bekommt ihn die Überschrift', async ({ page }) => {
  await alsTom(page);
  await page.evaluate(() => oeffneDuellSeite({ id: 'x', richtung: 'antwort', name: 'Mia', ich: 5, art: 'anmelden' }, ''));
  await page.locator('#duell-anmelden').focus();
  await page.evaluate(() => fuelleOffenesDuell('laedt'));
  await expect(page.locator('#duell-anmelden')).toBeHidden();
  await aufTitel(page, 'Duell');
});
test('FK5: Einstellungen, Spiele und Dino-Album behalten den Knopf', async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => showScreen('settings'));
  const schalter = page.locator('#zusatz-wrap input').first();
  await schalter.focus();
  await schalter.press('Space');
  await expect(schalter).toBeChecked();
  await expect(schalter).toBeFocused();
  await page.evaluate(() => { state.gameSecondsLeft = 600; state.streak = 5; showScreen('spiele'); });
  const lumo = page.locator('.game-card[data-game="jnr"] button');
  await lumo.focus();
  await page.evaluate(() => renderSpieleSeite());
  await expect(lumo).toBeFocused();
  await page.evaluate(() => { state.gameSecondsLeft = 0; state.stars = 0; renderSpieleSeite(); });
  await expect(lumo).toBeDisabled();
  await aufTitel(page, 'Spiele');
  await page.evaluate(() => { state.album.eingefuehrt = true; showScreen('album'); });
  const ei = page.locator('.album-fach').nth(1);
  await ei.focus();
  await page.evaluate(() => showScreen('album'));
  await expect(page.locator('.album-fach').nth(1)).toBeFocused();
});

// ── FK6: Beginn einer Runde ──
const start = {
  'Training, Antippen': page => trainingStarten(page, 3, { anhalten: false }),
  'Blitz, Antippen': page => pmBlitzStarten(page, 'plus', { anhalten: false }),
  Marathon: async page => { await zuModus(page, 'turnier'); await page.locator('#turnier-modal .btn-primary:visible').last().click(); await laeuft(page); },
  'fortgesetzter Marathon': async page => {
    await start.Marathon(page);
    await page.locator('#pause-btn').click();
    await page.locator('#spaeter-btn').click();
    await expect(page.locator('#marathon-wartet')).toBeVisible();
    await page.locator('#marathon-wartet button').first().click();
    await laeuft(page);
  },
};
for (const [name, los] of Object.entries(start)) test(`FK6: ${name}: Fokus auf der Aufgabe, Enter und Leertaste tun nichts, Tab erreicht die Antworten`, async ({ page }) => {
  await frischerStart(page);
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  await los(page);
  await expect(page.locator('#question-text')).toBeFocused();
  expect(await page.locator('#question-text').evaluate(e => getComputedStyle(e).outlineStyle)).toBe('none');
  const vor = await page.evaluate(() => JSON.stringify([game.q.display, game.correct, game.wrong, game.active, game.pausiert]));
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  expect(await page.evaluate(() => JSON.stringify([game.q.display, game.correct, game.wrong, game.active, game.pausiert]))).toBe(vor);
  for (let i = 0; i < 3 && await wo(page) !== 'choice-0'; i++) await page.keyboard.press('Tab');
  expect(await wo(page)).toBe('choice-0');
});
test('FK6: Duell: Fokus auf der Aufgabe', async ({ page }) => {
  await alsTom(page);
  await D.fordereHeraus(page, 'Mia');
  await expect(page.locator('#question-text')).toBeFocused();
});
test('FK6: Eintippen: Fokus im Eingabefeld', async ({ page }) => {
  await frischerStart(page);
  await page.evaluate(() => { state.settings.inputMode = 'type'; saveState(); });
  await trainingStarten(page, 3, { anhalten: false });
  await expect(page.locator('#type-answer-input')).toBeFocused();
});

// ── FK7: während der Runde kein zusätzlicher Fokus. Die Listen sind auf dem Stand vor dieser Änderung gemessen. ──
const schreibeMit = page => page.evaluate(() => {
  window.__fokus = [];
  const alt = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...a) { window.__fokus.push(this.id || this.tagName); return alt.apply(this, a); };
});
const zehn = async (page, tippen) => {
  for (let i = 0; i < 10; i++) {
    await expect.poll(() => page.evaluate(() => game.active && !game.answered && !game.pausiert), { timeout: 15000 }).toBe(true);
    if (tippen) await page.evaluate(ok => { const f = document.getElementById('type-answer-input'); f.value = String(ok ? game.q.ans : game.q.ans + 1); submitTypedAnswer(); }, i % 3 !== 0);
    else await D.tippe(page, i % 3 !== 0);
  }
};
test('FK7: Antippen: zehn Aufgaben, Antwort des Servers und das Ende der Zeit', async ({ page }) => {
  test.slow();
  await alsTom(page);
  await page.evaluate(() => { state.settings.inputMode = 'tap'; });
  await pmBlitzStarten(page, 'plus', { anhalten: false });
  await schreibeMit(page);
  await zehn(page, false);
  await page.evaluate(() => mpCheckPendingChallenges());
  expect(await page.evaluate(() => window.__fokus)).toEqual([]);
  await page.evaluate(() => { game.timeLeft = 1; });
  await expect.poll(() => page.evaluate(() => game.active)).toBe(false);
  await expect.poll(() => page.evaluate(() => window.__fokus.length)).toBeGreaterThan(0); // die nächste Seite
  expect(await page.evaluate(() => window.__fokus)).toEqual(['results-title']);
});
test('FK7: Eintippen: je Aufgabe wie bisher', async ({ page }) => {
  test.slow();
  await frischerStart(page);
  await page.evaluate(() => { state.settings.inputMode = 'type'; saveState(); });
  await pmBlitzStarten(page, 'plus', { anhalten: false });
  await page.evaluate(() => { game.timeLeft = 600; });
  await schreibeMit(page);
  await zehn(page, true);
  await expect.poll(() => page.evaluate(() => !game.answered)).toBe(true);
  expect(await page.evaluate(() => window.__fokus)).toEqual(Array(20).fill('type-answer-input'));
});
test('FK7: Pause und weiter im Marathon', async ({ page }) => {
  await frischerStart(page);
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  await start.Marathon(page);
  await schreibeMit(page);
  await page.locator('#pause-btn').click();
  await page.locator('#weiter-btn').click();
  expect(await page.evaluate(() => window.__fokus)).toEqual(['weiter-btn']);
});

// ── FK8: eigene Ziele bleiben. Die übrigen Stellen prüfen album, dino-uebersicht, gruppe-verlassen, freunde-seiten,
// gruppen-loeschen, lumo-menue und fokus-stern. ──
test('FK8: zurück von „Meine Dinos“, Abmelden, Spielstand wiederherstellen', async ({ page }) => {
  await alsTom(page);
  await page.evaluate(() => { state.album.eingefuehrt = true; showScreen('album'); });
  await page.locator('#album-szene').click();
  await aufTitel(page, 'Meine Dinos');
  await page.waitForTimeout(400);
  await page.locator('#screen-dinos .zurueck-oben').click();
  await expect(page.locator('#album-szene')).toBeFocused();
  await page.evaluate(() => { mpLogout(); zeigeAnmeldeformular(); });
  await expect(page.locator('#mp-tab-join')).toBeFocused();
  await page.evaluate(() => { showScreen('settings'); oeffneSicherungDialog({ titel: 'x', zeilen: ['y'], knopf: 'Ja', ja: () => {} }); });
  await expect(page.locator('#sicherung-abbrechen')).toBeFocused();
});

// ── FK9: Dialog offen ──
test('FK9: die Seite wechselt hinter einem Dialog: Fokus bleibt darin und geht danach auf die Überschrift', async ({ page }) => {
  await alsTom(page);
  await page.evaluate(() => showScreen('settings'));
  const knopf = page.locator('#screen-settings button:visible').nth(1);
  await knopf.focus();
  await page.evaluate(() => { _sicherungKnopf = document.activeElement; oeffneSicherungDialog({ titel: 'x', zeilen: ['y'], knopf: 'Ja', ja: () => {} }); showScreen('mp-join'); });
  await expect(page.locator('#sicherung-abbrechen')).toBeFocused();
  await page.locator('#sicherung-abbrechen').press('Enter');
  await expect(D.dialog(page)).toBeHidden();
  await aufTitel(page, 'Freunde und Gruppe');
  // ein Dialog ohne eigenen Fokus
  await page.evaluate(() => { showScreen('einmaleins'); document.getElementById('blitz-modal').classList.add('active'); });
  await page.locator('#blitz-start-btn').focus();
  await page.evaluate(() => showScreen('mp-join'));
  await expect(page.locator('#blitz-start-btn')).toBeFocused();
  await page.evaluate(() => document.getElementById('blitz-modal').classList.remove('active'));
  await aufTitel(page, 'Freunde und Gruppe');
});
test('FK9: Dialog schließt auf derselben Seite, sein Knopf ist inzwischen weg: Überschrift', async ({ page }) => {
  const w = await alsTom(page, w => w.fordere('Mia', 'Tom'));
  await page.evaluate(() => showScreen('mp-join'));
  await D.knopf(D.einladung(page, 'Mia'), 'Ablehnen').press('Enter');
  await expect(D.dialog(page)).toBeVisible();
  w.db.prepare("UPDATE direct_challenges SET status = 'declined'").run();
  await page.evaluate(() => mpCheckPendingChallenges());
  await expect(D.einladung(page, 'Mia')).toHaveCount(0);
  await page.locator('#sicherung-abbrechen').press('Enter');
  await expect(D.dialog(page)).toBeHidden();
  await aufTitel(page, 'Freunde und Gruppe');
});

// ── FK10: oben beginnen, keine Bildschirmtastatur ──
for (const [width, height] of [[390, 760], [734, 343]]) test(`FK10: ${width} × ${height}: jede Seite beginnt oben, kein Eingabefeld hat den Fokus`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await alsTom(page);
  for (const [id, oeffne] of Object.entries(SEITEN)) await test.step(id, async () => {
    await page.evaluate(() => window.scrollTo(0, 99999));
    await page.evaluate(oeffne);
    expect(await page.evaluate(() => [window.scrollY, document.activeElement.tagName])).toEqual([0, 'H1']);
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay.active').forEach(d => d.classList.remove('active')); window.scrollTo(0, 99999); showScreen('home'); });
    expect(await page.evaluate(() => [window.scrollY, document.activeElement.tagName])).toEqual([0, 'H1']);
  });
});

// ── FK11: beim Öffnen kein Fokus ──
const STAENDE = {
  neu: [() => localStorage.clear(), 'screen-name'],
  'mit Spielstand': [() => {}, 'screen-home'],
  defekt: [() => localStorage.setItem('henry_einmaleins', '{kaputt'), 'screen-defekt'],
  'neues Schuljahr': [() => { const s = JSON.parse(localStorage.getItem('henry_einmaleins')); s.profil.schuljahr -= 1; s.profil.gefragtSchuljahr -= 1; localStorage.setItem('henry_einmaleins', JSON.stringify(s)); }, 'screen-schuljahr'],
};
for (const [name, [stelle, seite]] of Object.entries(STAENDE)) test(`FK11: App öffnen, ${name}: der Fokus liegt auf dem Dokument`, async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => { window.saveState = () => {}; });
  await page.evaluate(stelle);
  await page.reload();
  await expect(page.locator('#' + seite)).toBeVisible();
  expect(await wo(page)).toBe('BODY');
  await page.evaluate(() => showScreen('einmaleins'));
  await aufTitel(page);
});
test('FK11: App öffnen, ein Marathon wartet: der Fokus liegt auf dem Dokument', async ({ page }) => {
  await frischerStart(page);
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
  await start.Marathon(page);
  await page.locator('#pause-btn').click();
  await page.locator('#spaeter-btn').click();
  await page.reload();
  await expect(page.locator('#marathon-wartet')).toBeVisible();
  expect(await wo(page)).toBe('BODY');
});

// ── FK12: Ausgang des Duells ──
for (const warten of [0, 2000]) test(`FK12: Ausgang nach ${warten} ms: Fokus auf „Duell“, genau eine Ansage`, async ({ page }) => {
  const w = await alsTom(page, w => w.fordere('Mia', 'Tom'));
  await D.nimmAn(page, 'Mia');
  await D.antworte(page, 1);
  const frei = warten ? D.halte(w, p => p.endsWith('/respond')) : () => {};
  await page.evaluate(() => {
    window.__ansagen = [];
    new MutationObserver(() => { if (istOffen('mp-duell')) window.__ansagen.push(document.getElementById('duell-ausgang').textContent); })
      .observe(document.getElementById('duell-ausgang'), { childList: true });
  });
  await D.bisEnde(page);
  await expect(D.seiteDuell(page)).toBeVisible();
  await aufTitel(page, 'Duell');
  await D.laufe(page, warten);
  frei();
  await D.laufeBis(page, async () => (await page.locator('#duell-ausgang').innerText()).includes('Mia'));
  await D.ruhig(page);
  await aufTitel(page, 'Duell');
  await expect(page.locator('#duell-ausgang')).toHaveAttribute('aria-live', 'polite');
  expect((await page.evaluate(() => window.__ansagen)).filter(t => t.includes('Mia'))).toHaveLength(1);
});

// ── FK13: schnelle Wechsel ──
test('FK13: zwei Wechsel, späte Antwort der Rangliste, Doppeltipp', async ({ page }) => {
  const w = await alsTom(page);
  await page.evaluate(() => { showScreen('mp-join'); showScreen('settings'); });
  await aufTitel(page, 'Einstellungen');
  const frei = D.halte(w, p => p.includes('/leaderboard/'));
  await page.evaluate(() => { mpShowLeaderboard(); });
  await page.evaluate(() => showScreen('spiele'));
  frei();
  await expect.poll(() => w.unterwegs).toBe(0);
  await aufTitel(page, 'Spiele');
  w.stoerung = null;
  await page.evaluate(() => showScreen('mp-join'));
  await page.locator('#screen-mp-join .zs-karte', { hasText: 'Rangliste' }).dblclick();
  await expect(page.locator('#screen-mp-leaderboard')).toBeVisible();
  await aufTitel(page, '⚡ Rangliste dieser Woche');
});
test('FK13: Doppeltipp auf „Mein Code“, eine Unterseite von „Freunde“', async ({ page }) => {
  await neueFreundeWelt();
  await w.kind('Ben');
  await oeffneAls(page, 'Ben');
  await page.evaluate(() => geheFreunde('freunde'));
  await page.locator('#freunde-inhalt button', { hasText: 'Mein Code' }).dblclick();
  await aufTitel(page, 'Mein Code');
});
