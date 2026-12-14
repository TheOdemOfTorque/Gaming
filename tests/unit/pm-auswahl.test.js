// Plus/Minus-Auswahl beim Öffnen des Dialogs (Marco, 09.12.2026): Die gespeicherte Auswahl bleibt,
// und Typen, die eine neue Klasse voreinstellt, kommen automatisch dazu (Schuljahreswechsel).
const PM = require('../../1x1-trainer/plusminus-logic.js');
const P = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];
const KL = {
  1: { voreingestellt: ['P1', 'P2', 'P3', 'P4'], sichtbar: ['P1', 'P2', 'P3', 'P4', 'P5'] },
  2: { voreingestellt: ['P5', 'P6', 'P7', 'P8'], sichtbar: P.slice(0, 8) },
  3: { voreingestellt: ['P8', 'P9', 'P10'], sichtbar: P },
};

describe('auswahlBeimOeffnen', () => {
  test('nichts gespeichert: Voreinstellung der Klasse', () => {
    expect(PM.auswahlBeimOeffnen(null, null, 1, KL[1])).toEqual(['P1', 'P2', 'P3', 'P4']);
  });
  test('gleiche Klasse: gespeicherte Auswahl bleibt, auch wenn das Kind Typen abgewählt hat', () => {
    expect(PM.auswahlBeimOeffnen(['P2', 'P5'], 1, 1, KL[1])).toEqual(['P2', 'P5']);
  });
  test('Wechsel von Klasse 1 nach 2: alte Auswahl bleibt, die neuen Typen kommen dazu', () => {
    expect(PM.auswahlBeimOeffnen(['P1', 'P2', 'P3', 'P4'], 1, 2, KL[2])).toEqual(P.slice(0, 8));
  });
  test('Wechsel von Klasse 2 nach 3: P9 und P10 kommen dazu, Reihenfolge wie die Pakete', () => {
    expect(PM.auswahlBeimOeffnen(['P5', 'P8'], 2, 3, KL[3])).toEqual(['P5', 'P8', 'P9', 'P10']);
  });
  test('Typen, die es in der Klasse nicht gibt, fallen heraus', () => {
    expect(PM.auswahlBeimOeffnen(['P6', 'P1'], 2, 1, KL[1])).toEqual(['P1', 'P2', 'P3', 'P4']);
  });
  test('gespielt ohne Klasse (Klassenfrage abgelehnt), später Klasse 2 gewählt: neue Typen kommen dazu', () => {
    expect(PM.auswahlBeimOeffnen(['P1', 'P2'], 0, 2, KL[2])).toEqual(['P1', 'P2', 'P5', 'P6', 'P7', 'P8']);
  });
  test('alter Spielstand ohne gemerkte Klasse: Auswahl bleibt unverändert', () => {
    expect(PM.auswahlBeimOeffnen(['P1'], null, 3, KL[3])).toEqual(['P1']);
  });
  test('bleibt nach dem Filtern nichts übrig: Voreinstellung', () => {
    expect(PM.auswahlBeimOeffnen(['P9'], 3, 3, KL[1])).toEqual(['P1', 'P2', 'P3', 'P4']);
  });
});

// Klasse 5 und 6: dieselbe Funktion für Bereiche mit eigenen Paketnamen; Reihenfolge wie im Dialog.
describe('auswahlBeimOeffnen mit anderen Paketnamen', () => {
  const inh = { voreingestellt: ['Q1', 'Q2'], sichtbar: ['Q1', 'Q2', 'Q3', 'Q4'] };
  test('sortiert nach der Reihenfolge in „sichtbar“', () => {
    expect(PM.auswahlBeimOeffnen(['Q4', 'Q1', 'Q3'], 5, 5, inh)).toEqual(['Q1', 'Q3', 'Q4']);
  });
  test('ohne Speicherstand: Voreinstellung', () => {
    expect(PM.auswahlBeimOeffnen(null, null, 5, inh)).toEqual(['Q1', 'Q2']);
  });
});
