// Uhr der Seite (page.clock) für Zeitgeber der App: Stern-Timer, Fallbacks, Lumos Spielschleife.
// page.clock.install() muss VOR dem ersten Laden laufen, sonst behalten schon gesetzte Zeitgeber die
// echte Uhr und performance.now springt. Die Uhr gilt für die Seite und alle iframes (Lumo).

// Hält die Uhr an: danach laufen Zeitgeber, requestAnimationFrame und performance.now nur noch mit
// page.clock.runFor(). Nachrichten (postMessage) und Eingaben laufen weiter in echter Zeit.
async function uhrAnhalten(page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 100);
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
