const { test, expect } = require("./fixtures");
const { klasseWaehlen, zuModus } = require("./helfer/start");
// #48: Eine beantwortete ×0-Aufgabe zählt als „geübt“ (vorher blieb die Reihe auf „noch nicht geübt“, gemeistert.spec.js:87 wackelte).
// Die Hülle zieht das ×0-Paar an die erste Stelle, damit der Fall nicht vom Zufall abhängt.
test("×0 zuerst: Training-Dialog und Reihen-Power zeigen die Reihe als geübt", async ({ page }) => {
  await page.route("**/api/**", r => r.fulfill({ status: 501, body: "{}" }));
  await page.goto("/1x1-trainer/");
  await page.evaluate(() => localStorage.removeItem("henry_einmaleins"));
  await page.reload();
  const n = page.locator("#name-input");
  if (await n.isVisible()) { await n.fill("Test"); await page.click("button:has-text(\"Los geht\")"); await klasseWaehlen(page); }
  await page.evaluate(() => {
    state.settings.inputMode = "tap"; state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; state.trainingConfig.rechenart = "mult"; saveState();
    const orig = generateTrainingSequence;
    window.generateTrainingSequence = (...a) => { const s = orig(...a); const i = s.findIndex(p => p.b === 0); if (i > 0) s.unshift(s.splice(i, 1)[0]); return s; };
  });
  await zuModus(page, "training");
  await page.click("#start-training-btn");
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
  expect(await page.evaluate(() => game.q.b)).toBe(0);
  await page.click("#choice-" + await page.evaluate(() => game.q.choices.indexOf(game.q.ans)));
  await page.click("#runde-beenden-btn");
  await zuModus(page, "training");
  await expect(page.locator("#reihe-grid .training-reihe-btn[data-reihe=\"7\"]")).toContainText("0 von 10 Aufgaben sicher");
  await page.click("#training-modal .btn-secondary");
  await page.evaluate(() => showScreen("stats"));
  await expect(page.locator("#stats-grid .stats-card").nth(6)).toHaveClass(/orange/);
});
