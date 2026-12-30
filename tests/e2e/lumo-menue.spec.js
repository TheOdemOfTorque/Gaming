// Lumo: Startmenü, Einstellungen und Dialoge (Spec „Spiele einheitlich bedienen“, SB11, SB12, SB14;
// Testfälle ZH38 bis ZH50 und ZH52 bis ZH58). Das Tutorial prüft lumo-tutorial.spec.js.
const { test, expect } = require('./fixtures');
const { verlasse } = require('./helfer/spiele');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { profilFuer, aktuellesSchuljahr, heuteDerSeite, zuSpiel } = require('./helfer/start');
const { lumo, allein, medaillen, harness, senden } = require('./helfer/lumo');

test.use({ viewport: { width: 844, height: 390 } });
const startWas = seite => seite.locator('#start-was');
const kachel = (seite, id) => seite.locator(`button.lvl[data-level="${id}"]`);

async function imTrainer(page, { b = 844, h = 390, jnr = {} } = {}) {
  await page.setViewportSize({ width: b, height: h });
  await page.goto('/1x1-trainer/');
  const base = migrateState(defaultState());
  await page.evaluate(s => localStorage.setItem('henry_einmaleins', JSON.stringify(s)), Object.assign({}, base, {
    name: 'TestKind', profil: profilFuer(5, aktuellesSchuljahr(await heuteDerSeite(page))), streak: 5, stars: 0, gameSecondsLeft: 600,
    changelogSeenVersion: '9.9', jnr: Object.assign({}, base.jnr, { tutorialGesehen: true }, jnr)
  }));
  await page.reload();
  await page.waitForLoadState('networkidle');
  return oeffneLumo(page);
}
async function oeffneLumo(page) {
  await zuSpiel(page, 'jnr');
  const frame = page.frameLocator('#game-frame');
  await expect(frame.locator('#menu')).toBeVisible();
  await expect.poll(() => page.evaluate(() => lumoAktiv && lumoAktiv.meldet)).toBe(true);
  return frame;
}

// ---------- Losspielen ----------
for (const [name, stand, level, titel] of [
  ['leerer Stand', {}, '1-2', 'Zahlenwiese'],
  ['Medaille nur im ersten', medaillen(1), '1-3', 'Glühwürmchenpfad'],
  ['Medaillen in den ersten zwei', medaillen(3, 1), '2-1', 'Wichtelhügel'],
  ['alle Medaillen, zuletzt das zweite', { ...medaillen(1, 1, 1), lastLevel: '1-3' }, '1-3', 'Glühwürmchenpfad'],
  ['alle Medaillen, zuletzt die gestrichene 1-1', { ...medaillen(1, 1, 1), lastLevel: '1-1' }, '1-2', 'Zahlenwiese']
]) {
  test(`ZH38, ZH39, ZH41: Losspielen, ${name}: Zeile und Start passen zusammen`, async ({ page }) => {
    const fehler = [];
    page.on('pageerror', e => fehler.push(e.message));
    await allein(page, stand);
    await expect(startWas(page)).toHaveText(new RegExp(`^${titel} · \\d+er-Reihe$`));
    const reihe = parseInt((await startWas(page).textContent()).match(/(\d+)er/)[1], 10);
    await page.locator('#btn-start').click();
    await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level, reihe, tutorial: null });
    expect(fehler).toEqual([]);
  });
}

test('ZH40: „Losspielen“ nimmt die Reihe, die auch die Reihenwahl vorauswählt: ohne Lernstand, nach eigener Wahl, mit Lernstand', async ({ page }) => {
  await harness(page);
  const f = page.frameLocator('#f');
  const pruefe = async reihe => {
    await expect(startWas(f)).toHaveText(`Zahlenwiese · ${reihe}er-Reihe`);
    await kachel(f, '1-2').click();
    await expect(f.locator('#rw-grid .rw.sel')).toHaveAttribute('data-reihe', String(reihe));
  };
  const jnr = { tutorialGesehen: true };
  await senden(page, { type: 'jnr:init', jnr });
  await pruefe(await page.evaluate(() => document.getElementById('f').contentWindow.JNR.levels.byId('1-2').reihe));
  await f.locator('.rw[data-reihe="9"]').click();
  await f.locator('#btn-pause').click();
  await f.getByRole('button', { name: 'Zum Menü' }).click();
  await pruefe(9);
  await f.locator('#rw-zurueck').click();
  await senden(page, { type: 'jnr:init', jnr, lernstand: { 7: 0.3, 8: 0.6 } }); // ZH42: kommt erst nach dem Menü an
  await pruefe(7);
  await f.locator('#rw-zurueck').click();
  await f.locator('#btn-start').click();
  await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', reihe: 7 });
});

test('ZH41, ZH42: Zeile ohne Zahlen-Modus nur mit dem Namen, nach einem Sieg mit dem nächsten Level', async ({ page }) => {
  await allein(page, {});
  await page.locator('#btn-opt').click();
  await page.locator('#opt-mathe').uncheck();
  await page.locator('#opt-fertig').click();
  await expect(startWas(page)).toHaveText('Zahlenwiese');
  await page.locator('#btn-start').click();
  await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', reihe: null });
  await page.evaluate(() => { const g = window.__jnr.goal(); window.__jnr.teleport(g.tx, g.ty - 1); });
  await page.getByRole('button', { name: 'Zum Menü' }).click();
  await expect(startWas(page)).toHaveText('Glühwürmchenpfad');
});

test('ZH43: ohne gesehenes Tutorial „Erst kurz üben“, danach genau dieses Level, dann nie wieder', async ({ page }) => {
  await allein(page, { tutorialGesehen: false });
  await expect(startWas(page)).toHaveText(/^Erst kurz üben, dann Zahlenwiese · \d+er-Reihe$/);
  const reihe = parseInt((await startWas(page).textContent()).match(/(\d+)er/)[1], 10);
  await page.locator('#btn-start').click();
  await expect(page.locator('#tut-box')).toBeVisible();
  await page.locator('#tut-skip').click();
  await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', reihe, tutorial: null });
  await page.locator('#btn-pause').click();
  await page.getByRole('button', { name: 'Zum Menü' }).click();
  await expect(startWas(page)).toHaveText(`Zahlenwiese · ${reihe}er-Reihe`);
});

test('ZH43: hat das Kind das Tutorial in dieser Sitzung gesehen und der Trainer weiß es nicht, steht kein „Erst kurz üben“', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('henry_jnr_tutorial', '1'));
  await allein(page, { tutorialGesehen: false });
  await expect(startWas(page)).toHaveText(/^Zahlenwiese/);
});

// ---------- Kacheln ----------
test('ZH44, ZH45: Kacheln zeigen Welt, Name, Medaillen und Sperre; die Vorlesehilfe nennt beides', async ({ page }) => {
  await allein(page, medaillen(2));
  await expect(page.locator('button.lvl')).toHaveCount(3);
  await expect(kachel(page, '1-2')).toHaveText(/Welt 1\s*Zahlenwiese\s*★★☆/);
  await expect(kachel(page, '1-3')).toHaveText(/Welt 1\s*Glühwürmchenpfad\s*☆☆☆/);
  await expect(kachel(page, '2-1')).toHaveText(/Welt 2\s*Wichtelhügel\s*🔒/);
  await expect(kachel(page, '1-2')).toHaveAccessibleName('Zahlenwiese, Welt 1, 2 von 3 Medaillen');
  await expect(kachel(page, '2-1')).toHaveAccessibleName('Wichtelhügel, Welt 2, gesperrt, erst Glühwürmchenpfad schaffen');
  await expect(kachel(page, '2-1')).toBeDisabled();
  await kachel(page, '2-1').click({ force: true });
  await kachel(page, '2-1').evaluate(k => k.focus());
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await lumo(page)).toMatchObject({ mode: 'menu' });
  await kachel(page, '1-3').click();
  await expect(page.locator('#reihenwahl')).toBeVisible();
  expect(await page.evaluate(() => window.__jnr.reihenwahl().level)).toBe('1-3');
});

// ---------- Einstellungen ----------
for (const [name, zu] of [['Fertig', page => page.locator('#opt-fertig').click()], ['Escape', page => page.keyboard.press('Escape')]]) {
  test(`ZH46: Einstellungen umlegen und mit ${name} schließen: Menü wieder da, Fokus auf „Einstellungen“, alles wirkt`, async ({ page }) => {
    await allein(page, {});
    await expect(page.locator('#optionen')).toBeHidden();
    await page.locator('#btn-opt').click();
    const dialog = page.getByRole('dialog', { name: 'Einstellungen' });
    await expect(dialog).toBeVisible();
    await expect(page.locator('#opt-fertig')).toBeFocused();
    await page.locator('#opt-einfach').check();
    await page.locator('#opt-mathe').uncheck();
    await page.locator('#opt-farbhilfe').uncheck();
    await zu(page);
    await expect(dialog).toBeHidden();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#btn-opt')).toBeFocused();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_jnr')).options)).toMatchObject({ steuerung: 'einfach', mathe: 'aus', farbhilfe: false });
    await page.locator('#btn-start').click();
    await expect(page.locator('#btn-halt')).toBeVisible();
    await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', reihe: null });
  });
}

test('ZH46: Mit der Tastatur bleibt man in den Einstellungen, das Menü dahinter ist nicht erreichbar', async ({ page, browserName }) => {
  await allein(page, {});
  await page.locator('#btn-opt').click();
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press(tab);
    expect(await page.evaluate(() => !document.activeElement.closest('#menu')), `nach ${i + 1} × Tab`).toBe(true);
  }
});

test('Die Stern-Zeit läuft ab, während die Einstellungen offen sind: nur der Dialog zur Stern-Zeit', async ({ page }) => {
  await harness(page);
  const f = page.frameLocator('#f');
  await senden(page, { type: 'jnr:init', jnr: { tutorialGesehen: true } });
  await f.locator('#btn-opt').click();
  await senden(page, { type: 'jnr:timeup' });
  await expect(f.locator('#msg-title')).toHaveText('Deine Stern-Zeit ist vorbei');
  await expect(f.locator('#optionen')).toBeHidden();
  await expect(f.locator('#msg-buttons button')).toBeFocused();
});

test('ZH47: im Trainer umgelegte Schalter bleiben nach dem Schließen und nach dem Neuladen', async ({ page }) => {
  let f = await imTrainer(page);
  await f.locator('#btn-opt').click();
  await f.locator('#opt-einfach').check();
  await f.locator('#opt-mathe').uncheck();
  await f.locator('#opt-farbhilfe').uncheck();
  // Gespeichert wird gleich beim Umlegen, nicht erst beim Schließen
  await expect.poll(() => page.evaluate(() => { const o = JSON.parse(localStorage.getItem('henry_einmaleins')).jnr.options; return [o.steuerung, o.mathe, o.farbhilfe]; })).toEqual(['einfach', 'aus', false]);
  await f.locator('#opt-fertig').click();
  const pruefe = async () => {
    await f.locator('#btn-opt').click();
    await expect(f.locator('#opt-einfach')).toBeChecked();
    await expect(f.locator('#opt-mathe')).not.toBeChecked();
    await expect(f.locator('#opt-farbhilfe')).not.toBeChecked();
  };
  await verlasse(page);
  f = await oeffneLumo(page);
  await pruefe();
  await page.reload();
  await page.waitForLoadState('networkidle');
  f = await oeffneLumo(page);
  await pruefe();
  expect(await page.evaluate(() => state.jnr.options.musik)).toBe(true);
});

test('ZH47: Der Trainer nimmt Schalter nur vom Spielfenster und nur gültige', async ({ page }) => {
  await imTrainer(page);
  const optionen = () => page.evaluate(() => state.jnr.options);
  const vorher = await optionen();
  await page.evaluate(async () => {
    const gut = { type: 'jnr:optionen', steuerung: 'einfach', mathe: 'aus', farbhilfe: false };
    window.postMessage(gut, location.origin); // aus dem eigenen Fenster statt aus dem Spiel
    const spiel = document.getElementById('game-frame').contentWindow;
    spiel.eval(`parent.postMessage(${JSON.stringify({ ...gut, steuerung: 'fliegen' })}, location.origin)`);
    await new Promise(ok => { addEventListener('message', function h(e) { if (e.data === 'ende') { removeEventListener('message', h); ok(); } }); spiel.eval('parent.postMessage("ende", location.origin)'); });
  });
  expect(await optionen()).toEqual(vorher);
});

// ---------- Maße ----------
const imBild = seite => seite.locator('#btn-start, .lvl, .menu-row button').evaluateAll(l => l.map(k => {
  const r = k.getBoundingClientRect(), mitte = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { id: k.id || k.dataset.level, h: r.height, oben: r.top, unten: innerHeight - r.bottom, links: r.left, rechts: innerWidth - r.right, frei: k.contains(mitte), breit: k.scrollWidth - k.clientWidth };
}));
for (const [b, h] of [[734, 343], [844, 390], [568, 320]]) for (const tutorialGesehen of [true, false]) {
  test(`ZH49: Menü im Trainer bei ${b} × ${h}, Tutorial ${tutorialGesehen ? 'gesehen' : 'neu'}: alles ohne Rollen im Bild und groß genug`, async ({ page }) => {
    const f = await imTrainer(page, { b, h, jnr: { tutorialGesehen } });
    const l = await imBild(f);
    expect(l.map(k => k.id)).toEqual(['btn-start', '1-2', '1-3', '2-1', 'btn-hilfe', 'btn-tutorial', 'btn-opt']);
    for (const k of l) {
      expect(k.h, k.id).toBeGreaterThanOrEqual(44);
      for (const s of ['oben', 'unten', 'links', 'rechts']) expect(k[s], `${k.id} ${s}`).toBeGreaterThanOrEqual(0);
      expect(k.frei, k.id).toBe(true);
      expect(k.breit, k.id).toBeLessThanOrEqual(0);
    }
    expect(new Set(l.slice(4).map(k => Math.round(k.oben))).size).toBe(1); // die drei unteren nebeneinander
  });
}

test.describe('hochkant am Computer', () => {
  test.use({ isMobile: false, hasTouch: false }); // Handys zeigen hochkant den Drehhinweis
  for (const [b, h] of [[320, 568], [390, 844]]) for (const stand of [medaillen(3, 3, 3), {}]) {
    test(`ZH48: hochkant am Computer bei ${b} × ${h}, ${stand.levels ? 'alle Medaillen' : 'mit Sperren'}: nichts überlappt oder ragt hinaus`, async ({ page }) => {
      await page.setViewportSize({ width: b, height: h });
      await allein(page, stand);
      const pruefe = async ort => {
        const befund = await page.evaluate(wo => {
          const teile = [...document.querySelectorAll(`${wo} h1, ${wo} button *, ${wo} button:not(:has(*)), ${wo} label, ${wo} p`)].filter(e => e.getClientRects().length && e.textContent.trim() && !e.querySelector('small, span'));
          const box = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
          const aus = [];
          document.querySelectorAll(`${wo} button`).forEach(k => {
            if (!k.getClientRects().length) return;
            const r = k.getBoundingClientRect(), karte = k.closest('.card'), c = karte.getBoundingClientRect(), rand = parseFloat(getComputedStyle(karte).paddingRight);
            if (r.right > c.right - rand + 1 || r.left < c.left + rand - 1) aus.push('ragt aus der Karte: ' + k.textContent);
            if (k.scrollWidth > k.clientWidth) aus.push('Inhalt zu breit: ' + k.textContent);
          });
          document.querySelectorAll(`${wo} .lvl small`).forEach(k => { if (k.offsetHeight > 24) aus.push('umbrochen: ' + k.textContent); });
          teile.forEach((x, i) => {
            const a = box(x);
            if (a.left < 0 || a.right > innerWidth) aus.push('ragt hinaus: ' + x.textContent);
            teile.slice(i + 1).forEach(y => {
              const c = box(y);
              if (!x.contains(y) && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 3 && c.top < a.bottom - 3) aus.push(x.textContent + ' / ' + y.textContent);
            });
          });
          return aus;
        }, ort);
        expect(befund).toEqual([]);
      };
      await pruefe('#menu');
      await page.locator('#btn-opt').click();
      await pruefe('#optionen');
    });
  }
});

// ---------- Doppeltipp ----------
test.describe('mit dem Finger', () => {
  test.use({ hasTouch: true });
  const doppelt = async (page, ziel) => {
    const r = await ziel.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  };
  test('ZH50: Doppeltipp auf „Losspielen“, auf eine Kachel und auf „Fertig“ löst nichts Zweites aus', async ({ page }) => {
    await allein(page, medaillen(1, 1));
    for (const id of ['1-2', '1-3', '2-1']) {
      await doppelt(page, kachel(page, id));
      await expect(page.locator('#reihenwahl')).toBeVisible();
      expect(await page.evaluate(() => window.__jnr.reihenwahl() && window.__jnr.reihenwahl().level)).toBe(id);
      expect(await page.evaluate(() => window.__jnr.reihenwahl().sel), 'vorausgewählte Reihe').toBe(2);
      await expect(page.locator('#rw-hilfe')).toBeHidden();
      await page.waitForTimeout(400); // die Sperre gilt 350 ms
      await page.locator('#rw-zurueck').tap();
      await page.waitForTimeout(400);
    }
    await page.locator('#btn-opt').tap();
    await page.waitForTimeout(400);
    await doppelt(page, page.locator('#opt-fertig'));
    await expect(page.locator('#optionen')).toBeHidden();
    expect(await lumo(page)).toMatchObject({ mode: 'menu' });
    await page.waitForTimeout(400);
    await doppelt(page, page.locator('#btn-start'));
    expect(await lumo(page)).toMatchObject({ mode: 'play', level: '2-1' });
  });
  test('Ein Klick knapp neben „Losspielen“ und gleich darauf der richtige: das Spiel startet', async ({ page }) => {
    await allein(page, {});
    const r = await page.locator('#btn-start').boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y - 4);
    await page.mouse.click(r.x + r.width / 2, r.y + 10);
    expect(await lumo(page)).toMatchObject({ mode: 'play', level: '1-2' });
  });
  test('Zwei schnelle Tipps an verschiedenen Stellen zählen beide, ein Schalter lässt sich über seinen Text umlegen', async ({ page }) => {
    await allein(page, {});
    await page.locator('#btn-opt').tap();
    await page.waitForTimeout(400);
    await page.locator('label:has(#opt-einfach)').tap();
    await page.locator('label:has(#opt-farbhilfe)').tap();
    await expect(page.locator('#opt-einfach')).toBeChecked();
    await expect(page.locator('#opt-farbhilfe')).not.toBeChecked();
  });
});

// ---------- Einfacher nach dem Verlieren ----------
const EINFACHER = 'Einfacher: Lumo läuft von selbst';
const verlieren = async (page, id, reihe) => {
  await page.evaluate(([l, r]) => { window.__jnr.start(l, r); window.__jnr.debugSet({ leben: 1 }); window.__jnr.debugFall(); }, [id, reihe]);
  await expect(page.locator('#msg-title')).toHaveText('Alle Leben verbraucht');
  await expect(page.locator('#msg')).toBeVisible();
};
const knoepfe = page => page.locator('#msg-buttons button');

test('ZH52, ZH55: Knöpfe nach dem Verlieren, Fokus auf „Nochmal“, Eingabetaste und Escape lassen die Steuerung', async ({ page }) => {
  await allein(page, {});
  for (const taste of ['Enter', 'Escape']) {
    await verlieren(page, '1-2', 4);
    await expect(knoepfe(page)).toHaveText(['Nochmal', EINFACHER, 'Zum Menü']);
    await expect(knoepfe(page).first()).toBeFocused();
    await page.keyboard.press(taste);
    await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: '1-2', reihe: 4 });
    await expect(page.locator('body')).not.toHaveClass(/einfach/);
  }
});
test('ZH52: mit einfacher Steuerung fehlt der mittlere Knopf', async ({ page }) => {
  await allein(page, { options: { steuerung: 'einfach' } });
  await verlieren(page, '1-2', 4);
  await expect(knoepfe(page)).toHaveText(['Nochmal', 'Zum Menü']);
});

for (const mathe of ['ziel', 'aus']) {
  test(`ZH53, ZH54: „Einfacher“ in jedem Level, Zahlen-Modus ${mathe}: gleiches Level, gleiche Reihe, bleibt an`, async ({ page }) => {
    await allein(page, medaillen(1, 1));
    for (const id of ['1-2', '1-3', '2-1']) {
      await page.evaluate(m => { localStorage.setItem('henry_jnr', JSON.stringify({ ...JSON.parse(localStorage.getItem('henry_jnr')), options: { mathe: m } })); }, mathe);
      await page.reload();
      await verlieren(page, id, 6);
      await page.getByRole('button', { name: EINFACHER }).click();
      await expect.poll(() => lumo(page)).toMatchObject({ mode: 'play', level: id, reihe: mathe === 'ziel' ? 6 : null, leben: 3 });
      await expect(page.locator('#btn-halt')).toBeVisible();
      const x = (await lumo(page)).x;
      await expect.poll(async () => (await lumo(page)).x).toBeGreaterThan(x); // ohne Taste
    }
    await page.reload();
    await page.locator('#btn-opt').click();
    await expect(page.locator('#opt-einfach')).toBeChecked();
    await page.locator('#opt-einfach').uncheck();
    await page.reload();
    await page.locator('#btn-opt').click();
    await expect(page.locator('#opt-einfach')).not.toBeChecked();
  });
}

test('ZH54: „Einfacher“ meldet die Schalter an den Trainer', async ({ page }) => {
  await harness(page);
  await senden(page, { type: 'jnr:init', jnr: { tutorialGesehen: true } });
  const f = page.frameLocator('#f');
  await page.evaluate(() => { const s = document.getElementById('f').contentWindow.__jnr; s.start('1-2', 4); s.debugSet({ leben: 1 }); s.debugFall(); });
  await f.getByRole('button', { name: EINFACHER }).click();
  await expect.poll(() => page.evaluate(() => window.__got.filter(m => m && m.type === 'jnr:optionen')))
    .toEqual([{ type: 'jnr:optionen', steuerung: 'einfach', mathe: 'ziel', farbhilfe: true }]);
});

for (const [b, h] of [[734, 343], [568, 320], [844, 390]]) {
  test(`ZH56: Dialog nach dem Verlieren bei ${b} × ${h} im Trainer: alles ohne Rollen sichtbar`, async ({ page }) => {
    await page.setViewportSize({ width: b, height: h - 56 }); // so viel nimmt die Leiste des Trainers
    await allein(page, {});
    await verlieren(page, '1-2', 4);
    expect(await page.evaluate(() => {
      const karte = document.querySelector('#msg .card'), aus = [];
      if (karte.scrollHeight > karte.clientHeight + 1) aus.push(`Karte rollt: ${karte.scrollHeight} > ${karte.clientHeight}`);
      for (const k of document.querySelectorAll('#msg-buttons button')) {
        const r = k.getBoundingClientRect();
        if (r.top < 0 || r.bottom > innerHeight || r.height < 44 || k.scrollWidth > k.clientWidth || k.scrollHeight > k.clientHeight) aus.push(k.textContent);
      }
      return aus;
    })).toEqual([]);
  });
}

test('ZH57: „Einfacher“ fehlt in der Pause, in der Pause des Tutorials und nach dem geschafften Level', async ({ page }) => {
  await allein(page, {});
  const knopf = page.getByRole('button', { name: EINFACHER });
  await page.locator('#btn-start').click();
  await page.locator('#btn-pause').click();
  await expect(page.locator('#msg')).toBeVisible();
  await expect(knopf).toHaveCount(0);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.evaluate(() => { const g = window.__jnr.goal(); window.__jnr.teleport(g.tx, g.ty - 1); });
  await expect(page.locator('#msg')).toBeVisible();
  await expect(knopf).toHaveCount(0);
  await page.evaluate(() => window.__jnr.startTutorial());
  await page.locator('#btn-pause').click();
  await expect(knoepfe(page)).toHaveText(['Weiter', 'Nochmal', 'Überspringen']);
});

test('ZH58: Die Stern-Zeit läuft ab, während der Dialog offen ist: nur noch „Zurück“, kein Level startet', async ({ page }) => {
  await harness(page);
  await senden(page, { type: 'jnr:init', jnr: { tutorialGesehen: true } });
  const f = page.frameLocator('#f');
  await page.evaluate(() => { const s = document.getElementById('f').contentWindow.__jnr; s.start('1-2', 4); s.debugSet({ leben: 1 }); s.debugFall(); });
  await expect(f.getByRole('button', { name: EINFACHER })).toBeVisible();
  await senden(page, { type: 'jnr:timeup' });
  await expect(f.locator('#msg-buttons button')).toHaveText(['Zurück']);
  expect(await lumo(page)).toMatchObject({ mode: 'ended' });
});
