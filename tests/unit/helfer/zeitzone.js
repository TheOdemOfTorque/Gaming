// Globale Vorbereitung für Jest (globalSetup im jest-Block der package.json).
// Läuft vor allen Testdateien im Hauptprozess; die Arbeitsprozesse erben die
// Umgebung. So rechnet jede Datumslogik in einer Zeitzone mit Versatz zu UTC,
// auch bei direktem `npx jest` oder wenn die Shell TZ=UTC setzt. Sonst fiele ein
// Fehler "UTC-Tag statt lokaler Tag" im Test nicht auf.
module.exports = async function () {
  process.env.TZ = 'Europe/Berlin';
};
