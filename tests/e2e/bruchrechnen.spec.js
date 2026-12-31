// Bruchrechnen in der App (Spec „Bruchrechnen Design“, R-7 bis R-16; Testfälle RB1 bis RB13).
// Aufgaben, Schlüssel und Rechenwege prüft tests/unit/bruchrechnen.test.js.
const { test, expect } = require('./fixtures');
const { frischerStart } = require('./helfer/start');
const { uhrAnhalten, blitzMinuteAblaufen } = require('./helfer/uhr-schritte');
const { neueUmgebung } = require('../unit/helfer/worker-d1');

const B = 'bruchrechnen';
const FAELLE = [ // Aufgabe, gelöst, Rechenweg, Zahl der gestapelten Brüche darin
  ['br:z:2/7+3/7', '2/7 + 3/7 = 5/7', '2 + 3 = 5, der Nenner 7 bleibt gleich', 0],
  ['br:n:2/7+3/7', '2/7 + 3/7 = 5/7', '2 + 3 = 5, der Nenner 7 bleibt gleich', 0],
  ['br:e:1/2+1/4', '1/2 + 1/4 = 3/4', '1/2 = 2/4, also 2/4 + 1/4 = 3/4', 5],
  ['br:v:3/4:20', '3/4 von 20 = 15', '20 : 4 = 5, dann 5 · 3 = 15', 0],
  ['br:v:1/4:20', '1/4 von 20 = 5', '20 : 4 = 5', 0],
];
const frage = page => page.locator('#question-text');
const weg = page => page.locator('#zwanzigerfeld');
const lies = (page, k) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
// Text eines Elements, gestapelte Brüche als z/n
const text = loc => loc.evaluate(el => {
  const k = el.cloneNode(true);
  k.querySelectorAll('.bruch').forEach(b => b.replaceWith(b.querySelector('.z').textContent + '/' + b.querySelector('.n').textContent));
  return k.textContent.replace(/\s+/g, ' ').trim();
});

async function start(page, { klasse = 5, eingabe = 'tap', uhr = true } = {}) {
  if (uhr) await page.clock.install();
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"entries":[],"challenges":[]}' }));
  await frischerStart(page, { klasse });
  await page.evaluate(m => {
    state.settings.inputMode = m;
    PM_BEREICHE.forEach(b => { state.pm[b].erklaert = true; });
    saveState();
  }, eingabe);
}
// Runde starten; keys: genau diese Aufgaben der Reihe nach (sonst Zufall)
async function runde(page, modus, { bereich = B, keys } = {}) {
  await page.evaluate(() => showScreen('home'));
  await page.locator('#kachel-' + bereich).click();
  if (keys) await page.evaluate(([b, keys]) => {
    const alle = keys.map(k => UnterstufeLogic.ausSchluessel(b, k, UnterstufeLogic.PAKETE_JE_BEREICH[b]));
    let i = 0;
    UnterstufeLogic.erzeugeSequenz = (_b, _p, _s, n) => Array.from({ length: n }, (_, j) => alle[j % alle.length]);
    UnterstufeLogic.erzeugeAufgabe = () => alle[i++ % alle.length];
  }, [bereich, keys]);
  await page.locator('#screen-pm .mode-card.pm-' + modus).click();
  await page.locator('#pm-start').click();
  await offen(page);
}
const offen = page => expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered && !game.pausiert))).toBe(true);
async function antworte(page, richtig) {
  const { idx, wert, tippen } = await page.evaluate(r => {
    const q = game.q, idx = r ? q.choices.indexOf(q.ans) : q.choices.findIndex(c => c !== q.ans);
    // Eintippen: gleich viele Ziffern wie die Lösung, sonst schickt die App zu früh ab
    const falsch = String(q.ans).replace(/\d$/, d => (Number(d) + 1) % 10 || 1);
    return { idx, wert: r ? String(q.ans) : falsch, tippen: game.inputType === 'type' };
  }, richtig);
  if (!tippen) return page.locator('#choice-' + idx).click();
  await page.locator('#type-answer-input').fill(wert);
  if (!(await page.evaluate(() => game.answered))) await page.locator('.btn-submit').click();
}
const nummer = page => page.evaluate(() => game.qCount);
const beantwortet = page => page.evaluate(() => game.answered);

for (const eingabe of ['tap', 'type']) {
  test(`RB1: Training (${eingabe}): Lösung und Rechenweg stehen 6 Sekunden`, async ({ page }) => {
    await start(page, { eingabe });
    await runde(page, 'training', { keys: FAELLE.map(f => f[0]) });
    await uhrAnhalten(page);
    for (const [, geloest, w, brueche] of FAELLE) {
      await expect(weg(page)).toBeHidden();
      await antworte(page, false);
      expect(await text(frage(page))).toBe(geloest);
      await expect(frage(page)).toHaveClass(/loesung/);
      expect(await text(weg(page))).toBe(w);
      await expect(weg(page)).toBeVisible();
      await expect(weg(page).locator('.bruch')).toHaveCount(brueche);
      await page.clock.runFor(5900);
      expect(await beantwortet(page)).toBe(true);
      await page.clock.runFor(200);
      expect(await beantwortet(page)).toBe(false);
    }
    await antworte(page, true);
    await expect(weg(page)).toBeHidden();
  });
}

test('RB2: Marathon 2 Sekunden mit Rechenweg, Blitz 1,5 Sekunden nur mit Lösung', async ({ page }) => {
  await start(page);
  // Marathon und Blitz stellen nie zweimal nacheinander dieselben Zahlen: „Nenner gesucht“ auslassen.
  const faelle = [FAELLE[0], FAELLE[2], FAELLE[3]];
  for (const [modus, ms, mitWeg] of [['marathon', 2000, true], ['blitz', 1500, false]]) {
    await page.clock.resume();
    await runde(page, modus, { keys: faelle.map(f => f[0]) });
    await uhrAnhalten(page);
    for (const [, geloest, w] of faelle.slice(0, 2)) {
      await antworte(page, false);
      expect(await text(frage(page))).toBe(geloest);
      if (mitWeg) expect(await text(weg(page))).toBe(w); else await expect(weg(page)).toBeHidden();
      await page.clock.runFor(ms - 100);
      expect(await beantwortet(page)).toBe(true);
      await page.clock.runFor(200);
      expect(await beantwortet(page)).toBe(false);
    }
    await page.locator('#runde-beenden-btn').click();
  }
});

test('RB3: andere Bereiche: 4 Sekunden, kein Rechenweg', async ({ page }) => {
  await start(page);
  for (const bereich of ['quadrat', 'komma', 'brueche', 'dezimalbrueche', 'plus', 'minus']) {
    await page.clock.resume();
    await runde(page, 'training', { bereich });
    await uhrAnhalten(page);
    await antworte(page, false);
    // Plus und Minus zeigen bis 20 wie bisher das Zwanzigerfeld mit Punkten.
    expect(await page.evaluate(() => { const z = document.getElementById('zwanzigerfeld'); return z.hidden || !!z.querySelector('.zf-punkt'); }), bereich).toBe(true);
    await page.clock.runFor(3900);
    expect(await beantwortet(page), bereich).toBe(true);
    await page.clock.runFor(200);
    expect(await beantwortet(page), bereich).toBe(false);
    await page.locator('#runde-beenden-btn').click();
  }
});

// Wann verdeckt und wann übersprungen wird (ms, null = nie bis 12 s)
async function blitzZeiten(page, bereich) {
  await page.clock.resume();
  await runde(page, 'blitz', { bereich });
  await uhrAnhalten(page);
  // Die Uhr lief bis zum Anhalten weiter: Verdecken und Überspringen ab jetzt neu planen.
  await page.evaluate(() => { game.timeLeft = 60; zeigeFrage(game.q); });
  let verdeckt = null, weiter = null;
  for (let ms = 100; ms <= 12000 && weiter === null; ms += 100) {
    await page.clock.runFor(100);
    const s = await page.evaluate(() => ({ v: document.getElementById('question-text').classList.contains('verdeckt'), w: game.uebersprungen || 0 }));
    if (s.v && verdeckt === null) verdeckt = ms;
    if (s.w) weiter = ms;
  }
  await page.locator('#runde-beenden-btn').click();
  return [verdeckt, weiter];
}
const waehle = (page, verdecken, ueberspringen) => page.evaluate(([v, u]) => { Object.assign(state.blitzConfig, { verdecken: v, ueberspringen: u }); saveState(); }, [verdecken, ueberspringen]);

test('RB4, RB5: Blitz-Zeiten ohne und mit eigener Wahl', async ({ page }) => {
  test.setTimeout(120000);
  await start(page);
  expect(await blitzZeiten(page, B)).toEqual([null, 10000]);
  expect(await blitzZeiten(page, 'brueche')).toEqual([1000, 5000]);
  await waehle(page, 2000, null);
  expect(await blitzZeiten(page, B)).toEqual([2000, 10000]);
  await waehle(page, null, 3000);
  expect(await blitzZeiten(page, B)).toEqual([null, 3000]);
  await waehle(page, 0, 0);
  expect(await blitzZeiten(page, B)).toEqual([null, null]);
});

test('RB6: Dialog und Einstellungen zeigen die Werte und speichern beim Öffnen nichts', async ({ page }) => {
  await start(page, { uhr: false });
  const markiert = async () => [await page.locator('#pm-verdecken-toggle .active-blitz').allTextContents(),
    await page.locator('#verdecken-seg .active').allTextContents(), await page.locator('#ueberspringen-seg .active').allTextContents()].map(l => l.join());
  const dialog = async bereich => {
    await page.evaluate(b => { showScreen('home'); oeffnePM(b); }, bereich);
    await page.locator('#screen-pm .mode-card.pm-blitz').click();
    const m = (await markiert())[0];
    await page.locator('#pm-modal .btn-secondary', { hasText: 'Abbrechen' }).click();
    return m;
  };
  const einstellungen = async () => { await page.evaluate(() => { showScreen('settings'); populateSettings(); }); return (await markiert()).slice(1); };
  const v = page.locator('#verdecken-bruchrechnen'), u = page.locator('#ueberspringen-bruchrechnen');

  expect(await dialog(B)).toBe('Aus');
  expect(await dialog('brueche')).toBe('1 s');
  expect(await dialog(B)).toBe('Aus');
  expect(await einstellungen()).toEqual(['1 s', '5 s']);
  await expect(v).toHaveText('Im Bruchrechnen: aus');
  await expect(u).toHaveText('Im Bruchrechnen: 10 s, bei schweren Aufgaben 15 s');
  await expect(v).toBeVisible();
  await expect(u).toBeVisible();
  const cfg = await page.evaluate(() => [state.blitzConfig.verdecken, state.blitzConfig.ueberspringen]);
  expect(cfg.map(x => x ?? null)).toEqual([null, null]);

  // Eigene Wahl: gilt überall, der Zusatz verschwindet je Einstellung.
  await page.locator('#verdecken-seg .seg-btn', { hasText: '2 s' }).click();
  await expect(v).toBeHidden();
  await expect(u).toBeVisible();
  await page.locator('#ueberspringen-seg .seg-btn', { hasText: '8 s' }).click();
  await expect(u).toBeHidden();
  expect(await dialog(B)).toBe('2 s');
  // Im Dialog gewählt gilt es ebenso
  await page.evaluate(() => { state.blitzConfig.verdecken = null; oeffnePM('bruchrechnen'); });
  await page.locator('#screen-pm .mode-card.pm-blitz').click();
  await page.locator('#pm-verdecken-toggle .rechenart-btn', { hasText: '0,5 s' }).click();
  expect((await markiert())[0]).toBe('0,5 s');
});

test('RB6: Wer das Bruchrechnen nicht sieht, bekommt keinen Zusatz in den Einstellungen', async ({ page }) => {
  await start(page, { klasse: 3, uhr: false });
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  await expect(page.locator('#verdecken-bruchrechnen')).toBeHidden();
  await expect(page.locator('#ueberspringen-bruchrechnen')).toBeHidden();
  // Schalter „Klasse 5 und 6“ an: der Zusatz erscheint sofort
  await page.locator('#zusatz-wrap label.toggle:has(input[data-zusatz="unterstufe"])').click();
  await expect(page.locator('#verdecken-bruchrechnen')).toBeVisible();
});

const LANG = ['br:z:11/12-10/12', 'br:n:11/12-10/12', 'br:e:5/6-5/12', 'br:e:5/12+1/2', 'br:v:11/12:96', 'br:v:7/10:100'];
for (const [w, h] of [[390, 844], [320, 568]]) for (const eingabe of ['tap', 'type']) {
  test(`RB7: ${w} × ${h}, ${eingabe === 'tap' ? 'Antippen' : 'Eintippen'}: Aufgabe, Lösung und Rechenweg passen in die Karte`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => {
      const vv = new EventTarget();
      Object.assign(vv, { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1 });
      window.__tastatur = hoehe => { vv.height = hoehe; vv.dispatchEvent(new Event('resize')); };
      Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    });
    await start(page);
    const passt = async (unten, sel) => {
      const r = await page.evaluate(sel => {
        // Ohne Rollen: Safari und Chromium schieben das Eingabefeld ins Bild, Firefox nicht immer.
        document.getElementById('screen-game').scrollTop = 0;
        const k = document.querySelector('#screen-game .question-card').getBoundingClientRect();
        return sel.map(s => {
          const el = document.querySelector(s), bereich = document.createRange();
          bereich.selectNodeContents(el);
          const t = bereich.getBoundingClientRect();
          return { s, breit: t.width > 0, links: t.left - k.left, rechts: k.right - t.right, oben: t.top, unten: t.bottom, karteUnten: k.bottom };
        });
      }, sel);
      for (const x of r) {
        expect(x.breit, x.s).toBe(true);
        expect(Math.min(x.links, x.rechts), `${x.s} seitlich`).toBeGreaterThanOrEqual(0);
        expect(x.oben, `${x.s} oben`).toBeGreaterThanOrEqual(0);
        // 8 px Reserve bis zur Tastatur: Firefox zeichnete dieselben Zeilen auf GitHub 5 px tiefer.
        expect(x.unten, `${x.s} unten`).toBeLessThanOrEqual(Math.min(x.karteUnten, unten - 8));
      }
    };
    for (const modus of ['training', 'marathon']) {
      await page.evaluate(m => { state.settings.inputMode = m; }, eingabe);
      await page.evaluate(() => window.__tastatur(innerHeight));
      await page.clock.resume();
      await runde(page, modus, { keys: LANG });
      await uhrAnhalten(page);
      const hoehe = eingabe === 'type' ? h - 300 : h;
      await page.evaluate(x => window.__tastatur(x), hoehe);
      for (let i = 0; i < (modus === 'marathon' ? 2 : LANG.length); i++) {
        await passt(hoehe, ['#question-text']);
        await antworte(page, false);
        await passt(hoehe, ['#question-text', '#zwanzigerfeld']);
        await page.clock.runFor(6100);
      }
      await page.evaluate(() => window.__tastatur(innerHeight));
      await page.locator('#runde-beenden-btn').click();
    }
  });
}

test('RB8: Erklärung beim ersten Öffnen, danach nur über „?“', async ({ page }) => {
  await frischerStart(page, { klasse: 5 });
  await page.locator('#kachel-bruchrechnen').click();
  const erkl = page.locator('#erklaer-modal');
  await expect(erkl).toBeVisible();
  expect(await text(page.locator('#erklaer-satz'))).toBe('Bei gleichem Nenner rechnest du nur mit den Zählern, der Nenner bleibt: 2/7 + 3/7 = 5/7. Passt ein Nenner noch nicht, erweitere erst: 1/2 + 1/4 = 2/4 + 1/4 = 3/4. Ein Bruch von einer Zahl: erst durch den Nenner teilen, dann mal den Zähler nehmen. 3/4 von 20 sind 15, denn 20 : 4 = 5 und 5 · 3 = 15.');
  expect(await text(page.locator('#erklaer-frage'))).toBe('1/2 + 1/4 = □/4');
  expect((await page.locator('#erklaer-antworten button').allTextContents()).sort()).toEqual(['1', '2', '3', '4']);
  await page.locator('#erklaer-antworten button', { hasText: /^2$/ }).click();
  expect(await text(page.locator('#erklaer-weg'))).toBe('1/2 = 2/4, also 2/4 + 1/4 = 3/4');
  await page.locator('#erklaer-antworten button', { hasText: /^3$/ }).click();
  await page.locator('#erklaer-los').click();
  await expect(erkl).toBeHidden();
  await page.locator('#screen-pm .zurueck-btn').click();
  await page.locator('#kachel-bruchrechnen').click();
  await expect(page.locator('#pm-titel')).toHaveText('Bruchrechnen');
  await expect(erkl).toBeHidden();
  await page.locator('#pm-hilfe').click();
  await expect(erkl).toBeVisible();
  await page.locator('#erklaer-ueberspringen').click();
  await expect(erkl).toBeHidden();
});

test('RB9: Startseite: fünf Kacheln, die fünfte so breit wie zwei, nur für die richtigen Klassen', async ({ page }) => {
  for (const klasse of [1, 2, 3, 4]) {
    await frischerStart(page, { klasse });
    await expect(page.locator('#kachel-bruchrechnen'), `Klasse ${klasse}`).toBeHidden();
  }
  // Bis Nunito geladen ist, steht die Ersatzschrift da (font-display: swap). Sie ist je nach Gerät breiter.
  for (const [breite, ersatz] of [[390], [320], [320, true]]) {
    await page.setViewportSize({ width: breite, height: 844 });
    await frischerStart(page, { klasse: 5 });
    await page.evaluate(() => document.fonts.ready);
    if (ersatz) await page.addStyleTag({ content: '#hub-unterstufe * { font-family: "DejaVu Sans", Verdana, sans-serif !important; }' });
    const k = await page.locator('#hub-unterstufe .rechen-kachel').evaluateAll(l => l.map(e => {
      const r = e.getBoundingClientRect(), z = e.querySelector('.rechen-zeichen');
      return { wort: e.querySelector('.rechen-wort').textContent, x: r.left, rechts: r.right, breit: r.width, passt: z.scrollWidth <= z.clientWidth + 1 && e.scrollWidth <= e.clientWidth };
    }));
    expect(k.map(x => x.wort)).toEqual(['Quadratzahlen', 'Dezimalzahlen', 'Brüche', 'Bruchrechnen', 'Dezimalbrüche']);
    if (!ersatz) expect(k.every(x => x.passt)).toBe(true);
    expect(Math.abs(k[4].x - k[0].x)).toBeLessThan(1);
    expect(Math.abs(k[4].rechts - k[1].rechts)).toBeLessThan(1);
    expect(Math.abs(k[3].breit - k[0].breit)).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
  await expect(page.locator('#kachel-bruchrechnen .rechen-zeichen')).toHaveText('¼ + ½');
});

test('RB10: Training, Blitz und Marathon speichern alles, der Marathon in „Brüche“ bleibt', async ({ page }) => {
  await start(page);
  await runde(page, 'marathon', { bereich: 'brueche' });
  await antworte(page, true);
  await expect.poll(() => nummer(page)).toBe(1);
  await offen(page);
  await page.locator('#pause-btn').click();
  await page.locator('#spaeter-btn').click();
  const wartend = await lies(page, 'henry_marathon_brueche');

  // Training: die drei Pakete sind gewählt
  await page.evaluate(() => { showScreen('home'); oeffnePM('bruchrechnen'); });
  await page.locator('#screen-pm .mode-card.pm-training').click();
  expect(await page.locator('#pm-modal .paket-btn.selected').evaluateAll(b => b.map(x => x.dataset.paket))).toEqual(['R1', 'R2', 'R4']);
  await page.locator('#pm-start').click();
  await offen(page);
  await expect(page.locator('#spiel-kopf')).toHaveText('¼ + ½ Bruchrechnen · Training');
  await uhrAnhalten(page);
  for (let i = 0; i < 10; i++) { await page.clock.runFor(2000); await antworte(page, true); await page.clock.runFor(700); }
  await expect(page.locator('#screen-results')).toBeVisible();
  let s = await lies(page, 'henry_einmaleins');
  expect(s.xp).toBeGreaterThan(0);
  expect(s.streak).toBe(1);
  expect(s.uebungSek).toBeGreaterThanOrEqual(19);
  expect(Object.values(s.pm[B].stats).reduce((n, x) => n + x.correct, 0)).toBe(10);
  expect(Object.keys(s.pm[B].stats).every(k => /^br:/.test(k))).toBe(true);

  await page.clock.resume();
  await runde(page, 'blitz');
  await antworte(page, true);
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  await blitzMinuteAblaufen(page);
  s = await lies(page, 'henry_einmaleins');
  expect(s.pm[B].blitzRekord).toBe(1);

  await page.clock.resume();
  await runde(page, 'marathon');
  await antworte(page, true);
  await expect.poll(() => nummer(page)).toBe(1);
  await offen(page);
  const display = await page.evaluate(() => game.q.display);
  expect((await lies(page, 'henry_marathon_bruchrechnen')).bereich).toBe(B);
  await page.reload();
  await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
  expect(await page.evaluate(() => [game.bereich, game.q.display])).toEqual([B, display]);
  await page.locator('#weiter-btn').click();
  await offen(page);
  for (let i = 0; i < 3; i++) { await offen(page); await antworte(page, false); }
  await expect(page.locator('#screen-results')).toBeVisible({ timeout: 10000 });
  s = await lies(page, 'henry_einmaleins');
  expect(s.pm[B].marathonRekord).toBe(1);
  expect(await lies(page, 'henry_marathon_bruchrechnen')).toBeNull();
  expect(await lies(page, 'henry_marathon_brueche')).toEqual(wartend);
});

// Blitz-Runde als angemeldetes Kind; behandle beantwortet die Anfragen
async function blitzMitServer(page, behandle, token) {
  await page.route('**/api/**', behandle);
  await page.evaluate(t => { Object.assign(state.mp, { enabled: true, nickname: 'Mia', groupCode: 'TEST-0001', token: t }); saveState(); }, token);
  await runde(page, 'blitz');
  await antworte(page, true);
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
  await blitzMinuteAblaufen(page);
  await page.clock.runFor(1600);
  await expect(page.locator('#screen-mp-leaderboard')).toBeVisible();
}

test('RB11: Die Blitz-Runde kommt über den echten Server-Code in den Reiter „Bruchrechnen“', async ({ page }) => {
  const { db, env, worker } = neueUmgebung();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','x',0)").run();
  const an = async (url, method, headers, body) => worker.fetch(new Request(url, { method, headers, body }), env);
  const { token } = await (await an('https://api.test/api/players/join', 'POST', { 'Content-Type': 'application/json' }, JSON.stringify({ groupCode: 'TEST-0001', nickname: 'Mia', pinHash: 'x' }))).json();
  await start(page);
  await blitzMitServer(page, async route => {
    const r = route.request();
    const antwort = await an(r.url(), r.method(), await r.allHeaders(), r.postData() ?? undefined);
    await route.fulfill({ status: antwort.status, headers: { ...Object.fromEntries(antwort.headers), 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: await antwort.text() });
  }, token);
  await expect(page.locator('.rangliste-reiter-btn[aria-pressed="true"]')).toHaveText('Bruchrechnen');
  await expect(page.locator('.rangliste-eigene')).toContainText('Mia');
  expect(db.prepare('SELECT bereich, correct_count AS n FROM blitz_runden').all().map(z => ({ ...z }))).toEqual([{ bereich: B, n: 1 }]);
});

test('RB12: Alter Server lehnt den Bereich ab: die App bleibt bedienbar, die Runde wird nicht nachgesendet', async ({ page }) => {
  await start(page);
  await blitzMitServer(page, r => r.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '{"error":"Unbekannter Bereich"}' }), 'T');
  expect((await lies(page, 'henry_einmaleins')).mp.pendingUploads).toEqual([]);
  expect((await lies(page, 'henry_einmaleins')).pm[B].blitzRekord).toBe(1);
  await page.clock.resume();
  await runde(page, 'training');
  await antworte(page, true);
  await expect.poll(() => nummer(page)).toBe(1);
});
