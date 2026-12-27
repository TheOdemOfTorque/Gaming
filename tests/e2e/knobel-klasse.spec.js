const { test, expect } = require('./fixtures');

// Knobelwerkstatt nach Klassenstufe (#38, #39): Plus-Pyramiden als eigener Modus,
// der Trainer schickt mit knobel:init, welche Inhalte die Klasse sieht.

async function loese(page) {
  const plan = await page.evaluate(() => {
    const { puzzle, modus } = window.__knobel.cur;
    const L = window.__knobel.L;
    const out = [];
    for (let r = 0; r < puzzle.n; r++) {
      const breite = L.istMauer(modus) ? puzzle.n - r : puzzle.n;
      for (let c = 0; c < breite; c++) if (!L.istFest(modus, puzzle, r, c)) out.push({ r, c, wert: puzzle.loesung[r][c] });
    }
    return out;
  });
  for (const z of plan) {
    await page.locator(`#board [data-r="${z.r}"][data-c="${z.c}"]`).click();
    for (const ch of String(z.wert)) await page.locator(`#pad .key[data-k="${ch}"]`).click();
  }
}

async function init(page, inhalte) {
  await page.evaluate((inh) => window.postMessage({ type: 'knobel:init', inhalte: inh }, location.origin), inhalte);
}

test.describe('Knobelwerkstatt nach Klasse', () => {
  test('ohne Vorgabe: alle drei Rätselarten, Plus-Pyramide zuerst', async ({ page }) => {
    await page.goto('/knobel/index.html');
    const karten = page.locator('.mode:not([hidden])');
    await expect(karten).toHaveCount(3);
    await expect(karten.first()).toHaveAttribute('data-modus', 'plus');
    await expect(page.locator('.mode[data-modus="plus"] h2')).toHaveText('Plus-Pyramide');
    await expect(page.locator('.mode[data-modus="plus"] .lvl')).toHaveCount(5);
  });

  test('Plus-Pyramide startet mit Tutorial und ist lösbar', async ({ page }) => {
    await page.goto('/knobel/index.html');
    await page.locator('#start-plus').click();
    await expect(page.locator('#tutorial')).toBeVisible();
    await page.locator('#tut-ueberspringen').click();
    await expect(page.locator('#board.plus')).toBeVisible();
    await expect(page.locator('#title')).toContainText('Plus-Pyramide');
  });

  test('Debug-Seed: Plus-Pyramide lösen gibt XP und zählt als plus', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1&modus=plus&stufe=2&seed=4');
    await expect(page.locator('#board.plus')).toBeVisible();
    await loese(page);
    await expect(page.locator('#solved')).toBeVisible();
    // Plus-Pyramide Stufe 2 ohne Tipp: 40 XP (computeKnobelXP in knobel-logic.js).
    await expect(page.locator('#s-xp')).toHaveText('+40 XP');
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('henry_knobel')));
    expect(s.geloest.plus).toBe(1);
    expect(s.tagesXp.xp).toBe(40);
  });

  test('Klasse 1: nur Plus-Pyramiden Stufe 1 und 2', async ({ page }) => {
    await page.goto('/knobel/index.html');
    await init(page, { plusStufen: [1, 2], mal: false, kaefige: [] });
    await expect(page.locator('.mode[data-modus="mauer"]')).toBeHidden();
    await expect(page.locator('.mode[data-modus="kaefige"]')).toBeHidden();
    await expect(page.locator('.mode[data-modus="plus"] .lvl')).toHaveCount(2);
  });

  test('Klasse 3: Käfige Stufe 1 bis 3, keine Mal-Mauer', async ({ page }) => {
    await page.goto('/knobel/index.html');
    await init(page, { plusStufen: [1, 2, 3, 4, 5], mal: false, kaefige: [1, 2, 3] });
    await expect(page.locator('.mode[data-modus="mauer"]')).toBeHidden();
    await expect(page.locator('.mode[data-modus="kaefige"] .lvl')).toHaveCount(3);
  });

  test('empfohlene Stufe außerhalb der Klasse wird auf die höchste erlaubte gesetzt', async ({ page }) => {
    await page.goto('/knobel/index.html');
    await page.evaluate(() => window.postMessage({ type: 'knobel:init', stufe: { plus: 5 }, inhalte: { plusStufen: [1, 2], mal: false, kaefige: [] } }, location.origin));
    await expect(page.locator('.mode[data-modus="plus"] .lvl[aria-pressed="true"]')).toHaveText(/^2/);
  });

  test('Tagesrätsel wählt nur erlaubte Rätselarten und Stufen', async ({ page }) => {
    // Fester Tag: am 17.03.2027 zöge das Tagesrätsel ohne Filter die Rechenkäfige
    // (dailySeed('2027-03-17', 'wahl') % 3 === 2, Reihenfolge plus, mauer, kaefige).
    await page.clock.setFixedTime(new Date(2027, 2, 17, 12, 0));
    await page.goto('/knobel/index.html?debug=1');
    await init(page, { plusStufen: [1, 2], mal: false, kaefige: [] });
    await expect(page.locator('.mode[data-modus="mauer"]')).toBeHidden();
    // Empfohlene Stufe 5 liegt über der Klasse: das Tagesrätsel kappt auf Stufe 2.
    await page.evaluate(() => { window.__knobel.S.stufe.plus = 5; });
    await page.locator('#daily').click();
    await expect(page.locator('#board.plus')).toBeVisible();
    expect(await page.evaluate(() => ({ modus: window.__knobel.cur.modus, stufe: window.__knobel.cur.stufe, tages: window.__knobel.cur.tagesraetsel })))
      .toEqual({ modus: 'plus', stufe: 2, tages: true });
  });

  // Review W1: „Weiter“ nach dem Lösen darf nicht über die Stufen der Klasse hinausführen.
  test('Klasse 1: „Weiter“ nach einem Aufstieg bleibt bei Stufe 2', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1&modus=plus&stufe=2&seed=4');
    await init(page, { plusStufen: [1, 2], mal: false, kaefige: [] });
    await expect(page.locator('#board.plus')).toBeVisible();
    await loese(page);
    await expect(page.locator('#solved')).toBeVisible();
    await page.evaluate(() => { window.__knobel.cur.naechsteStufe = 3; }); // Aufstieg wie nach zwei sauberen Runden
    await page.locator('#s-next').click();
    await expect(page.locator('#board.plus')).toBeVisible();
    expect(await page.evaluate(() => window.__knobel.cur.stufe)).toBe(2);
  });

  // Review Klein 5: kein „Weiterknobeln“ für eine Rätselart, die die Klasse nicht sieht.
  test('Weiterknobeln wird ausgeblendet, wenn die Rätselart der Klasse fehlt', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1');
    await page.evaluate(() => {
      const k = window.__knobel;
      k.S.laufend = { modus: 'mauer', stufe: 2, genVersion: k.L.GEN_VERSION };
    });
    await init(page, { plusStufen: [1, 2, 3, 4, 5], mal: true, kaefige: [] });
    await expect(page.locator('#resume')).toBeVisible();
    await init(page, { plusStufen: [1, 2, 3, 4, 5], mal: false, kaefige: [] });
    await expect(page.locator('#resume')).toBeHidden();
  });
});

// Marco, 11.12.2026: Bei nur einem leeren Stein (Plus-Pyramide Stufe 1, Klasse 1)
// musste man ihn erst antippen. Ein einziger leerer Stein ist beim Start schon gewählt.
test.describe('Ein einziger leerer Stein', () => {
  test('ist beim Start gewählt, Ziffern gehen direkt hinein', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1&modus=plus&stufe=1&seed=4');
    await expect(page.locator('#board.plus')).toBeVisible();
    await expect(page.locator('#board .sel')).toHaveCount(1);
    await expect(page.locator('#streifen-wort')).not.toHaveText('Tippe einen leeren Stein an.');
    const wert = await page.evaluate(() => {
      const { puzzle, modus } = window.__knobel.cur; const L = window.__knobel.L;
      for (let r = 0; r < puzzle.n; r++) for (let c = 0; c < puzzle.n - r; c++)
        if (!L.istFest(modus, puzzle, r, c)) return puzzle.loesung[r][c];
    });
    for (const ch of String(wert)) await page.locator(`#pad .key[data-k="${ch}"]`).click();
    await expect(page.locator('#solved')).toBeVisible();
  });

  test('bei mehreren leeren Steinen ist keiner vorgewählt', async ({ page }) => {
    await page.goto('/knobel/index.html?debug=1&modus=plus&stufe=2&seed=4');
    await expect(page.locator('#board.plus')).toBeVisible();
    await expect(page.locator('#board .sel')).toHaveCount(0);
    await expect(page.locator('#streifen-wort')).toHaveText('Tippe einen leeren Stein an.');
  });
});
