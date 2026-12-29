// Zahlenjagd, das Spiel allein (Spec „Zahlenjagd Design“, T8 bis T15). Einbettung: zahlenjagd-einbettung.spec.js.
// Die Zeit läuft nur über die angehaltene Uhr der Seite: Zwischen zwei runFor stehen alle Zahlen still.
const { test, expect } = require('./fixtures');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const J = require('../../zahlenjagd/jagd-logic.js');

const GESEHEN = { v: 1, tutorialGesehen: true, rekorde: {} };

async function oeffne(page, stand = GESEHEN) {
  await page.clock.install();
  await page.goto('/zahlenjagd/');
  if (stand) {
    await page.evaluate(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [J.SPEICHER, stand]);
    await page.reload();
  }
  await uhrAnhalten(page);
}
const knopf = (page, name) => page.getByRole('button', { name, exact: true });
const stufe = (page, n) => page.getByRole('button', { name: new RegExp(`^Stufe ${n}`) });
const zahlen = page => page.locator('#feld button[data-zahl]').evaluateAll(l => l.map(b => +b.dataset.zahl));
const orte = page => page.locator('#feld button[data-zahl]').evaluateAll(l => l.map(b => { const r = b.getBoundingClientRect(); return [b.dataset.zahl, r.x, r.y]; }));
const stand = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), J.SPEICHER);
// Kurz nach jedem Dialogwechsel zählen Tipps nicht (Schutz vor Doppeltipps): die Uhr darüber hinweg laufen lassen
const los = async page => { await knopf(page, 'Los').click(); await page.clock.runFor(400); };
const weiter = async page => { await page.clock.runFor(400); await knopf(page, 'Weiter').click(); await page.clock.runFor(400); };
async function starte(page, n = 2) { await stufe(page, n).click(); await los(page); }

// Die Regel aus dem sichtbaren Satz, so wie das Kind sie liest
async function regel(page) {
  return { art: 'reihe', zahl: +/(\d+)er-Reihe/.exec(await page.locator('#regel').innerText())[1] };
}
// Lässt die Uhr laufen, bis eine passende oder falsche Zahl ganz im Feld ist, und tippt mit der Maus darauf.
async function tippe(page, passend) {
  const n = (await regel(page)).zahl;
  for (let i = 0; i < 200; i++) {
    const ziel = await page.evaluate(([n, passend]) => {
      const f = document.getElementById('feld').getBoundingClientRect();
      for (const b of document.querySelectorAll('#feld button[data-zahl]')) {
        const r = b.getBoundingClientRect();
        if ((+b.dataset.zahl % n === 0) === passend && r.top >= f.top && r.bottom <= f.bottom) return { zahl: +b.dataset.zahl, x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }
      return null;
    }, [n, passend]);
    if (ziel) { await page.mouse.click(ziel.x, ziel.y); return ziel.zahl; }
    await page.clock.runFor(200);
  }
  throw new Error('keine Zahl erschienen');
}
const gefangen = (page, n) => expect(page.locator('#sammelleiste')).toHaveAttribute('aria-label', `${n} von 6 gefangen`);
// Spielt die laufende Runde ab der ersten Welle zu Ende; fehler falsche Treffer gleich zu Beginn.
async function spieleRunde(page, fehler = 0) {
  const falsche = [];
  for (let i = 0; i < fehler; i++) {
    const r = await regel(page);
    falsche.push({ regel: r, zahl: await tippe(page, false) });
    await weiter(page);
  }
  const regeln = [];
  for (let w = 1; w <= 5; w++) {
    regeln.push((await regel(page)).zahl);
    for (let i = 1; i <= 6; i++) { await gefangen(page, i - 1); await tippe(page, true); }
    await page.clock.runFor(1000);
    if (w < 5) {
      await expect(page.locator('#neue-regel')).toContainText('Super! Neue Regel:');
      await los(page);
    }
  }
  return { falsche, regeln };
}

test.describe('Runde', () => {
  for (const n of [1, 3]) {
    test(`T8: Stufe ${n} ohne Fehler: fünf Wellen, drei Medaillen, Rekord auch nach dem Neuladen`, async ({ page }) => {
      test.slow();
      await oeffne(page);
      await expect(stufe(page, n)).toContainText('Noch nicht gespielt');
      await starte(page, n);
      const { regeln } = await spieleRunde(page);
      expect(new Set(regeln).size).toBe(J.STUFEN[n].zahlen.length);
      await expect(page.getByRole('heading', { name: 'Super gejagt!' })).toBeVisible();
      await expect(page.locator('#ende')).toContainText('30 Zahlen gefangen, alle richtig!');
      await expect(page.locator('#ende')).toContainText('🏅 Dein neuer Rekord!');
      await expect(page.getByText('Das war knifflig')).toBeHidden();
      await expect(page.getByRole('img', { name: '3 von 3 Medaillen' })).toBeVisible();
      expect((await stand(page)).rekorde).toEqual({ [n]: { medaillen: 3, fehler: 0 } });
      await page.reload();
      await expect(stufe(page, n).getByRole('img', { name: '3 von 3 Medaillen' })).toBeVisible();
    });
  }

  test('T8: drei Fehler: zwei Medaillen, knifflige Zahlen, kein Rekord gegen einen besseren', async ({ page }) => {
    test.slow();
    const alt = { ...GESEHEN, rekorde: { 2: { medaillen: 3, fehler: 1 } } };
    await oeffne(page, alt);
    await starte(page, 2);
    const { falsche } = await spieleRunde(page, 3);
    await expect(page.getByRole('heading', { name: 'Gut gejagt!' })).toBeVisible();
    await expect(page.locator('#ende')).toContainText('30 Zahlen gefangen, 3 passten nicht');
    await expect(page.locator('#knifflig li')).toHaveText(J.knifflige(falsche).map(f => J.kniffligText(f.regel, f.zahl)));
    await expect(page.getByText('🏅 Dein neuer Rekord!')).toBeHidden();
    expect(await stand(page)).toEqual(alt);
    await knopf(page, 'Nochmal').click();
    await los(page);
    await gefangen(page, 0);
    await expect(page.locator('#regel')).toContainText('er-Reihe');
  });

  test('Sammelleiste zeigt die Zahl und in den Reihen ihre Aufgabe', async ({ page }) => {
    await oeffne(page);
    await starte(page, 3);
    const n = (await regel(page)).zahl, z = await tippe(page, true);
    await expect(page.locator('#sammelleiste .platz').first()).toHaveText(new RegExp(`^${z}\\s*${z / n} × ${n}$`));
    expect(await zahlen(page)).not.toContain(z);
  });

  test('T10: drei Minuten nichts tippen: dieselbe Welle, keine Fehler, höchstens sechs Zahlen', async ({ page }) => {
    test.slow();
    await oeffne(page);
    await starte(page);
    const satz = await page.locator('#regel').innerText(), gesehen = new Set();
    for (let i = 0; i < 90; i++) {
      await page.clock.runFor(2000);
      const l = await zahlen(page);
      expect(l.length).toBeLessThanOrEqual(6);
      expect(new Set(l).size).toBe(l.length);
      l.forEach(z => gesehen.add(z));
    }
    expect(gesehen.size).toBeGreaterThan(10);
    expect(await page.locator('#regel').innerText()).toBe(satz);
    await expect(page.locator('#erklaerung')).toBeHidden();
    await gefangen(page, 0);
  });
});

// Marcos Fund im Entwurf (27.12.2026): Nach dem Wechsel der Stufe standen alte Zahlen still und ließen sich antippen.
test.describe('T8a: Neue Runde oder Welle ohne alte Zahlen', () => {
  // Markiert alle Zahlen, die gerade da sind, und wartet dafür, bis es mindestens fünf sind.
  const fuelle = page => expect.poll(async () => {
    await page.clock.runFor(500);
    return page.evaluate(() => { const l = document.querySelectorAll('#feld button[data-zahl]'); l.forEach(b => { b.dataset.alt = '1'; }); return l.length; });
  }, { intervals: [10], timeout: 15000 }).toBeGreaterThanOrEqual(5);
  async function pruefeNeu(page, bewegt = true) {
    await expect(page.locator('#feld [data-alt]')).toHaveCount(0);
    await gefangen(page, 0);
    await los(page);
    await page.clock.runFor(4000);
    await expect(page.locator('#feld [data-alt]')).toHaveCount(0);
    const vorher = Object.fromEntries((await orte(page)).map(([z, x, y]) => [z, y]));
    expect(Object.keys(vorher).length).toBeGreaterThan(1);
    await page.clock.runFor(1000);
    for (const [z, , y] of await orte(page)) if (z in vorher) expect(vorher[z] - y > 0, `${z} bewegt sich`).toBe(bewegt);
    await gefangen(page, 0);
    await tippe(page, true);
    await gefangen(page, 1);
  }
  const beende = async page => { await knopf(page, 'Pause').click(); await knopf(page, 'Runde beenden').click(); };

  for (const ruhig of [false, true]) test(`„Runde beenden“ und andere Stufe${ruhig ? ', Bewegung reduziert' : ''}`, async ({ page }) => {
    test.slow();
    if (ruhig) await page.emulateMedia({ reducedMotion: 'reduce' });
    await oeffne(page);
    await starte(page, 1);
    for (const n of [3, 2]) {
      await fuelle(page);
      await beende(page);
      await stufe(page, n).click();
      await pruefeNeu(page, !ruhig);
      expect(await page.evaluate(() => runde.fehler.length)).toBe(0);
    }
  });

  test('nächste Welle, „Nochmal“ und „Andere Stufe“', async ({ page }) => {
    test.slow();
    await oeffne(page);
    await starte(page, 1);
    await tippe(page, false);
    await weiter(page);
    // Den letzten Fang erst, wenn das Feld voll ist
    const letzter = async () => { for (let i = 0; i < 5; i++) await tippe(page, true); await fuelle(page); await tippe(page, true); await page.clock.runFor(1000); };
    await letzter();
    await pruefeNeu(page);
    expect(await page.evaluate(() => runde.fehler.length)).toBe(1);
    for (const weg of ['Nochmal', 'Andere Stufe']) {
      await fuelle(page);
      await page.evaluate(() => zeigeEnde());
      await knopf(page, weg).click();
      if (weg === 'Andere Stufe') await stufe(page, 3).click();
      await pruefeNeu(page);
      expect(await page.evaluate(() => runde.fehler.length)).toBe(0);
    }
  });
});

test.describe('Falsche Zahl', () => {
  test('T9: alles steht, bis „Weiter“ gedrückt ist, danach ist die Zahl weg', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    const r = await regel(page), z = await tippe(page, false), teile = J.erklaerungTeile(r, z);
    const e = page.locator('#erklaerung');
    await expect(e.getByRole('heading')).toHaveText(`${z} passt nicht`);
    await expect(e.locator('.nur-vorlesen')).toHaveText(J.erklaerung(r, z));
    await expect(e.locator('[data-teil="zahl"]')).toHaveText(String(z));
    await expect(e.locator('[data-teil="oben"]')).toHaveText(String(teile.oben));
    await expect(e.locator('[data-teil="oben-aufgabe"]')).toHaveText(`${teile.faktorOben} × ${r.zahl}`);
    const vorher = await orte(page);
    const andere = vorher.find(o => o[0] % r.zahl === 0);
    if (andere) await page.mouse.click(andere[1] + 10, andere[2] + 40);
    await page.clock.runFor(30000);
    expect(await orte(page)).toEqual(vorher);
    await gefangen(page, 0);
    await weiter(page);
    expect(await zahlen(page)).not.toContain(z);
    await page.clock.runFor(100);
    // Es geht dort weiter, wo die Zahlen standen: nichts wird nachgeholt.
    const nachher = await orte(page);
    for (const [n, , y] of nachher) { const v = vorher.find(o => o[0] === n); if (v) { expect(v[2] - y).toBeGreaterThan(0); expect(v[2] - y).toBeLessThan(40); } }
  });

  // Der Zufall ist hier egal, das Bild kommt direkt aus der Funktion der Seite.
  test('T9: kleiner als die erste Zahl der Reihe: sichtbare Begründung, kein unterer Nachbar', async ({ page }) => {
    await oeffne(page);
    await page.evaluate(() => zeigeErklaerung({ art: 'reihe', zahl: 3 }, 2));
    const e = page.locator('#erklaerung');
    await expect(e.getByText('Die 3er-Reihe beginnt bei 3.', { exact: true })).toBeVisible();
    await expect(e.locator('[data-teil="unten"]')).toHaveCount(0);
  });

  test('T9: ein Doppeltipp zählt einmal, auch beim Fangen', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    await page.clock.runFor(3000);
    const n = (await regel(page)).zahl;
    const doppelt = passend => page.evaluate(([n, passend]) => {
      const b = [...document.querySelectorAll('#feld button[data-zahl]')].find(b => (+b.dataset.zahl % n === 0) === passend);
      for (let i = 0; i < 2; i++) { b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); b.click(); }
    }, [n, passend]);
    await doppelt(true);
    await gefangen(page, 1);
    await doppelt(false);
    await weiter(page);
    expect(await page.evaluate(() => runde.fehler.length)).toBe(1);
  });

  test('nach dem sechsten Fang zählt bis zur nächsten Welle kein Tipp mehr', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    for (let i = 0; i < 5; i++) await tippe(page, true);
    await gefangen(page, 5);
    const n = (await regel(page)).zahl;
    // Sobald zwei passende und eine andere Zahl da sind: alle drei im selben Moment antippen
    await expect.poll(async () => {
      await page.clock.runFor(200);
      return page.evaluate(n => {
        const alle = [...document.querySelectorAll('#feld button[data-zahl]')];
        const ja = alle.filter(b => +b.dataset.zahl % n === 0), nein = alle.filter(b => +b.dataset.zahl % n !== 0);
        if (ja.length < 2 || !nein.length) return false;
        [ja[0], ja[1], nein[0]].forEach(b => b.click());
        return true;
      }, n);
    }, { intervals: [10], timeout: 15000 }).toBe(true);
    await gefangen(page, 6);
    expect(await page.evaluate(() => [runde.gefangen.length, runde.fehler.length, dialog])).toEqual([6, 0, null]);
    await page.clock.runFor(1000);
    expect(await page.evaluate(() => runde.nr)).toBe(1);
  });
});

test.describe('Pause', () => {
  const verdecke = (page, zu) => page.evaluate(zu => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => zu });
    document.dispatchEvent(new Event('visibilitychange'));
  }, zu);

  test('T11: Knopf und Hintergrund halten an, erst „Weiter jagen“ setzt fort', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    await tippe(page, true);
    for (const anhalten of [() => knopf(page, 'Pause').click(), async () => { await verdecke(page, true); await verdecke(page, false); }]) {
      await anhalten();
      const vorher = await orte(page);
      await page.clock.runFor(3000);
      await page.clock.fastForward(60000); // vorspulen: jedes Bild einzeln dauert zu lange
      await page.clock.runFor(100);
      expect(await orte(page)).toEqual(vorher);
      await knopf(page, 'Weiter jagen').click();
      await gefangen(page, 1);
      await page.clock.runFor(500);
      expect(await orte(page)).not.toEqual(vorher);
    }
  });

  test('T11: Hilfe und Tutorial aus der Pause führen in die unveränderte Pause zurück', async ({ page }) => {
    await oeffne(page);
    await starte(page);
    await tippe(page, true);
    await knopf(page, 'Pause').click();
    const vorher = [await orte(page), await page.locator('#regel').innerText()];
    await knopf(page, 'Hilfe').click();
    await expect(page.locator('#hilfe-titel')).toHaveText('Hilfe');
    await expect(page.locator('#hilfe li')).toHaveCount(3);
    await knopf(page, 'Alles klar').click();
    await expect(knopf(page, 'Weiter jagen')).toBeVisible();
    await knopf(page, 'Hilfe').click();
    await knopf(page, 'Tutorial nochmal spielen').click();
    await knopf(page, 'Überspringen').click();
    await expect(knopf(page, 'Weiter jagen')).toBeVisible();
    expect([await orte(page), await page.locator('#regel').innerText()]).toEqual(vorher);
    await gefangen(page, 1);
  });

  test('T11: „Runde beenden“ ändert keinen Rekord', async ({ page }) => {
    const alt = { ...GESEHEN, rekorde: { 2: { medaillen: 1, fehler: 9 } } };
    await oeffne(page, alt);
    await starte(page);
    await knopf(page, 'Pause').click();
    await knopf(page, 'Runde beenden').click();
    await expect(stufe(page, 2)).toBeVisible();
    expect(await stand(page)).toEqual(alt);
  });
});

test.describe('Tutorial', () => {
  const tut = page => page.locator('#tutorial');
  test('T12: beim ersten Spiel, jeder Schritt wartet auf die richtige Zahl, danach beginnt die gewählte Stufe', async ({ page }) => {
    await oeffne(page, null);
    await stufe(page, 3).click();
    await expect(tut(page)).toContainText('Fang die Zahlen aus der 5er-Reihe. Tipp auf die 10!');
    await tut(page).locator('[data-zahl="12"]').click();
    await page.clock.runFor(2000);
    await expect(tut(page)).toContainText('Tipp auf die 10!');
    await tut(page).locator('[data-zahl="10"]').click();
    await page.clock.runFor(2000);
    await expect(tut(page)).toContainText('Und wenn eine nicht passt? Tipp auf die 12!');
    await tut(page).locator('[data-zahl="10"]').click();
    await page.clock.runFor(2000);
    await expect(tut(page)).toContainText('Tipp auf die 12!');
    await tut(page).locator('[data-zahl="12"]').click();
    await expect(page.locator('#erklaerung .nur-vorlesen')).toHaveText('12 passt nicht: 2 × 5 = 10, 3 × 5 = 15');
    await weiter(page);
    await expect(tut(page)).toContainText('Lass falsche Zahlen einfach vorbeischweben. Du hast so viel Zeit, wie du willst.');
    expect(await stand(page)).toBeNull(); // erst nach dem Ende gemerkt
    await knopf(page, "Los geht's").click();
    expect(await stand(page)).toEqual(GESEHEN);
    await los(page);
    expect([7, 8, 9]).toContain((await regel(page)).zahl);
  });

  test('T12: Überspringen merkt es sich, über „?“ startet es wieder und führt zur Stufenwahl', async ({ page }) => {
    await oeffne(page, null);
    await stufe(page, 1).click();
    await knopf(page, 'Überspringen').click();
    await expect(knopf(page, 'Los')).toBeVisible();
    await page.reload();
    await stufe(page, 1).click();
    await expect(tut(page)).toBeHidden();
    await page.reload();
    await knopf(page, 'Hilfe').click();
    await knopf(page, 'Tutorial nochmal spielen').click();
    await expect(tut(page)).toBeVisible();
    await knopf(page, 'Überspringen').click();
    await expect(tut(page)).toBeHidden();
    await expect(stufe(page, 1)).toBeVisible();
    await expect(knopf(page, 'Los')).toBeHidden();
  });
});

test.describe('Bedienung', () => {
  // Alle sichtbaren Knöpfe: groß genug, seitlich im Bild, durch Scrollen erreichbar
  async function pruefeKnoepfe(page) {
    const klein = await page.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.checkVisibility() && !b.closest('[inert]') && !b.closest('#feld')).map(b => {
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return { name: b.textContent.trim() || b.ariaLabel, ok: r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 0.5 };
    }).filter(b => !b.ok));
    expect(klein).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  for (const [b, h] of [[390, 659], [320, 568], [734, 343], [734, 289], [1280, 800]]) {
    test(`T13: ${b} × ${h}: Zahlen mindestens 56 px, nichts überdeckt sich, Knöpfe erreichbar`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: b, height: h });
      await oeffne(page, null);
      await pruefeKnoepfe(page);
      await knopf(page, 'Hilfe').click();
      await pruefeKnoepfe(page);
      await knopf(page, 'Tutorial nochmal spielen').click();
      await pruefeKnoepfe(page);
      await knopf(page, 'Überspringen').click();
      await stufe(page, 2).click();
      await pruefeKnoepfe(page);
      await los(page);
      let hoechstens = 0;
      for (let s = 0; s < 40; s++) {
        await page.clock.runFor(1000);
        const m = await page.evaluate(() => {
          const kasten = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, o: r.top, u: r.bottom }; };
          const l = [...document.querySelectorAll('#feld button[data-zahl]')].map(kasten), f = kasten(document.getElementById('feld'));
          const schneidet = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.o < b.u - 0.5 && b.o < a.u - 0.5;
          const fest = [...document.querySelectorAll('#regel, #sammelleiste, #spiel .kopf')].map(kasten);
          return { anzahl: l.length, klein: l.some(k => k.r - k.l < 56 || k.u - k.o < 56), raus: l.some(k => k.l < f.l - 0.5 || k.r > f.r + 0.5),
                   doppelt: l.some((a, i) => l.some((c, j) => j > i && schneidet(a, c))), fest: fest.some(a => schneidet(a, f)) };
        });
        hoechstens = Math.max(hoechstens, m.anzahl);
        expect(m).toEqual({ anzahl: m.anzahl, klein: false, raus: false, doppelt: false, fest: false });
      }
      expect(hoechstens).toBeGreaterThanOrEqual(4);
      expect(hoechstens).toBeLessThanOrEqual(6);
      await tippe(page, false);
      await pruefeKnoepfe(page);
      await weiter(page);
      await knopf(page, 'Pause').click();
      await pruefeKnoepfe(page);
    });
  }

  test('T13: Drehen während der Welle: Zahlen bleiben im Feld, Fänge bleiben', async ({ page }) => {
    await page.setViewportSize({ width: 734, height: 343 });
    await oeffne(page);
    await starte(page);
    await tippe(page, true);
    await page.clock.runFor(9000);
    await page.setViewportSize({ width: 390, height: 659 });
    await page.clock.runFor(100);
    await gefangen(page, 1);
    const l = await orte(page), g = await page.locator('#feld button[data-zahl]').first().evaluate(b => b.offsetWidth);
    expect(l.length).toBeGreaterThan(1);
    for (const [z, x, y] of l) {
      expect(x).toBeGreaterThanOrEqual(0); expect(x + g).toBeLessThanOrEqual(390);
      for (const [z2, x2, y2] of l) if (z !== z2) expect(Math.abs(x - x2) >= g || Math.abs(y - y2) >= g).toBe(true);
    }
  });

  test('T14: Bewegung reduzieren: Zahlen stehen still, jede mindestens 8 Sekunden, Welle spielbar', async ({ page }) => {
    test.slow();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await oeffne(page);
    await starte(page);
    const erst = {}, dauer = [];
    for (let s = 0; s <= 60; s++) {
      const da = await orte(page);
      for (const [z, x, y] of da) { if (!erst[z]) erst[z] = { x, y, s }; expect([x, y]).toEqual([erst[z].x, erst[z].y]); }
      for (const z of Object.keys(erst)) if (!da.some(o => o[0] === z)) { dauer.push(s - erst[z].s); delete erst[z]; }
      await page.clock.runFor(1000);
    }
    expect(dauer.length).toBeGreaterThan(3);
    expect(Math.min(...dauer)).toBeGreaterThanOrEqual(8);
    for (let i = 0; i < 6; i++) await tippe(page, true);
    await page.clock.runFor(1000);
    await expect(knopf(page, 'Los')).toBeVisible();
  });

  test('T15: eine Welle mit Fehler nur mit der Tastatur', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Safari erreicht Knöpfe nur mit Option+Tab');
    await oeffne(page);
    await stufe(page, 1).focus();
    await page.keyboard.press('Enter');
    await expect(knopf(page, 'Los')).toBeFocused();
    await page.keyboard.press('Enter');
    await page.clock.runFor(400);
    const n = (await regel(page)).zahl;
    const zuZahl = async passend => {
      for (let i = 0; i < 300; i++) {
        const z = await page.evaluate(() => document.activeElement.dataset.zahl);
        if (z && (z % n === 0) === passend) return;
        await page.keyboard.press('Tab');
        if (i % 9 === 8) await page.clock.runFor(1000);
      }
      throw new Error('keine Zahl per Tab erreicht');
    };
    await zuZahl(false);
    expect(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)).toBe('solid');
    await page.keyboard.press('Space');
    await expect(knopf(page, 'Weiter')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('#spiel'))).toBe(false);
    await knopf(page, 'Weiter').focus();
    await page.clock.runFor(400);
    await page.keyboard.press('Enter');
    await page.clock.runFor(400);
    for (let i = 1; i <= 6; i++) {
      await zuZahl(true);
      await page.keyboard.press('Enter');
      await gefangen(page, i);
      expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
      await expect(page.locator('[aria-live]').filter({ hasText: `${i} von 6 gefangen` })).toHaveCount(1);
    }
    await page.clock.runFor(1000);
    await expect(knopf(page, 'Los')).toBeFocused();
  });
});

test('T7: unlesbarer Speicher und volles Gerät: spielbar, keine Fehler', async ({ page }) => {
  const fehler = [];
  page.on('pageerror', e => fehler.push(String(e)));
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
  await page.addInitScript(() => { const echt = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'henry_zahlenjagd' ? 'kaputt' : echt.call(this, k); }; });
  await oeffne(page, null);
  await stufe(page, 1).click();
  await knopf(page, 'Überspringen').click();
  await los(page);
  await tippe(page, true);
  await gefangen(page, 1);
  expect(fehler).toEqual([]);
});
