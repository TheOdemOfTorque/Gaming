// Uhr der Seite (page.clock) für Zeitgeber der App: Stern-Timer, Fallbacks, Lumos Spielschleife.
// page.clock.install() muss VOR dem ersten Laden laufen, sonst behalten schon gesetzte Zeitgeber die
// echte Uhr und performance.now springt. Die Uhr gilt für die Seite und alle iframes (Lumo).

// Hält die Uhr an: danach laufen Zeitgeber, requestAnimationFrame und performance.now nur noch mit
// page.clock.runFor(). Nachrichten (postMessage) und Eingaben laufen weiter in echter Zeit.
async function uhrAnhalten(page) {
  // Jeder iframe hat eine eigene Uhr, und nach vorn geht es nur ab der spätesten.
  const spaeteste = async () => Math.max(...await Promise.all(page.frames().map(f => f.evaluate(() => Date.now()).catch(() => 0))));
  const anhalten = async () => page.clock.pauseAt(await spaeteste() + 100);
  try {
    await anhalten();
  } catch (e) {
    // Auf einem langsamen Rechner vergehen zwischen Ablesen und Anhalten mehr als 100 ms. Playwright
    // hält alle Uhren an, bevor es diesen Fehler meldet: Beim zweiten Versuch stehen sie also schon.
    if (!/fast-forward to the past/.test(e.message)) throw e;
    await anhalten();
  }
}

// Lässt die angehaltene Uhr in Schritten laufen, bis bedingung (läuft in der Seite) wahr ist.
// Gibt die gelaufene Zeit zurück; die Bedingung wurde also höchstens schrittMs vorher erfüllt.
async function uhrBis(page, bedingung, { schrittMs = 200, maxMs = 15000, arg } = {}) {
  for (let gelaufen = 0; gelaufen <= maxMs; gelaufen += schrittMs) {
    if (await page.evaluate(bedingung, arg)) return gelaufen;
    await page.clock.runFor(schrittMs);
  }
  throw new Error(`uhrBis: Bedingung nach ${maxMs} ms Uhrzeit nicht erfüllt: ${bedingung}`);
}

module.exports = { uhrAnhalten, uhrBis };

// Blitz-Minute über die Uhr der Seite ablaufen lassen (page.clock vor dem ersten Laden installiert):
// hält die Uhr an und lässt sie sekundenweise laufen. Jeder Schritt bringt genau einen Takt des
// Blitz-Timers; die Runde endet also nach genau so vielen Schritten, wie Sekunden übrig waren.
// Danach bleibt die Uhr angehalten (page.clock.resume() lässt sie wieder in Echtzeit laufen).
async function blitzMinuteAblaufen(page) {
  const { test, expect } = require('@playwright/test');
  // Bis zu 60 s Uhrzeit mit allen Bildern der App: dafür mehr Zeit für den Test.
  test.info().setTimeout(test.info().timeout + 60000);
  await uhrAnhalten(page);
  const rest = await page.evaluate(() => game.timeLeft);
  expect(rest).toBeGreaterThan(0);
  let schritte = 0;
  while (!(await page.evaluate(() => document.getElementById('screen-results').classList.contains('active')))) {
    expect(schritte, 'Blitz endet nach den übrigen Sekunden').toBeLessThan(rest);
    await page.clock.runFor(1000);
    schritte++;
  }
  expect(schritte).toBe(rest);
}

module.exports.blitzMinuteAblaufen = blitzMinuteAblaufen;
