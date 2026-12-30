// Knobeln ist immer offen und bringt keine XP (Spec „Knobeln immer offen Design“, O1 bis O12; Testfälle KOB1 bis KOB22).
// KOB10 steht in spiele-seite.spec.js, KOB11 in offline.spec.js, KOB18 in knobel.spec.js.
const { test, expect } = require('./fixtures');
const { verlasse } = require('./helfer/spiele');
const fs = require('fs');
const path = require('path');
const { profilDerSeite, HEUTE, heuteEinsetzen } = require('./helfer/start');
const { nachrichtenRuhe } = require('./helfer/uhr-nachrichten');
const { bildKontrastBereit } = require('./helfer/bild-kontrast');
const { ARTEN, stand, loeseRaetsel, starteRaetsel, ohneTutorials, lobsatz, zumMenue } = require('./helfer/knobel');
const { defaultState } = require('../../1x1-trainer/logic.js');
const L = require('../../knobel/knobel-logic.js');
const S = require('../../1x1-trainer/sicherung-logic.js');
const P = require('../../1x1-trainer/profil-logic.js');

const datei = (...teile) => fs.readFileSync(path.join(__dirname, '..', 'unit', 'fixtures', ...teile), 'utf8');
const ausApp = version => JSON.parse(datei('spielstaende', version));
const kachel = page => page.locator('#kachel-knobeln');
const spiel = page => page.frameLocator('#game-frame');
const OFFEN = 'Rätsel gehen immer';

async function app(page, over = {}, klasse = 5) {
  await page.goto('/1x1-trainer/');
  const s = { ...defaultState(), name: 'Kim', changelogSeenVersion: '9.9', profil: klasse ? await profilDerSeite(page, klasse) : null, ...await heuteEinsetzen(page, over) };
  await page.evaluate(t => localStorage.setItem('henry_einmaleins', t), JSON.stringify(s));
  await page.reload();
}
async function oeffne(page) {
  await kachel(page).click();
  await expect(page.locator('#game-overlay')).toHaveClass(/active/);
  await expect(spiel(page).locator('#menu')).toBeVisible();
}
async function schliesse(page) {
  await verlasse(page);
  await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
}
async function istOffen(page) {
  await expect(kachel(page).locator('.game-card-sub')).toHaveText(OFFEN);
  await expect(kachel(page)).toBeEnabled();
  await expect(kachel(page)).not.toHaveClass(/gesperrt|locked/);
}
// Spielstand im Speicher und in der laufenden App
const trainer = page => page.evaluate(() => [JSON.parse(localStorage.getItem('henry_einmaleins')), JSON.parse(JSON.stringify(state))]);
const satz = n => (n === 0 ? 'Ohne Tipp geschafft!' : n === 1 ? 'Mit 1 Tipp geschafft!' : `Mit ${n} Tipps geschafft!`);

// Öffnet die Knobelwerkstatt an beiden Orten und gibt den Ort für die Locator zurück
const ORTE = {
  'in der App': async (page, over) => { await app(page, over); await oeffne(page); return spiel(page); },
  direkt: async page => { await page.goto('/knobel/'); return page; },
};

test.describe('Trainer: immer offen', () => {
  for (const klasse of [1, 2, 3, 4, 5, null]) test(`KOB1: Klasse ${klasse || 'nicht gewählt'}, noch keine Runde gespielt`, async ({ page }) => {
    await app(page, {}, klasse);
    if (!klasse) await page.evaluate(() => showScreen('home')); // die App fragt sonst zuerst nach der Klasse
    await istOffen(page);
    await oeffne(page);
    const k = P.inhalteFuer(klasse ? { klasse, zusatz: [] } : null, new Date()).knobel;
    const soll = { plus: k.plusStufen, mauer: k.mal ? [1, 2, 3, 4, 5] : [], kaefige: k.kaefige, ziel: k.ziel };
    for (const art of ARTEN) {
      const box = spiel(page).locator(`.mode[data-modus="${art}"]`);
      if (soll[art].length) await expect(box.locator('.lvl')).toHaveCount(soll[art].length);
      else await expect(box).toBeHidden();
    }
  });

  test('KOB2: die Kachel ist offen, egal wann zuletzt trainiert wurde', async ({ page }) => {
    const gestern = new Date(Date.now() - 864e5).toDateString();
    for (const lastRoundDate of [null, gestern, HEUTE]) { await app(page, { lastRoundDate }); await istOffen(page); }
    for (const version of ['v19-app-2.18.json', 'v20-app-2.19.json']) { await app(page, { ...ausApp(version), changelogSeenVersion: '9.9' }); await istOffen(page); }
  });

  test('KOB2: auch nach Mitternacht, wenn das Kind in die App zurückkommt', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2027, 0, 5, 23, 50));
    await app(page, { lastRoundDate: HEUTE, lastPlayDate: HEUTE, streak: 2 });
    await istOffen(page);
    await page.clock.setFixedTime(new Date(2027, 0, 6, 0, 10));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await istOffen(page);
    await oeffne(page);
  });

  for (const thema of ['tag', 'nacht', 'dino', 'sterne']) test(`KOB3: Text vollständig und lesbar, Thema ${thema}`, async ({ page }) => {
    await app(page, { settings: { ...defaultState().settings, hintergrund: thema } });
    for (const [width, height] of [[320, 568], [375, 667], [390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await bildKontrastBereit(page);
      const m = await kachel(page).locator('.game-card-sub').evaluate(el => ({ ...window.__bildKontrast.messe(el), text: el.textContent, breit: el.scrollWidth - el.clientWidth,
        unten: el.getBoundingClientRect().bottom - el.closest('button').getBoundingClientRect().bottom }));
      expect(m.text).toBe(OFFEN);
      expect(m.breit).toBeLessThanOrEqual(0);
      expect(m.unten).toBeLessThanOrEqual(0);
      expect(m.kontrast, `${width} × ${height}`).toBeGreaterThanOrEqual(m.grenze);
    }
  });

  test('KOB4: vier Rätsel lösen ändert am Spielstand des Trainers nichts', async ({ page }) => {
    test.slow();
    await ohneTutorials(page);
    await app(page, { streak: 0, stars: 0, gameSecondsLeft: 0, xp: 190 }); // 10 XP vor Level 2
    const vorher = await trainer(page);
    await oeffne(page);
    for (const art of ARTEN) {
      await starteRaetsel(spiel(page), page, art, 1);
      await loeseRaetsel(spiel(page), page);
      await zumMenue(spiel(page), art);
    }
    expect((await stand(page)).geloest).toEqual({ plus: 1, mauer: 1, kaefige: 1, ziel: 1 });
    await schliesse(page);
    expect(await trainer(page)).toEqual(vorher);
  });

  // Tage aus KOU3: Klasse 5+ bekommt jede Art einmal
  test('KOB5: das Tagesrätsel ist einmal am Tag lösbar und ändert den Spielstand nicht', async ({ page }) => {
    test.slow();
    await ohneTutorials(page);
    await page.clock.setFixedTime(new Date(2027, 0, 4, 12));
    await app(page);
    const taeglich = spiel(page).locator('#daily');
    for (const [tag, art] of [[4, 'kaefige'], [5, 'mauer'], [6, 'plus'], [7, 'ziel']]) {
      await page.clock.setFixedTime(new Date(2027, 0, tag, 12));
      await page.reload();
      const vorher = await trainer(page);
      await oeffne(page);
      await expect(taeglich).toHaveText('Tagesrätsel');
      await taeglich.click();
      expect((await stand(page)).laufend).toMatchObject({ modus: art, tagesraetsel: true });
      await loeseRaetsel(spiel(page), page);
      await zumMenue(spiel(page), art);
      for (let mal = 0; mal < 2; mal++) {
        await expect(taeglich).toHaveText('Tagesrätsel heute erledigt');
        await expect(taeglich).toBeDisabled();
        await schliesse(page);
        if (!mal) { await page.reload(); await oeffne(page); }
      }
      expect(await trainer(page)).toEqual(vorher);
    }
  });

  test('KOB6: eine Meldung mit XP (alte Knobelwerkstatt aus dem Zwischenspeicher) bringt nichts', async ({ page }) => {
    const fehler = []; page.on('pageerror', e => fehler.push(e.message));
    await app(page);
    const vorher = await trainer(page);
    await oeffne(page);
    await spiel(page).locator('body').evaluate(() => {
      const m = { type: 'knobel:result', mode: 'mauer', stufe: 5, tipps: 0, xp: 100, seed: 1 };
      for (const d of [m, m, { ...m, xp: 'x', seed: 2 }, { type: 'knobel:result', mode: 'mauer', stufe: 1, seed: 3 }]) window.parent.postMessage(d, location.origin);
    });
    await nachrichtenRuhe(page);
    expect(await trainer(page)).toEqual(vorher);
    expect(fehler).toEqual([]);
  });

  test('KOB8: knobel:init nennt nur die Inhalte, zurück kommt keine Meldung', async ({ page }) => {
    await ohneTutorials(page);
    await page.addInitScript(() => { (window.top.__post = window.top.__post || []); addEventListener('message', e => { if (e.data && e.data.type) window.top.__post.push(e.data); }); });
    await app(page);
    await oeffne(page);
    for (const art of ['mauer', 'ziel']) {
      await starteRaetsel(spiel(page), page, art, 1);
      await loeseRaetsel(spiel(page), page);
      await zumMenue(spiel(page), art);
    }
    await nachrichtenRuhe(page);
    // „← Zurück“ fragt nur nach dem nächsten Schritt und trägt kein Ergebnis
    const post = await page.evaluate(() => window.__post.filter(d => d.type !== 'spiel:zurueck'));
    expect(post.map(d => d.type)).toEqual(['knobel:init']);
    expect(Object.keys(post[0]).sort()).toEqual(['inhalte', 'type']);
  });

  for (const version of ['v19-app-2.18.json', 'v20-app-2.19.json']) test(`KOB9: Sicherung mit dem Stand ${version} einspielen`, async ({ page }) => {
    await app(page);
    const heute = new Date();
    const gestern = new Date(heute - 864e5);
    const alt = { ...ausApp(version), xp: 5000, achievements: ['first', 'level5', 'level10'], lastRoundDate: gestern.toDateString(), changelogSeenVersion: '9.9' };
    const plaetze = { henry_knobel: datei('knobelstaende', 'app-2.19-mauer.json') };
    const text = JSON.stringify(S.baueSicherung(alt, k => plaetze[k] ?? null, { appVersion: '2.19', jetzt: heute }));
    await page.evaluate(() => { showScreen('settings'); populateSettings(); });
    const wahl = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Spielstand wiederherstellen', exact: true }).click();
    await (await wahl).setFiles({ name: 'sicherung.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
    await page.locator('#sicherung-ja').click();
    await expect(page.locator('#screen-home')).toBeVisible();
    await expect.poll(() => page.evaluate(() => state.xp)).toBe(5000);
    expect(await page.evaluate(() => [getLevelInfo(state.xp).level, state.achievements])).toEqual([9, alt.achievements]);
    expect(await stand(page)).toEqual(JSON.parse(plaetze.henry_knobel));
    await istOffen(page);
  });
});

test.describe('Knobelwerkstatt ohne XP', () => {
  // Alles, was ein Kind sehen oder hören kann, auch in versteckten Teilen der Seite
  const alleTexte = ort => ort.locator('body').evaluate(b => {
    const k = b.cloneNode(true);
    k.querySelectorAll('script, style').forEach(x => x.remove());
    return [k.textContent, ...[...k.querySelectorAll('*')].flatMap(e => ['aria-label', 'title', 'alt', 'placeholder', 'aria-description'].map(a => e.getAttribute(a) || ''))].join(' ');
  });
  for (const [wo, start] of Object.entries(ORTE)) test(`KOB12: nirgends „XP“ (${wo})`, async ({ page }) => {
    test.slow();
    const ort = await start(page);
    const pruefe = async wobei => expect(await alleTexte(ort), wobei).not.toMatch(/\bXP\b/);
    await pruefe('Menü');
    // Unter der Überschrift bleibt keine leere Zeile
    expect(await ort.locator('#menu h1').evaluate(h => [...h.parentElement.children].filter(e => e !== h && e.getBoundingClientRect().height > 0).length)).toBe(0);
    for (const art of ['plus', 'mauer', 'kaefige']) {
      await ort.locator(`#start-${art}`).click();
      await expect(ort.locator('#tutorial')).toBeVisible();
      for (let i = 0; i < 6 && await ort.locator('#tutorial').isVisible(); i++) {
        await pruefe(`${art}: Tutorial ${i + 1}`);
        if (await ort.locator('#tut-weiter').isVisible()) await ort.locator('#tut-weiter').click();
        else break; // Mitmach-Schritt: dessen Text ist geprüft
      }
      if (await ort.locator('#tutorial').isVisible()) await ort.locator('#tut-ueberspringen').click();
      await pruefe(`${art}: Spiel`);
      await ort.locator('#hilfe-knopf').click();
      await pruefe(`${art}: Hilfe`);
      await ort.locator('#hilfe-schliessen').click();
      await ort.locator('#t-hint').click();
      await pruefe(`${art}: nach dem Tipp`);
      if (!await ort.locator('#solved').isVisible()) await loeseRaetsel(ort, page);
      await pruefe(`${art}: gelöst`);
      await zumMenue(ort, art);
    }
    await ort.locator('#start-ziel').click();
    await pruefe('Zielzahl: Tutorial');
    await ort.locator('#zl-ueberspringen').click();
    await loeseRaetsel(ort, page, { tipps: 1 });
    await pruefe('Zielzahl: gelöst');
  });

  for (const [wo, start] of Object.entries(ORTE)) for (const art of ARTEN) test(`KOB13, KOB15: Lobsatz nach 0, 1 und 2 Tipps, ${art} ${wo}`, async ({ page }) => {
    test.slow();
    await ohneTutorials(page);
    const ort = await start(page);
    for (const tipps of [0, 1, 2]) {
      await starteRaetsel(ort, page, art, 3);
      await loeseRaetsel(ort, page, { tipps });
      await expect(lobsatz(ort, art)).toHaveText(satz(tipps));
      if (art === 'ziel') {
        await expect(ort.locator('#zl-xp')).toHaveAttribute('aria-live', 'polite');
        await expect(ort.locator('#zl-ansage')).toHaveText(/^Gelöst: .+ = \d+\.$/);
      } else await expect(ort.locator('#status')).toHaveText('Gelöst! ' + satz(tipps));
      await zumMenue(ort, art);
    }
    expect((await stand(page)).tagesXp).toEqual({ datum: null, xp: 0 });
  });

  for (const art of ARTEN) test(`KOB14: Tipps zählen nach dem Neuladen weiter (${art})`, async ({ page }) => {
    await ohneTutorials(page);
    await page.goto('/knobel/');
    await starteRaetsel(page, page, art, 3);
    if (art === 'ziel') {
      // Zwei Tipps an zwei verschiedenen Ständen: zwischen beiden den Tipp befolgen
      await page.locator('#zl-tipp').click();
      const { seed, schritte } = (await stand(page)).laufend;
      const t = L.zielTipp(L.generatePuzzle('ziel', 3, seed), schritte);
      for (const w of [`[data-platz="${t.i}"]`, `[data-op="${t.op}"]`, `[data-platz="${t.j}"]`]) await page.locator(`#ziel ${w}`).click();
      await page.waitForTimeout(370);
      await page.locator('#zl-tipp').click();
      await expect(page.locator('#zl-tipp')).toHaveText('Tipp (2)');
      await page.locator('#zl-menue').click();
    } else {
      for (let i = 0; i < 2; i++) await page.locator('#t-hint').click();
      await page.locator('#back').click();
    }
    await page.reload();
    await page.locator('#resume').click();
    await loeseRaetsel(page, page);
    await expect(lobsatz(page, art)).toHaveText(satz(2));
  });

  test('KOB16: Zeit und Bestzeit, sonst nichts', async ({ page }) => {
    for (const [sek, info] of [[83, 'Zeit 1:23 · neue Bestzeit'], [61, 'Zeit 1:01 · neue Bestzeit'], [83, 'Zeit 1:23']]) {
      await page.clock.setFixedTime(new Date(2027, 0, 5, 12)); // die Sekunde kommt aus einem Zeitgeber, siehe unten
      await page.goto('/knobel/index.html?debug=1&modus=plus&stufe=2&seed=4');
      const { frei } = await page.evaluate(() => {
        const { puzzle: p } = window.__knobel.cur, L = window.__knobel.L, frei = [];
        for (let r = 0; r < p.n; r++) for (let c = 0; c < p.n - r; c++) if (!L.istFest('plus', p, r, c)) frei.push([r, c, p.loesung[r][c]]);
        return { frei };
      });
      // Zeit setzen und die letzten Ziffern im selben Atemzug tippen, damit keine Sekunde dazwischenkommt
      await page.evaluate(([sek, frei]) => {
        window.__knobel.cur.sek = sek;
        for (const [r, c, w] of frei) {
          document.querySelector(`#board [data-r="${r}"][data-c="${c}"]`).click();
          for (const z of String(w)) document.querySelector(`#pad .key[data-k="${z}"]`).click();
        }
      }, [sek, frei]);
      await expect(page.locator('#solved')).toBeVisible();
      await expect(page.locator('#s-info')).toHaveText(info);
    }
  });

  test('KOB17: Zielzahl auf längerem Weg, dann nochmal auf dem kürzesten', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1&modus=ziel&stufe=2&seed=8220'); // 2, 4, 5, 8 → 36
    const rechne = async (a, op, b) => {
      const k = w => page.locator('#zl-zahlen button').filter({ hasText: new RegExp(`^${w}$`) }).first();
      await k(a).click(); await page.locator(`#zl-zeichen [data-op="${op}"]`).click(); await k(b).click(); await page.waitForTimeout(370);
    };
    await rechne(2, '+', 5); await rechne(4, '×', 7); await rechne(8, '+', 28);
    await expect(page.locator('#zl-xp')).toHaveText(satz(0));
    await expect(page.locator('#zl-sagen')).toHaveText('Es geht auch mit 2 Rechnungen. Findest du den Weg?');
    await page.locator('#zl-nochmal').click();
    await rechne(5, '×', 8); await rechne(40, '−', 4);
    await expect(page.locator('#zl-xp')).toHaveText('Nochmal gelöst!');
    expect((await stand(page)).geloest.ziel).toBe(1);
  });

  // KOB19: kurz vor dem Ziel mit vielen Tipps, langer Zeit und Bestzeit fortsetzen, in der App (ihre Leiste nimmt 56 px)
  const VIELE = [10, 12];
  const FALL = {
    plus: { stufe: 2, seed: 4 }, mauer: { stufe: 2, seed: 7 }, kaefige: { stufe: 1, seed: 9 },
    ziel: { stufe: 2, seed: 8220, schritte: [{ i: 0, op: '+', j: 2 }, { i: 1, op: '×', j: 2 }] },
  };
  const LAGEN = [...['plus', 'mauer', 'kaefige'].flatMap(art => [[art, 320, 456], [art, 320, 568], [art, 1024, 640]]),
    ['ziel', 320, 568], ['ziel', 568, 320], ['ziel', 734, 343]];
  for (const [art, width, height] of LAGEN) test(`KOB19: Lobsatz einzeilig, Knöpfe im Bild, ${art} ${width} × ${height}`, async ({ page }) => {
    test.slow();
    await ohneTutorials(page);
    for (const tipps of VIELE) {
      const { stufe, seed, schritte } = FALL[art];
      const laufend = art === 'ziel'
        ? { modus: art, stufe, seed, genVersion: 2, schritte, getippt: Array.from({ length: tipps }, (_, i) => String(i)), tipps, tagesraetsel: false }
        : { modus: art, stufe, seed, genVersion: 2, notizen: {}, hinweise: {}, tipps, sek: 754, tagesraetsel: false,
          eingabe: Array.from({ length: { plus: 3, mauer: 4, kaefige: 3 }[art] }, (_, r, n = { plus: 3, mauer: 4, kaefige: 3 }[art]) => Array(art === 'kaefige' ? n : n - r).fill(art === 'kaefige' ? 0 : null)) };
      await page.setViewportSize({ width: 390, height: 844 });
      await app(page);
      await page.evaluate(k => localStorage.setItem('henry_knobel', JSON.stringify(k)), { laufend });
      await oeffne(page);
      await spiel(page).locator('#resume').click();
      if (art === 'ziel') {
        for (const s of ['[data-platz="3"]', '[data-op="+"]', '[data-platz="2"]']) await spiel(page).locator(`#ziel ${s}`).click();
        await page.waitForTimeout(370);
        await expect(spiel(page).locator('#zl-sagen')).toHaveText('Es geht auch mit 2 Rechnungen. Findest du den Weg?');
      } else {
        await loeseRaetsel(spiel(page), page);
        await expect(spiel(page).locator('#s-info')).toHaveText(/^Zeit 1\d:\d\d · neue Bestzeit$/);
      }
      // Erst jetzt klein: bei 320 × 456 verdecken Hinweis und Tasten das Brett (schon vor 2.20), gelöst wird deshalb im großen Fenster.
      await page.setViewportSize({ width, height });
      await expect(lobsatz(spiel(page), art)).toHaveText(satz(tipps));
      const lage = await lobsatz(spiel(page), art).evaluate(el => {
        const r = document.createRange(); r.selectNodeContents(el);
        const zeilen = new Set([...r.getClientRects()].map(x => Math.round(x.top))).size, b = r.getBoundingClientRect();
        // Schriften laufen je Gerät etwas anders: 5 % Luft, damit der Satz nirgends umbricht.
        const k = getComputedStyle(el.parentElement), platz = el.parentElement.clientWidth - parseFloat(k.paddingLeft) - parseFloat(k.paddingRight);
        const luft = b.width * 1.05 <= platz || `${Math.round(b.width)} von ${platz}`;
        return { zeilen, luft, drin: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight };
      });
      expect(lage).toEqual({ zeilen: 1, luft: true, drin: true });
      for (const id of art === 'ziel' ? ['#zl-weiter', '#zl-nochmal'] : ['#s-next']) await expect(spiel(page).locator(id)).toBeInViewport({ ratio: 1 });
      await zumMenue(spiel(page), art);
      await expect(spiel(page).locator('#menu')).toBeVisible();
    }
  });

  test('KOB20: zweimal ohne Tipp steigt die empfohlene Stufe, zweimal mit Tipp sinkt sie, das Tagesrätsel zählt nicht', async ({ page }) => {
    test.slow();
    await ohneTutorials(page);
    await page.clock.setFixedTime(new Date(2027, 0, 6, 12)); // Tagesrätsel: Plus-Pyramide
    await page.goto('/knobel/');
    const stufe = async () => (({ stufe, serie }) => [stufe.plus, serie.plus])(await stand(page));
    const runde = async (st, tipps) => { await starteRaetsel(page, page, 'plus', st); await loeseRaetsel(page, page, { tipps }); await page.locator('#s-menu').click(); return stufe(); };
    expect(await runde(1, 0)).toEqual([1, 1]);
    await page.locator('#daily').click();
    await loeseRaetsel(page, page, { tipps: 1 });
    await page.locator('#s-menu').click();
    expect(await stufe()).toEqual([1, 1]);
    expect(await runde(1, 0)).toEqual([2, 0]);
    await expect(page.locator('.lvl[data-modus="plus"][data-stufe="2"]')).toHaveAttribute('aria-label', 'Stufe 2, empfohlen');
    expect(await runde(2, 1)).toEqual([2, -1]);
    expect(await runde(2, 1)).toEqual([1, 0]);
  });

  for (const art of ARTEN) test(`KOB21: in 2.19 angefangen, nach dem Update weiterknobeln (${art})`, async ({ page }) => {
    const alt = JSON.parse(datei('knobelstaende', `app-2.19-${art}.json`)), lf = alt.laufend;
    await ohneTutorials(page);
    await page.clock.setFixedTime(new Date(2027, 0, 5, 16));
    await app(page);
    await page.evaluate(t => localStorage.setItem('henry_knobel', t), JSON.stringify(alt));
    await oeffne(page);
    await expect(spiel(page).locator('#daily')).toHaveText('Tagesrätsel heute erledigt');
    await spiel(page).locator('#resume').click();
    const jetzt = (await stand(page)).laufend;
    if (art === 'ziel') {
      expect(jetzt).toEqual(lf);
      await expect(spiel(page).locator('#zl-weg li:not(.leer)')).toHaveCount(1);
    } else {
      expect({ ...jetzt, sek: 0 }).toEqual({ ...lf, sek: 0 });
      expect(jetzt.sek).toBeGreaterThanOrEqual(lf.sek);
      for (const [r, zeile] of lf.eingabe.entries()) for (const [c, w] of zeile.entries()) if (w) await expect(spiel(page).locator(`#board [data-r="${r}"][data-c="${c}"]`)).toContainText(String(w));
    }
    await loeseRaetsel(spiel(page), page);
    await expect(lobsatz(spiel(page), art)).toHaveText(satz(lf.tipps));
    const neu = await stand(page);
    expect(neu.geloest).toEqual({ ...alt.geloest, [art]: alt.geloest[art] + 1 });
    expect(neu.tagesXp).toEqual(alt.tagesXp);
    for (const a of ['plus', 'mauer', 'kaefige']) expect(neu.bestSek[a]).toMatchObject(alt.bestSek[a]);
  });

  for (const art of ['mauer', 'ziel']) test(`KOB22: beim Lösen klingen nur die vier Töne wie in 2.19 (${art})`, async ({ page }) => {
    await ohneTutorials(page);
    await page.addInitScript(() => {
      window.__toene = [];
      const f = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...a) { window.__toene.push(Math.round(f.get.call(this.frequency))); return start.apply(this, a); };
    });
    await page.goto('/knobel/');
    const LOESEN = [523, 659, 784, 1047];
    for (const an of [true, false]) {
      if (!an) await page.locator('#mute-menu').click();
      await page.evaluate(() => { window.__toene.length = 0; });
      await starteRaetsel(page, page, art, 5);
      await loeseRaetsel(page, page);
      const toene = await page.evaluate(() => window.__toene);
      if (an) { expect(toene.slice(-4)).toEqual(LOESEN); expect(toene.filter(t => t >= 1200)).toEqual([]); } // die alten Zusatztöne begannen bei 1200 Hz
      else expect(toene).toEqual([]);
      await zumMenue(page, art);
    }
  });
});
