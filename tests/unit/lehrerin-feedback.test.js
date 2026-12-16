// Reine Funktionen zu den UI-Issues aus dem Feedback der Grundschullehrerin.
// #42: Ampelfarbe der Blitz-Restzeit. #44: richtige Lösung als ganze Aufgabe.
const { blitzZeitStufe, loesungsText } = require('../../1x1-trainer/logic.js');

describe('blitzZeitStufe (#42): Ampel für die Blitz-Restzeit', () => {
  test.each([
    [60, 'gruen'], [45, 'gruen'], [31, 'gruen'],
    [30, 'gelb'], [20, 'gelb'], [11, 'gelb'],
    [10, 'rot'], [5, 'rot'], [1, 'rot'], [0, 'rot'],
  ])('%i Sekunden übrig → %s', (sek, stufe) => {
    expect(blitzZeitStufe(sek)).toBe(stufe);
  });

  test('negative Restzeit (Timer läuft einen Tick nach) bleibt rot', () => {
    expect(blitzZeitStufe(-1)).toBe('rot');
  });
});

describe('loesungsText (#44): ganze Aufgabe mit richtigem Ergebnis', () => {
  test('Multiplikation', () => {
    expect(loesungsText({ display: '7 × 8 = ?', ans: 56 })).toBe('7 × 8 = 56');
  });

  test('Division', () => {
    expect(loesungsText({ display: '56 ÷ 8 = ?', ans: 7 })).toBe('56 ÷ 8 = 7');
  });

  test('ersetzt nur das Fragezeichen am Ende', () => {
    expect(loesungsText({ display: '12 × 12 = ?', ans: 144 })).toBe('12 × 12 = 144');
  });

  test('ohne Fragezeichen wird das Ergebnis angehängt', () => {
    expect(loesungsText({ display: '3 × 4 =', ans: 12 })).toBe('3 × 4 = 12');
  });
});

describe('loesungsText bei Lückenaufgaben (Plus/Minus P2)', () => {
  const { loesungsText: lt } = require('../../1x1-trainer/logic.js');
  test('Kästchen wird durch die Lösung ersetzt', () => {
    expect(lt({ display: '6 + □ = 10', ans: 4 })).toBe('6 + 4 = 10');
    expect(lt({ display: '9 − □ = 3', ans: 6 })).toBe('9 − 6 = 3');
  });
  test('normale Plus-Aufgabe', () => {
    expect(lt({ display: '8 + 5 = ?', ans: 13 })).toBe('8 + 5 = 13');
  });
});

// Klasse 5 und 6: Kommazahlen in der Lösung mit Komma.
describe('loesungsText mit Kommazahlen', () => {
  test('Ergebnis mit Komma', () => {
    expect(loesungsText({ display: '0,3 + 0,5 = ?', ans: 0.8 })).toBe('0,3 + 0,5 = 0,8');
  });
  test('Lücke mit Komma', () => {
    expect(loesungsText({ display: '0,35 + □ = 1', ans: 0.65 })).toBe('0,35 + 0,65 = 1');
  });
});
