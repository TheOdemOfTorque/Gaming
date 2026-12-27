// Zielzahl in der Knobelwerkstatt (Spec „Zielzahl Design“, Z10 bis Z17; Testfälle ZB1 bis ZB15).
const { test, expect } = require('./fixtures');
const L = require('../../knobel/knobel-logic.js');

// Startwerte der Beispiele aus der Spec
const P36 = [2, 8220]; // 2, 4, 5, 8 → 36
const P52 = [2, 3018]; // 4, 6, 7, 10 → 52
const P32 = [1, 5];    // 4, 6, 8 → 32, geht mit einer Rechnung

const auf = (page, [stufe, seed]) => page.goto(`/knobel/index.html?debug=1&modus=ziel&stufe=${stufe}&seed=${seed}`);
const karte = (page, wert) => page.locator('#zl-zahlen button').filter({ hasText: new RegExp(`^${wert}$`) }).first();
const zeichen = (page, op) => page.locator(`#zl-zeichen [data-op="${op}"]`);
const karten = page => page.locator('#zl-zahlen .zl-zahl').allTextContents();
const sagen = page => page.locator('#zl-sagen');
const speicher = page => page.evaluate(() => localStorage.getItem('henry_knobel'));
const lies = async page => JSON.parse(await speicher(page));

// Nach einer Rechnung nimmt die neue Karte 350 ms keinen Tipp an (Schutz vor Doppeltipps), nach dem Lösen kein Knopf.
const ruhe = page => page.waitForTimeout(370);
async function rechne(page, ...rechnungen) {
  for (const r of rechnungen) {
    const [a, op, b] = r.split(' ');
    await karte(page, a).click();
    await zeichen(page, op).click();
    const j = await karte(page, b).getAttribute('data-platz') === await karte(page, a).getAttribute('data-platz') ? 1 : 0;
    await page.locator('#zl-zahlen button').filter({ hasText: new RegExp(`^${b}$`) }).nth(j).click();
    await ruhe(page);
  }
}
// Löst das laufende Rätsel auf einem kürzesten Weg, ohne den Tipp-Knopf
async function loese(page) {
  for (let n = 0; n < 4 && await page.locator('#zl-zahlen').isVisible(); n++) {
    const t = await page.evaluate(() => { const { Z, L } = window.__knobel; return L.zielTipp(Z.p, Z.schritte); });
    await page.locator(`#zl-zahlen [data-platz="${t.i}"]`).click();
    await zeichen(page, t.op).click();
    await page.locator(`#zl-zahlen [data-platz="${t.j}"]`).click();
    await ruhe(page);
  }
  await expect(page.locator('#zl-fertig')).toBeVisible();
}
const init = (page, inhalte, mehr = {}) => page.evaluate(d => window.postMessage({ type: 'knobel:init', ...d }, location.origin), { ...mehr, ...(inhalte ? { inhalte } : {}) });
const ohneTutorial = page => page.addInitScript(() => { if (!localStorage.getItem('henry_knobel_ui')) localStorage.setItem('henry_knobel_ui', JSON.stringify({ tutorialGesehen: { ziel: true } })); });

for (const stufe of [1, 2, 3, 4, 5]) {
  test(`Stufe ${stufe}: lösbar, zeigt Rechenweg, Tipps und XP, aber keine Zeit`, async ({ page }) => {
    await auf(page, [stufe, 40]);
    const p = L.generatePuzzle('ziel', stufe, 40);
    await expect(page.locator('#zl-ziel')).toHaveText(String(p.ziel));
    expect(await karten(page)).toEqual(p.zahlen.map(String));
    await loese(page);
    await expect(page.locator('#zl-weg li')).toHaveCount(p.kuerzester);
    await expect(page.locator('#zl-weg li').last()).toContainText(`= ${p.ziel}`);
    await expect(page.locator('#zl-xp')).toHaveText(`+${L.BASIS_XP[stufe]} XP · Tipps: 0`);
    await expect(sagen(page)).toHaveText('Kürzer geht es nicht!');
    await expect(page.locator('#ziel')).not.toContainText(/Zeit|\d:\d\d/);
    expect(await lies(page)).toMatchObject({ geloest: { ziel: 1, mauer: 0 }, ohneTipp: { ziel: 1 }, tagesXp: { xp: L.BASIS_XP[stufe] }, laufend: null });
  });
}

test('Tipps: nennen die Rechnung, zählen je Stand einmal und senken die XP', async ({ page }) => {
  await auf(page, P52);
  await page.locator('#zl-tipp').click();
  await expect(sagen(page)).toHaveText(/^Probier \d+ . \d+\.$/);
  await expect(page.locator('#ziel .wink')).toHaveCount(3);
  await page.locator('#zl-tipp').click();
  await expect(page.locator('#zl-tipp')).toHaveText('Tipp (1)');
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#resume').click();
  await expect(page.locator('#zl-tipp')).toHaveText('Tipp (1)');
  await page.locator('#zl-tipp').click();
  await expect(page.locator('#zl-tipp')).toHaveText('Tipp (1)');
  // Sackgasse: kostet nichts
  await rechne(page, '10 − 4', '7 − 6');
  await page.locator('#zl-tipp').click();
  await expect(sagen(page)).toHaveText('So geht es nicht mehr auf. Nimm einen Schritt zurück.');
  await expect(page.locator('#zl-tipp')).toHaveText('Tipp (1)');
  await page.locator('#zl-zurueck').click();
  await page.locator('#zl-zurueck').click();
  await loese(page);
  await expect(page.locator('#zl-xp')).toHaveText('+32 XP · Tipps: 1');
});

test('Empfohlene Stufe: zwei saubere Lösungen führen eine höher, zwei verworfene eine tiefer', async ({ page }) => {
  await ohneTutorial(page);
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#start-ziel').click();
  await loese(page);
  await page.locator('#zl-weiter').click();
  await loese(page);
  await page.locator('#zl-weiter').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 2');
  for (let i = 0; i < 2; i++) { await page.locator('#zl-menue').click(); await page.locator('#start-ziel').click(); }
  expect((await lies(page)).stufe).toEqual({ mauer: 1, kaefige: 1, plus: 1, ziel: 1 });
});

test('Tagesrätsel: verwirft ein angefangenes Rätsel wie jedes neue, ändert selbst aber nie die empfohlene Stufe', async ({ page }) => {
  const tag = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))
    .find(t => L.tagesModus(t, ['plus', 'mauer', 'kaefige', 'ziel']) === 'ziel');
  await page.clock.setFixedTime(new Date(`${tag}T12:00:00`));
  await ohneTutorial(page);
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#start-ziel').click();
  await page.locator('#zl-menue').click();
  await page.locator('#daily').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1 · Tagesrätsel');
  const verworfen = L.nextKnobelStufe(1, 0, false);
  expect(verworfen.serie).not.toBe(0);
  const stand = async () => { const s = await lies(page); return { stufe: s.stufe.ziel, serie: s.serie.ziel }; };
  expect(await stand()).toEqual(verworfen);
  await loese(page);
  expect(await stand()).toEqual(verworfen);
});

test('Tagesgrenze gilt gemeinsam mit den anderen Rätseln', async ({ page }) => {
  await page.goto('/knobel/index.html');
  await page.evaluate(() => { const d = new Date(), z = n => String(n).padStart(2, '0'); localStorage.setItem('henry_knobel', JSON.stringify({ tagesXp: { datum: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, xp: 90 } })); });
  await auf(page, [5, 40]);
  await loese(page);
  await expect(page.locator('#zl-xp')).toContainText('+20 XP');
  await expect(page.locator('#zl-xp')).toContainText('Heute alle Knobel-XP geholt.');
});

test('Kürzer geht es: Angebot nur nach einem längeren Weg', async ({ page }) => {
  await auf(page, P36);
  await rechne(page, '5 × 8', '40 − 4');
  await expect(sagen(page)).toHaveText('Kürzer geht es nicht!');
  await expect(page.locator('#zl-nochmal')).toBeHidden();
  await auf(page, P36);
  await rechne(page, '2 + 5', '4 × 7', '8 + 28');
  await expect(sagen(page)).toHaveText('Es geht auch mit 2 Rechnungen. Findest du den Weg?');
  await expect(page.locator('#zl-nochmal')).toBeVisible();
  // Zurückgenommene Rechnungen zählen nicht
  await auf(page, P36);
  await rechne(page, '2 + 5');
  await page.locator('#zl-zurueck').click();
  await rechne(page, '5 × 8', '40 − 4');
  await expect(sagen(page)).toHaveText('Kürzer geht es nicht!');
  await auf(page, P32);
  await rechne(page, '8 − 4', '4 × 6'); // 24, eine Karte übrig
  await expect(sagen(page)).toHaveText('Das ist 24, gesucht ist 32. Nimm einen Schritt zurück.');
});

test('Geht es mit einer einzigen Rechnung, heißt es „mit einer Rechnung“', async ({ page }) => {
  await auf(page, [1, 11]); // 2, 4, 7 → 14
  await rechne(page, '4 ÷ 2', '2 × 7');
  await expect(sagen(page)).toHaveText('Es geht auch mit einer Rechnung. Findest du sie?');
});

test('Nochmal probieren ändert nichts am Stand und meldet kein zweites Ergebnis', async ({ page }) => {
  await auf(page, P36);
  await rechne(page, '2 + 5', '4 × 7', '8 + 28');
  const vorher = await speicher(page);
  await page.locator('#zl-nochmal').click();
  expect(await karten(page)).toEqual(['2', '4', '5', '8']);
  await page.locator('#zl-tipp').click();
  await rechne(page, '2 + 5', '4 × 7', '8 + 28');
  await expect(page.locator('#zl-xp')).toHaveText('Nochmal gelöst!');
  await expect(sagen(page)).toHaveText('Es geht auch mit 2 Rechnungen. Findest du den Weg?');
  await page.locator('#zl-nochmal').click();
  await rechne(page, '5 × 8');
  expect(await speicher(page)).toBe(vorher);
  await page.locator('#zl-menue').click();
  await expect(page.locator('#resume')).toBeHidden();
  await page.locator('#start-mauer').click();
  await page.locator('#tut-ueberspringen').click();
  const nachher = await lies(page);
  expect([nachher.stufe, nachher.serie, nachher.geloest]).toEqual([JSON.parse(vorher).stufe, JSON.parse(vorher).serie, JSON.parse(vorher).geloest]);
});

test('Auswahl: aufheben, Zeichen wechseln, Zeichen ohne Zahl', async ({ page }) => {
  await auf(page, P52);
  await zeichen(page, '+').click();
  await expect(sagen(page)).toHaveText('Tipp zuerst eine Zahl an.');
  await expect(zeichen(page, '+')).toHaveAttribute('aria-pressed', 'false');
  await karte(page, 6).click();
  await expect(karte(page, 6)).toHaveAttribute('aria-pressed', 'true');
  await karte(page, 6).click();
  await expect(page.locator('#ziel [aria-pressed="true"]')).toHaveCount(0);
  await karte(page, 6).click();
  await zeichen(page, '×').click();
  await zeichen(page, '+').click();
  await karte(page, 7).click();
  expect(await karten(page)).toEqual(['4', '', '13', '10']);
  await expect(page.locator('#zl-weg li').first()).toHaveText('6 + 7 = 13');
});

test('Unmögliche Rechnungen verändern nichts, die erste Zahl bleibt gewählt', async ({ page }) => {
  await auf(page, P52);
  for (const [r, satz] of [['7 ÷ 4', '7 ÷ 4 geht nicht auf.'], ['4 − 10', '4 − 10 geht hier nicht, das Ergebnis wäre kleiner als 0.']]) {
    await rechne(page, r);
    await expect(sagen(page)).toHaveText(satz);
    expect(await karten(page)).toEqual(['4', '6', '7', '10']);
    await expect(karte(page, r.split(' ')[0])).toHaveAttribute('aria-pressed', 'true');
    await karte(page, r.split(' ')[0]).click();
  }
});

test.describe('mit dem Finger', () => {
  test.use({ hasTouch: true });
  test('schneller Doppeltipp: eine Rechnung, die neue Karte ist nicht gewählt, „Weiter“ wird nicht getroffen', async ({ page }) => {
    await auf(page, P52);
    const doppelt = async loc => { const b = await loc.boundingBox(); for (let i = 0; i < 2; i++) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    await karte(page, 6).tap();
    await zeichen(page, '+').tap();
    await doppelt(karte(page, 7));
    expect(await karten(page)).toEqual(['4', '', '13', '10']);
    await expect(page.locator('#ziel [aria-pressed="true"]')).toHaveCount(0);
    await ruhe(page);
    await karte(page, 4).tap();
    await zeichen(page, '×').tap();
    await doppelt(karte(page, 13));
    await expect(page.locator('#zl-fertig')).toBeVisible();
    await expect(page.locator('#zl-ziel')).toHaveText('52');
  });
  test('ein Tipp auf „Weiter“ gleich nach dem Lösen überspringt die Lösungsseite nicht', async ({ page }) => {
    await auf(page, P32);
    await page.evaluate(() => {
      const klick = sel => document.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      klick('#zl-zahlen [data-platz="0"]'); klick('#zl-zeichen [data-op="×"]'); klick('#zl-zahlen [data-platz="2"]'); klick('#zl-weiter');
    });
    await expect(page.locator('#zl-fertig')).toBeVisible();
    await ruhe(page);
    await page.locator('#zl-weiter').tap();
    await expect(page.locator('#zl-fertig')).toBeHidden();
  });
});

test('Rückgängig bis zum Anfang, auch nach dem Neuladen', async ({ page }) => {
  const fehler = [];
  page.on('pageerror', e => fehler.push(e.message));
  await auf(page, P52);
  await rechne(page, '4 + 6', '10 − 7', '3 × 10');
  await expect(sagen(page)).toHaveText('Das ist 30, gesucht ist 52. Nimm einen Schritt zurück.');
  await page.goto('/knobel/index.html?debug=1');
  await expect(page.locator('#resume')).toHaveText('Weiterknobeln: Zielzahl, Stufe 2');
  await page.locator('#resume').click();
  await expect(sagen(page)).toHaveText('Das ist 30, gesucht ist 52. Nimm einen Schritt zurück.');
  for (let i = 0; i < 3; i++) await page.locator('#zl-zurueck').click();
  expect(await karten(page)).toEqual(['4', '6', '7', '10']);
  await expect(page.locator('#zl-zurueck')).toBeDisabled();
  expect((await lies(page)).laufend.schritte).toEqual([]);
  expect(fehler).toEqual([]);
});

test('Strg + Z und Cmd + Z nehmen die letzte Rechnung zurück', async ({ page }) => {
  await auf(page, P52);
  for (const taste of ['Control+z', 'Meta+z']) {
    await rechne(page, '6 + 7');
    await page.keyboard.press(taste);
    expect(await karten(page)).toEqual(['4', '6', '7', '10']);
  }
});

test('Die Regel steht am Anfang jedes Rätsels und verschwindet mit dem ersten Tipp auf eine Zahl', async ({ page }) => {
  const REGEL = 'Baue die Zielzahl. Du musst nicht alle Zahlen benutzen.';
  await ohneTutorial(page);
  await auf(page, P52);
  await expect(sagen(page)).toHaveText(REGEL);
  await karte(page, 6).click();
  await expect(sagen(page)).toHaveText('Jetzt ein Rechenzeichen.');
  await karte(page, 6).click();
  await expect(sagen(page)).toHaveText('Tipp auf eine Zahl.');
  await zeichen(page, '+').click();
  await expect(sagen(page)).toHaveText('Tipp zuerst eine Zahl an.');
  // Fortsetzen: ohne Rechnung wieder die Regel, mit Rechnung nicht
  const weiter = async () => { await page.goto('/knobel/index.html?debug=1'); await page.locator('#resume').click(); };
  await weiter();
  await expect(sagen(page)).toHaveText(REGEL);
  await rechne(page, '6 + 7');
  await weiter();
  await expect(sagen(page)).toHaveText('Tipp auf eine Zahl.');
});

test('Ton aus im Menü: Die Zielzahl bleibt stumm', async ({ page }) => {
  await page.addInitScript(() => {
    window.toene = 0;
    const neu = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.toene++; return neu.call(this); };
  });
  await auf(page, P32);
  await karte(page, 4).click();
  expect(await page.evaluate(() => window.toene)).toBeGreaterThan(0);
  await page.locator('#zl-menue').click();
  await page.locator('#mute-menu').click();
  await page.locator('#resume').click();
  await page.evaluate(() => { window.toene = 0; });
  await rechne(page, '6 ÷ 4'); // geht nicht auf
  await page.locator('#zl-tipp').click();
  await loese(page);
  expect(await page.evaluate(() => window.toene)).toBe(0);
});

test('Ist das Tagesrätsel die erste Zielzahl, kommt zuerst das Tutorial', async ({ page }) => {
  const [tag, naechster] = Array.from({ length: 90 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))
    .filter(t => L.tagesModus(t, ['plus', 'mauer', 'kaefige', 'ziel']) === 'ziel');
  await page.clock.setFixedTime(new Date(`${tag}T12:00:00`));
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#daily').click();
  await expect(page.locator('#zl-titel')).toHaveText('So geht’s');
  await page.locator('#zl-ueberspringen').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1 · Tagesrätsel');
  await expect(sagen(page)).toHaveText('Baue die Zielzahl. Du musst nicht alle Zahlen benutzen.');
  expect(await page.evaluate(() => window.__knobel.Z.seed)).toBe(L.dailySeed(tag, 'ziel'));
  await loese(page);
  expect((await lies(page)).tagesraetsel).toEqual({ datum: tag, modus: 'ziel', geloest: true });
  await page.clock.setFixedTime(new Date(`${naechster}T12:00:00`));
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#daily').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1 · Tagesrätsel');
});

test('Tutorial: kommt einmal von selbst, wartet auf die richtige Karte, danach startet das Rätsel', async ({ page }) => {
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#start-ziel').click();
  await expect(sagen(page)).toHaveText('Baue die 17. Tipp auf die 3, dann auf ×, dann auf die 4.');
  for (const [falsch, richtig] of [[karte(page, 5), karte(page, 3)], [zeichen(page, '+'), zeichen(page, '×')], [karte(page, 5), karte(page, 4)]]) {
    const vorher = await page.locator('#zl-eingabe').innerHTML();
    await falsch.click();
    expect(await page.locator('#zl-eingabe').innerHTML()).toBe(vorher);
    await richtig.click();
  }
  await expect(sagen(page)).toHaveText('Aus 3 × 4 ist 12 geworden. Und jetzt 12 + 5!');
  await ruhe(page);
  await rechne(page, '12 + 5');
  await expect(sagen(page)).toHaveText('Geschafft! Passt ein Schritt nicht, nimm ihn mit Rückgängig zurück, so oft du willst.');
  await expect(page.locator('#zl-xp')).toBeHidden();
  await page.locator('#zl-weiter').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1');
  expect((await lies(page)).geloest.ziel).toBe(0);
  await page.locator('#zl-menue').click();
  await page.locator('#start-ziel').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1');
});

test('Wer das erste Tutorial mit „Menü“ verlässt, bekommt es nicht noch einmal', async ({ page }) => {
  await page.goto('/knobel/index.html?debug=1');
  await page.locator('#start-ziel').click();
  await expect(page.locator('#zl-titel')).toHaveText('So geht’s');
  await page.locator('#zl-menue').click();
  await page.reload();
  await page.locator('#start-ziel').click();
  await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1');
});

test('Tutorial über „?“ lässt das laufende Rätsel unverändert, „Überspringen“ geht immer', async ({ page }) => {
  await auf(page, P52);
  await rechne(page, '6 + 7');
  const vorher = await speicher(page);
  await page.locator('#zl-hilfe').click();
  await expect(page.locator('#zl-ziel')).toHaveText('17');
  await karte(page, 3).click();
  await page.locator('#zl-ueberspringen').click();
  expect(await karten(page)).toEqual(['4', '', '13', '10']);
  await expect(page.locator('#zl-weg li').first()).toHaveText('6 + 7 = 13');
  expect(await speicher(page)).toBe(vorher);
});

test('Wer das Tutorial über „?“ mittendrin mit „Menü“ verlässt, behält das laufende Rätsel', async ({ page }) => {
  await auf(page, P52);
  await rechne(page, '6 + 7');
  const vorher = await speicher(page);
  await page.locator('#zl-hilfe').click();
  await rechne(page, '3 × 4');
  await expect(page.locator('#zl-weg li').first()).toHaveText('3 × 4 = 12');
  await page.locator('#zl-menue').click();
  expect(await speicher(page)).toBe(vorher);
});

test.describe('Sichtbarkeit', () => {
  const kachel = page => page.locator('.mode[data-modus="ziel"]');
  const basis = { plusStufen: [1, 2, 3, 4, 5], mal: false, kaefige: [1, 2, 3] };
  test('folgt der Nachricht der App, eine ältere App ohne den Wert zeigt sie nicht', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1');
    await expect(kachel(page)).toBeVisible();
    await page.evaluate(() => { window.__knobel.S.geloest.ziel = 4; });
    await init(page, { ...basis, ziel: [] });
    await expect(kachel(page)).toBeHidden();
    await init(page, { ...basis, ziel: [1, 2, 3, 4, 5] });
    await expect(kachel(page).locator('.lvl')).toHaveCount(5);
    await init(page, basis);
    await expect(kachel(page)).toBeHidden();
    expect((await lies(page)).geloest.ziel).toBe(4);
  });

  test('eingebettet bleibt sie verborgen, bis die App sie nennt', async ({ page }) => {
    await page.route('**/rahmen.html', r => r.fulfill({ contentType: 'text/html', body: '<iframe src="/knobel/index.html?debug=1" width="390" height="650"></iframe>' }));
    await page.goto('/rahmen.html');
    const spiel = page.frameLocator('iframe');
    await expect(spiel.locator('.mode[data-modus="mauer"]')).toBeVisible();
    await expect(spiel.locator('.mode[data-modus="ziel"]')).toBeHidden();
    await page.evaluate(d => document.querySelector('iframe').contentWindow.postMessage(d, location.origin), { type: 'knobel:init', inhalte: { ...basis, ziel: [1] } });
    await expect(spiel.locator('.mode[data-modus="ziel"]')).toBeVisible();
  });

  test('Tagesrätsel: in Klasse 3 mit Schalter nie die Zielzahl, in Klasse 5 an ihrem Tag', async ({ page }) => {
    await ohneTutorial(page);
    const vier = ['plus', 'mauer', 'kaefige', 'ziel'];
    const tage = Array.from({ length: 31 * 5 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
    const tag = tage.find(t => [vier, ['plus', 'kaefige', 'ziel']].every(m => L.tagesModus(t, m) === 'ziel'));
    await page.clock.setFixedTime(new Date(`${tag}T12:00:00`));
    await page.goto('/knobel/index.html?debug=1');
    await page.locator('#daily').click();
    await expect(page.locator('#zl-titel')).toHaveText('Zielzahl · Stufe 1 · Tagesrätsel');
    expect(await page.evaluate(() => window.__knobel.Z.seed)).toBe(L.dailySeed(tag, 'ziel'));
    await loese(page);
    await expect(page.locator('#zl-xp')).toContainText('+45 XP');
    await page.goto('/knobel/index.html?debug=1');
    await expect(page.locator('#daily')).toBeDisabled();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await init(page, { ...basis, ziel: [1, 2, 3, 4, 5], zielTagesraetsel: false });
    await expect(page.locator('.mode[data-modus="mauer"]')).toBeHidden();
    await page.locator('#daily').click();
    expect(await page.evaluate(() => window.__knobel.cur.modus)).toBe(L.tagesModus(tag, ['plus', 'kaefige']));
  });
});

// In der App nimmt die Leiste oben 56 px weg.
for (const [breite, hoehe] of [[390, 659], [320, 568], [734, 343], [734, 287], [667, 319], [667, 275], [568, 264], [1024, 560], [1024, 600], [1024, 640], [1024, 700], [1024, 740], [1280, 800]]) {
  test(`${breite} × ${hoehe}: alles im Bild und groß genug, auch mit fünf vierstelligen Zahlen`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await auf(page, [5, 40]);
    const pruefe = () => page.evaluate(() => {
      const raus = [];
      document.querySelectorAll('#ziel button, #zl-ziel, #zl-sagen, #zl-weg li').forEach(el => {
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        const name = el.id || el.textContent;
        if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) raus.push(`${name} ragt hinaus`);
        if (el.scrollWidth > el.clientWidth + 1) raus.push(`${name} läuft über`);
        if (el.tagName === 'BUTTON' && Math.min(r.width, r.height) < (el.matches('.zl-zahl') ? 52 : 44)) raus.push(`${name} zu klein`);
      });
      const weg = document.getElementById('zl-weg');
      if (weg.scrollHeight > weg.clientHeight + 1) raus.push('Rechenweg abgeschnitten');
      return raus;
    });
    expect(await pruefe()).toEqual([]);
    await page.evaluate(() => { const { Z, zeichneZiel } = window.__knobel; Z.p = { ...Z.p, zahlen: [9995, 9996, 9997, 9998, 9999], ziel: 5 }; zeichneZiel(); });
    expect(await pruefe()).toEqual([]);
    // Höchstens vier Rechnungen, die Lösungsseite mit allen Knöpfen
    await page.evaluate(() => { const { Z, zeichneZiel } = window.__knobel; Z.p = { ...Z.p, zahlen: [1000, 1001, 1002, 1003, 1004], ziel: 5010, kuerzester: 1 }; zeichneZiel(); });
    await rechne(page, '1000 + 1001', '2001 + 1002', '3003 + 1003', '4006 + 1004');
    await expect(page.locator('#zl-nochmal')).toBeVisible();
    expect(await pruefe()).toEqual([]);
  });
}

test('320 × 398: auch auf dem kleinsten Telefon in der App sind alle Knöpfe erreichbar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 398 });
  await auf(page, [5, 40]);
  for (const id of ['zl-zurueck', 'zl-tipp']) await expect(page.locator(`#${id}`)).toBeInViewport({ ratio: 1 });
});

test('Drehhinweis nur bei den anderen Rätseln', async ({ page }) => {
  await page.setViewportSize({ width: 734, height: 343 });
  await auf(page, P52);
  await expect(page.locator('#rotate-hint')).toBeHidden();
  await expect(karte(page, 10)).toBeVisible();
  await page.goto('/knobel/index.html?debug=1&modus=mauer&stufe=1&seed=1');
  await expect(page.locator('#rotate-hint')).toBeVisible();
});

test('Nur mit der Tastatur lösbar, der Fokus geht nicht verloren', async ({ page }) => {
  await auf(page, P52);
  const druecke = async loc => { await loc.focus(); await page.keyboard.press('Enter'); expect(await page.evaluate(() => document.activeElement.tagName)).toBe('BUTTON'); };
  for (const [a, op, b] of [[6, '+', 7], [4, '×', 13]]) { await druecke(karte(page, a)); await druecke(zeichen(page, op)); await druecke(karte(page, b)); }
  await expect(page.locator('#zl-weiter')).toBeFocused();
  await expect(sagen(page)).toHaveAttribute('role', 'status');
  await expect(page.locator('#zl-ansage')).toHaveText('Gelöst: 4 × 13 = 52.');
  const imSpiel = () => expect(page.locator('#zl-zahlen button').first()).toBeFocused();
  await page.keyboard.press('Enter');
  await imSpiel();
  await expect(page.locator('#zl-ansage')).toHaveText('');
  await page.locator('#zl-hilfe').focus();
  await page.keyboard.press('Enter');
  await imSpiel();
  await page.locator('#zl-ueberspringen').focus();
  await page.keyboard.press('Enter');
  await imSpiel();
});

test('In der App: genau ein Ergebnis mit denselben XP', async ({ page }) => {
  await page.route('**/rahmen.html', r => r.fulfill({ contentType: 'text/html', body: `<script>window.post = []; addEventListener('message', e => post.push(e.data));</script><iframe style="width:390px;height:640px" src="/knobel/index.html?debug=1&modus=ziel&stufe=2&seed=${P36[1]}"></iframe>` }));
  await page.goto('/rahmen.html');
  const f = page.frameLocator('iframe');
  await expect(f.locator('#zl-ziel')).toHaveText('36');
  const klick = (a, op, b) => f.locator('body').evaluate((_, [a, op, b]) => { const k = w => [...document.querySelectorAll('#zl-zahlen button')].find(x => x.textContent === w); k(a).click(); document.querySelector(`[data-op="${op}"]`).click(); k(b).click(); }, [a, op, b]);
  for (let i = 0; i < 2; i++) {
    await klick('2', '+', '5'); await klick('4', '×', '7'); await klick('8', '+', '28');
    if (!i) await f.locator('#zl-nochmal').evaluate(b => b.click());
  }
  await expect(f.locator('#zl-xp')).toHaveText('Nochmal gelöst!');
  expect((await page.evaluate(() => window.post)).filter(d => d.type === 'knobel:result')).toEqual([{ type: 'knobel:result', mode: 'ziel', stufe: 2, tipps: 0, xp: 40, seed: P36[1] }]);
});
