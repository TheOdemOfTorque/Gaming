// Bruchrechnen, zweiter Schnitt: R3, R5 und R6 in der App (Spec „Bruchrechnen zweiter Schnitt Design“, BR7 bis BR18;
// Testfälle BZ18 bis BZ34). Aufgaben, Zeiten und Sätze prüft tests/unit/bruchrechnen-2.test.js.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');
const { uhrAnhalten, blitzMinuteAblaufen } = require('./helfer/uhr-schritte');
const S = require('../../1x1-trainer/sicherung-logic.js');
const U = require('../../1x1-trainer/unterstufe-logic.js');

const B = 'bruchrechnen', NEU = ['R3', 'R5', 'R6'];
const ZUSATZ = 'Im Bruchrechnen: 10 s, bei schweren Aufgaben 15 s';
const FAELLE = [ // Schlüssel, gelöst, Rechenweg, gestapelte Brüche darin, Zeit im Training
  ['br:k:1/2+1/3', '1/2 + 1/3 = 5/6', '1/2 = 3/6 und 1/3 = 2/6, also 3/6 + 2/6 = 5/6', 7, 8000],
  ['br:mz:2/3*4/5', '2/3 · 4/5 = 8/15', '2 · 4 = 8 und 3 · 5 = 15, also 8/15', 1, 6000],
  ['br:mn:2/3*4/5', '2/3 · 4/5 = 8/15', '2 · 4 = 8 und 3 · 5 = 15, also 8/15', 1, 6000],
  ['br:d:3/4:2/5', '3/4 : 2/5 = 15/8', 'Umdrehen und malnehmen: 3/4 · 5/2 = 15/8', 3, 6000],
];
const frage = page => page.locator('#question-text');
const weg = page => page.locator('#zwanzigerfeld');
const blatt = page => page.locator('#erklaer-modal');
const los = page => page.locator('#erklaer-los');
const ueberspringen = page => page.locator('#erklaer-ueberspringen');
// Ein frisches Blatt nimmt 500 ms keine Tipps an
const ueberspringe = async page => { await expect(page.locator('#erklaer-modal.frisch')).toHaveCount(0); await ueberspringen(page).click(); };
const lies = (page, k = 'henry_einmaleins') => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
const gesehen = async page => (await lies(page)).pm[B].gesehen || [];
const text = loc => loc.evaluate(el => {
  const k = el.cloneNode(true);
  k.querySelectorAll('.bruch').forEach(b => b.replaceWith(b.querySelector('.z').textContent + '/' + b.querySelector('.n').textContent));
  return k.textContent.replace(/\s+/g, ' ').trim();
});
const offen = page => expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered && !game.pausiert))).toBe(true);
const keineRunde = page => page.evaluate(() => !game || !game.active);

// neu: Pakete, deren Erklärung das Kind noch nicht kennt; pakete: gespeicherte Auswahl
async function start(page, { klasse = 5, eingabe = 'tap', neu = [], pakete = null, uhr = true, stand = {} } = {}) {
  if (uhr) await page.clock.install();
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"entries":[],"challenges":[]}' }));
  await frischerStart(page, { klasse });
  await page.evaluate(([m, gesehen, pakete, stand]) => {
    state.settings.inputMode = m;
    PM_BEREICHE.forEach(b => { state.pm[b].erklaert = true; });
    if (gesehen.length) state.pm.bruchrechnen.gesehen = gesehen;
    if (pakete) Object.assign(state.pm.bruchrechnen, { pakete, klasse: state.profil.klasse });
    Object.assign(state, stand);
    saveState();
  }, [eingabe, NEU.filter(p => !neu.includes(p)), pakete, stand]);
}
async function oeffne(page, modus) {
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-' + B).click();
  if (modus) await page.locator('#screen-pm .mode-card.pm-' + modus).click();
}
async function runde(page, modus, keys) {
  await oeffne(page, modus);
  if (keys) await page.evaluate(([b, keys]) => {
    const alle = keys.map(k => UnterstufeLogic.ausSchluessel(b, k, UnterstufeLogic.PAKETE_JE_BEREICH[b]));
    let i = 0;
    UnterstufeLogic.erzeugeSequenz = (_b, _p, _s, n) => Array.from({ length: n }, (_, j) => alle[j % alle.length]);
    UnterstufeLogic.erzeugeAufgabe = () => alle[i++ % alle.length];
  }, [B, keys]);
  await page.locator('#pm-start').click();
  await offen(page);
}
async function antworte(page, richtig) {
  const { idx, wert, tippen } = await page.evaluate(r => {
    const q = game.q, idx = r ? q.choices.indexOf(q.ans) : q.choices.findIndex(c => c !== q.ans);
    return { idx, wert: r ? String(q.ans) : String(q.ans).replace(/\d$/, d => (Number(d) + 1) % 10 || 1), tippen: game.inputType === 'type' };
  }, richtig);
  if (!tippen) return page.locator('#choice-' + idx).click();
  await page.locator('#type-answer-input').fill(wert);
  if (!(await page.evaluate(() => game.answered))) await page.locator('.btn-submit').click();
}
const beantwortet = page => page.evaluate(() => game.answered);
// Der offenen Erklärung die richtige Antwort geben; „Los geht's!“ steht danach da
async function loese(page, p) {
  const e = p ? U.ERKLAERUNG_PAKET[p] : U.ERKLAERUNG[B];
  await expect(page.locator('#erklaer-satz')).toHaveText(p ? e.satz : /^Bei gleichem Nenner/);
  await expect(page.locator('#erklaer-modal.frisch')).toHaveCount(0);
  await page.locator('#erklaer-antworten button', { hasText: new RegExp(`^${e.beispiel.ans}$`) }).click();
  await expect(los(page)).toBeVisible();
}
const beende = async (page, p) => { await loese(page, p); await los(page).click(); };

for (const eingabe of ['tap', 'type']) for (const modus of ['training', 'turnier']) {
  test(`BZ18: ${modus} (${eingabe}): Lösung und Rechenweg bis zur nächsten Aufgabe`, async ({ page }) => {
    await start(page, { eingabe });
    // Der Marathon endet nach drei Fehlern und stellt nie zweimal dieselben Zahlen.
    const faelle = modus === 'training' ? FAELLE : [FAELLE[0], FAELLE[1], FAELLE[3]];
    await runde(page, modus === 'turnier' ? 'marathon' : modus, faelle.map(f => f[0]));
    await uhrAnhalten(page);
    for (const [i, [, geloest, w, brueche, ms]] of faelle.entries()) {
      const zeit = modus === 'training' ? ms : 2000;
      await antworte(page, false);
      expect(await text(frage(page))).toBe(geloest);
      await expect(frage(page)).toHaveClass(/loesung/);
      expect(await text(weg(page))).toBe(w);
      await expect(weg(page).locator('.bruch')).toHaveCount(brueche);
      if (modus === 'turnier' && i === 2) break;
      await page.clock.runFor(zeit - 100);
      expect(await beantwortet(page)).toBe(true);
      await page.clock.runFor(200);
      expect(await beantwortet(page)).toBe(false);
      await expect(weg(page)).toBeHidden();
    }
  });
}

test('BZ19: im Blitz nur die Lösung, 1,5 Sekunden', async ({ page }) => {
  await start(page);
  await runde(page, 'blitz', [FAELLE[0][0], FAELLE[1][0], FAELLE[3][0]]);
  await uhrAnhalten(page);
  for (const i of [0, 1, 3]) {
    await antworte(page, false);
    expect(await text(frage(page))).toBe(FAELLE[i][1]);
    await expect(weg(page)).toBeHidden();
    await page.clock.runFor(1400);
    expect(await beantwortet(page)).toBe(true);
    await page.clock.runFor(200);
    expect(await beantwortet(page)).toBe(false);
  }
});

const LANG = ['br:d:9/10:7/10', 'br:mn:9/10*9/10', 'br:k:2/3-5/8', 'br:k:3/8+1/3', 'br:mz:7/10*9/10'];
for (const [width, height] of [[320, 568], [390, 664], [568, 320]]) for (const eingabe of ['tap', 'type']) for (const breit of [false, true]) {
  test(`BZ20, BZ21: ${width} × ${height}, ${eingabe}${breit ? ', breite Schrift' : ''}: alles bleibt im Bild`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      const vv = new EventTarget();
      Object.assign(vv, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1 });
      window.__tastatur = h => { vv.height = h; vv.dispatchEvent(new Event('resize')); };
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    });
    await start(page, { eingabe });
    if (breit) await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
    await runde(page, 'training', LANG);
    await uhrAnhalten(page);
    // Quer lässt die Bildschirmtastatur kaum Platz: Dort zählt nur, dass nichts seitlich herausragt.
    const mitTastatur = eingabe === 'type' && height > 400;
    const sicht = mitTastatur ? height - 300 : height;
    await page.evaluate(h => window.__tastatur(h), sicht);
    const passt = async sel => {
      const r = await page.evaluate(sel => {
        const seite = document.getElementById('screen-game');
        seite.scrollTop = 0;
        const k = document.querySelector('#screen-game .question-card').getBoundingClientRect();
        return { roll: Math.max(document.documentElement.scrollWidth - innerWidth, seite.scrollWidth - seite.clientWidth), teile: sel.map(s => {
          const b = document.createRange();
          b.selectNodeContents(document.querySelector(s));
          const t = b.getBoundingClientRect();
          return { s, breit: t.width, seite: Math.min(t.left - k.left, k.right - t.right), oben: t.top, unten: t.bottom };
        }) };
      }, sel);
      expect(r.roll).toBeLessThanOrEqual(0);
      for (const t of r.teile) {
        expect(t.breit, t.s).toBeGreaterThan(0);
        expect(t.seite, `${t.s} seitlich`).toBeGreaterThanOrEqual(0);
        expect(t.oben, `${t.s} oben`).toBeGreaterThanOrEqual(0);
        if (height > 400) expect(t.unten, `${t.s} unten`).toBeLessThanOrEqual(sicht - (mitTastatur ? 8 : 0));
      }
    };
    for (let i = 0; i < LANG.length; i++) {
      await passt(['#question-text']);
      if (eingabe === 'tap') for (let c = 0; c < 4; c++) await page.locator('#choice-' + c).click({ trial: true });
      await antworte(page, false);
      await passt(['#question-text', '#zwanzigerfeld']);
      await page.clock.runFor(8100);
    }
  });
}

// Zeit, nach der die offene Aufgabe übersprungen wird
async function bisWeiter(page, max = 16000) {
  await page.evaluate(() => { game.timeLeft = 60; game.uebersprungen = 0; zeigeFrage(game.q); });
  for (let ms = 100; ms <= max; ms += 100) {
    await page.clock.runFor(100);
    if (await page.evaluate(() => game.uebersprungen)) return ms;
  }
  return null;
}
const R1 = 'br:z:2/7+3/7', R3 = FAELLE[0][0], R6 = FAELLE[3][0];
for (const keys of [[R1, R3], [R3, R1]]) test(`BZ22: gemischter Blitz (${keys.join(', ')}): 10 und 15 Sekunden je Aufgabe`, async ({ page }) => {
  await start(page);
  await runde(page, 'blitz', keys);
  await uhrAnhalten(page);
  for (const k of keys) {
    expect(await page.evaluate(() => game.q.key)).toBe(k);
    expect(await bisWeiter(page)).toBe(k === R1 ? 10000 : 15000);
    await page.clock.runFor(1600);
  }
});

test('BZ23: Die eigene Wahl gilt auch für R3 und R6', async ({ page }) => {
  test.slow();
  await start(page);
  for (const [wahl, soll] of [[5000, 5000], [0, null]]) for (const key of [R3, R6]) {
    await page.evaluate(w => { state.blitzConfig.ueberspringen = w; }, wahl);
    await page.clock.resume();
    await runde(page, 'blitz', [key]);
    await uhrAnhalten(page);
    expect(await bisWeiter(page), `${key} bei ${wahl}`).toBe(soll);
    await page.locator('#runde-beenden-btn').click();
  }
});

test('BZ23: Der Satz zu den Zeiten steht in Einstellungen und Blitz-Dialog, nur ohne eigene Wahl', async ({ page }) => {
  await start(page, { uhr: false });
  const imDialog = page.locator('#pm-ueberspringen-bruchrechnen'), inEinstellungen = page.locator('#ueberspringen-bruchrechnen');
  const vorher = await lies(page);
  await oeffne(page, 'blitz');
  await expect(imDialog).toBeVisible();
  await expect(imDialog).toContainText(ZUSATZ);
  await page.evaluate(() => { schliessePMPicker(); oeffnePM('bruchrechnen'); });
  await page.locator('#screen-pm .mode-card.pm-training').click();
  await expect(imDialog).toBeHidden();
  await page.evaluate(() => { schliessePMPicker(); oeffnePM('brueche'); });
  await page.locator('#screen-pm .mode-card.pm-blitz').click();
  await expect(imDialog).toBeHidden();
  await page.evaluate(() => { schliessePMPicker(); showScreen('settings'); populateSettings(); });
  await expect(inEinstellungen).toBeVisible();
  await expect(inEinstellungen).toHaveText(ZUSATZ);
  expect(await lies(page)).toEqual(vorher);
  await page.locator('#ueberspringen-seg .seg-btn', { hasText: '8 s' }).click();
  await expect(inEinstellungen).toBeHidden();
  await oeffne(page, 'blitz');
  await expect(imDialog).toBeHidden();
});

test('BZ24: Vorlese-Knopf und Ansage nennen die Aufgabe, im Blitz nach dem Fehler nur die Zahl', async ({ page }) => {
  await page.addInitScript(() => {
    window.__gesagt = [];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speaking: false, pending: false, cancel() {}, getVoices: () => [], speak(u) { window.__gesagt.push(u.text); } } });
  });
  await start(page);
  await runde(page, 'training', FAELLE.map(f => f[0]));
  await uhrAnhalten(page);
  const ansage = page.locator('#ansage');
  const GELOEST = ['ein Halb plus ein Drittel gleich 5 Sechstel', '2 Drittel mal 4 Fünftel gleich 8 Fünfzehntel', '2 Drittel mal 4 Fünftel gleich 8 Fünfzehntel',
    '3 Viertel geteilt durch 2 Fünftel gleich 15 Achtel'];
  for (const [i, [key, , , , ms]] of FAELLE.entries()) {
    const satz = U.vorlesText(U.ausSchluessel(B, key, U.PAKETE_JE_BEREICH[B]).display);
    await page.locator('#frage-vorlesen').click();
    expect(await page.evaluate(() => window.__gesagt.pop())).toContain(satz);
    await antworte(page, false);
    await expect(ansage).toHaveText(`Leider nicht. ${GELOEST[i]}.`);
    await page.clock.runFor(ms + 100);
  }
  await page.locator('#runde-beenden-btn').click();
  await page.clock.resume();
  await runde(page, 'blitz', [R3, R6]);
  await uhrAnhalten(page);
  await antworte(page, false);
  await page.clock.runFor(1600);
  const nachher = await ansage.textContent();
  expect(nachher).toContain('5');
  expect(nachher).not.toContain('also');
  expect(nachher).toContain(U.vorlesText(U.ausSchluessel(B, R6, U.PAKETE_JE_BEREICH[B]).display));
});

const WEGE = { // Start einer Runde mit R3
  Training: async page => { await oeffne(page, 'training'); await page.locator('#pm-start').click(); },
  Blitz: async page => { await oeffne(page, 'blitz'); await page.locator('#pm-start').click(); },
  Marathon: async page => { await oeffne(page, 'marathon'); await page.locator('#pm-start').click(); },
  Album: page => page.evaluate(() => { showScreen('album'); uebeEi('bruchrechnen:R3'); }),
};
for (const [name, los1] of Object.entries(WEGE)) test(`BZ25: erster Start mit R3 (${name}): erst die Erklärung, dann die Antwortart, danach nie wieder`, async ({ page }) => {
  await start(page, { neu: ['R3'], pakete: name === 'Album' ? null : ['R3'], eingabe: 'both' });
  const antwortart = page.locator('#input-type-modal');
  await los1(page);
  await expect(blatt(page)).toBeVisible();
  await expect(antwortart).toBeHidden();
  const e = U.ERKLAERUNG_PAKET.R3;
  await expect(page.locator('#erklaer-satz')).toHaveText(e.satz);
  expect(await text(page.locator('#erklaer-frage'))).toBe('1/2 + 1/3 = □/6');
  expect((await page.locator('#erklaer-antworten button').allTextContents()).sort()).toEqual(['2', '4', '5', '6']);
  await expect(los(page)).toBeHidden();
  await expect(page.locator('#erklaer-modal.frisch')).toHaveCount(0);
  await page.locator('#erklaer-antworten button', { hasText: /^2$/ }).click();
  expect(await text(page.locator('#erklaer-weg'))).toBe(e.beispiel.weg);
  await expect(los(page)).toBeHidden();
  await page.clock.runFor(3000);
  expect(await keineRunde(page)).toBe(true);
  expect(await gesehen(page)).not.toContain('R3');
  await beende(page, 'R3');
  await expect(blatt(page)).toBeHidden();
  await expect(antwortart).toBeVisible();
  expect(await keineRunde(page)).toBe(true);
  await page.clock.runFor(600);
  await antwortart.getByText('Antippen').click();
  await offen(page);
  expect(await page.evaluate(() => [game.pakete, game.bereich, game.qCount])).toEqual([['R3'], B, 0]);
  await page.locator('#runde-beenden-btn').click();
  for (const neuGeladen of [false, true]) {
    if (neuGeladen) { await page.reload(); await expect(page.locator('#screen-home')).toBeVisible(); }
    await los1(page);
    await expect(antwortart).toBeVisible();
    await expect(blatt(page)).toBeHidden();
    await page.evaluate(() => abbrechenEingabeart());
  }
});

test('BZ25: auch „Nochmal“ zeigt eine Erklärung, die noch fehlt', async ({ page }) => {
  await start(page, { pakete: ['R3'] });
  await runde(page, 'training');
  await page.evaluate(() => { endGame('done'); state.pm.bruchrechnen.gesehen = []; });
  await expect(page.locator('#screen-results')).toBeVisible();
  await page.evaluate(() => playAgain());
  await expect(blatt(page)).toBeVisible();
  await beende(page, 'R3');
  await offen(page);
});

test('BZ26: drei neue Typen: nacheinander in der Reihenfolge R3, R5, R6', async ({ page }) => {
  await start(page, { neu: NEU, pakete: ['R1', 'R6', 'R5', 'R3'] });
  await oeffne(page, 'blitz');
  await page.locator('#pm-start').click();
  for (const [i, p] of NEU.entries()) {
    expect(await keineRunde(page)).toBe(true);
    await beende(page, p);
    expect(await gesehen(page)).toEqual(NEU.slice(0, i + 1));
  }
  await expect(blatt(page)).toBeHidden();
  await offen(page);
});

test('BZ26: „Überspringen“ beim ersten überspringt alle und startet die Runde', async ({ page }) => {
  await start(page, { neu: NEU, pakete: ['R1', 'R3', 'R5', 'R6'] });
  await oeffne(page, 'training');
  await page.locator('#pm-start').click();
  await expect(page.locator('#erklaer-satz')).toHaveText(U.ERKLAERUNG_PAKET.R3.satz);
  await ueberspringe(page);
  await expect(blatt(page)).toBeHidden();
  await offen(page);
  expect(await gesehen(page)).toEqual(NEU);
});

test('BZ27: Neuladen: die offene Erklärung kommt wieder, die beendete nicht', async ({ page }) => {
  await start(page, { neu: ['R3', 'R5'], pakete: ['R3', 'R5'], uhr: false });
  const los1 = async () => { await oeffne(page, 'training'); await page.locator('#pm-start').click(); };
  const neu = async () => { await page.reload(); await expect(page.locator('#screen-home')).toBeVisible(); };
  await los1();
  await loese(page, 'R3'); // gelöst, aber nicht beendet
  await neu();
  await los1();
  await beende(page, 'R3');
  await expect(page.locator('#erklaer-satz')).toHaveText(U.ERKLAERUNG_PAKET.R5.satz);
  await neu();
  await los1();
  await beende(page, 'R5');
  await offen(page);
});

for (const [was, sel] of [['Los geht’s', '#erklaer-los'], ['Überspringen', '#erklaer-ueberspringen']]) for (const womit of ['Doppeltipp', 'Enter']) {
  test(`BZ28: ${womit} auf „${was}“: genau eine Runde, keine Antwort gezählt`, async ({ page }) => {
    await start(page, { neu: ['R3'], pakete: ['R3'], uhr: false });
    await page.evaluate(() => { window.__runden = 0; const alt = window._doStartGame; window._doStartGame = (...a) => { window.__runden++; return alt(...a); }; });
    await oeffne(page, 'training');
    await page.locator('#pm-start').click();
    await loese(page, 'R3');
    const k = page.locator(sel);
    if (womit === 'Enter') { await k.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); }
    else { const b = await k.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.click(x, y); await page.mouse.click(x, y); }
    await offen(page);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => [window.__runden, game.correct + game.wrong, game.answered])).toEqual([1, 0, false]);
    expect(await page.evaluate(() => document.activeElement.id)).toBe('question-text');
  });
}
test('BZ28: Doppeltipp zwischen zwei Erklärungen überspringt die zweite nicht; Escape bewirkt nichts', async ({ page }) => {
  await start(page, { neu: ['R3', 'R5'], pakete: ['R3', 'R5'] });
  await oeffne(page, 'training');
  await page.locator('#pm-start').click();
  await expect(blatt(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(blatt(page)).toBeVisible();
  expect([await keineRunde(page), await gesehen(page)]).toEqual([true, ['R6']]);
  await loese(page, 'R3');
  await uhrAnhalten(page); // Der Schutz vor Doppeltipps endet nach 500 ms
  const b = await los(page).boundingBox(), hier = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.click(...hier);
  await page.mouse.click(...hier);
  // Das Blatt fährt neu herein. Steht es, liegt „Überspringen“ weiter oben als eben „Los geht's!“.
  await page.evaluate(() => Promise.all(document.querySelector('#erklaer-modal .modal-sheet').getAnimations().map(a => a.finished)));
  const u = await ueberspringen(page).boundingBox();
  await page.mouse.click(u.x + u.width / 2, u.y + u.height / 2);
  await expect(page.locator('#erklaer-satz')).toHaveText(U.ERKLAERUNG_PAKET.R5.satz);
  expect(await gesehen(page)).toEqual(['R6', 'R3']);
  expect(await page.evaluate(() => document.activeElement.id || document.activeElement.outerHTML.slice(0, 80))).toBe('erklaer-titel');
  await page.clock.resume();
  await beende(page, 'R5');
  await offen(page);
});

for (const [name, los1] of [['Startknopf', WEGE.Blitz], ['Dino-Album', WEGE.Album]]) test(`BZ28: Doppeltipp beim Start (${name}): Der zweite Tipp löst nichts im Blatt aus`, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 }); // Hier liegt „Überspringen“ unter dem Startknopf
  await start(page, { neu: NEU, pakete: NEU });
  await uhrAnhalten(page); // Der Schutz endet nach 500 ms
  await los1(page);
  await page.evaluate(() => Promise.all(document.querySelector('#erklaer-modal .modal-sheet').getAnimations().map(a => a.finished)));
  for (const sel of ['#erklaer-antworten button >> nth=0', '#erklaer-ueberspringen']) {
    const b = await page.locator(sel).boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  }
  await expect(blatt(page)).toBeVisible();
  await expect(page.locator('#erklaer-weg')).toHaveText('');
  expect([await keineRunde(page), await gesehen(page)]).toEqual([true, []]);
  expect(await page.evaluate(() => document.activeElement.id)).toBe('erklaer-titel');
});

test('BZ29: Mit R1, R2 und R4 kommt nichts Neues; „?“ zeigt vier nacheinander', async ({ page }) => {
  await start(page, { neu: NEU });
  for (const modus of ['training', 'blitz', 'marathon']) {
    await runde(page, modus);
    await expect(blatt(page)).toBeHidden();
    await page.locator('#runde-beenden-btn').click();
  }
  await page.evaluate(() => { localStorage.removeItem('henry_marathon_bruchrechnen'); });
  await oeffne(page);
  await page.locator('#pm-hilfe').click();
  await beende(page, null);
  for (const p of NEU) await beende(page, p);
  await expect(blatt(page)).toBeHidden();
  expect(await keineRunde(page)).toBe(true);
  await page.locator('#pm-hilfe').click();
  await beende(page, null);
  await ueberspringe(page);
  await expect(blatt(page)).toBeHidden();
  expect(await keineRunde(page)).toBe(true);
  await expect(page.locator('#screen-pm')).toBeVisible();
});

test('BZ29: „Überspringen“ über „?“ merkt nur, was zu sehen war', async ({ page }) => {
  await start(page, { neu: NEU, pakete: ['R3'] });
  await oeffne(page);
  await page.locator('#pm-hilfe').click();
  await ueberspringe(page);
  await expect(blatt(page)).toBeHidden();
  expect(await gesehen(page)).toEqual([]);
  await page.locator('#screen-pm .mode-card.pm-training').click();
  await page.locator('#pm-start').click();
  await expect(page.locator('#erklaer-satz')).toHaveText(U.ERKLAERUNG_PAKET.R3.satz);
});

test('BZ30: Neue Typen stehen unter „Mehr Aufgaben“ und sind nie von selbst gewählt', async ({ page }) => {
  await start(page, { uhr: false });
  const pakete = sel => page.locator(sel).evaluateAll(l => l.map(b => b.dataset.paket));
  const dialog = async () => {
    await oeffne(page, 'training');
    const r = [await pakete('#pm-pakete .paket-btn'), await pakete('#pm-pakete-mehr .paket-btn'), await pakete('#pm-modal .paket-btn.selected')];
    await page.evaluate(() => schliessePMPicker());
    return r;
  };
  expect(await dialog()).toEqual([['R1', 'R2', 'R4'], NEU, ['R1', 'R2', 'R4']]);
  await page.evaluate(() => { Object.assign(state.pm.bruchrechnen, { pakete: ['R1'], klasse: 5 }); saveState(); });
  expect((await dialog())[2]).toEqual(['R1']);
  await page.evaluate(() => { setzeKlasse(4); state.profil.zusatz = ['unterstufe']; saveState(); });
  for (const p of (await dialog())[2]) expect(NEU).not.toContain(p);
  await page.evaluate(() => { setzeKlasse(5); });
  for (const p of (await dialog())[2]) expect(NEU).not.toContain(p);
});

for (const pakete of [['R3'], ['R5'], ['R6'], ['R1', 'R2', 'R3', 'R4', 'R5', 'R6']]) test(`BZ31: ${pakete.join(', ')}: Training, Blitz und Marathon ganz durch`, async ({ page }) => {
  test.slow();
  await start(page, { pakete });
  await runde(page, 'training');
  await uhrAnhalten(page);
  for (let i = 0; i < 10; i++) { await page.clock.runFor(2000); await antworte(page, true); await page.clock.runFor(700); }
  await expect(page.locator('#screen-results')).toBeVisible();
  let s = await lies(page);
  expect(Object.values(s.pm[B].stats).reduce((n, x) => n + x.correct, 0)).toBe(10);
  await page.clock.resume();
  await runde(page, 'blitz');
  await antworte(page, true);
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  await blitzMinuteAblaufen(page);
  expect((await lies(page)).pm[B].blitzRekord).toBe(1);
  await page.clock.resume();
  await runde(page, 'marathon');
  await antworte(page, true);
  await expect.poll(() => page.evaluate(() => game.qCount)).toBe(1);
  for (let i = 0; i < 3; i++) { await offen(page); await antworte(page, false); }
  await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
  s = await lies(page);
  expect(s.pm[B].marathonRekord).toBe(1);
  const erlaubt = Object.keys(s.pm[B].stats).map(k => U.ausSchluessel(B, k, pakete));
  expect(erlaubt).not.toContain(null);
});

test('BZ31: Ein wartender Marathon geht ohne Erklärung mit seiner Aufgabe weiter', async ({ page }) => {
  await start(page, { neu: NEU });
  await runde(page, 'marathon');
  await antworte(page, true);
  await expect.poll(() => page.evaluate(() => game.qCount)).toBe(1);
  await offen(page);
  const display = await page.evaluate(() => game.q.display);
  await page.locator('#pause-btn').click();
  await page.locator('#spaeter-btn').click();
  await page.evaluate(() => { state.pm.bruchrechnen.pakete = ['R3']; saveState(); });
  await page.reload();
  await page.evaluate(() => setzeMarathonFort('bruchrechnen'));
  await expect(page.locator('#screen-game')).toBeVisible();
  await expect(blatt(page)).toBeHidden();
  expect(await page.evaluate(() => game.q.display)).toBe(display);
});

test('BZ32: Sichern und Wiederherstellen behalten Statistik, Eier und gesehene Erklärungen', async ({ page }) => {
  await start(page, { uhr: false, neu: ['R6'], pakete: ['R3'] });
  await page.evaluate(() => {
    state.pm.bruchrechnen.stats['br:k:1/2+1/3'] = { correct: 3, wrong: 1, box: 2, consecutiveCorrect: 1 };
    state.album = { eingefuehrt: true, faecher: { 'bruchrechnen:R3': { punkte: ['a', 'b'], tag: null, heute: 0, da: null } } };
    saveState();
  });
  await page.reload();
  const vorher = await lies(page);
  expect(vorher.pm[B].gesehen).toEqual(['R3', 'R5']);
  const datei = JSON.stringify(S.baueSicherung(vorher, () => null, { appVersion: '2.21', jetzt: new Date() }));
  await frischerStart(page, { klasse: 5 });
  expect(await gesehen(page)).toEqual([]);
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  const wahl = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Spielstand wiederherstellen', exact: true }).click();
  await (await wahl).setFiles({ name: 'sicherung.txt', mimeType: 'text/plain', buffer: Buffer.from(datei) });
  await page.locator('#sicherung-ja').click();
  await expect(page.locator('#screen-home')).toBeVisible();
  await expect.poll(() => page.evaluate(() => state.pm.bruchrechnen.pakete)).toEqual(['R3']);
  const s = await lies(page);
  expect(s.pm[B]).toEqual(vorher.pm[B]);
  expect(s.album).toEqual(vorher.album);
});

test('BZ33: Album mit 50 Dinos aus 2.21: „50 von 53“, die alten bleiben, das neue Ei schlüpft', async ({ page }) => {
  await start(page, { uhr: false });
  await page.evaluate(neu => {
    const ids = AlbumLogic.sichtbareEier(inhalte(), state.album).filter(id => !neu.includes(id));
    const fach = da => ({ punkte: Array.from({ length: 10 }, (_, i) => 'x' + i), tag: null, heute: 0, da });
    state.album = { eingefuehrt: true, faecher: Object.fromEntries(ids.map(id => [id, fach('2026-12-28')])) };
    state.album.faecher['bruchrechnen:R3'] = fach(null);
    saveState();
  }, NEU.map(p => B + ':' + p));
  await page.reload();
  await page.evaluate(() => oeffneAlbum());
  await expect(page.locator('#album-kopf')).toContainText('50 von 53');
  await expect(page.locator('#album-naechstes')).toHaveAttribute('data-ei', 'bruchrechnen:R3');
  expect(await page.evaluate(() => dinoVon('bruchrechnen:R4')[0])).toBe('Cryolophosaurus');
  expect(await page.evaluate(() => {
    const ohneId = svg => svg.replace(/ek\d+/g, 'ek');
    return ohneId(eiBild('bruchrechnen:R4', 0)) === ohneId(DINOS.ei('bruchrechnen', 2, 0));
  })).toBe(true);
  await page.locator('#album-naechstes').click();
  const schluepfen = page.locator('#schluepfen');
  await expect(schluepfen).toBeVisible();
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(450); await page.locator('#schluepf-ei').click(); }
  const name = await page.evaluate(() => dinoVon('bruchrechnen:R3')[0]);
  await expect(schluepfen).toContainText(name);
  await expect.poll(async () => !!(await lies(page)).album.faecher['bruchrechnen:R3'].da).toBe(true);
});

test('BZ34: Einmaleins-Runden zeigen keine Erklärung', async ({ page }) => {
  await start(page, { neu: NEU, pakete: NEU });
  await page.evaluate(() => startGame('blitz'));
  await offen(page);
  await expect(blatt(page)).toBeHidden();
  expect(await page.evaluate(() => game.bereich)).toBe('einmaleins');
});
