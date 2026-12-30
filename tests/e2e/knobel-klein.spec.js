// Das ganze Brett der Knobelwerkstatt passt auch auf kleine Bildschirme (Spec „Spiele einheitlich bedienen“,
// SB15 bis SB19; Testfälle ZH67 bis ZH83). ZH80 vergleicht zwei Stände und läuft einmal vor dem Pull Request.
const { test, expect } = require('./fixtures');
const { verlasse } = require('./helfer/spiele');
const { spiel, zweiBilder, start, oeffne, feld, taste } = require('./helfer/brett');
test.use({ serviceWorkers: 'block' });

const GROESSEN = [[320, 456], [320, 568], [375, 553], [375, 667], [390, 664]];
const ARTEN = ['plus', 'mauer', 'kaefige'];
const STUFEN = [1, 3, 5];
const falsche = z => (z === 1 ? 2 : 1);
const knopf = (page, id) => spiel(page).locator(id).click();
const meldung = page => spiel(page).locator('#status');

// Alles, was SB15 und SB16 verlangen, in einem Durchgang gemessen. Leere Liste: alles in Ordnung.
const befund = (page, art, [w, h]) => spiel(page).locator('#board').evaluate((b, { art, stein, mindestens }) => {
  const aus = [], a = document.getElementById('area'), A = a.getBoundingClientRect();
  if (a.scrollHeight > a.clientHeight || a.scrollWidth > a.clientWidth) aus.push(`Brett rollt: ${a.scrollHeight} > ${a.clientHeight}`);
  if (document.getElementById('game').scrollHeight > innerHeight) aus.push('Seite rollt');
  const leinwand = document.createElement('canvas').getContext('2d');
  // Fläche der Ziffern selbst, ohne den Leerraum der Zeile
  const tinte = knoten => {
    const r = document.createRange(); r.selectNodeContents(knoten);
    const q = r.getBoundingClientRect(), s = getComputedStyle(knoten.nodeType === 3 ? knoten.parentNode : knoten);
    leinwand.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const m = leinwand.measureText(knoten.textContent), grund = q.top + m.fontBoundingBoxAscent;
    return { l: q.left, r: q.right, o: grund - m.actualBoundingBoxAscent, u: grund + m.actualBoundingBoxDescent };
  };
  const kasten = e => { const q = e.getBoundingClientRect(); return { l: q.left, r: q.right, o: q.top, u: q.bottom }; };
  const trifft = (x, y) => x.l < y.r - 0.5 && y.l < x.r - 0.5 && x.o < y.u - 0.5 && y.o < x.u - 0.5;
  // Rundes Zeichen gegen Rechteck
  const imKreis = (k, t) => {
    const x = (k.l + k.r) / 2, y = (k.o + k.u) / 2, dx = Math.max(t.l - x, 0, x - t.r), dy = Math.max(t.o - y, 0, y - t.u);
    return Math.hypot(dx, dy) < (k.r - k.l) / 2 - 0.5;
  };
  const zahlen = [], kreise = [], chips = [], kreuze = [];
  for (const e of b.querySelectorAll('[data-r]')) {
    const q = e.getBoundingClientRect(), wo = `${e.dataset.r}/${e.dataset.c}`;
    if (q.top < A.top - 0.5 || q.bottom > A.bottom + 0.5 || q.left < 0 || q.right > innerWidth) aus.push(`${wo} ragt hinaus`);
    if (!e.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2))) aus.push(`${wo} verdeckt`);
    if (art === 'kaefige' ? q.width < 32 || q.height < 32 : q.height < stein) aus.push(`${wo} zu klein: ${q.width} × ${q.height}`);
    if (parseFloat(getComputedStyle(e).fontSize) < 16) aus.push(`${wo} Schrift ${getComputedStyle(e).fontSize}`);
    const t = [...e.childNodes].find(k => k.nodeType === 3);
    if (t) {
      const z = tinte(t); zahlen.push([wo, z]);
      if (z.l < q.left + 1 || z.r > q.right - 1 || z.o < q.top + 1 || z.u > q.bottom - 1) aus.push(`${wo} Zahl abgeschnitten`);
    }
    e.querySelectorAll('.stone-op').forEach(k => kreise.push([wo, kasten(k)]));
    e.querySelectorAll('.chip').forEach(k => {
      chips.push([wo, kasten(k)]);
      const c = k.getBoundingClientRect();
      for (const x of [c.left + 2, c.right - 2]) if (!k.contains(document.elementFromPoint(x, c.top + c.height / 2))) aus.push(`${wo} Zielzahl verdeckt`);
    });
    if (e.classList.contains('err')) {
      const k = e.querySelector('.kreuz');
      if (!k) { aus.push(`${wo} ohne ✕`); continue; }
      const x = tinte(k); kreuze.push([wo, x]);
      if (x.l < q.left || x.r > q.right || x.o < q.top || x.u > q.bottom) aus.push(`${wo} ✕ abgeschnitten`);
    }
  }
  for (const [wo, z] of zahlen) {
    for (const [k, r] of kreise) if (imKreis(r, z)) aus.push(`Rechenzeichen von ${k} auf Zahl ${wo}`);
    for (const [k, r] of chips) if (trifft(r, z)) aus.push(`Zielzahl von ${k} auf Zahl ${wo} ${JSON.stringify([r, z])}`);
    for (const [k, r] of kreuze) if (trifft(r, z)) aus.push(`✕ von ${k} auf Zahl ${wo} ${JSON.stringify([r, z])}`);
  }
  // Rechenkäfige: Luft zwischen Ziffer und rotem Rand, Häkchen frei
  if (art === 'kaefige') for (const e of b.querySelectorAll('.cell')) {
    const t = [...e.childNodes].find(k => k.nodeType === 3), wo = `${e.dataset.r}/${e.dataset.c}`;
    if (!t) continue;
    const z = tinte(t), q = e.getBoundingClientRect(), s = getComputedStyle(e), haken = e.querySelector('.chip .ok');
    if (haken) for (const [k, r] of kreuze) if (trifft(r, tinte(haken))) aus.push(`✓ in ${wo} auf ✕ ${k} ${JSON.stringify([tinte(haken), r])}`);
    if (haken && trifft(tinte(haken), z)) aus.push(`✓ auf Zahl ${wo} ${JSON.stringify([tinte(haken), z])}`);
    if (!e.classList.contains('err')) continue;
    const rot = parseFloat(s.boxShadow.match(/([\d.]+)px inset/)[1]);
    const luft = { unten: q.bottom - parseFloat(s.borderBottomWidth) - rot - z.u, links: z.l - q.left - parseFloat(s.borderLeftWidth) - rot };
    for (const k in luft) if (luft[k] < mindestens) aus.push(`${wo} nur ${luft[k].toFixed(1)} px Luft ${k} zum roten Rand`);
  }
  // Notizen: jede Ziffer frei von Zielzahlen und im eigenen Feld
  for (const n of b.querySelectorAll('.notes > span')) if (n.textContent) {
    const z = tinte(n.firstChild), q = n.closest('.cell').getBoundingClientRect(), wo = `${n.closest('.cell').dataset.r}/${n.closest('.cell').dataset.c}`;
    if (z.o < q.top || z.u > q.bottom || z.l < q.left || z.r > q.right) aus.push(`Notiz ${n.textContent} in ${wo} ragt hinaus`);
    for (const [k, r] of chips) if (trifft(r, z)) aus.push(`Zielzahl von ${k} auf Notiz ${n.textContent} in ${wo}`);
  }
  for (const [wo, x] of kreuze) {
    for (const [k, r] of kreise) if (imKreis(r, x)) aus.push(`Rechenzeichen von ${k} auf ✕ ${wo}`);
    for (const [k, r] of chips) if (trifft(r, x)) aus.push(`Zielzahl von ${k} auf ✕ ${wo}`);
  }
  for (const k of document.querySelectorAll('#pad .key, #tools .tool')) if (k.getClientRects().length) {
    const q = k.getBoundingClientRect();
    if (q.height < 44) aus.push(`Taste ${k.textContent} ${q.height} hoch`);
    if (q.bottom > innerHeight || q.right > innerWidth || k.scrollWidth > k.clientWidth) aus.push(`Taste ${k.textContent} ragt hinaus`);
  }
  // Meldung und Hinweisfeld: kein Text abgeschnitten
  for (const id of ['status', 'streifen']) {
    const e = document.getElementById(id), q = e.getBoundingClientRect();
    if (e.hidden || q.height < 5) continue;
    if (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight + 1 || q.left < 0 || q.right > innerWidth) aus.push(`${id} abgeschnitten`);
  }
  // SB18: Hilfe erreichbar, sobald etwas fehlt; nie Zeichenerklärung ohne Regel
  const da = id => { const e = document.getElementById(id); return !!e.getClientRects().length && e.textContent !== ''; };
  if (art !== 'kaefige' && da('legende') && !da('rule')) aus.push('Zeichenerklärung ohne Regelzeile');
  if (!da('rule') || (art !== 'kaefige' && !da('legende'))) {
    const hilfe = [...document.querySelectorAll('button[aria-label="Hilfe"]')].filter(k => k.getClientRects().length && k.closest('#game'));
    const q = hilfe[0]?.getBoundingClientRect();
    if (hilfe.length !== 1 || q.width < 44 || q.height < 44) aus.push(`Hilfe fehlt oder ist zu klein (${hilfe.length}, ${q?.width} × ${q?.height})`);
  }
  return [...new Set(aus)];
  // Safari rundet runde Ziffern (3, 5, 6) bis zu 0,7 px tiefer; 1 px Luft genügt dort (UI/UX-Design, 29.12.2026)
}, { art, stein: h === 456 ? 28 : 36, mindestens: page.context().browser().browserType().name() === 'webkit' ? 1 : 2 });

for (const g of GROESSEN) for (const art of ARTEN) {
  test(`ZH67, ZH69, ZH77, ZH78: ${art}, ${g.join(' × ')}: frisch und mit ausgewähltem Feld ist alles frei und groß genug`, async ({ page }) => {
    await start(page, ...g);
    for (const stufe of STUFEN) {
      const frei = await oeffne(page, art, stufe, 7);
      expect(await befund(page, art, g), `Stufe ${stufe}, frisch`).toEqual([]);
      for (const f of [frei[0], frei[frei.length >> 1], frei[frei.length - 1]]) {
        await feld(page, f); await zweiBilder(page);
        expect(await befund(page, art, g), `Stufe ${stufe}, Feld ${f.slice(0, 2)}`).toEqual([]);
      }
      await verlasse(page);
    }
  });
}

for (const g of [...GROESSEN, [1024, 696]]) for (const art of ARTEN) {
  test(`ZH71, ZH72, ZH74, ZH75: ${art}, ${g.join(' × ')}: auch mit jeder Meldung`, async ({ page }) => {
    await start(page, ...g);
    for (const stufe of STUFEN) {
      const frei = await oeffne(page, art, stufe, 41);
      const pruefe = async (schritt, text) => {
        await zweiBilder(page);
        if (text) { await expect(meldung(page), schritt).toBeVisible(); await expect(meldung(page), schritt).toHaveText(text); }
        expect(await befund(page, art, g), `Stufe ${stufe}, ${schritt}`).toEqual([]);
      };
      if (frei.length > 2) {
        await taste(page, 1); await pruefe('ohne Auswahl', 'Tippe zuerst ein leeres Feld an.');
        await knopf(page, '#t-hint'); await pruefe('Tipp', 'Tipp: Das Feld ist jetzt verraten.');
        await taste(page, 1); await pruefe('Taste auf dem Tipp', 'Dieses Feld hat dir der Tipp verraten.');
        const offen = [];
        for (const f of frei) if (await spiel(page).locator(`#board [data-r="${f[0]}"][data-c="${f[1]}"]:not(.hint)`).count()) offen.push(f);
        await feld(page, offen[0]); await taste(page, falsche(offen[0][2])); await pruefe('falsche Ziffer');
        await knopf(page, '#t-check'); await pruefe('Prüfen, ein Fehler', 'Ein Feld stimmt nicht (mit ✕ markiert).');
        await knopf(page, '#t-undo'); await pruefe('Rückgängig');
        await knopf(page, '#t-check'); await pruefe('Prüfen ohne Fehler', 'Bis hier ist alles richtig.');
        if (art === 'kaefige') {
          await knopf(page, '#t-notes'); await pruefe('Notizen an', 'Notizen an: Zahlen erscheinen klein im Feld.');
          for (const f of offen) { await feld(page, f); for (let z = 1; z <= Math.round(Math.sqrt(await spiel(page).locator('#board .cell').count())); z++) await taste(page, z); }
          await pruefe('Notizen überall');
          await knopf(page, '#t-notes');
        }
        for (const f of offen) { await feld(page, f); await taste(page, falsche(f[2])); }
        await pruefe('alles falsch gefüllt');
        await knopf(page, '#t-check'); await pruefe('Prüfen, viele Fehler', `${offen.length} Felder stimmen nicht (mit ✕ markiert).`);
        await feld(page, offen[0]); await pruefe('Feld angetippt');
        if (g[1] === 456) await expect(meldung(page)).toBeHidden();
        await taste(page, falsche(offen[0][2])); await pruefe('Zahl geändert');
      }
      await verlasse(page);
    }
  });
}

test('ZH68: 320 × 456 mit dem Finger: Ein Tipp trifft genau das Feld, auch neben den Rechenzeichen', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ baseURL, hasTouch: true, serviceWorkers: 'block' })).newPage();
  await start(page, 320, 456);
  for (const art of ARTEN) {
    const frei = await oeffne(page, art, 5, 7);
    for (const [r, c] of frei) {
      const k = await spiel(page).locator(`#board [data-r="${r}"][data-c="${c}"]`).boundingBox();
      for (const [dx, dy] of [[0.5, 0.5], [0.12, 0.2], [0.88, 0.2], [0.5, 0.9]]) {
        await page.touchscreen.tap(k.x + k.width * dx, k.y + k.height * dy);
        await expect(spiel(page).locator('#board .sel')).toHaveCount(1);
        expect(await spiel(page).locator('#board .sel').evaluate(e => [+e.dataset.r, +e.dataset.c]), `${art} ${r}/${c}`).toEqual([r, c]);
      }
    }
    await verlasse(page);
  }
  await page.context().close();
});

for (const g of GROESSEN) for (const stufe of [2, 4, 5]) test(`ZH70, Stufe ${stufe}: ${g.join(' × ')}: größte Zahlen und Zielzahlen, alles als falsch markiert`, async ({ page }) => {
  await start(page, ...g);
  for (const art of ARTEN) {
    const frei = await oeffne(page, art, stufe, 7);
    if (art === 'kaefige') {
      // größte Zielzahl der App, dazu ein Häkchen an jedem Käfig
      const max = await spiel(page).locator('body').evaluate((_, stufe) => {
        let m = 0;
        for (let s = 1; s <= 300; s++) KnobelLogic.generatePuzzle('kaefige', stufe, s).kaefige.forEach(k => { m = Math.max(m, k.ziel); });
        return m;
      }, stufe);
      for (const f of frei) { await feld(page, f); await taste(page, falsche(f[2])); }
      await knopf(page, '#t-check');
      await spiel(page).locator('#board').evaluate((b, max) => b.querySelectorAll('.chip').forEach(c => {
        c.childNodes[1].textContent = max;
        if (!c.querySelector('.ok')) { const o = document.createElement('span'); o.className = 'ok'; o.textContent = '✓'; c.append(o); }
      }), max);
      await zweiBilder(page);
      // Runde Ziffern reichen tiefer als 1 und 2
      for (const ziffer of '123456') {
        await spiel(page).locator('#board').evaluate((b, ziffer) => b.querySelectorAll('.cell').forEach(z => {
          [...z.childNodes].find(k => k.nodeType === 3).textContent = ziffer;
        }), ziffer);
        expect(await befund(page, art, g), `${art}, Ziffer ${ziffer}`).toEqual([]);
      }
    } else {
      for (const f of frei) { await feld(page, f); await taste(page, falsche(f[2])); }
      await knopf(page, '#t-check');
      for (const zahl of ['88', '888', '8888']) {
        await spiel(page).locator('#board').evaluate((b, zahl) => b.querySelectorAll('.stone').forEach(s => {
          s.classList.toggle('big', zahl.length > 3);
          const t = [...s.childNodes].find(k => k.nodeType === 3);
          if (t) t.textContent = zahl; else s.append(zahl);
        }), zahl);
        await zweiBilder(page);
        expect(await befund(page, art, g), `${art} ${zahl}`).toEqual([]);
      }
    }
    await zweiBilder(page);
    expect(await befund(page, art, g), art).toEqual([]);
    await verlasse(page);
  }
});

test('ZH73: 320 × 456: „Tipp“, bis fast alles verraten ist: Das ausgefüllte Feld ist immer frei', async ({ page }) => {
  await start(page, 320, 456);
  for (const art of ARTEN) {
    const frei = await oeffne(page, art, 5, 41);
    for (let i = 1; i < frei.length; i++) {
      await knopf(page, '#t-hint'); await zweiBilder(page);
      expect(await befund(page, art, [320, 456]), `${art}, Tipp ${i}`).toEqual([]);
      await expect(spiel(page).locator('#board .sel.hint')).toHaveCount(1);
    }
    await verlasse(page);
  }
});

test('ZH75, ZH83: 320 × 456: Die Meldung steht im Hinweisfeld, danach wieder die Rechnung; der Satz bleibt für die Vorlesehilfe', async ({ page }) => {
  await start(page, 320, 456);
  const rechnung = spiel(page).locator('#streifen-gl'), satz = spiel(page).locator('#streifen-wort');
  const gross = l => l.evaluate(e => { const q = e.getBoundingClientRect(); return q.width > 5 && q.height > 5; });
  for (const art of ARTEN) {
    const frei = await oeffne(page, art, 5, 7);
    await feld(page, frei[0]); await zweiBilder(page);
    expect([await gross(rechnung), await gross(satz)]).toEqual([true, false]);
    expect((await satz.textContent()).length).toBeGreaterThan(5);
    expect(await satz.evaluate(e => !e.closest('[hidden], [aria-hidden="true"]') && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility === 'visible')).toBe(true);
    const ort = await spiel(page).locator('#streifen').boundingBox();
    for (const weg of ['feld', 'taste']) {
      await knopf(page, '#t-check'); await zweiBilder(page);
      await expect(meldung(page)).toHaveClass(/good/);
      const m = await meldung(page).boundingBox();
      expect(Math.abs(m.y + m.height - ort.y - ort.height)).toBeLessThanOrEqual(1);
      expect(await gross(rechnung)).toBe(false);
      if (weg === 'feld') await feld(page, frei[1]); else await taste(page, falsche(frei[1][2]));
      await zweiBilder(page);
      await expect(meldung(page)).toBeHidden();
      // Passt die Rechnung nicht, steht dort der Fehlersatz
      const fehler = await satz.evaluate(e => e.classList.contains('fehler'));
      expect([await gross(rechnung), await gross(satz)]).toEqual([!fehler, fehler]);
    }
    await verlasse(page);
  }
  // Doppelte Zahl in einer Zeile: Der Fehlersatz ist ganz zu sehen
  const frei = await oeffne(page, 'kaefige', 5, 7);
  const [a, b] = [frei[0], frei.find(f => f[0] === frei[0][0] && f[1] !== frei[0][1])];
  await feld(page, a); await taste(page, 3); await feld(page, b); await taste(page, 3); await zweiBilder(page);
  await expect(satz).toHaveClass(/fehler/);
  expect(await gross(satz)).toBe(true);
  expect(await befund(page, 'kaefige', [320, 456])).toEqual([]);
});

for (const g of [[320, 456], [390, 844]]) test(`ZH76: ${g.join(' × ')}: Die Vorlesehilfe sagt jede Meldung je Auslösung genau einmal an`, async ({ page }) => {
  await start(page, ...g);
  for (const art of ARTEN) {
    await oeffne(page, art, 5, 7);
    await spiel(page).locator('body').evaluate(() => {
      window.__an = [];
      document.querySelectorAll('[aria-live], [role="status"], [role="alert"]').forEach(bereich => {
        new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(k => { if (k.textContent) window.__an.push(k.textContent); }))).observe(bereich, { childList: true, subtree: true });
      });
    });
    const zaehle = text => spiel(page).locator('body').evaluate((_, t) => window.__an.filter(x => x.includes(t)).length, text);
    for (let i = 1; i <= 2; i++) {
      await knopf(page, '#t-check'); await page.waitForTimeout(200);
      expect(await zaehle('Bis hier ist alles richtig.'), `${art}, Prüfen ${i}`).toBe(i);
    }
    for (let i = 1; i <= 2; i++) {
      await knopf(page, '#t-hint'); await page.waitForTimeout(200);
      expect(await zaehle('Tipp: Das Feld ist jetzt verraten.'), `${art}, Tipp ${i}`).toBe(i);
    }
    await verlasse(page);
  }
});

// Knöpfe und Beispiel der Hilfe: ohne Rollen ganz im Bild. Wird der Regeltext länger, rollt nur er.
const hilfeBefund = page => spiel(page).locator('#hilfe').evaluate(h => {
  const aus = [], ganz = (id, e = document.getElementById(id)) => {
    const q = e.getBoundingClientRect();
    if (q.top < 0 || q.bottom > innerHeight || q.left < 0 || q.right > innerWidth) aus.push(`${id} ragt hinaus: ${Math.round(q.top)} bis ${Math.round(q.bottom)} von ${innerHeight}`);
    if (!e.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2))) aus.push(`${id} verdeckt`);
  };
  ['hilfe-tutorial', 'hilfe-schliessen'].forEach(id => { ganz(id); if (document.getElementById(id).offsetHeight < 44) aus.push(`${id} zu niedrig`); });
  if (h.scrollHeight > h.clientHeight) aus.push('Die ganze Hilfe rollt');
  return aus;
});
for (const g of GROESSEN) test(`ZH77: ${g.join(' × ')}: Beide Knöpfe der Hilfe sind bei jeder Rätselart ohne Rollen zu sehen`, async ({ page }) => {
  await start(page, ...g);
  for (const art of ARTEN) {
    await oeffne(page, art, 5, 7);
    await spiel(page).locator('#game button[aria-label="Hilfe"]:visible').click();
    await zweiBilder(page);
    expect(await hilfeBefund(page), art).toEqual([]);
    const text = spiel(page).locator('#hilfe-text');
    // Heute passt alles ohne Rollen
    expect(await text.evaluate(e => e.scrollHeight - e.clientHeight), `${art}: Text rollt`).toBeLessThanOrEqual(0);
    await spiel(page).locator('#hilfe-regel').evaluate(e => { e.textContent = 'Eine sehr lange Regel. '.repeat(60); });
    await zweiBilder(page);
    expect(await hilfeBefund(page), `${art}, langer Text`).toEqual([]);
    expect(await text.evaluate(e => { e.scrollTop = 1e5; return document.getElementById('hilfe-zeichen').getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 1 && e.scrollTop > 0; })).toBe(true);
    await spiel(page).locator('#hilfe-schliessen').click();
    await verlasse(page);
  }
});

test('ZH77, ZH79: 320 × 456: „Hilfe“ erklärt Regel und Zeichen und lässt das Rätsel, wie es ist', async ({ page }) => {
  await start(page, 320, 456);
  const zeichen = { plus: ['zusammenzählen'], mauer: ['malnehmen', 'zusammenzählen'], kaefige: ['zusammenzählen', 'malnehmen', 'abziehen', 'teilen'] };
  const regel = { plus: /Summe der beiden Steine/, mauer: /Zahlen von \d+ bis \d+ stehen in der untersten Reihe/, kaefige: /Zeile und Spalte steht 1 bis 6 genau einmal/ };
  for (const art of ARTEN) {
    const frei = await oeffne(page, art, 5, 7);
    await feld(page, frei[0]); await taste(page, frei[0][2] % 10 || 1); await zweiBilder(page);
    const brett = () => spiel(page).locator('#board').evaluate(b => [b.innerHTML, JSON.stringify(b.getBoundingClientRect())]);
    const vorher = await brett();
    await spiel(page).locator('#game button[aria-label="Hilfe"]:visible').click();
    const hilfe = spiel(page).locator('#hilfe');
    await expect(hilfe).toBeVisible();
    await expect(hilfe.locator('#hilfe-regel')).toHaveText(regel[art]);
    for (const z of zeichen[art]) await expect(hilfe.getByText(z, { exact: true })).toBeAttached();
    // Alles lässt sich erreichen, auch der Anfang
    expect(await hilfe.evaluate(e => { e.scrollTop = 0; return document.getElementById('hilfe-regel').getBoundingClientRect().top; })).toBeGreaterThanOrEqual(0);
    await hilfe.locator('#hilfe-schliessen').click();
    await zweiBilder(page);
    expect(await brett()).toEqual(vorher);
    await verlasse(page);
  }
});

for (const art of ARTEN) test(`ZH81: ${art}: quer bleibt der Hinweis zum Drehen, danach passt das Brett`, async ({ page }) => {
  await start(page, 320, 568);
  await oeffne(page, art, 5, 7);
  for (const [w, h] of [[568, 320], [734, 343], [844, 390]]) {
    await page.setViewportSize({ width: w, height: h });
    await expect(spiel(page).locator('#rotate-hint')).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(spiel(page).locator('#rotate-hint')).toBeHidden();
    await zweiBilder(page);
    expect(await befund(page, art, [320, 568])).toEqual([]);
  }
});

test('ZH82: Die Zielzahl bleibt bei 320 × 456 und quer bei 568 × 320 ganz zu sehen', async ({ page }) => {
  for (const g of [[320, 456], [568, 320]]) {
    await start(page, ...g);
    await page.locator('#kachel-knobeln').click();
    await spiel(page).locator('#start-ziel').click();
    await expect(spiel(page).locator('#ziel')).toBeVisible();
    const verdeckt = () => spiel(page).locator('#ziel').evaluate(z => [...z.querySelectorAll('button, #zl-weg li')].filter(e => e.getClientRects().length).filter(e => {
      const q = e.getBoundingClientRect(); return q.top < 0 || q.bottom > innerHeight || q.left < 0 || q.right > innerWidth;
    }).map(e => e.id || e.className || e.textContent));
    expect(await verdeckt(), g + ' frisch').toEqual([]);
    await spiel(page).locator('#zl-tipp').click();
    await zweiBilder(page);
    expect(await verdeckt(), g + ' nach Tipp').toEqual([]);
    await verlasse(page);
  }
});

for (const g of GROESSEN) test(`SB15: ${g.join(' × ')}: Nach den Rechenkäfigen ist auch die Pyramide ganz zu sehen`, async ({ page }) => {
  await start(page, ...g);
  await oeffne(page, 'kaefige', 5, 7);
  await page.locator('#game-overlay-close').click(); // ins Menü derselben Seite, ohne neu zu laden
  await spiel(page).locator('.mode[data-modus="plus"] .lvl[data-stufe="5"]').click();
  await spiel(page).locator('#start-plus').click();
  await expect(spiel(page).locator('#board.plus')).toBeVisible();
  await zweiBilder(page);
  expect(await befund(page, 'plus', g)).toEqual([]);
});

test('ZH75: Auch Pfeiltasten, 0, ein vorgegebenes Feld und „Rückgängig“ räumen die Meldung weg', async ({ page }) => {
  await start(page, 320, 456);
  const frei = await oeffne(page, 'mauer', 5, 7);
  await feld(page, frei[1]);
  const wege = {
    Pfeil: () => page.keyboard.press('ArrowLeft'),
    Null: () => taste(page, 0),
    vorgegeben: () => spiel(page).locator('#board .fest').first().evaluate(e => e.click()),
    zurueck: () => knopf(page, '#t-undo'),
  };
  for (const [name, weg] of Object.entries(wege)) {
    await knopf(page, '#t-check');
    await expect(meldung(page)).toBeVisible();
    await weg();
    await expect(meldung(page), name).toBeHidden();
    await expect(spiel(page).locator('#streifen-gl')).toBeVisible();
  }
});

test('320 × 456: Vor der ersten Auswahl steht im Hinweisfeld, was zu tun ist', async ({ page }) => {
  await start(page, 320, 456);
  await oeffne(page, 'mauer', 5, 7);
  const satz = spiel(page).locator('#streifen-wort');
  await expect(satz).toHaveText('Tippe einen leeren Stein an.');
  expect((await satz.boundingBox()).height).toBeGreaterThan(10);
});

test('„?“ behält den Fokus beim Wechsel der Größe und nach dem Schließen der Hilfe', async ({ page }) => {
  await start(page, 320, 756);
  await oeffne(page, 'mauer', 5, 7);
  const hilfe = spiel(page).locator('#game button[aria-label="Hilfe"]:visible');
  await hilfe.focus();
  for (const h of [456, 756]) {
    await page.setViewportSize({ width: 320, height: h }); await zweiBilder(page);
    await expect(hilfe).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await spiel(page).locator('#hilfe-schliessen').click();
  await expect(hilfe).toBeFocused();
});

test('Direkt über /knobel/ bei 320 × 456 bleibt „Menü“, und das Brett ist frei', async ({ page }) => {
  await start(page, 320, 456);
  await oeffne(page, 'mauer', 5, 7);
  await page.goto('/knobel/');
  await page.locator('#resume').click();
  await expect(page.locator('#back')).toBeVisible();
  const frei = await page.locator('#board').evaluate(b => {
    const a = document.getElementById('area');
    return [a.scrollHeight <= a.clientHeight, Math.min(...[...b.querySelectorAll('.stone')].map(s => s.getBoundingClientRect().height))];
  });
  expect(frei[0]).toBe(true); expect(frei[1]).toBeGreaterThanOrEqual(28);
});

test('ZH80: Auf großen Bildschirmen bleibt der Aufbau, wie er war', async ({ page }) => {
  for (const [g, hoehe] of [[[390, 844], 52], [[1024, 956], 52]]) {
    await start(page, ...g);
    await oeffne(page, 'mauer', 5, 7);
    expect(await spiel(page).locator('#board .stone').first().evaluate(e => e.getBoundingClientRect().height)).toBe(hoehe);
    expect(await spiel(page).locator('#pad .key').first().evaluate(e => e.getBoundingClientRect().height)).toBe(56);
    for (const id of ['#rule', '#legende', '#title', '#streifen-wort']) await expect(spiel(page).locator(id)).toBeVisible();
    await verlasse(page);
  }
});
