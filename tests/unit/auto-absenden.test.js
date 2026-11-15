// Spec: "Eintippen-Modus Sofortfokus und Auto-Absenden Design", Anforderung A1.
// Die Fälle sind allein aus der Spec abgeleitet (Vier-Augen-Prinzip).
const { sollAutoAbsenden } = require('../../1x1-trainer/logic.js');

describe('sollAutoAbsenden (A1)', () => {
  test('ist als Funktion aus logic.js exportiert', () => {
    expect(typeof sollAutoAbsenden).toBe('function');
  });

  describe('Stellenzahl genau erreicht → true', () => {
    test.each([
      ['7', 7, 'einstellig, richtige Antwort'],
      ['3', 7, 'einstellig, falsche Antwort'],
      ['9', 9, 'größtes einstelliges Ergebnis'],
      ['10', 10, 'kleinstes zweistelliges Ergebnis'],
      ['56', 56, 'zweistellig, richtige Antwort'],
      ['65', 56, 'zweistellig, falsche Antwort'],
      ['99', 99, 'größtes zweistelliges Ergebnis'],
      ['100', 100, 'kleinstes dreistelliges Ergebnis'],
      ['144', 144, 'dreistellig, richtige Antwort'],
      ['400', 400, 'größtes Ergebnis im Trainer'],
      ['999', 400, 'dreistellig, falsche Antwort'],
      ['1000', 1000, 'vierstellig, außerhalb des Trainer-Bereichs'],
    ])('Eingabe "%s" bei Ergebnis %i (%s)', (eingabe, ergebnis) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(true);
    });
  });

  describe('eine Stelle zu wenig → false', () => {
    test.each([
      ['1', 10, 'zweistelliges Ergebnis an der unteren Grenze'],
      ['5', 56, 'zweistelliges Ergebnis'],
      ['9', 99, 'zweistelliges Ergebnis an der oberen Grenze'],
      ['10', 100, 'dreistelliges Ergebnis an der unteren Grenze'],
      ['14', 144, 'dreistelliges Ergebnis'],
      ['40', 400, 'größtes Ergebnis im Trainer'],
      ['100', 1000, 'vierstelliges Ergebnis'],
    ])('Eingabe "%s" bei Ergebnis %i (%s)', (eingabe, ergebnis) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(false);
    });

    test('zwei Stellen zu wenig bei dreistelligem Ergebnis', () => {
      expect(sollAutoAbsenden('1', 144)).toBe(false);
    });
  });

  describe('mehr Stellen als das Ergebnis → true („mindestens“)', () => {
    test.each([
      ['12', 7, 'eine Stelle mehr als einstellig'],
      ['123', 56, 'eine Stelle mehr als zweistellig'],
      ['1234', 144, 'eine Stelle mehr als dreistellig'],
      ['123', 7, 'zwei Stellen mehr'],
    ])('Eingabe "%s" bei Ergebnis %i (%s)', (eingabe, ergebnis) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(true);
    });
  });

  describe('Ergebnis 0 hat eine Stelle', () => {
    test('Eingabe "0" → true', () => {
      expect(sollAutoAbsenden('0', 0)).toBe(true);
    });
    test('andere einzelne Ziffer "5" → true', () => {
      expect(sollAutoAbsenden('5', 0)).toBe(true);
    });
    test('leere Eingabe → false', () => {
      expect(sollAutoAbsenden('', 0)).toBe(false);
    });
  });

  describe('führende Nullen zählen als Stellen', () => {
    test.each([
      ['05', 12, true, '"05" hat zwei Stellen'],
      ['00', 12, true, 'nur Nullen, zwei Stellen'],
      ['0', 12, false, 'eine Null reicht nicht für zwei Stellen'],
      ['007', 144, true, 'drei Stellen mit zwei führenden Nullen'],
      ['00', 144, false, 'zwei Nullen reichen nicht für drei Stellen'],
      ['05', 5, true, 'mehr Stellen als das einstellige Ergebnis'],
      ['00', 0, true, 'zwei Nullen bei Ergebnis 0'],
    ])('Eingabe "%s" bei Ergebnis %i → %s (%s)', (eingabe, ergebnis, erwartet) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(erwartet);
    });
  });

  describe('ungültige Eingabe-Zeichenketten → false, auch bei ausreichender Länge', () => {
    test.each([
      ['', 7, 'leere Eingabe'],
      ['', 56, 'leere Eingabe bei zweistelligem Ergebnis'],
      [' ', 7, 'nur ein Leerzeichen'],
      ['  ', 56, 'nur Leerzeichen'],
      [' 56', 56, 'Leerzeichen davor'],
      ['56 ', 56, 'Leerzeichen dahinter'],
      ['5 6', 56, 'Leerzeichen dazwischen'],
      ['56\n', 56, 'Zeilenumbruch am Ende'],
      ['\t7', 7, 'Tabulator davor'],
      ['-7', 7, 'Minuszeichen'],
      ['-56', 56, 'Minuszeichen vor zwei Ziffern'],
      ['+7', 7, 'Pluszeichen'],
      ['+56', 56, 'Pluszeichen vor zwei Ziffern'],
      ['-', 7, 'nur ein Minuszeichen'],
      ['5,6', 56, 'Komma'],
      ['5.6', 56, 'Punkt'],
      ['56,', 56, 'Komma am Ende'],
      ['56.', 56, 'Punkt am Ende'],
      ['7.0', 7, 'Dezimalschreibweise'],
      [',', 7, 'nur ein Komma'],
      ['a', 7, 'ein Buchstabe'],
      ['ab', 56, 'nur Buchstaben'],
      ['5a', 56, 'Buchstabe hinter Ziffer'],
      ['a5', 56, 'Buchstabe vor Ziffer'],
      ['1e2', 100, 'Exponentialschreibweise'],
      ['0x10', 16, 'Hexadezimalschreibweise'],
      ['٥٦', 56, 'arabisch-indische Ziffern statt 0 bis 9'],
      ['５６', 56, 'Ziffern in voller Breite statt 0 bis 9'],
    ])('Eingabe %j bei Ergebnis %i (%s)', (eingabe, ergebnis) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(false);
    });
  });

  describe('Eingabe ist keine Zeichenkette → false', () => {
    test.each([
      ['Zahl 7', 7, 7],
      ['Zahl 56', 56, 56],
      ['null', null, 7],
      ['undefined', undefined, 7],
      ['true', true, 7],
      ['Array ["5","6"]', ['5', '6'], 56],
      ['Array ["56"]', ['56'], 56],
      ['Objekt', { length: 2 }, 56],
    ])('%s', (_name, eingabe, ergebnis) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(false);
    });
  });

  describe('Ergebnis ist keine ganze Zahl ≥ 0 → false, auch bei gültiger Eingabe', () => {
    test.each([
      ['negative Zahl -1', '1', -1],
      ['negative Zahl -56', '56', -56],
      ['Kommazahl 5.5', '55', 5.5],
      ['Kommazahl 0.5', '5', 0.5],
      ['NaN', '5', NaN],
      ['Infinity', '999', Infinity],
      ['-Infinity', '999', -Infinity],
      ['null', '5', null],
      ['undefined', '5', undefined],
      ['true', '1', true],
      ['Array [56]', '56', [56]],
      ['Objekt', '56', {}],
    ])('%s', (_name, eingabe, ergebnis) => {
      expect(sollAutoAbsenden(eingabe, ergebnis)).toBe(false);
    });

    test('fehlendes zweites Argument', () => {
      expect(sollAutoAbsenden('5')).toBe(false);
    });
  });

  test('Aufruf ohne Argumente liefert false und wirft nicht', () => {
    expect(sollAutoAbsenden()).toBe(false);
  });

  test('reine Funktion: gleiche Argumente liefern wiederholt dasselbe Ergebnis', () => {
    expect(sollAutoAbsenden('56', 56)).toBe(true);
    expect(sollAutoAbsenden('5', 56)).toBe(false);
    expect(sollAutoAbsenden('56', 56)).toBe(true);
  });
});
