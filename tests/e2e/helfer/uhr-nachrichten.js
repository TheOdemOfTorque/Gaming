// Nachrichten-Ruhe statt fester Wartezeit: Trainer und Lumo reden per postMessage miteinander
// (jnr:aktiv, jnr:pause, jnr:zeitende ...). Soll ein Test prüfen, dass auf eine Aktion hin NICHTS
// mehr geschieht, muss er warten, bis alle Nachrichten verarbeitet sind, die bis dahin unterwegs
// waren, und auch deren Antworten.
//
// Weg: Seite und iframes laufen im selben Event-Loop (gleiche Herkunft), Nachrichten werden dort
// in der Reihenfolge des Absendens zugestellt. Eine eigene Marke, die nach allen anderen abgeschickt
// wird, kommt deshalb erst an, wenn die früheren verarbeitet sind. Die Marke geht abwechselnd an die
// Seite und an jedes iframe; so sind auch Antworten auf Antworten (Lumo meldet jnr:aktiv, der
// Trainer antwortet mit jnr:pause, Lumo meldet wieder) abgearbeitet.
// Die Marke ist ein Text: der Trainer verwirft sie (falsche Quelle), Lumo ebenso (kein Objekt).
async function nachrichtenRuhe(page, runden = 2) {
  await page.evaluate(async (runden) => {
    const marke = (win) => new Promise((fertig) => {
      const id = '__pwRuhe_' + Math.random();
      const h = (e) => { if (e.data === id) { win.removeEventListener('message', h); fertig(); } };
      win.addEventListener('message', h);
      win.postMessage(id, '*');
    });
    const fenster = [...document.querySelectorAll('iframe')].map((f) => {
      try { return f.contentWindow && f.contentWindow.document ? f.contentWindow : null; } catch (e) { return null; }
    }).filter(Boolean);
    for (let i = 0; i < runden; i++) {
      await marke(window);
      for (const w of fenster) await marke(w);
    }
    await marke(window);
  }, runden);
}

module.exports = { nachrichtenRuhe };
