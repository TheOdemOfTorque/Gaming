// Testdaten zu „Defekter Spielstand Testfälle“ (K1 bis K9), gemeinsam für Unit- und Browser-Tests.
const fs = require('fs');
const path = require('path');
const { defaultState } = require('../../1x1-trainer/logic.js');

const ordner = path.join(__dirname, '../unit/fixtures/spielstaende');
const lies = datei => fs.readFileSync(path.join(ordner, datei), 'utf8');

// Echte Spielstände alter Versionen, Text wie gespeichert
const HEIL = {
  '2.11': lies('v13-app-2.11.json'),
  '2.13': lies('v14-app-2.13.json'),
  '2.15': lies('v17-app-2.15.json'),
  '2.16': lies('v18-app-2.16.json'),
};

const PFLICHT = ['settings', 'highScores', 'reiheStats', 'questionStats', 'mp'];
const AUSWAHL = ['blitzConfig', 'trainingConfig', 'turnierConfig'];

// Stand der Version 19 mit Name, XP und Klasse
function stand19() {
  return { ...defaultState(), _version: 19, name: 'Testkind', xp: 120,
           profil: { klasse: 3, schuljahr: 2026, gefragtSchuljahr: 2026, abgelehnt: 0, abgelehntAm: null, zusatz: [] } };
}
// Drei Arten, wie ein Teil kaputt sein kann: fehlend, null, Liste
function varianten(teil) {
  const ohne = stand19(); delete ohne[teil];
  return { fehlt: ohne, null: { ...stand19(), [teil]: null }, liste: { ...stand19(), [teil]: [] } };
}

const v3 = { ...defaultState(), _version: 3, name: 'Testkind' };
delete v3.blitzConfig;

const DEFEKT = {
  abgeschnitten: HEIL['2.16'].slice(0, Math.floor(HEIL['2.16'].length / 2)),
  'kein-json': 'kaputt',
  null: 'null',
  liste: '[]',
  zahl: '42',
  text: '"Mia"',
  'umwandlung-bricht': JSON.stringify(v3),
};
PFLICHT.forEach(teil => Object.entries(varianten(teil)).forEach(([art, s]) => {
  DEFEKT[`${teil}-${art}`] = JSON.stringify(s);
}));

module.exports = { HEIL, DEFEKT, PFLICHT, AUSWAHL, stand19, varianten };
