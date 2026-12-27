/**
 * #48: Aufgaben mit 0 im Einmaleins-Training, antippen und eintippen. Kein echter Netzverkehr.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen } = require('./helfer/start');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ error: 'nicht gemockt' }),
  }));
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
});

const offeneFrage = (page) => expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered)), { timeout: 8000 }).toBe(true);

for (const art of ['tap', 'type']) {
  test(`Training 7er-Reihe: die Aufgabe mit 0 kommt vor und zählt richtig (${art})`, async ({ page }) => {
    await page.evaluate((m) => { state.settings.inputMode = m; saveState(); startGame('training', [7]); }, art);
    // Jede Frage wie ein Kind beantworten (antippen oder eintippen), bis die Aufgabe mit 0 kam.
    let gesehen = null;
    for (let i = 0; i < 20 && !gesehen; i++) {
      await offeneFrage(page);
      const q = await page.evaluate(() => ({ nr: game.qCount, b: game.q.b, ans: game.q.ans, display: game.q.display }));
      if (q.b === 0) {
        gesehen = q;
        await expect(page.locator('#question-text')).toHaveText(q.display);
        // Protokoll in der Seite: die grüne/rote Markierung steht nur 0,6 s, ein Abfragen von außen
        // könnte sie unter Last verpassen. Mitgeschrieben wird jede Klassenänderung der Antwortknöpfe
        // bzw. des Antwortfelds, so wie das Kind die Rückmeldung sieht.
        await page.evaluate(() => {
          window.__markiert = [];
          const ziel = document.getElementById(game.inputType === 'type' ? 'type-answer-input' : 'choices-grid');
          new MutationObserver((ms) => ms.forEach((m) => {
            if (/\b(correct|wrong)\b/.test(m.target.className)) {
              window.__markiert.push({ text: m.target.textContent.trim(), klasse: m.target.className });
            }
          })).observe(ziel, { attributes: true, attributeFilter: ['class'], subtree: true });
        });
      }
      if (art === 'tap') await page.locator('.choice-btn', { hasText: new RegExp(`^${q.ans}$`) }).click();
      else await page.locator('#type-answer-input').pressSequentially(String(q.ans));
      if (!gesehen) await expect.poll(() => page.evaluate(() => game.qCount), { timeout: 8000 }).toBe(q.nr + 1);
    }
    expect(gesehen).not.toBeNull();
    expect(['7 × 0 = ?', '0 × 7 = ?']).toContain(gesehen.display);
    // Sichtbar: genau eine Markierung, grün, beim angetippten Knopf „0“ bzw. im Antwortfeld.
    await expect.poll(() => page.evaluate(() => window.__markiert.length)).toBe(1);
    // Die erste Markierung reicht dem Poll schon. Erst wenn die Rückmeldung vorbei ist (die nächste
    // Aufgabe steht offen, oder die Runde ist zu Ende, falls die 0 die letzte Aufgabe war), darf
    // keine zweite mehr dazukommen: deshalb danach noch einmal genau zählen.
    await expect.poll(() => page.evaluate((nr) => (!game.answered && game.qCount === nr + 1) || !game.active, gesehen.nr),
      { timeout: 8000 }).toBe(true);
    expect(await page.evaluate(() => window.__markiert.length)).toBe(1);
    const [markierung] = await page.evaluate(() => window.__markiert);
    expect(markierung.klasse).toMatch(/\bcorrect\b/);
    expect(markierung.klasse).not.toMatch(/\bwrong\b/);
    if (art === 'tap') expect(markierung.text).toBe('0');
    await expect.poll(() => page.evaluate(() => state.questionStats[7] && state.questionStats[7][0] && state.questionStats[7][0].correct)).toBe(1);
  });
}
