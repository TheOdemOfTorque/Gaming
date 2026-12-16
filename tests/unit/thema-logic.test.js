// Hintergrund-Themen (Marco, 08.12.2026, Claude-Design-Gespräch):
// Auto (Standard) zeigt von 7 bis 19 Uhr den Tageshimmel, sonst die Sterne; dazu fest Tag, Nacht, Dino.
const T = require('../../1x1-trainer/thema-logic.js');

const um = (hh, mm = 0) => new Date(2027, 2, 15, hh, mm, 0);

describe('themaFuer', () => {
  test.each([
    [6, 59, 'nacht'],
    [7, 0, 'tag'],
    [12, 0, 'tag'],
    [18, 59, 'tag'],
    [19, 0, 'nacht'],
    [23, 30, 'nacht'],
    [0, 0, 'nacht'],
  ])('Auto um %i:%i Uhr ist %s', (hh, mm, erwartet) => {
    expect(T.themaFuer('auto', um(hh, mm))).toBe(erwartet);
  });

  test.each(['tag', 'nacht', 'dino'])('feste Wahl %s gilt rund um die Uhr', (wahl) => {
    expect(T.themaFuer(wahl, um(3))).toBe(wahl);
    expect(T.themaFuer(wahl, um(12))).toBe(wahl);
  });

  test.each([undefined, null, '', 'lila', 42])('unbekannte Einstellung %p verhält sich wie Auto', (wahl) => {
    expect(T.themaFuer(wahl, um(12))).toBe('tag');
    expect(T.themaFuer(wahl, um(22))).toBe('nacht');
  });
});

describe('naechsterWechsel', () => {
  test('bei Auto: nächste Grenze 7 oder 19 Uhr', () => {
    expect(T.naechsterWechsel('auto', um(12, 30))).toEqual(new Date(2027, 2, 15, 19, 0, 0));
    expect(T.naechsterWechsel('auto', um(5))).toEqual(new Date(2027, 2, 15, 7, 0, 0));
    expect(T.naechsterWechsel('auto', um(20))).toEqual(new Date(2027, 2, 16, 7, 0, 0));
  });

  test('bei fester Wahl gibt es keinen Wechsel', () => {
    expect(T.naechsterWechsel('dino', um(12))).toBeNull();
  });
});

test('WAHLEN in der Reihenfolge der Einstellungen', () => {
  expect(T.WAHLEN).toEqual(['auto', 'sterne', 'tag', 'nacht', 'dino']);
});

// Sterne (Marco, 10.12.2026, Feedback Henry): der dunkle Sternenhimmel von früher, ohne Bild.
// Standard ab Klasse 5; darunter Auto. Eine eigene Wahl gilt in jeder Klasse.
describe('Sterne und Standard je Klasse', () => {
  test('Sterne ist eine Wahl und gilt rund um die Uhr', () => {
    expect(T.WAHLEN).toContain('sterne');
    expect(T.themaFuer('sterne', um(12))).toBe('sterne');
    expect(T.themaFuer('sterne', um(22))).toBe('sterne');
    expect(T.naechsterWechsel('sterne', um(12))).toBeNull();
  });

  test.each([[5, 'sterne'], [4, 'auto'], [3, 'auto'], [2, 'auto'], [1, 'auto'], [null, 'auto'], [undefined, 'auto']])(
    'Klasse %p ohne eigene Wahl: %s', (klasse, erwartet) => {
      expect(T.standardWahl(klasse)).toBe(erwartet);
      expect(T.wahlFuer(undefined, klasse)).toBe(erwartet);
    });

  test('eine eigene Wahl gilt in jeder Klasse, auch Auto in Klasse 5', () => {
    expect(T.wahlFuer('auto', 5)).toBe('auto');
    expect(T.wahlFuer('dino', 5)).toBe('dino');
    expect(T.wahlFuer('sterne', 2)).toBe('sterne');
  });

  test('unbekannte Einstellung zählt wie keine', () => {
    expect(T.wahlFuer('lila', 5)).toBe('sterne');
    expect(T.wahlFuer('lila', 3)).toBe('auto');
  });
});
