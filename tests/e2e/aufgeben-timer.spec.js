/**
 * Aufgeben in der Rückmeldephase: die alte Runde darf nicht in die neue hineinwirken.
 *
 * Entworfen allein aus den Anforderungen T1 bis T5 (Vier-Augen-Prinzip, Tests vor dem Fix).
 * T1, T2, T3 und T5 decken das gemeldete Fehlerbild ab, T4 schützt das bisherige Verhalten.
 *
 * Grundsätze:
 * - Kurze Zeitfenster (Antwort, Aufgeben, neuer Start) laufen in EINEM page.evaluate, damit
 *   Playwright-Latenz nichts verfälscht. Gestartet wird über die echten Knöpfe der Oberfläche
 *   (element.click() im Seitenkontext), nicht über interne Funktionen.
 * - „Bleibt stabil“ wird in der Seite abgetastet (Intervall alle 25 ms plus MutationObserver auf
 *   dem Fragetext) und danach ausgewertet. Der Observer zählt auch ein Neusetzen mit demselben
 *   Text, damit eine zufällig gleiche Folgefrage den Fehler nicht verdeckt.
 * - `game` ist eine let-Variable des klassischen Skripts und in page.evaluate erreichbar.
 * - Kein echtes Netz: jede /api/-Anfrage beantwortet ein Mock; unbekannte Pfade bekommen 501
 *   und lassen den Test in afterEach scheitern.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins, profilDerSeite } = require('./helfer/start');
const { ohneNull } = require('./helfer/ohne-null');
const { uhrAnhalten, uhrBis, blitzMinuteAblaufen } = require('./helfer/uhr-schritte');

const STORAGE_KEY = 'henry_einmaleins';

// ── Netz: ein Router für alle /api/-Aufrufe ─────────────────────────────────

let unmocked = [];
let api; // pro Test: steuerbare Antworten

function neuesApi() {
  return {
    scoresGate: null,   // Promise: hält /api/blitz-runden zurück, bis sie aufgelöst ist
    respondGate: null,  // Promise: hält /api/challenges/:id/respond zurück
    respondBody: null,
    respondGates: {},   // je Duell-Id: Promise, die nur /api/challenges/<id>/respond zurückhält
    calls: [],
  };
}

test.beforeEach(async ({ page }) => {
  unmocked = [];
  api = neuesApi();
  await page.route('**/api/**', async route => {
    const req = route.request();
    const u = new URL(req.url());
    const p = u.pathname;
    api.calls.push(req.method() + ' ' + p);
    const json = (obj, status = 200) => route.fulfill({
      status, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(obj),
    });
    if (p === '/api/blitz-runden') {
      if (api.scoresGate) await api.scoresGate;
      return json({ ok: true });
    }
    if (p.startsWith('/api/leaderboard/')) {
      return json({ entries: [{ nickname: 'TestUser', score: 10, correct_count: 1 }] });
    }
    if (p === '/api/challenges/stand') return json({ eingehend: [], ausgehend: [], ergebnisse: [] });
    if (p === '/api/sessions' || p === '/api/progress') return json({ ok: true });
    const respond = p.match(/^\/api\/challenges\/([^/]+)\/respond$/);
    if (respond) {
      if (api.respondGate) await api.respondGate;
      if (api.respondGates[respond[1]]) await api.respondGates[respond[1]];
      return json(api.respondBody || { result: 'won', myScore: 10, myCorrect: 1,
        theirScore: 5, theirCorrect: 1, theirNickname: 'Anna' });
    }
    unmocked.push(req.method() + ' ' + p);
    return json({ error: 'nicht gemockt' }, 501);
  });
});

test.afterEach(() => {
  expect(unmocked, 'API-Aufrufe ohne Mock').toEqual([]);
});

// ── Setup ────────────────────────────────────────────────────────────────────

// Minimaler eingeloggter MP-State (wie in multiplayer.mocked.spec.js), Eingabe fest „Antippen“.
function mpState(profil, heute) {
  return {
    _version: 7,
    profil,
    changelogSeenVersion: '999.0', // solange „Was ist neu?“ offen ist, öffnet sich nach der Runde nichts
    name: 'TestUser',
    xp: 0, totalCorrect: 0, totalGames: 0, streak: 0,
    lastPlayDate: null, achievements: [],
    highScores: { blitz: 0, turnier: 0, blitzListe: [], blitzDiv: 0,
                  blitzGemischt: 0, turnierDiv: 0, turnierGemischt: 0 },
    blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
    trainingConfig: { rechenart: 'mult' },
    turnierConfig: { rechenart: 'mult' },
    trainedReihen: [],
    settings: { grosses1x1: false, reiheMax: {}, inputMode: 'tap', rechenart: 'both' },
    reiheStats: {}, questionStats: {},
    streakFreezeUsedDate: null, streakFreezeTotal: 0,
    stars: 0, gameSecondsLeft: 0,
    mp: {
      enabled: true, groupCode: 'MOCK-GROUP', nickname: 'TestUser',
      pinHash: 'mock-hash', token: 'mock-token',
      pendingUploads: [],
      lastSeedDate: heute, // Tag der Seite (heuteUTC), nicht die Uhr von Node
      lastSeed: 1234567,
      lastChallengeId: 'mock-challenge',
    },
  };
}

// Frischer Einzelspieler-State. Alle Modi mit der 10er-Reihe (Multiplikation): jedes Ergebnis
// hat mindestens zwei Stellen (ohne die 0 aus #48, siehe helfer/ohne-null.js), eine einzelne Ziffer
// ist im Eintippen-Modus also immer „zu kurz“.
async function ladeEinzelspieler(page, inputMode) {
  await page.goto('/1x1-trainer/');
  await page.evaluate((k) => localStorage.removeItem(k), STORAGE_KEY);
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
  await page.evaluate((m) => {
    state.settings.inputMode = m;
    state.settings.rechenart = 'mult';
    state.trainingConfig.reihen = [10];
    state.trainingConfig.alleReihen = false;
    state.trainingConfig.rechenart = 'mult';
    state.blitzConfig.reihen = [10];
    state.blitzConfig.alleReihen = false;
    state.blitzConfig.rechenart = 'mult';
    // Diese Tests beobachten, ob die Aufgabe stehen bleibt; das Verdecken (Standard 1 s) würde sie ändern.
    state.blitzConfig.verdecken = 0;
    state.turnierConfig.rechenart = 'mult';
    saveState();
  }, inputMode);
  await ohneNull(page);
  await installiereHelfer(page);
}

async function ladeMehrspieler(page) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [STORAGE_KEY, mpState(await profilDerSeite(page), await page.evaluate(() => heuteUTC()))]);
  await page.reload();
  await page.locator('#screen-home.active').waitFor({ timeout: 5000 });
  await installiereHelfer(page);
}

// Helfer im Seitenkontext unter window.__t. Sie bedienen die echten Knöpfe.
async function installiereHelfer(page) {
  await page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const aktiverScreen = () => {
      const s = document.querySelector('.screen.active');
      return s ? s.id : null;
    };
    window.__t = {
      aktiverScreen,
      // Neue Runde über Modus-Karte und Start-Knopf des Dialogs.
      starte(modus) {
        if (modus === 'training') {
          document.querySelector('.mode-card.training').click();
          $('start-training-btn').click();
        } else if (modus === 'blitz') {
          document.querySelector('.mode-card.blitz').click();
          $('blitz-start-btn').click();
        } else if (modus === 'turnier') {
          document.querySelector('.mode-card.turnier').click();
          document.querySelector('#turnier-modal button[onclick="startTurnier()"]').click();
        } else throw new Error('Modus unbekannt: ' + modus);
      },
      // Antwort über die Oberfläche: Antippen klickt einen Knopf, Eintippen füllt das Feld
      // mit gleicher Stellenzahl und löst das input-Ereignis aus (Auto-Absenden).
      antworte(richtig) {
        const q = game.q;
        if (game.inputType === 'type') {
          const falsch = String(q.ans + 1).length === String(q.ans).length ? q.ans + 1 : q.ans - 1;
          const inp = $('type-answer-input');
          inp.value = String(richtig ? q.ans : falsch);
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        } else {
          const idx = q.choices.findIndex(v => richtig ? v === q.ans : v !== q.ans);
          $('choice-' + idx).click();
        }
      },
      gibAuf() {
        document.querySelector('#screen-game button[onclick="quitGame()"]').click();
      },
      verloreneLeben() {
        return [1, 2, 3].filter(i => $('life-' + i).classList.contains('lost')).length;
      },
      // Tastet `ms` lang ab. Liefert Proben und die Zahl der Änderungen am Fragetext.
      beobachte(ms) {
        return new Promise(resolve => {
          const qEl = $('question-text');
          let mutationen = 0;
          const obs = new MutationObserver(recs => { mutationen += recs.length; });
          obs.observe(qEl, { childList: true, characterData: true, subtree: true });
          const t0 = performance.now();
          const proben = [];
          const probe = () => proben.push({
            t: Math.round(performance.now() - t0),
            frage: qEl.textContent,
            screen: aktiverScreen(),
            aktiv: !!game.active,
            leben: game.lives,
            verloren: window.__t.verloreneLeben(),
            feld: $('type-answer-input').value,
            antworten: [0, 1, 2, 3].map(i => $('choice-' + i).textContent).join('|'),
            ranglistenTitel: $('mp-leaderboard-title') ? $('mp-leaderboard-title').textContent : null,
          });
          probe();
          const iv = setInterval(probe, 25);
          setTimeout(() => { clearInterval(iv); probe(); obs.disconnect(); resolve({ proben, mutationen }); }, ms);
        });
      },
    };
  });
}

// Wartet, bis die Runde läuft und eine unbeantwortete Frage offen ist (Rückmeldephase vorbei).
async function warteAufOffeneFrage(page, gewertet) {
  await expect.poll(
    () => page.evaluate(() => (game.active && !game.answered ? game.qCount : -1)),
    { timeout: 5000 }
  ).toBe(gewertet);
}

// Prüft „erste Frage bleibt stehen“ auf einer Beobachtung, die direkt nach dem Start begann.
function erwarteStabileFrage(beob, start) {
  const fragen = [...new Set(beob.proben.map(p => p.frage))];
  expect(fragen, 'Fragetext während der Beobachtung').toEqual([start.frage]);
  // Im Training kann ein verspätetes nextQuestion() dieselbe Aufgabe erneut setzen (die
  // Reihenfolge steht fest); sichtbar wird das an neu gemischten Antwortknöpfen.
  const antworten = [...new Set(beob.proben.map(p => p.antworten))];
  expect(antworten, 'Antwortknöpfe während der Beobachtung').toHaveLength(1);
  expect(beob.mutationen, 'Fragetext wurde neu gesetzt').toBe(0);
  expect(beob.proben.every(p => p.screen === 'screen-game' && p.aktiv),
    'Spielbildschirm und Runde bleiben aktiv').toBe(true);
}

const MODI = [
  { id: 'training', name: 'Training' },
  { id: 'blitz',    name: 'Blitz' },
  { id: 'turnier',  name: 'Marathon' },
];

// ── T1 ───────────────────────────────────────────────────────────────────────

test.describe('T1 Marathon: Aufgeben nach dem letzten Leben', () => {
  test('neuer Marathon läuft weiter, statt nach knapp einer Sekunde zu enden', async ({ page }) => {
    await ladeEinzelspieler(page, 'tap');
    await page.evaluate(() => window.__t.starte('turnier'));
    await expect(page.locator('#screen-game')).toHaveClass(/active/);

    // Zwei Leben regulär verlieren, jeweils die Rückmeldephase abwarten.
    for (let n = 0; n < 2; n++) {
      await warteAufOffeneFrage(page, n);
      await page.evaluate(() => window.__t.antworte(false));
    }
    await warteAufOffeneFrage(page, 2);

    // Letztes Leben verlieren, innerhalb der 900 ms aufgeben, sofort neu starten, beobachten.
    const { vorher, start, beob } = await page.evaluate(async () => {
      window.__t.antworte(false);
      const vorher = { leben: game.lives, aktiv: game.active };
      window.__t.gibAuf();
      window.__t.starte('turnier');
      const start = { frage: document.getElementById('question-text').textContent };
      const beob = await window.__t.beobachte(2200);
      return { vorher, start, beob };
    });

    expect(vorher.leben, 'Vorbedingung: letztes Leben verloren').toBe(0);
    expect(start.frage).toMatch(/×/);
    const kaputt = beob.proben.filter(p =>
      p.screen !== 'screen-game' || !p.aktiv || p.leben !== 3 || p.verloren !== 0);
    expect(kaputt[0] || null, 'erste Abweichung in der neuen Runde').toBeNull();
    await expect(page.locator('#screen-results')).not.toHaveClass(/active/);
  });
});

// ── T2 ───────────────────────────────────────────────────────────────────────

test.describe('T2 Erste Frage der neuen Runde bleibt stehen (Antippen)', () => {
  for (const modus of MODI) {
    for (const richtig of [true, false]) {
      test(`${modus.name}, Aufgeben nach ${richtig ? 'richtiger' : 'falscher'} Antwort`, async ({ page }) => {
        await ladeEinzelspieler(page, 'tap');
        await page.evaluate((m) => window.__t.starte(m), modus.id);
        await warteAufOffeneFrage(page, 0);

        const { start, beob } = await page.evaluate(async ({ m, ok }) => {
          window.__t.antworte(ok);
          window.__t.gibAuf();
          window.__t.starte(m);
          const start = { frage: document.getElementById('question-text').textContent, answered: game.answered };
          const beob = await window.__t.beobachte(1600);
          return { start, beob };
        }, { m: modus.id, ok: richtig });

        expect(start.answered, 'neue Frage ist offen').toBe(false);
        erwarteStabileFrage(beob, start);
      });
    }
  }
});

test.describe('T2 Eintippen (Blitz): getippte Ziffer bleibt stehen', () => {
  for (const richtig of [true, false]) {
    test(`Aufgeben nach ${richtig ? 'richtiger' : 'falscher'} Antwort, dann eine Ziffer tippen`, async ({ page }) => {
      await ladeEinzelspieler(page, 'type');
      await page.evaluate(() => window.__t.starte('blitz'));
      await warteAufOffeneFrage(page, 0);

      // Antworten, aufgeben, neu starten; die Beobachtung läuft im Hintergrund weiter.
      const start = await page.evaluate((ok) => {
        window.__t.antworte(ok);
        window.__t.gibAuf();
        window.__t.starte('blitz');
        window.__beob = window.__t.beobachte(1600);
        return {
          frage: document.getElementById('question-text').textContent,
          ans: game.q.ans,
          fokus: document.activeElement && document.activeElement.id,
        };
      }, richtig);

      expect(String(start.ans).length, 'Vorbedingung: Ergebnis hat mindestens zwei Stellen').toBeGreaterThan(1);
      expect(start.fokus, 'Vorbedingung: Antwortfeld hat den Fokus').toBe('type-answer-input');
      await page.keyboard.type('1');
      const beob = await page.evaluate(() => window.__beob);

      erwarteStabileFrage(beob, start);
      const nachTippen = beob.proben.filter(p => p.feld !== '');
      expect(nachTippen.length, 'die getippte Ziffer kam im Feld an').toBeGreaterThan(0);
      const ersteNachTippen = beob.proben.indexOf(nachTippen[0]);
      const danach = beob.proben.slice(ersteNachTippen).map(p => p.feld);
      expect([...new Set(danach)], 'Feldinhalt nach dem Tippen').toEqual(['1']);
      await expect(page.locator('#type-answer-input')).toHaveValue('1');
    });
  }
});

// ── T3 ───────────────────────────────────────────────────────────────────────

test.describe('T3 Blitz-Zeit endet in der Rückmeldephase (ohne automatisches Überspringen)', () => {
  test('„Nochmal“ sofort: erste Frage der neuen Blitzrunde bleibt stehen', async ({ page }) => {
    await uhrVorLaden(page);
    await ladeEinzelspieler(page, 'tap');
    // Ohne automatisches Überspringen bleibt die Aufgabe bis zur letzten Sekunde offen.
    await page.evaluate(() => { state.blitzConfig.ueberspringen = 0; saveState(); });
    await page.evaluate(() => window.__t.starte('blitz'));
    await warteAufOffeneFrage(page, 0);

    // Uhr anhalten und sekundenweise bis zur Anzeige „1“ laufen lassen. Dann falsch antworten
    // (1500 ms Rückmeldung im Blitz, die Lösung steht grün in der Aufgabenkarte, #44); der nächste
    // Takt (höchstens 1000 ms später) beendet die Runde, während die Rückmeldephase noch läuft.
    await uhrAnhalten(page);
    for (let i = 0; (await page.locator('#game-timer').textContent()).trim() !== '1'; i++) {
      expect(i, 'Blitz-Anzeige erreicht „1“').toBeLessThan(60);
      await page.clock.runFor(1000);
    }
    expect(await page.evaluate(() => [game.active, game.answered, game.qCount])).toEqual([true, false, 0]);
    await page.evaluate(() => window.__t.antworte(false));
    await expect(page.locator('#question-text')).toHaveClass(/loesung/);
    const gewertet = await page.evaluate(() => game.qCount);
    await uhrBis(page, () => document.getElementById('screen-results').classList.contains('active'),
      { schrittMs: 100, maxMs: 1000 });
    // Vorbedingung: die Zeit lief ab, bevor die Rückmeldephase vorbei war. uhrBis bricht nach 1000 ms
    // mit Fehler ab, und es kam keine neue Aufgabe dazwischen.
    expect(await page.evaluate(() => game.qCount), 'keine neue Aufgabe vor dem Ende').toBe(gewertet);

    // Sofort „Nochmal“: die erste Frage der neuen Runde bleibt stehen, auch wenn die Uhr über die
    // Rückmeldezeit der alten Runde hinaus läuft.
    await page.click('#results-again-btn');
    const start = await page.evaluate(() => ({ frage: document.getElementById('question-text').textContent, screen: window.__t.aktiverScreen() }));
    expect(start.screen).toBe('screen-game');
    const beob = await beobachteMitUhr(page, 1600);
    erwarteStabileFrage(beob, start);
  });
});

// ── T4 ───────────────────────────────────────────────────────────────────────

test.describe('T4 Regression ohne Aufgeben', () => {
  for (const { modus, richtig, minMs } of [
    { modus: 'training', richtig: true,  minMs: 500 },
    { modus: 'blitz',    richtig: false, minMs: 1000 },
  ]) {
    test(`${modus}: nach ${richtig ? 'richtiger' : 'falscher'} Antwort folgt die nächste Frage nach der Rückmeldephase`, async ({ page }) => {
      await ladeEinzelspieler(page, 'tap');
      await page.evaluate((m) => window.__t.starte(m), modus);
      await warteAufOffeneFrage(page, 0);

      const beob = await page.evaluate(async (ok) => {
        window.__t.antworte(ok);
        return window.__t.beobachte(2500);
      }, richtig);

      const erste = beob.proben[0].frage;
      const wechsel = beob.proben.find(p => p.frage !== erste);
      expect(beob.mutationen, 'genau ein Fragewechsel').toBe(1);
      expect(wechsel, 'nächste Frage erscheint').toBeTruthy();
      expect(wechsel.t).toBeGreaterThanOrEqual(minMs);
      expect(beob.proben.every(p => p.screen === 'screen-game' && p.aktiv)).toBe(true);
      expect(await page.evaluate(() => game.qCount)).toBe(1);
    });
  }

  test('Marathon ohne Leben endet von selbst mit dem Ergebnis-Bildschirm', async ({ page }) => {
    await ladeEinzelspieler(page, 'tap');
    await page.evaluate(() => window.__t.starte('turnier'));
    for (let n = 0; n < 3; n++) {
      await warteAufOffeneFrage(page, n);
      await page.evaluate(() => window.__t.antworte(false));
    }
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 3000 });
    expect(await page.evaluate(() => game.active)).toBe(false);
  });
});

// ── T5 ───────────────────────────────────────────────────────────────────────

// Startet einen Mehrspieler-Blitz über die Oberfläche, beantwortet eine Aufgabe und lässt die Minute über
// die Uhr der Seite ablaufen (uhrVorLaden nötig). Danach steht die Uhr auf dem Ergebnis-Bildschirm still.
async function spieleMpBlitzZuEnde(page) {
  await page.evaluate(() => window.__t.starte('blitz'));
  await warteAufOffeneFrage(page, 0);
  await page.evaluate(() => { window.__t.antworte(true); });
  await warteAufOffeneFrage(page, 1);
  await blitzMinuteAblaufen(page);
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
}

// Klickt „Nochmal“, prüft, dass die neue Runde läuft.
async function nochmal(page) {
  const screen = await page.evaluate(() => {
    document.getElementById('results-again-btn').click();
    return window.__t.aktiverScreen();
  });
  expect(screen).toBe('screen-game');
  await warteAufOffeneFrage(page, 0);
}

// T5/T5b mit der Uhr der Seite: page.clock vor dem ersten Laden installieren (uhrVorLaden), nach dem
// Start der neuen Runde anhalten. Die verspätete Rangliste (setTimeout 1500 ms nach dem Upload) und die
// Beobachtung laufen dann nur mit runFor, unabhängig von der Last.
async function uhrVorLaden(page) {
  await page.clock.install();
}
// Zählt, wie oft die App ab dem ersten Ergebnis-Bildschirm einen Zeitgeber über 1500 ms plant
// (verspätete Rangliste und Duell-Ergebnis). Vorher zählt nichts: während der Blitz-Minute plant auch
// die Rückmeldung nach übersprungenen Aufgaben 1500 ms. Der MutationObserver meldet den
// Ergebnis-Bildschirm noch in endGame (Mikroaufgabe), also vor jeder Antwort des Servers.
// So ist belegt, dass die verspätete Anzeige wirklich geplant ist, bevor die Uhr vorläuft.
async function zaehleSpaeteAnzeigen(page) {
  await page.evaluate(() => {
    window.__spaet = 0;
    let zaehlen = false;
    const res = document.getElementById('screen-results');
    new MutationObserver(() => { if (res.classList.contains('active')) zaehlen = true; })
      .observe(res, { attributes: true, attributeFilter: ['class'] });
    const st = window.setTimeout;
    window.setTimeout = function (fn, ms, ...rest) { if (zaehlen && ms === 1500) window.__spaet++; return st.call(this, fn, ms, ...rest); };
  });
}
const spaeteAnzeigen = (page) => page.evaluate(() => window.__spaet);
// beobachte(ms) im Seitenkontext starten und die angehaltene Uhr genau ms vorlaufen lassen.
async function beobachteMitUhr(page, ms) {
  await page.evaluate((m) => { window.__beobP = window.__t.beobachte(m); }, ms);
  await page.clock.runFor(ms);
  return page.evaluate(() => window.__beobP);
}

function erwarteKeineRangliste(beob, erwarteterScreen, wann) {
  const fremd = beob.proben.filter(p => p.screen !== erwarteterScreen);
  expect(fremd[0] || null, `${wann}: nur ${erwarteterScreen} sichtbar`).toBeNull();
}

test.describe('T5 Rangliste der alten Mehrspieler-Runde', () => {
  test('bleibt das Kind auf dem Ergebnis-Bildschirm, erscheint die Rangliste (Regression)', async ({ page }) => {
    await uhrVorLaden(page);
    await ladeMehrspieler(page);
    await spieleMpBlitzZuEnde(page);
    await page.clock.resume();
    await expect(page.locator('#screen-mp-leaderboard')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#mp-leaderboard-title')).toHaveText(/Rangliste/);
  });

  test('„Nochmal“ vor der Rangliste: sie erscheint weder während noch nach der neuen Runde', async ({ page }) => {
    await uhrVorLaden(page);
    await ladeMehrspieler(page);
    await zaehleSpaeteAnzeigen(page);
    await spieleMpBlitzZuEnde(page); // Uhr steht ab dem Ergebnis-Bildschirm still
    // Upload ist zurück, die alte Rangliste ist geplant, kann aber bei angehaltener Uhr nicht erscheinen
    await expect.poll(() => spaeteAnzeigen(page)).toBe(1);
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
    await nochmal(page);
    const waehrend = await beobachteMitUhr(page, 3000);
    erwarteKeineRangliste(waehrend, 'screen-game', 'während der neuen Runde');
    // Neue Runde per Aufgeben beenden (die eigene Rangliste einer zu Ende gespielten Runde
    // wäre erlaubt), danach darf die alte Rangliste auch auf dem Startbildschirm nicht kommen.
    await page.evaluate(() => window.__t.gibAuf());
    const danach = await beobachteMitUhr(page, 2500);
    erwarteKeineRangliste(danach, 'screen-einmaleins', 'nach der neuen Runde');
  });

  test('Score-Upload kommt erst nach dem Start der neuen Runde zurück: keine alte Rangliste', async ({ page }) => {
    let freigeben;
    api.scoresGate = new Promise(r => { freigeben = r; });
    await uhrVorLaden(page);
    await ladeMehrspieler(page);
    await zaehleSpaeteAnzeigen(page);
    await spieleMpBlitzZuEnde(page); // Uhr steht ab dem Ergebnis-Bildschirm still
    await nochmal(page);
    expect(api.calls.filter(c => c === 'POST /api/blitz-runden').length, 'Upload wurde gesendet').toBe(1);
    expect(await spaeteAnzeigen(page)).toBe(0);
    freigeben();
    // Der Upload ist zurück und die App hat die alte Rangliste geplant; erst dann läuft die Uhr.
    await expect.poll(() => spaeteAnzeigen(page)).toBe(1);
    const waehrend = await beobachteMitUhr(page, 3000);
    erwarteKeineRangliste(waehrend, 'screen-game', 'während der neuen Runde');
    await page.evaluate(() => window.__t.gibAuf());
    const danach = await beobachteMitUhr(page, 2500);
    erwarteKeineRangliste(danach, 'screen-einmaleins', 'nach der neuen Runde');
  });

  // Angenommene Herausforderung, gestartet über mpAcceptChallenge (wie der Knopf „Annehmen & spielen“).
  async function spieleDuellZuEnde(page) {
    await page.evaluate(() => mpAcceptChallenge('c1', 4242,
      heuteUTC(), 5, { alleReihen: true, reihen: [], rechenart: 'mult' }));
    await expect(page.locator('#screen-game')).toHaveClass(/active/, { timeout: 4000 });
    await warteAufOffeneFrage(page, 0);
    await page.evaluate(() => { window.__t.antworte(true); });
    await warteAufOffeneFrage(page, 1);
    await blitzMinuteAblaufen(page); // Uhr steht danach still
    await expect(page.locator('#screen-results')).toHaveClass(/active/);
  }

  test('Duell: bleibt das Kind auf dem Ergebnis-Bildschirm, erscheint das Duell-Ergebnis (Regression)', async ({ page }) => {
    await uhrVorLaden(page);
    await ladeMehrspieler(page);
    await spieleDuellZuEnde(page);
    await page.clock.resume();
    await expect(page.locator('#screen-mp-leaderboard')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#mp-leaderboard-title')).toHaveText(/Ergebnis der Herausforderung/);
  });

  test('Duell: Server-Antwort kommt erst nach dem Start der neuen Runde: kein Duell-Ergebnis', async ({ page }) => {
    let freigeben;
    api.respondGate = new Promise(r => { freigeben = r; });
    await uhrVorLaden(page);
    await ladeMehrspieler(page);
    await zaehleSpaeteAnzeigen(page);
    await spieleDuellZuEnde(page);
    await nochmal(page);
    expect(api.calls.some(c => /\/api\/challenges\/c1\/respond$/.test(c)), 'Antwort wurde gesendet').toBe(true);
    const vorher = await spaeteAnzeigen(page);
    expect(vorher).toBe(0); // Duell-Antwort steht noch aus, nichts geplant
    freigeben();
    // Die Duell-Antwort ist da und das Duell-Ergebnis geplant; erst dann läuft die Uhr.
    await expect.poll(() => spaeteAnzeigen(page)).toBe(vorher + 1);
    const waehrend = await beobachteMitUhr(page, 3000);
    erwarteKeineRangliste(waehrend, 'screen-game', 'während der neuen Runde');
    await page.evaluate(() => window.__t.gibAuf());
    const danach = await beobachteMitUhr(page, 2500);
    erwarteKeineRangliste(danach, 'screen-einmaleins', 'nach der neuen Runde');
  });
});

// ── T5b ──────────────────────────────────────────────────────────────────────

test.describe('T5b Rangliste nach aufgegebener neuer Runde', () => {
  test('Score-Upload kommt erst zurück, wenn die neue Runde schon aufgegeben ist: keine alte Rangliste', async ({ page }) => {
    let freigeben;
    api.scoresGate = new Promise(r => { freigeben = r; });
    await uhrVorLaden(page);
    await ladeMehrspieler(page);
    await zaehleSpaeteAnzeigen(page);
    await spieleMpBlitzZuEnde(page); // Uhr steht ab dem Ergebnis-Bildschirm still
    await nochmal(page);
    expect(api.calls.filter(c => c === 'POST /api/blitz-runden').length, 'Upload wurde gesendet').toBe(1);
    await page.evaluate(() => window.__t.gibAuf());
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    expect(await spaeteAnzeigen(page)).toBe(0);
    freigeben();
    await expect.poll(() => spaeteAnzeigen(page)).toBe(1);
    const danach = await beobachteMitUhr(page, 3000);
    erwarteKeineRangliste(danach, 'screen-einmaleins', 'nach Freigabe auf der Einmaleins-Seite');
  });
});

// ── T6 ───────────────────────────────────────────────────────────────────────

function sperre() {
  let freigeben;
  const p = new Promise(r => { freigeben = r; });
  return [p, freigeben];
}

function respondAufrufe(id) {
  return api.calls.filter(c => c === `POST /api/challenges/${id}/respond`).length;
}

// Nimmt ein eingehendes Duell an (wie der Knopf „Annehmen & spielen“) und wartet auf die erste Frage.
async function nimmDuellAn(page, id) {
  await page.evaluate((cid) => mpAcceptChallenge(cid, 4242,
    heuteUTC(), 5, { alleReihen: true, reihen: [], rechenart: 'mult' }), id);
  await expect(page.locator('#screen-game')).toHaveClass(/active/, { timeout: 4000 });
  await warteAufOffeneFrage(page, 0);
}

// Spielt die laufende Blitzrunde zu Ende: eine richtige Antwort, dann läuft die Minute über die Uhr der
// Seite ab (uhrVorLaden nötig). Danach läuft die Uhr wieder in Echtzeit weiter.
async function spieleRundeZuEnde(page) {
  await warteAufOffeneFrage(page, 0);
  await page.evaluate(() => { window.__t.antworte(true); });
  await warteAufOffeneFrage(page, 1);
  await blitzMinuteAblaufen(page);
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
  await page.clock.resume();
}

// Meldet, wann die App eine /respond-Antwort fertig verarbeitet hat: der eigene Eintrag kommt per
// setTimeout erst nach den Mikroaufgaben, in denen die App die Antwort liest und ihr .then ausführt.
async function respondFertigMelden(page) {
  await page.evaluate(() => {
    window.__respondFertig = [];
    const f = window.fetch;
    window.fetch = function (url) {
      const p = f.apply(this, arguments);
      const m = String(url).match(/\/api\/challenges\/([^/]+)\/respond$/);
      if (!m) return p;
      return p.then((res) => {
        const lies = res.json.bind(res);
        res.json = () => lies().then((v) => { setTimeout(() => window.__respondFertig.push(m[1]), 0); return v; });
        return res;
      });
    };
  });
}
const respondFertig = (page, id) => page.evaluate((cid) => window.__respondFertig.filter((x) => x === cid).length, id);

// Ruft am Rundenende die Rangliste ab (1,5 s nach dem Upload). Ist sie abgefragt, sind alle Anfragen
// dieses Rundenendes gestellt, auch ein etwaiges zweites /respond.
async function warteAufRanglisteAb(page, ab) {
  await expect.poll(() => api.calls.slice(ab).some((c) => c.startsWith('GET /api/leaderboard/')), { timeout: 5000 }).toBe(true);
}

// Nach 20 s ohne Antwort gibt die App auf. In den Fällen „nach …“ ist c1 deshalb schon in der zweiten Runde
// als fehlgeschlagen verarbeitet, und die Antwort des Servers kommt danach ins Leere.
test.describe('T6 Duell-Kennung bei langsamer Server-Antwort', () => {
  for (const freigabe of ['während Runde 2', 'nach Runde 2']) {
    test(`T6a zweites Duell: Antwort für c2 wird gesendet (Freigabe c1 ${freigabe})`, async ({ page }) => {
      const [gate, freigeben] = sperre();
      api.respondGates.c1 = gate;
      await uhrVorLaden(page);
      await ladeMehrspieler(page);
      await respondFertigMelden(page);
      await nimmDuellAn(page, 'c1');
      await spieleRundeZuEnde(page);
      await expect.poll(() => respondAufrufe('c1'), { timeout: 3000 }).toBe(1);

      await nimmDuellAn(page, 'c2');
      if (freigabe === 'während Runde 2') {
        freigeben();
        // Die alte Antwort kommt jetzt an und ist verarbeitet, die Runde läuft weiter.
        await expect.poll(() => respondFertig(page, 'c1')).toBe(1);
        await expect(page.locator('#screen-game')).toHaveClass(/active/);
      }
      await spieleRundeZuEnde(page);
      await expect.poll(() => respondAufrufe('c2'), {
        timeout: 4000, message: 'Antwort für das zweite Duell an /api/challenges/c2/respond',
      }).toBe(1);
      if (freigabe === 'nach Runde 2') freigeben();
      await expect.poll(() => respondFertig(page, 'c2')).toBe(1);
      expect(respondAufrufe('c1'), 'genau eine Antwort für c1').toBe(1);
      expect(respondAufrufe('c2'), 'genau eine Antwort für c2').toBe(1);
    });
  }

  for (const freigabe of ['während der neuen Runde', 'nach dem Ende der neuen Runde']) {
    test(`T6b „Nochmal“ nach dem Duell ist ein normaler Blitz (Freigabe c1 ${freigabe})`, async ({ page }) => {
      const [gate, freigeben] = sperre();
      api.respondGates.c1 = gate;
      await uhrVorLaden(page);
      await ladeMehrspieler(page);
      await respondFertigMelden(page);
      await nimmDuellAn(page, 'c1');
      await spieleRundeZuEnde(page);
      await expect.poll(() => respondAufrufe('c1'), { timeout: 3000 }).toBe(1);

      await nochmal(page);
      if (freigabe === 'während der neuen Runde') {
        freigeben();
        await expect.poll(() => respondFertig(page, 'c1')).toBe(1);
        await expect(page.locator('#screen-game')).toHaveClass(/active/);
      }
      const ab = api.calls.length;
      await spieleRundeZuEnde(page);
      // Ein etwaiges zweites /respond käme mit dem Rundenende, also vor dem Abruf der Rangliste.
      await warteAufRanglisteAb(page, ab);
      if (freigabe === 'nach dem Ende der neuen Runde') freigeben();
      const alleRespond = api.calls.filter(c => /\/respond$/.test(c));
      expect(alleRespond, 'über den ganzen Test genau ein /respond, und zwar für c1')
        .toEqual(['POST /api/challenges/c1/respond']);
    });
  }
});
