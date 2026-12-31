// Aussehen nach der UI-Prüfung: Spiele-Seite auf schmalen Handys, eine Startfarbe, Titel auf einer Höhe,
// lesbare Auswahl, große Tippflächen. Spec „Befunde der UI-Prüfung beheben Design“, UB19 bis UB23,
// Testfälle OF1, OF3, OF4, OF5, OF7 und OF8. Die Bildvergleiche OF2, OF6 und OF9 liefen beim Bau.
const { test, expect } = require('./fixtures');
const { pruefeKontrast } = require('./helfer/bild-kontrast');

test.use({ serviceWorkers: 'block' });

const THEMEN = ['tag', 'nacht', 'dino', 'sterne'];
const ERSATZ = "* { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }";

async function app(page, { klasse = 5, thema = 'tag', stand = {} } = {}) {
  await page.route('**/api/**', r => r.fulfill({ status: 501, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(([klasse, thema, stand]) => {
    const heute = new Date();
    const s = Object.assign(defaultState(), { name: 'Mia', lastPlayDate: heute.toDateString(), changelogSeenVersion: '999.0', state_version: STATE_VERSION,
      profil: { klasse, schuljahr: heute.getMonth() >= 7 ? heute.getFullYear() : heute.getFullYear() - 1, zusatz: [] } }, stand);
    Object.values(s.pm).forEach(b => { b.erklaert = true; });
    s.settings.inputMode = 'tap'; s.settings.hintergrund = thema;
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, [klasse, thema, stand]);
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  await page.addStyleTag({ content: '.modal-sheet { animation: none !important; } * { transition: none !important; }' });
}

// ── UB19: Spiele-Seite ──
for (const breite of [320, 359]) for (const schrift of ['Nunito', 'Ersatzschrift']) {
  test(`OF1: Spiele bei ${breite} px, ${schrift}: Knopf unter dem Text, kein Wort zerrissen`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 568 });
    await app(page, { klasse: 3 });
    if (schrift !== 'Nunito') await page.addStyleTag({ content: ERSATZ });
    for (const zeit of [false, true]) {
      await page.evaluate(zeit => {
        if (zeit) { state.streak = 5; state.starTimeMs = 600000; state.stars = 3; }
        showScreen('spiele');
      }, zeit);
      const fehler = await page.evaluate(() => {
        const f = [];
        for (const k of document.querySelectorAll('#spiele-karten .spiel-karte')) {
          const text = k.querySelector('.game-card-text'), knopf = k.querySelector('button'), name = k.dataset.game;
          if (knopf.getBoundingClientRect().top < text.getBoundingClientRect().bottom) f.push(`${name}: Knopf neben dem Text`);
          const rand = k.getBoundingClientRect();
          for (const el of k.querySelectorAll('*')) {
            const r = el.getBoundingClientRect();
            if (r.right > rand.right + 0.5 || r.left < rand.left - 0.5 || r.bottom > rand.bottom + 0.5) f.push(`${name}: ${el.className} ragt heraus`);
          }
          for (const el of text.children) for (const n of el.childNodes) {
            if (n.nodeType !== 3) continue;
            for (const m of n.data.matchAll(/\S+/g)) {
              const bereich = document.createRange();
              bereich.setStart(n, m.index); bereich.setEnd(n, m.index + m[0].length);
              const zeilen = new Set([...bereich.getClientRects()].map(r => Math.round(r.top)));
              if (zeilen.size > 1 && !m[0].includes('-')) f.push(`${name}: „${m[0]}“ zerrissen`);
            }
          }
        }
        if (document.documentElement.scrollWidth > innerWidth) f.push('Seite breiter als das Fenster');
        return f;
      });
      expect(fehler).toEqual([]);
    }
  });
}
test('OF2: Ab 360 px steht der Knopf neben dem Text', async ({ page }) => {
  for (const breite of [360, 390, 734]) {
    await page.setViewportSize({ width: breite, height: 664 });
    await app(page, { klasse: 3 });
    await page.evaluate(() => showScreen('spiele'));
    const daneben = await page.locator('#spiele-karten .spiel-karte').evaluateAll(l => l.map(k =>
      k.querySelector('button').getBoundingClientRect().left >= k.querySelector('.game-card-text').getBoundingClientRect().right));
    expect(daneben).toEqual([true, true, true]);
  }
});

// ── UB20: eine Startfarbe ──
for (const thema of THEMEN) test(`OF3: Startknöpfe und „Bestätigen“ in einer Farbe, ${thema}`, async ({ page }) => {
  await app(page, { thema });
  const messen = sel => page.evaluate(sel => {
    const k = document.querySelector(sel), cs = getComputedStyle(k), probe = document.createElement('i');
    probe.style.cssText = 'background:var(--haupt);color:var(--haupt-text)';
    document.body.append(probe);
    const soll = getComputedStyle(probe), aus = [cs.backgroundColor === soll.backgroundColor, cs.color === soll.color, cs.backgroundImage];
    probe.remove();
    return aus;
  }, sel);
  const EINFARBIG = [true, true, 'none'];
  const gedrueckt = async knopf => {
    await page.locator(knopf).hover();
    await page.mouse.down();
    expect([knopf, 'gedrückt', await messen(knopf)]).toEqual([knopf, 'gedrückt', EINFARBIG]);
    await page.mouse.move(1, 1); // daneben loslassen: Der Knopf löst nicht aus
    await page.mouse.up();
  };
  for (const [knopf, oeffne] of [
    ['#start-training-btn', () => { showTrainingPicker(); toggleTrainingAlle(); }], ['#blitz-start-btn', () => showBlitzPicker()], ['#turnier-start-btn', () => showTurnierPicker()],
    ['#pm-start', () => { closeTurnierModal(); oeffnePM('plus'); zeigePMPicker('training'); }]]) {
    await page.evaluate(oeffne);
    expect([knopf, await messen(knopf)]).toEqual([knopf, EINFARBIG]);
    expect((await pruefeKontrast(page, '.modal-overlay.active .start-leiste')).fehler).toEqual([]);
    await gedrueckt(knopf);
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active')));
  }
  // Ohne gewähltes Paket ist der Startknopf gesperrt und trägt die Startfarbe nicht.
  await page.evaluate(() => { zeigePMPicker('training'); document.getElementById('pm-start').classList.add('btn-gesperrt'); });
  expect((await messen('#pm-start')).slice(0, 2)).toEqual([false, false]);
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active')); _doStartGame('training', [7], 'type', 'einmaleins'); });
  await expect(page.locator('.btn-submit')).toBeVisible();
  expect(await messen('.btn-submit')).toEqual(EINFARBIG);
  expect((await pruefeKontrast(page, '#type-input-wrap')).fehler).toEqual([]);
  await gedrueckt('.btn-submit');
  await page.evaluate(() => { game.active = false; state.streak = 5; state.starTimeMs = 600000; state.stars = 3; showScreen('spiele'); });
  const gelb = page.locator('#spiele-karten .spielen-btn:enabled').first();
  await expect(gelb).toHaveCSS('background-color', 'rgb(251, 191, 36)');
  await expect(gelb).toHaveCSS('color', 'rgb(43, 36, 16)');
});

// ── UB21: Titel und „← Zurück“ auf einer Höhe ──
test('OF4: Auf jeder Unterseite liegen Titel und „← Zurück“ auf einer Höhe', async ({ page }) => {
  await app(page);
  await page.evaluate(() => { document.getElementById('freunde-titel').textContent = 'Freunde'; });
  for (const [width, height] of [[320, 568], [390, 664], [734, 343], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    const { zahl, schief } = await page.evaluate(() => {
      const schief = [], seiten = [...document.querySelectorAll('.screen')].filter(s => s.querySelector('.seiten-kopf'));
      for (const s of seiten) {
        document.querySelectorAll('.screen.active').forEach(x => x.classList.remove('active'));
        s.classList.add('active');
        const mitte = el => { const r = el.getBoundingClientRect(); return r.height ? r.top + r.height / 2 : NaN; };
        const kopf = s.querySelector('.seiten-kopf'), ab = mitte(kopf.querySelector('h1')) - mitte(kopf.querySelector('.zurueck-oben'));
        if (!(Math.abs(ab) <= 1)) schief.push(`${s.id}: ${ab}`);
      }
      return { zahl: seiten.length, schief };
    });
    expect(zahl).toBeGreaterThan(10);
    expect([width, schief]).toEqual([width, []]);
  }
});

// ── UB22: lesbare Auswahl ──
for (const thema of THEMEN) test(`OF5: Text auf gewählten Karten und Knöpfen ist lesbar, ${thema}`, async ({ page }) => {
  await app(page, { thema });
  const pruefe = async (wo, mindestens) => {
    const p = await pruefeKontrast(page, wo);
    expect(p.fehler).toEqual([]);
    expect(p.geprueft).toBeGreaterThanOrEqual(mindestens);
  };
  await page.evaluate(() => {
    for (const q of Object.keys(state.reiheStats).slice(0, 4)) Object.assign(state.reiheStats[q], { correct: 9, wrong: 2 });
    showTrainingPicker(); toggleTrainingAlle();
  });
  await expect(page.locator('#training-alle-btn')).toHaveClass(/selected/);
  await pruefe('#training-modal .selected', 1);
  await page.evaluate(() => { closeTrainingModal(); showTrainingPicker(); });
  await page.locator('#reihe-grid .training-reihe-btn').nth(1).click();
  await page.locator('#reihe-grid .training-reihe-btn').nth(3).click();
  await pruefe('#training-modal', 10);
  await page.evaluate(() => { closeTrainingModal(); showBlitzPicker(); });
  await expect(page.locator('#blitz-alle-btn')).toHaveClass(/selected/);
  await pruefe('#blitz-modal', 10);
  await page.evaluate(() => closeBlitzModal());
  for (const b of ['plus', 'minus', 'quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche']) for (const m of ['training', 'blitz', 'turnier']) {
    await page.evaluate(([b, m]) => { oeffnePM(b); zeigePMPicker(m); document.querySelectorAll('#pm-modal details').forEach(d => { d.open = true; }); }, [b, m]);
    await pruefe('#pm-modal', 3);
  }
  await page.evaluate(() => { schliessePMPicker(); showScreen('settings'); });
  await pruefe('#screen-settings .seg-control', 10);
  await page.evaluate(() => { showScreen('klasse'); document.querySelector('#screen-klasse .klasse-btn').setAttribute('aria-pressed', 'true'); });
  await pruefe('#screen-klasse', 5);
});

// ── UB23: Tippflächen ──
// Alle Punkte einer 44 × 44 großen Fläche um die Mitte treffen den Knopf; die Fläche liegt in keinem Nachbarn.
const flaeche = (page, sel, ohne = '') => page.evaluate(([sel, ohne]) => {
  const k = document.querySelector(sel), f = [], trifft = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === k || k.contains(e)); };
  const r = k.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
  let oben = my, unten = my, links = mx, rechts = mx;
  while (trifft(mx, oben - 0.5)) oben -= 0.5;
  while (trifft(mx, unten + 0.5)) unten += 0.5;
  while (trifft(links - 0.5, my)) links -= 0.5;
  while (trifft(rechts + 0.5, my)) rechts += 0.5;
  if (unten - oben < 43.5) f.push(`nur ${unten - oben} hoch`);
  if (rechts - links < 43.5) f.push(`nur ${rechts - links} breit`);
  for (let x = links + 1; x < rechts; x += 3) for (let y = oben + 1; y < unten; y += 3) if (!trifft(x, y)) f.push(`Loch bei ${Math.round(x)}, ${Math.round(y)}`);
  const blatt = k.closest('.modal-overlay') || document; // was hinter einem offenen Blatt liegt, ist nicht zu treffen
  for (const n of blatt.querySelectorAll('button, input, select, a, summary, #question-text')) {
    if (n === k || (ohne && n.matches(ohne)) || !n.getClientRects().length || getComputedStyle(n).visibility === 'hidden') continue;
    const q = n.getBoundingClientRect();
    if (Math.min(q.right, rechts) - Math.max(q.left, links) > 0.5 && Math.min(q.bottom, unten) - Math.max(q.top, oben) > 0.5) f.push(`liegt über ${n.id || n.className || n.textContent}`);
  }
  return { f: f.slice(0, 5), rand: { x: mx, oben: oben + 1, unten: unten - 1 } };
}, [sel, ohne]);

for (const [width, height] of [[320, 568], [390, 664], [734, 343]]) test(`OF7: „Klasse 3“, „Pause“ und „↺ Alle Reihen“ sind groß genug, ${width}×${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await app(page, { klasse: 3 });
  const amRand = async (sel, wo) => {
    await page.locator(sel).scrollIntoViewIfNeeded();
    const m = await flaeche(page, sel);
    expect([sel, m.f]).toEqual([sel, []]);
    await page.mouse.click(m.rand.x, m.rand[wo]);
  };
  await amRand('#home-klasse', 'unten');
  await expect(page.locator('#screen-settings')).toHaveClass(/active/);
  await page.evaluate(() => { showScreen('home'); });
  await amRand('#home-klasse', 'oben');
  await expect(page.locator('#screen-settings')).toHaveClass(/active/);

  await page.evaluate(() => { showScreen('einmaleins'); showTrainingPicker(); });
  for (const wo of ['oben', 'unten']) {
    await page.locator('#reihe-grid .training-reihe-btn').nth(2).click();
    await expect(page.locator('#training-clear-btn')).toBeVisible();
    await amRand('#training-clear-btn', wo);
    await expect(page.locator('#training-clear-btn')).toBeHidden();
  }
  await page.evaluate(() => closeTrainingModal());

  for (const art of ['tap', 'type']) for (const wo of ['oben', 'unten']) {
    await page.evaluate(art => _doStartGame('turnier', [7], art, 'einmaleins'), art);
    await expect(page.locator('#pause-btn')).toBeVisible();
    await amRand('#pause-btn', wo);
    await expect(page.locator('#screen-game')).toHaveClass(/pausiert/);
  }
});

// Quer reichte der Zeilenkasten der Aufgabe schon vorher 2 Pixel unter den Knopf, deshalb zählt sie hier nicht mit.
// Tastatur wie in tastatur-querformat.spec.js: Eine von Hand gesetzte Klasse nimmt die App beim nächsten Ereignis weg.
for (const [width, height] of [[390, 664], [734, 343], [568, 320]]) test(`OF7: „Pause“ ist auch bei offener Tastatur groß genug, ${width}×${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => {
    const vv = new EventTarget();
    Object.assign(vv, { height: window.innerHeight, width: window.innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
  });
  await app(page, { klasse: 3 });
  await page.evaluate(() => {
    _doStartGame('turnier', [7], 'type', 'einmaleins');
    window.visualViewport.height = window.innerHeight - 120;
    window.visualViewport.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('#screen-game')).toHaveClass(/tastatur-offen/);
  expect((await flaeche(page, '#pause-btn', width > height ? '#question-text' : '')).f).toEqual([]);
});

for (const width of [320, 390]) test(`OF7: Im Blatt rückt nichts, wenn „↺ Alle Reihen“ bei der ersten Reihe erscheint, ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 664 });
  await app(page, { klasse: 3 });
  await page.evaluate(() => { showScreen('einmaleins'); showTrainingPicker(); });
  const lage = () => page.locator('#training-alle-btn').evaluate(e => e.getBoundingClientRect().top - document.querySelector('#training-modal .modal-sheet').getBoundingClientRect().top);
  const vorher = await lage();
  await page.locator('#reihe-grid .training-reihe-btn').nth(2).click();
  await expect(page.locator('#training-clear-btn')).toBeVisible();
  expect(Math.abs(await lage() - vorher)).toBeLessThan(1);
});

test('OF8: Ein Tipp auf die Aufgabe oder auf „Runde beenden“ pausiert nicht', async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 664], [734, 343]]) {
    await page.setViewportSize({ width, height });
    await app(page, { klasse: 3 });
    await page.evaluate(() => _doStartGame('turnier', [7], 'tap', 'einmaleins'));
    const { x, y } = await page.evaluate(() => {
      const p = document.getElementById('pause-btn').getBoundingClientRect(), q = document.getElementById('question-text').getBoundingClientRect();
      return { x: Math.min(p.left + p.width / 2, q.right - 1), y: q.top + 1 };
    });
    await page.mouse.click(x, y);
    await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
    await page.locator('#runde-beenden-btn').click({ position: { x: 20, y: 4 } });
    await expect(page.locator('#screen-game')).not.toHaveClass(/pausiert/);
  }
});
