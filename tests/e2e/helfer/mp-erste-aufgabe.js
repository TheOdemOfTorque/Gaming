// Fingerabdruck der laufenden Frage: Aufgabentext und Beschriftung der Antwortknöpfe.
// Beides hängt am Zufallsgenerator; zwei Runden mit demselben Seed beginnen gleich.
// Für Duell-Tests, die prüfen, ob ein angenommenes Duell mit seinem Seed spielt.
function ersteAufgabe(page) {
  return page.evaluate(() => ({
    display: game.q.display,
    knoepfe: [...document.querySelectorAll('#choices-grid [id^="choice-"]')].map(b => b.textContent),
  }));
}

module.exports = { ersteAufgabe };
