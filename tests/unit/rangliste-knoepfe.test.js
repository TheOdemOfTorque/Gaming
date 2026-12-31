// Spec „Rangliste Knöpfe Design“ (RK7 bis RK10): Texte am Knopf „Blitz spielen“, Satz nach einer Runde,
// die nicht zählt, und der erste Reiter.
const { ranglisteKnopfText, ranglisteNichtGezaehlt, ranglisteErsterReiter } = require('../../1x1-trainer/logic.js');

describe('Text unter „Blitz spielen“', () => {
  test.each([
    ['lädt noch, Störung oder offline', undefined, 'Verbessere deinen Platz in der Rangliste'],
    ['nicht in der Liste, auch leere Woche', 0, 'Hol dir einen Platz in der Rangliste'],
    ['Platz 1', 1, 'Bau deinen Vorsprung aus'],
    ['Platz 2', 2, 'Verbessere deinen Platz in der Rangliste'],
    ['Platz 5', 5, 'Verbessere deinen Platz in der Rangliste'],
  ])('%s', (_, platz, text) => expect(ranglisteKnopfText({ platz })).toBe(text));

  test.each([undefined, 0, 1, 2])('noch nicht alle Reihen geht vor (Platz %s)', platz => {
    expect(ranglisteKnopfText({ platz, beschraenkt: true })).toBe('Mit deinen Reihen 1, 2, 5 und 10, noch ohne Rangliste');
    expect(ranglisteKnopfText({ platz, beschraenkt: true, gross: true })).toBe('Mit deinen Reihen, noch ohne Rangliste');
  });
  test('großes 1×1 allein ändert nichts', () => expect(ranglisteKnopfText({ platz: 1, gross: true })).toBe('Bau deinen Vorsprung aus'));
});

describe('Satz nach einer Einmaleins-Runde, die nicht zählt', () => {
  const HIER = 'In die Rangliste kommst du hier, sobald du alle Reihen hast.';
  test('Kind mit allen Reihen', () =>
    expect(ranglisteNichtGezaehlt(false, ['einmaleins', 'plus', 'minus'])).toBe('In die Rangliste kommen nur Runden mit allen Reihen.'));
  test('Kind mit eingeschränkten Reihen', () =>
    expect(ranglisteNichtGezaehlt(true, ['einmaleins', 'plus', 'minus'])).toBe(HIER + ' Bei Plus und Minus zählt deine Runde schon jetzt.'));
  test.each([[['einmaleins']], [['einmaleins', 'plus']], [['einmaleins', 'minus']]])('ohne Plus und Minus entfällt der zweite Satz: %j', bereiche =>
    expect(ranglisteNichtGezaehlt(true, bereiche)).toBe(HIER));
});

describe('erster Reiter', () => {
  const ALLE = ['einmaleins', 'plus', 'minus'];
  test.each([
    ['alle Reihen, nichts gewählt', ALLE, false, null, 'einmaleins'],
    ['eingeschränkt, nichts gewählt', ALLE, true, null, 'plus'],
    ['eingeschränkt, Einmaleins gewählt', ALLE, true, 'einmaleins', 'einmaleins'],
    ['gewählt bleibt', ALLE, false, 'minus', 'minus'],
    ['ohne Einmaleins', ['plus', 'minus'], false, null, 'plus'],
    ['gewählter Bereich gibt es nicht mehr', ['plus', 'minus'], false, 'einmaleins', 'plus'],
    ['gewählter Bereich weg, eingeschränkt', ALLE, true, 'brueche', 'plus'],
    ['eingeschränkt ohne Plus', ['einmaleins'], true, null, 'einmaleins'],
    ['kein Bereich', [], false, null, 'einmaleins'],
  ])('%s', (_, bereiche, beschraenkt, gewaehlt, erwartet) => expect(ranglisteErsterReiter(bereiche, beschraenkt, gewaehlt)).toBe(erwartet));
});
