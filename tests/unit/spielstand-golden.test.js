// Spielstände, die alte Versionen des Trainers selbst gespeichert haben (fixtures/spielstaende).
// Die anderen Migrationstests bauen alte Stände von Hand; hier fällt auf, wenn beim Update etwas
// verloren geht, das eine alte Version wirklich im Speicher hatte.
// Entstehung: App der jeweiligen Version aus dem Git-Verlauf in Chromium, Name „Testkind“, Startwerte
// für XP, Sterne und Diamanten gesetzt, dann an zwei Tagen Training, Blitz und Marathon gespielt.
const fs = require('fs');
const path = require('path');
const { migrateState, STATE_VERSION, getLevelInfo } = require('../../1x1-trainer/logic.js');

const ORDNER = path.join(__dirname, 'fixtures', 'spielstaende');
const lade = (datei) => JSON.parse(fs.readFileSync(path.join(ORDNER, datei), 'utf8'));

// Alle Endwerte als „pfad → Wert“; leere Objekte und Listen zählen als eigener Wert.
function blaetter(wert, pfad = '', ziel = {}) {
  if (wert && typeof wert === 'object' && Object.keys(wert).length) {
    Object.keys(wert).forEach((k) => blaetter(wert[k], pfad ? `${pfad}.${k}` : k, ziel));
  } else {
    ziel[pfad] = wert;
  }
  return ziel;
}

// Pfade, die im alten Stand vorhanden waren und nach der Migration fehlen oder anders lauten.
function verloren(alt, neu) {
  const a = blaetter(alt), n = blaetter(neu);
  return Object.keys(a).filter((p) => !(p in n) || JSON.stringify(n[p]) !== JSON.stringify(a[p])).sort();
}

// Gewollte Änderungen je Stand. Eine neue Migration, die Vorhandenes ändert, muss hier stehen.
// mp.pinHash: Der Prüfwert der PIN gehört nicht aufs Gerät (G-17).
const STAENDE = [
  { datei: 'v13-app-2.11.json', version: 13, geaendert: ['_version', 'mp.pinHash'] },
  { datei: 'v14-app-2.13.json', version: 14, geaendert: ['_version', 'mp.pinHash'] },
  { datei: 'v17-app-2.15.json', version: 17, geaendert: ['_version', 'mp.pinHash'] },
  { datei: 'v18-app-2.16.json', version: 18, geaendert: ['_version', 'mp.pinHash'] },
  { datei: 'v19-app-2.18.json', version: 19, geaendert: ['_version', 'mp.pinHash'] },
  { datei: 'v20-app-2.19.json', version: 20, geaendert: ['_version', 'mp.pinHash'] },
];

test('jeder Spielstand im Ordner wird geprüft', () => {
  expect(fs.readdirSync(ORDNER).sort()).toEqual(STAENDE.map((s) => s.datei).sort());
});

describe.each(STAENDE)('Spielstand $datei', ({ datei, version, geaendert }) => {
  test('stammt aus der genannten Version und enthält gespielte Runden', () => {
    const alt = lade(datei);
    expect(alt._version).toBe(version);
    expect(alt.totalGames).toBeGreaterThanOrEqual(6);
    expect(Object.keys(alt.questionStats[7]).length).toBeGreaterThan(0);
    expect(alt.highScores.blitzListe).toHaveLength(2);
  });

  test('nach dem Update fehlt nichts, geändert ist nur das Gewollte', () => {
    const neu = migrateState(lade(datei));
    expect(neu._version).toBe(STATE_VERSION);
    expect(verloren(lade(datei), neu)).toEqual(geaendert);
  });

  test('Stufe des Kindes bleibt gleich', () => {
    const alt = lade(datei);
    expect(getLevelInfo(migrateState(lade(datei)).xp).level).toBe(getLevelInfo(alt.xp).level);
  });

  test('zweites Laden ändert nichts mehr', () => {
    const einmal = migrateState(lade(datei));
    expect(migrateState(structuredClone(einmal))).toEqual(einmal);
  });
});
