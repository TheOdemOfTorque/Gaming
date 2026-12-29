// Lässt eine Seite die falschen Antworten wählen wie Version 2.19: hängt den alten Code hinter das letzte
// der drei Logik-Skripte. ziel: page oder context (Service Worker müssen aus sein). Gibt eine Funktion
// zurück, die das wieder beendet, also „die App aktualisiert“ (wirkt nach dem Neuladen).
const fs = require('fs');
const path = require('path');
const ALT = fs.readFileSync(path.join(__dirname, '../fixtures/antworten-2.19.js'), 'utf8');

async function wieVersion219(ziel) {
  const adresse = '**/1x1-trainer/unterstufe-logic.js';
  const anhaengen = async route => {
    const antwort = await route.fetch();
    await route.fulfill({ response: antwort, headers: { ...antwort.headers(), 'cache-control': 'no-store' }, body: await antwort.text() + '\n' + ALT });
  };
  await ziel.route(adresse, anhaengen);
  return () => ziel.unroute(adresse, anhaengen);
}

module.exports = { wieVersion219 };
