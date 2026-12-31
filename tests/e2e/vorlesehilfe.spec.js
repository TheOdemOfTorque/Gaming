// Was die Vorlesehilfe in einer Runde ansagt, was Auswahlknöpfe und Felder ihr melden (VH1 bis VH15).
// VH10 (Takt, Punkte und Bild wie vorher) wurde beim Bau einmal verglichen, VH11 prüft FK7 in fokus-wechsel.spec.js.
// Spec: Vault dev/gaming/specs/Befunde der UI-Prüfung beheben Design.md (UB14 bis UB18).
const { test, expect } = require('./fixtures');
const D = require('./helfer/duell');
const { frischerStart } = require('./helfer/start');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { neueFreundeWelt, oeffneAls } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });

// ── Mitschrift: jede Änderung in einem Ansagebereich, mit der Uhrzeit der Seite ──
const schreibeMit = page => page.evaluate(() => {
  window.__ansagen = [];
  new MutationObserver(liste => {
    const bereiche = new Set();
    for (const m of liste) {
      // Jede Ansage der Runde ist ein neues Element: einzeln zählen, auch zwei im selben Schritt.
      if (m.target.id === 'ansage') { for (const k of m.addedNodes) if (k.nodeType === 1) window.__ansagen.push({ text: k.textContent.trim(), um: performance.now() }); continue; }
      if (m.type === 'childList' && !m.addedNodes.length) continue; // Entferntes wird nicht vorgelesen
      const e = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const b = e && e.closest('[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"]');
      if (b) bereiche.add(b);
    }
    for (const b of bereiche) { const text = b.textContent.trim(); if (text) window.__ansagen.push({ text, um: performance.now() }); }
  }).observe(document.body, { childList: true, characterData: true, subtree: true });
});
const ansagen = page => page.evaluate(() => window.__ansagen.splice(0).map(a => a.text));
const gesprochen = page => page.evaluate(() => AnsageLogic.aufgabe(game.q.display));
const loesung = page => page.evaluate(() => AnsageLogic.loesung(game.q));
const zahl = page => page.evaluate(() => UnterstufeLogic.vorlesText(UnterstufeLogic.formatZahl(game.q.ans)));
const beschriftung = page => page.locator('#question-text').getAttribute('aria-label');

async function bereit(page, { klasse = 5 } = {}) {
  await page.clock.install({ time: new Date() });
  await frischerStart(page, { klasse });
  await page.evaluate(() => { state.changelogSeenVersion = '999.0'; state.blitzConfig.verdecken = 0; state.blitzConfig.ueberspringen = 0; saveState(); });
  await uhrAnhalten(page);
  await schreibeMit(page);
}
const starte = (page, mode, { tippen = false, bereich = 'einmaleins', pakete } = {}) => page.evaluate(([m, t, b, p]) => {
  if (p) state.pm[b].pakete = p;
  _doStartGame(m, m === 'training' && b === 'einmaleins' ? [7] : null, t ? 'type' : 'tap', b);
}, [mode, tippen, bereich, pakete]);
// Beantwortet die offene Aufgabe mit dem Knopf oder mit Eintippen.
const antworte = (page, ok) => page.evaluate(ja => {
  if (game.inputType === 'tap') return document.getElementById('choice-' + game.q.choices.findIndex(c => (c === game.q.ans) === ja)).click();
  document.getElementById('type-answer-input').value = String(ja ? game.q.ans : game.q.ans + 1).replace('.', kommaEingabe() ? ',' : '.');
  document.querySelector('#type-input-wrap .btn-submit').click();
}, ok);
const weiter = page => page.clock.runFor(4100); // länger als jede Rückmeldung außer im Bruchrechnen

// ── VH1 und VH2: Rückmeldung ──
for (const mode of ['training', 'turnier']) for (const tippen of [false, true]) {
  test(`VH1: ${mode}, ${tippen ? 'Eintippen' : 'Antippen'}: Rückmeldung einmal, dann die nächste Aufgabe`, async ({ page }) => {
    await bereit(page);
    await starte(page, mode, { tippen });
    await ansagen(page);
    await antworte(page, true);
    expect(await ansagen(page)).toEqual(['Richtig.']);
    await weiter(page);
    expect(await ansagen(page)).toEqual([await gesprochen(page)]);
    await antworte(page, false);
    expect(await loesung(page)).toMatch(/^\d+ (mal|geteilt durch) \d+ gleich \d+$/);
    expect(await ansagen(page)).toEqual([`Leider nicht. ${await loesung(page)}.`]);
    await weiter(page);
    expect(await ansagen(page)).toEqual([await gesprochen(page)]);
  });
}
test('VH2, VH5: Blitz: Rückmeldung und nächste Aufgabe in einer Ansage, zehnmal', async ({ page }) => {
  await bereit(page);
  await starte(page, 'blitz');
  for (let i = 0; i < 10; i++) {
    const ok = i % 3 !== 1, falsch = `Nein, ${await zahl(page)}.`;
    await antworte(page, ok);
    expect(await ansagen(page)).toEqual([]);
    await page.clock.runFor(1600);
    expect(await ansagen(page)).toEqual([`${ok ? 'Richtig.' : falsch} ${await gesprochen(page)}`]);
  }
});
test('VH2: Blitz: zu langsam', async ({ page }) => {
  await bereit(page);
  await page.evaluate(() => { state.blitzConfig.ueberspringen = 3000; });
  await starte(page, 'blitz');
  const text = `Zu langsam, ${await zahl(page)}.`;
  await page.clock.runFor(3000);
  expect(await ansagen(page)).toEqual([]);
  await page.clock.runFor(1600);
  expect(await ansagen(page)).toEqual([`${text} ${await gesprochen(page)}`]);
});
test('VH2: Blitz mit Lücke nennt nur die gesuchte Zahl', async ({ page }) => {
  await bereit(page);
  await starte(page, 'blitz', { bereich: 'komma', pakete: ['D4'] });
  expect(await page.evaluate(() => game.q.display)).toContain('□');
  const ans = await zahl(page);
  expect(ans).toMatch(/^0 Komma \d/);
  await antworte(page, false);
  await weiter(page);
  expect(await ansagen(page)).toEqual([`Nein, ${ans}. ${await gesprochen(page)}`]);
});

// ── VH3 und VH4 im Browser: jedes Paket einmal. Den Wortlaut von je 200 Aufgaben prüft ansage-logic.test.js. ──
test('VH3, VH4: jedes Paket: vollständige Lösung, Aufgabe wie beim Knopf „Aufgabe vorlesen“', async ({ page }) => {
  test.slow();
  await page.addInitScript(() => {
    window.__knopf = [];
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => [], cancel() {}, addEventListener() {},
      speak(u) { window.__knopf.push(u.text.replace(/\s+/g, ' ').trim()); if (u.onstart) u.onstart(); if (u.onend) u.onend(); } } });
  });
  await bereit(page);
  const pakete = await page.evaluate(() => Object.keys(PAKET_BEREICHE).flatMap(b => paketeVon(b).map(p => [b, p])));
  expect(pakete.length).toBeGreaterThan(30);
  for (const [bereich, paket] of pakete) await test.step(`${bereich} ${paket}`, async () => {
    await starte(page, 'training', { bereich, pakete: [paket] });
    await page.evaluate(() => document.getElementById('frage-vorlesen').click());
    expect(await page.evaluate(() => window.__knopf.splice(0))).toEqual([await gesprochen(page)]);
    expect(await beschriftung(page)).toBe(await gesprochen(page));
    await ansagen(page);
    await antworte(page, false);
    const [text, ...rest] = await ansagen(page);
    expect(rest).toEqual([]);
    expect(text).toBe(`Leider nicht. ${await loesung(page)}.`);
    expect(text).not.toMatch(/[□_×÷·²/%−]|wie viel/);
    await page.evaluate(() => quitGame());
  });
});

// ── VH5a: die erste Aufgabe ──
for (const mode of ['training', 'turnier', 'blitz']) test(`VH5a: ${mode}: die erste Aufgabe ist genau einmal zu hören`, async ({ page }) => {
  await bereit(page);
  await starte(page, mode);
  await expect(page.locator('#question-text')).toBeFocused();
  expect(await ansagen(page)).toEqual([]);
  expect(await beschriftung(page)).toBe(await gesprochen(page));
  await expect(page.getByRole('group', { name: await gesprochen(page), exact: true })).toBeFocused();
  await page.evaluate(() => quitGame());
  await starte(page, mode, { tippen: true });
  await expect(page.locator('#type-answer-input')).toBeFocused();
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
});
test('VH5a: fortgesetzter Marathon', async ({ page }) => {
  await bereit(page);
  for (const tippen of [false, true]) for (const beantwortet of [false, true]) {
    await starte(page, 'turnier', { tippen });
    if (beantwortet) await antworte(page, true); // dann wartet nach „Später“ eine neue Aufgabe
    await page.evaluate(() => { pauseMarathon(); spaeterMarathon(); });
    await ansagen(page);
    await page.evaluate(() => marathonWeiterspielen('einmaleins'));
    await expect(page.locator(tippen ? '#type-answer-input' : '#question-text')).toBeFocused();
    expect(await ansagen(page)).toEqual(tippen ? [await gesprochen(page)] : []);
    await page.evaluate(() => quitGame());
  }
});

test('VH5a: Marathon nach dem Neuladen', async ({ page }) => {
  await bereit(page);
  await starte(page, 'turnier', { tippen: true });
  await page.reload();
  await expect(page.locator('#weiter-btn')).toBeVisible();
  await schreibeMit(page);
  await page.locator('#weiter-btn').click();
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
});

test('VH6: gleicher Text zweimal hintereinander wird zweimal angesagt', async ({ page }) => {
  await bereit(page);
  await starte(page, 'training');
  await page.evaluate(() => { game.sequence = game.sequence.map(() => ({ a: 7, b: 8 })); });
  await ansagen(page);
  for (let i = 0; i < 3; i++) {
    await antworte(page, true);
    expect(await ansagen(page)).toEqual(['Richtig.']);
    await weiter(page);
    const text = await ansagen(page);
    expect(text).toHaveLength(1);
    if (await page.evaluate(() => game.q.rechenart === 'mult')) expect(text).toEqual(['7 mal 8']);
  }
  await starte(page, 'blitz');
  await page.evaluate(() => { makeQuestion = () => ({ a: 7, b: 8, ans: 56, display: '7 × 8 = ?', choices: [56, 1, 2, 3] }); });
  for (let i = 0; i < 3; i++) {
    await antworte(page, true);
    await weiter(page);
    expect(await ansagen(page)).toEqual(['Richtig. 7 mal 8']);
  }
});

// ── VH7: Pause und Rückfrage ──
test('VH7: Pause im Marathon', async ({ page }) => {
  await bereit(page);
  await starte(page, 'turnier');
  await page.locator('#pause-btn').click();
  await weiter(page);
  expect(await ansagen(page)).toEqual([]);
  await page.locator('#weiter-btn').click();
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
  // Gleich wieder Pause: Die verdeckte Aufgabe steht auch im Ansagebereich nicht mehr.
  await page.locator('#pause-btn').click();
  await expect(page.locator('#ansage')).toHaveText('');
  await page.locator('#weiter-btn').click();
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
  // In der Pause wird die nächste Aufgabe fällig.
  await antworte(page, true);
  await page.locator('#pause-btn').click();
  await weiter(page);
  expect(await ansagen(page)).toEqual(['Richtig.']);
  await page.locator('#weiter-btn').click();
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
  // Weiter, bevor sie fällig ist: Die beantwortete Aufgabe kommt nicht noch einmal.
  await antworte(page, true);
  await page.locator('#pause-btn').click();
  await page.locator('#weiter-btn').click();
  expect(await ansagen(page)).toEqual(['Richtig.']);
  await weiter(page);
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
});
test('VH2, VH5, VH7, VH8: Duell: Ansagen, Rückfrage „Runde beenden“ und das Ende', async ({ page }) => {
  test.slow();
  const w = await D.gruppe();
  await w.fordere('Mia', 'Tom');
  await D.oeffne(page, w, 'Tom');
  await D.standDa(page);
  await D.nimmAn(page, 'Mia');
  await schreibeMit(page);
  expect(await beschriftung(page)).toBe(await gesprochen(page));
  for (let i = 0; i < 10; i++) {
    const ok = i % 4 !== 1, falsch = `Nein, ${await zahl(page)}.`;
    await D.antworte(page, 1, ok);
    expect(await ansagen(page)).toEqual([`${ok ? 'Richtig.' : falsch} ${await gesprochen(page)}`]);
  }
  // Die nächste Aufgabe wird fällig, während die Rückfrage offen ist.
  await D.tippe(page, true);
  await page.locator('#runde-beenden-btn').click();
  await D.laufe(page, 3500);
  expect(await ansagen(page)).toEqual([]);
  await D.knopf(D.dialog(page), 'Weiterspielen').click();
  expect(await ansagen(page)).toEqual([`Richtig. ${await gesprochen(page)}`]);
  // Rückfrage bei offener Aufgabe
  await page.locator('#runde-beenden-btn').click();
  await D.laufe(page, 600);
  expect(await ansagen(page)).toEqual([]);
  await D.knopf(D.dialog(page), 'Weiterspielen').click();
  expect(await ansagen(page)).toEqual([await gesprochen(page)]);
  await page.locator('#runde-beenden-btn').click();
  await expect(page.locator('#ansage')).toHaveText('');
  await D.laufe(page, 600);
  await D.knopf(D.dialog(page), 'Weiterspielen').click();
  await ansagen(page);
  // Zeit um, während die letzte Rückmeldung wartet
  const text = `Nein, ${await zahl(page)}.`;
  await D.tippe(page, false);
  await page.evaluate(() => endGame('timeout'));
  expect((await ansagen(page)).filter(t => t === text)).toHaveLength(1);
  await D.laufe(page, 4000);
  expect((await ansagen(page)).filter(t => / mal |geteilt|Richtig|Nein/.test(t))).toEqual([]);
});

// ── VH8: Ende der Runde ──
const ohneAufgabe = async (page, erwartet) => {
  await weiter(page);
  expect((await ansagen(page)).filter(t => / mal | geteilt |^(Richtig|Nein|Leider)/.test(t))).toEqual(erwartet);
};
test('VH8: nach dem Ende kommt keine Aufgabe mehr, die letzte Rückmeldung schon', async ({ page }) => {
  await bereit(page);
  await starte(page, 'training');
  await page.evaluate(() => { game.qCount = game.sequence.length - 1; });
  await antworte(page, true);
  await ohneAufgabe(page, ['Richtig.']);
  expect(await page.evaluate(() => game.active)).toBe(false);

  await starte(page, 'turnier');
  await page.evaluate(() => { game.lives = 1; });
  const falsch = `Leider nicht. ${await loesung(page)}.`;
  await antworte(page, false);
  await ohneAufgabe(page, [falsch]);
  expect(await page.evaluate(() => game.active)).toBe(false);

  for (const ende of ["endGame('timeout')", 'quitGame()']) await test.step(ende, async () => {
    await starte(page, 'blitz');
    await antworte(page, true);
    await page.evaluate(ende);
    await ohneAufgabe(page, ['Richtig.']);
    await starte(page, 'blitz'); // ohne Antwort
    await page.evaluate(ende);
    await ohneAufgabe(page, []);
  });
  // Eine neue Runde erbt nichts, und eine verlassene Aufgabe bleibt nicht stehen.
  for (const ende of ["endGame('timeout')", 'quitGame()']) {
    await starte(page, 'blitz', { tippen: true });
    expect(await ansagen(page)).toEqual([await gesprochen(page)]);
    await page.evaluate(ende);
    await expect(page.locator('#ansage')).toHaveText('');
    await ansagen(page);
  }
});

test('VH9: verdeckte Aufgabe: keine zusätzliche Ansage, das Bildzeichen wird nicht vorgelesen', async ({ page }) => {
  await bereit(page);
  await page.evaluate(() => { state.blitzConfig.verdecken = 500; });
  await starte(page, 'blitz');
  await page.clock.runFor(600);
  await expect(page.locator('#question-text')).toHaveText('🙈');
  expect(await ansagen(page)).toEqual([]);
  expect(await beschriftung(page)).toBe(await gesprochen(page));
});
test('Der Ansagebereich nimmt keinen Platz ein und leert sich', async ({ page }) => {
  await bereit(page);
  await starte(page, 'training', { tippen: true });
  const k = await page.locator('#ansage').boundingBox();
  expect(k.width * k.height).toBeLessThanOrEqual(1);
  // Auch die Seite wird nicht höher, sonst ließe sie sich um einen Pixel schieben.
  const hoehe = () => page.evaluate(() => document.documentElement.scrollHeight);
  const mit = await hoehe();
  await page.locator('#ansage').evaluate(e => { e.style.display = 'none'; });
  expect(mit).toBe(await hoehe());
  await page.locator('#ansage').evaluate(e => { e.style.display = ''; });
  await page.clock.runFor(10000);
  await expect(page.locator('#ansage')).toHaveText('');
});

// ── VH12: Auswahlknöpfe ──
const GRUPPEN = {
  '#klasse-seg': 'active', '#hintergrund-seg': 'active', '#verdecken-seg': 'active', '#ueberspringen-seg': 'active',
  '#rechenart-mode-seg': 'active', '#input-mode-seg': 'active',
  '#training-rechenart-toggle': 'active-training', '#blitz-rechenart-toggle': 'active-blitz', '#turnier-rechenart-toggle': 'active-turnier',
  '#blitz-verdecken-toggle': 'active-blitz', '#pm-verdecken-toggle': 'active-blitz',
  '#reihe-grid': 'selected', '#blitz-reihe-grid': 'selected',
};
const stand = (page, auswahl) => page.locator(auswahl).evaluateAll((bs, k) => bs.map(b => [b.getAttribute('aria-pressed'), String(b.classList.contains(k))]),
  GRUPPEN[auswahl.split(' ')[0]] || 'selected');
async function stimmt(page, auswahl, gewaehlt) {
  const s = await stand(page, auswahl);
  expect(s.length).toBeGreaterThan(0);
  for (const [gemeldet, sichtbar] of s) expect(gemeldet, auswahl).toBe(sichtbar);
  if (gewaehlt != null) expect(s.map(x => x[0]).indexOf('true'), auswahl).toBe(gewaehlt);
}
async function schalteDurch(page, gruppe, oeffne) {
  await page.evaluate(oeffne);
  const n = await page.locator(gruppe + ' button').count();
  for (let i = 0; i < n; i++) {
    await page.locator(gruppe + ' button').nth(i).click();
    await stimmt(page, gruppe + ' button', i);
    expect((await stand(page, gruppe + ' button')).filter(s => s[0] === 'true')).toHaveLength(1);
  }
  await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(d => d.classList.remove('active')));
  await page.evaluate(oeffne);
  await stimmt(page, gruppe + ' button', n - 1);
}
test('VH12: Einstellungen', async ({ page }) => {
  await frischerStart(page, { klasse: 4 });
  for (const g of ['#hintergrund-seg', '#verdecken-seg', '#ueberspringen-seg', '#rechenart-mode-seg', '#input-mode-seg', '#klasse-seg']) await schalteDurch(page, g, "showScreen('settings')");
  await page.reload();
  await page.evaluate(() => showScreen('settings'));
  for (const g of ['#hintergrund-seg', '#verdecken-seg', '#ueberspringen-seg', '#rechenart-mode-seg', '#input-mode-seg', '#klasse-seg']) await stimmt(page, g + ' button', await page.locator(g + ' button').count() - 1);
});
test('VH12: Klassenwahl beim Start', async ({ page }) => {
  await frischerStart(page, { klasse: 3 });
  await page.evaluate(() => zeigeKlassenfrage());
  expect(await page.locator('#screen-klasse .klasse-btn').evaluateAll(bs => bs.map(b => b.getAttribute('aria-pressed')))).toEqual(['false', 'false', 'true', 'false', 'false']);
  await page.evaluate(() => { state.profil.klasse = null; zeigeKlassenfrage(); });
  expect(await page.locator('#screen-klasse .klasse-btn').evaluateAll(bs => bs.map(b => b.getAttribute('aria-pressed')))).toEqual(Array(5).fill('false'));
});
test('VH12: Rechenart und „Aufgabe verdecken“ in den Blättern', async ({ page }) => {
  await frischerStart(page, { klasse: 4 });
  await page.evaluate(() => { state.settings.rechenart = 'both'; });
  await schalteDurch(page, '#training-rechenart-toggle', 'showTrainingPicker()');
  await page.evaluate(() => closeTrainingModal());
  await schalteDurch(page, '#blitz-rechenart-toggle', 'showBlitzPicker()');
  await schalteDurch(page, '#blitz-verdecken-toggle', 'showBlitzPicker()');
  await page.evaluate(() => closeBlitzModal());
  await schalteDurch(page, '#turnier-rechenart-toggle', 'showTurnierPicker()');
  await page.evaluate(() => closeTurnierModal());
  await page.evaluate(() => oeffnePM('plus'));
  await page.locator('#screen-pm .mode-card.pm-blitz').click();
  for (let i = 0; i < 4; i++) { await page.locator('#pm-verdecken-toggle button').nth(i).click(); await stimmt(page, '#pm-verdecken-toggle button', i); }
});
for (const [name, oeffne, raster, alle] of [['Training', 'showTrainingPicker()', '#reihe-grid', '#training-alle-btn'], ['Blitz', 'showBlitzPicker()', '#blitz-reihe-grid', '#blitz-alle-btn']]) {
  test(`VH12: ${name}: Reihen und „Alle Reihen“`, async ({ page }) => {
    await frischerStart(page, { klasse: 3 });
    await page.evaluate(oeffne);
    const pruefe = async alleAn => {
      await stimmt(page, raster + ' button');
      await stimmt(page, alle);
      expect(await page.locator(alle).getAttribute('aria-pressed')).toBe(String(alleAn));
    };
    await page.locator(alle).click();
    await pruefe(true);
    await page.locator(raster + ' button').nth(2).click();
    await pruefe(false);
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(d => d.classList.remove('active')));
    await page.reload();
    await page.evaluate(oeffne);
    await pruefe(false);
    await page.locator(raster + ' button').nth(2).click(); // die letzte fällt weg
    await pruefe(true);
    const n = await page.locator(raster + ' button').count();
    for (let i = 0; i < n; i++) { // alle einzeln, auch die letzte kommt dazu
      await page.locator(raster + ' button').nth(i).click();
      await pruefe(await page.locator(alle).evaluate(b => b.classList.contains('selected')));
    }
  });
}

// ── VH13 bis VH15: Felder ──
const SEITEN = ['album', 'defekt', 'dinos', 'einmaleins', 'fortschritt', 'game', 'home', 'klasse', 'mp-challenge-send', 'mp-duell', 'mp-freunde', 'mp-gruppe',
  'mp-join', 'mp-leaderboard', 'mp-vor', 'name', 'pm', 'results', 'schuljahr', 'settings', 'space-invader', 'spiele', 'stats'];
const DIALOGE = ['album-hilfe', 'blitz-modal', 'changelog-modal', 'datenschutz-dialog', 'dev-panel-modal', 'ei-blatt', 'erklaer-modal', 'input-type-modal', 'loeschen-dialog', 'pm-modal',
  'reihe-detail-modal', 'schluepfen', 'sicherung-dialog', 'star-expired-modal', 'steckbrief', 'training-modal', 'turnier-modal', 'verlassen-dialog'];
const FREUNDE = ['anmelden', 'eingeben', 'eltern', 'elterncode', 'freunde', 'keincode', 'meincode', 'spitzname', 'verwalten'];
// Alle Felder auf der Seite, auch in gerade geschlossenen Blättern. Nur dauerhaft versteckte (hidden) zählen nicht.
const ohneNamen = page => page.evaluate(() => {
  const name = f => {
    const ids = (f.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    if (ids.length) return ids.map(i => document.getElementById(i)?.textContent || '').join(' ').trim();
    return (f.getAttribute('aria-label') || [...(f.labels || [])].map(l => l.textContent).join(' ')).trim();
  };
  return [...document.querySelectorAll('input:not([type="hidden"]), select, textarea, [role="switch"], [role="checkbox"], [role="textbox"], [contenteditable="true"]')]
    .filter(f => !f.hidden && !name(f)).map(f => f.id || f.outerHTML.slice(0, 80));
});
test('VH13: jedes Feld und jeder Schalter hat einen Namen, auf allen Seiten und in allen Dialogen', async ({ page }) => {
  test.slow();
  await neueFreundeWelt();
  await oeffneAls(page, 'Mia', { klasse: 1 });
  const da = await page.evaluate(() => [[...document.querySelectorAll('.screen')].map(s => s.id.replace(/^screen-/, '')).sort(),
    [...document.querySelectorAll('.modal-overlay')].map(s => s.id).sort(), Object.keys(FREUNDE_SEITEN).sort()]);
  // Neu dazugekommen? Dann hier eintragen und unten öffnen, falls sie Felder erst beim Öffnen baut.
  expect(da).toEqual([[...SEITEN], [...DIALOGE], [...FREUNDE]]);
  expect(await ohneNamen(page)).toEqual([]);
  for (const klasse of [1, 2, 3, 4, 5]) {
    await page.evaluate(k => { setzeKlasse(k); showScreen('settings'); }, klasse);
    expect(await ohneNamen(page), 'Einstellungen, Klasse ' + klasse).toEqual([]);
  }
  for (const s of FREUNDE) await test.step(s, async () => {
    // Der Inhalt jeder Seite, gleich welche gerade erlaubt ist.
    await page.evaluate(id => { showScreen('mp-freunde'); document.getElementById('screen-mp-freunde').insertAdjacentHTML('beforeend', `<div id="probe">${FREUNDE_SEITEN[id].html()}</div>`); }, s);
    expect(await ohneNamen(page), s).toEqual([]);
    await page.evaluate(() => document.getElementById('probe')?.remove());
  });
  for (const s of ['mp-join', 'mp-gruppe', 'mp-challenge-send', 'stats', 'spiele', 'album']) {
    await page.evaluate(id => showScreen(id), s);
    expect(await ohneNamen(page), s).toEqual([]);
  }
});
test('VH14: die Namen entsprechen dem sichtbaren Text', async ({ page }) => {
  await frischerStart(page, { klasse: 1 });
  await page.evaluate(() => showScreen('name'));
  await expect(page.locator('#name-input')).toHaveAccessibleName('Wie heißt du?');
  await page.evaluate(() => showScreen('settings'));
  await expect(page.locator('#settings-name-input')).toHaveAccessibleName('Dein Name');
  const zusatz = page.locator('#zusatz-wrap input');
  const zeilen = await page.locator('#zusatz-wrap .settings-row').allInnerTexts();
  expect(zeilen.length).toBeGreaterThan(1);
  for (let i = 0; i < zeilen.length; i++) await expect(zusatz.nth(i)).toHaveAccessibleName(zeilen[i].trim());
  await page.evaluate(() => { setzeKlasse(4); showScreen('settings'); });
  await expect(page.locator('#toggle-grosses1x1')).toHaveAccessibleName('Großes 1×1');
  await page.evaluate(() => { _doStartGame('training', [7], 'type'); });
  await expect(page.locator('#type-answer-input')).toHaveAccessibleName('Antwort');
  await page.evaluate(() => { quitGame(); showScreen('mp-join'); });
  for (const [id, name] of [['mp-join-code', 'Gruppen-Code'], ['mp-join-nick', 'Dein Spitzname'], ['mp-join-pin', 'PIN wählen (4 Ziffern)'],
    ['mp-login-code', 'Gruppen-Code'], ['mp-login-nick', 'Spitzname'], ['mp-login-pin', 'PIN']]) {
    expect(await page.locator('#' + id).evaluate(f => [...f.labels].map(l => l.textContent).join())).toBe(name);
  }
});
test('VH15: Gegenprobe: ein Feld ohne Namen und eines nur mit Platzhalter fallen auf', async ({ page }) => {
  await frischerStart(page);
  await page.evaluate(() => document.getElementById('screen-home').insertAdjacentHTML('beforeend', '<input id="ohne"><input id="platzhalter" placeholder="Name">'));
  expect(await ohneNamen(page)).toEqual(expect.arrayContaining(['ohne', 'platzhalter']));
});
