// Klassenstufen-Profil (#37): Schuljahr, Wechselfrage, Inhalte je Klasse.
// Spec: Vault dev/gaming/specs/Klassenstufen und Rechenbereiche Design.md, Abschnitte 1, 3, 6.3
const P = require('../../1x1-trainer/profil-logic.js');

const d = (s) => new Date(s + 'T12:00:00');

describe('schuljahrVon', () => {
  test.each([
    ['2027-07-31', 2026],
    ['2027-08-01', 2027],
    ['2027-01-01', 2026],
    ['2026-12-31', 2026],
    ['2026-09-15', 2026],
  ])('%s gehört zum Schuljahr ab %i', (datum, sj) => {
    expect(P.schuljahrVon(d(datum))).toBe(sj);
  });
});

describe('halbjahrVon', () => {
  test.each([
    ['2027-01-31', 1],
    ['2027-02-01', 2],
    ['2027-07-31', 2],
    ['2026-08-01', 1],
    ['2026-12-24', 1],
  ])('%s liegt im %i. Halbjahr', (datum, hj) => {
    expect(P.halbjahrVon(d(datum))).toBe(hj);
  });
});

describe('neuesProfil und klasseSetzen', () => {
  test('neues Profil hat noch keine Klasse', () => {
    expect(P.neuesProfil()).toEqual({ klasse: null, schuljahr: null, gefragtSchuljahr: null, abgelehnt: 0, abgelehntAm: null, zusatz: [] });
  });
  test('Klasse im Mai gilt für das laufende Schuljahr', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 1, d('2027-05-10'));
    expect(p.klasse).toBe(1);
    expect(p.schuljahr).toBe(2026);
  });
  test('klasseSetzen behält freigeschaltete Zusätze', () => {
    const p = P.klasseSetzen({ ...P.neuesProfil(), zusatz: ['kaefige'] }, 2, d('2027-05-10'));
    expect(p.zusatz).toEqual(['kaefige']);
  });
  test.each([0, 6, '2', null, 2.5])('ungültige Klasse %p wird abgelehnt', (k) => {
    expect(() => P.klasseSetzen(P.neuesProfil(), k, d('2027-05-10'))).toThrow();
  });
  test('klasseSetzen verändert das alte Profil nicht', () => {
    const alt = P.neuesProfil();
    P.klasseSetzen(alt, 3, d('2027-05-10'));
    expect(alt.klasse).toBeNull();
  });
});

describe('wechselFrage', () => {
  const k1 = () => P.klasseSetzen(P.neuesProfil(), 1, d('2027-05-10')); // Klasse 1 im Schuljahr 2026/27

  test('im selben Schuljahr keine Frage', () => {
    expect(P.wechselFrage(k1(), d('2027-07-31'))).toBeNull();
  });
  test('ab 1. August: von 1 nach 2', () => {
    expect(P.wechselFrage(k1(), d('2027-08-02'))).toEqual({ von: 1, nach: 2 });
  });
  test('zwei Schuljahre Pause: von 1 nach 3', () => {
    expect(P.wechselFrage(k1(), d('2028-08-10'))).toEqual({ von: 1, nach: 3 });
  });
  test('Klasse 4 wird „5 und älter“', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 4, d('2027-05-10'));
    expect(P.wechselFrage(p, d('2027-08-02'))).toEqual({ von: 4, nach: 5 });
  });
  test('Kappung bei 5', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 3, d('2027-05-10'));
    expect(P.wechselFrage(p, d('2031-08-02'))).toEqual({ von: 3, nach: 5 });
  });
  test('Klasse 5 wird nie gefragt', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 5, d('2027-05-10'));
    expect(P.wechselFrage(p, d('2029-08-02'))).toBeNull();
  });
  test('ohne Klasse keine Wechselfrage', () => {
    expect(P.wechselFrage(P.neuesProfil(), d('2027-08-02'))).toBeNull();
  });
  test('nach „Ja“ keine weitere Frage im selben Schuljahr', () => {
    const p = P.wechselAnnehmen(k1(), d('2027-08-02'));
    expect(p.klasse).toBe(2);
    expect(p.schuljahr).toBe(2027);
    expect(P.wechselFrage(p, d('2027-09-30'))).toBeNull();
    expect(P.wechselFrage(p, d('2028-08-01'))).toEqual({ von: 2, nach: 3 });
  });
  test('nach einem „Noch nicht“ erst ab Tag 28 wieder', () => {
    const p = P.wechselAblehnen(k1(), d('2027-08-02'));
    expect(p.klasse).toBe(1);
    expect(p.abgelehnt).toBe(1);
    expect(p.abgelehntAm).toBe('2027-08-02');
    expect(P.wechselFrage(p, d('2027-08-29'))).toBeNull();
    expect(P.wechselFrage(p, d('2027-08-30'))).toEqual({ von: 1, nach: 2 });
  });
  test('nach dem zweiten „Noch nicht“ keine Frage mehr in diesem Schuljahr, die Klasse gilt weiter', () => {
    let p = P.wechselAblehnen(k1(), d('2027-08-02'));
    p = P.wechselAblehnen(p, d('2027-09-01'));
    expect(p.klasse).toBe(1);
    expect(P.wechselFrage(p, d('2028-07-31'))).toBeNull();
    // Kind hat wiederholt: im nächsten Schuljahr nur eine Klasse weiter
    expect(P.wechselFrage(p, d('2028-08-01'))).toEqual({ von: 1, nach: 2 });
  });
  test('ein neues Schuljahr setzt den Ablehnungs-Zähler zurück', () => {
    let p = P.wechselAblehnen(k1(), d('2027-08-02'));
    // Kein zweiter Start in 2027/28, nächster Start im Schuljahr 2028/29
    expect(P.wechselFrage(p, d('2028-08-05'))).toEqual({ von: 1, nach: 3 });
    p = P.wechselAblehnen(p, d('2028-08-05'));
    expect(p.abgelehnt).toBe(1);
  });
  test('wechselAnnehmen ohne fällige Frage ändert nichts', () => {
    const p = k1();
    expect(P.wechselAnnehmen(p, d('2027-06-01'))).toEqual(p);
  });
});

describe('inhalteFuer', () => {
  const mit = (klasse, zusatz = []) => ({ ...P.klasseSetzen(P.neuesProfil(), klasse, d('2026-09-01')), zusatz });
  const H1 = d('2026-10-01');
  const H2 = d('2027-03-01');
  const alle = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];

  test('Paketliste', () => {
    expect(P.PAKETE).toEqual(alle);
  });

  describe('Plus und Minus', () => {
    test.each([
      [1, ['P1', 'P2', 'P3', 'P4'], ['P1', 'P2', 'P3', 'P4', 'P5']],
      [2, ['P5', 'P6', 'P7', 'P8'], ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']],
      [3, ['P8', 'P9', 'P10'], alle],
      [4, ['P9', 'P10'], alle],
      [5, ['P9', 'P10'], alle],
    ])('Klasse %i: voreingestellt %p, sichtbar %p', (k, vor, sicht) => {
      const i = P.inhalteFuer(mit(k), H1);
      expect(i.plus.voreingestellt).toEqual(vor);
      expect(i.plus.sichtbar).toEqual(sicht);
      expect(i.minus).toEqual(i.plus);
    });
    test('voreingestellt ist immer Teil von sichtbar', () => {
      [1, 2, 3, 4, 5].forEach((k) => {
        const i = P.inhalteFuer(mit(k), H1);
        i.plus.voreingestellt.forEach((p) => expect(i.plus.sichtbar).toContain(p));
      });
    });
  });

  describe('Einmaleins', () => {
    test('Klasse 1: nicht sichtbar', () => {
      expect(P.inhalteFuer(mit(1), H1).einmaleins.sichtbar).toBe(false);
    });
    test('Klasse 1 mit Schalter „einmaleins“: Kernreihen, nur Mal', () => {
      const e = P.inhalteFuer(mit(1, ['einmaleins']), H1).einmaleins;
      expect(e).toMatchObject({ sichtbar: true, reihen: [1, 2, 5, 10], rechenart: 'mult' });
    });
    test('Klasse 2, 1. Halbjahr: Kernreihen 1, 2, 5, 10, nur Mal', () => {
      expect(P.inhalteFuer(mit(2), H1).einmaleins).toMatchObject({ sichtbar: true, reihen: [1, 2, 5, 10], rechenart: 'mult', grosses1x1: false });
    });
    test('Klasse 2, 2. Halbjahr: Reihen 1 bis 10, nur Mal', () => {
      expect(P.inhalteFuer(mit(2), H2).einmaleins).toMatchObject({ reihen: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], rechenart: 'mult' });
    });
    test('Klasse 3: Reihen 1 bis 10, Mal und Geteilt, kein großes 1×1', () => {
      expect(P.inhalteFuer(mit(3), H1).einmaleins).toMatchObject({ reihen: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], rechenart: 'both', grosses1x1: false });
    });
    test.each([4, 5])('Klasse %i: großes 1×1 erlaubt', (k) => {
      expect(P.inhalteFuer(mit(k), H1).einmaleins).toMatchObject({ rechenart: 'both', grosses1x1: true });
    });
    test('Schalter „grosses1x1“ erlaubt es auch in Klasse 3', () => {
      expect(P.inhalteFuer(mit(3, ['grosses1x1']), H1).einmaleins.grosses1x1).toBe(true);
    });
  });

  describe('Knobeln', () => {
    test.each([
      [1, [1, 2], false, []],
      [2, [1, 2, 3, 4], false, []],
      [3, [1, 2, 3, 4, 5], false, [1, 2, 3]],
      [4, [1, 2, 3, 4, 5], false, [1, 2, 3, 4, 5]],
      [5, [1, 2, 3, 4, 5], true, [1, 2, 3, 4, 5]],
    ])('Klasse %i: Plus-Stufen %p, Mal %p, Käfige %p', (k, plus, mal, kaefige) => {
      expect(P.inhalteFuer(mit(k), H1).knobel).toEqual({ plusStufen: plus, mal, kaefige });
    });
    test('Schalter „malPyramiden“ und „kaefige“ in Klasse 1', () => {
      expect(P.inhalteFuer(mit(1, ['malPyramiden', 'kaefige']), H1).knobel).toEqual({ plusStufen: [1, 2], mal: true, kaefige: [1, 2, 3] });
    });
  });

  test('ohne Klasse: alles wie heute (wie 5 und älter)', () => {
    const i = P.inhalteFuer(P.neuesProfil(), H1);
    expect(i).toEqual({ ...P.inhalteFuer(mit(5), H1), klasse: null });
  });
  test('kaputtes Profil versteckt nichts', () => {
    expect(P.inhalteFuer(undefined, H1).einmaleins.sichtbar).toBe(true);
    expect(P.inhalteFuer({ klasse: 'x' }, H1).knobel.mal).toBe(true);
  });
  test('schalterFuer: nur die Schalter, die für die Klasse noch zu sind', () => {
    expect(P.schalterFuer(1)).toEqual(['einmaleins', 'kaefige', 'malPyramiden']);
    expect(P.schalterFuer(2)).toEqual(['kaefige', 'malPyramiden']);
    expect(P.schalterFuer(3)).toEqual(['malPyramiden', 'grosses1x1', 'unterstufe']);
    expect(P.schalterFuer(4)).toEqual(['malPyramiden', 'unterstufe']);
    expect(P.schalterFuer(5)).toEqual([]);
  });
});

// Marco, 08.12.2026: Eine Klassenwahl ab dem 1. Juli gilt schon für das kommende Schuljahr.
// Die Klassenfrage fragt dann nach der Klasse „nach den Ferien“.
describe('Klassenwahl im Juli zählt fürs neue Schuljahr', () => {
  test.each([
    ['2027-06-30', false],
    ['2027-07-01', true],
    ['2027-07-31', true],
    ['2027-08-01', false],
    ['2027-01-15', false],
  ])('%s: nachDenFerien = %s', (datum, erwartet) => {
    expect(P.nachDenFerien(d(datum))).toBe(erwartet);
  });

  test('Wahl am 20.07.2027 gehört zum Schuljahr 2027/28', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 1, d('2027-07-20'));
    expect({ klasse: p.klasse, schuljahr: p.schuljahr }).toEqual({ klasse: 1, schuljahr: 2027 });
  });

  test('nach einer Wahl im Juli kommt am 1. August keine Wechselfrage', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 1, d('2027-07-20'));
    expect(P.wechselFrage(p, d('2027-07-25'))).toBeNull();
    expect(P.wechselFrage(p, d('2027-08-03'))).toBeNull();
  });

  test('ein Jahr später kommt die Wechselfrage wie gewohnt', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 1, d('2027-07-20'));
    expect(P.wechselFrage(p, d('2028-08-02'))).toEqual({ von: 1, nach: 2 });
  });

  test('Wahl am 30.06. gilt weiter fürs laufende Schuljahr', () => {
    const p = P.klasseSetzen(P.neuesProfil(), 1, d('2027-06-30'));
    expect(p.schuljahr).toBe(2026);
    expect(P.wechselFrage(p, d('2027-08-02'))).toEqual({ von: 1, nach: 2 });
  });
});

// Klasse 5 und 6 (Spec „Klasse 5 und 6 … Design“, Abschnitt 4.5).
describe('inhalteFuer: Stufen der Zahlenjagd', () => {
  const H1 = d('2026-10-01');
  const mit = (klasse, zusatz = []) => ({ ...P.klasseSetzen(P.neuesProfil(), klasse, d('2026-09-01')), zusatz });
  test.each([[1, []], [2, []], [3, [1, 2, 3]], [4, [1, 2, 3]], [5, [1, 2, 3, 4]]])('Klasse %i', (k, stufen) => {
    expect(P.inhalteFuer(mit(k), H1).jagd).toEqual({ stufen });
  });
  test('ohne Klasse alle vier Stufen', () => {
    expect(P.inhalteFuer(P.neuesProfil(), H1).jagd).toEqual({ stufen: [1, 2, 3, 4] });
  });
});

describe('inhalteFuer: Bereiche für Klasse 5 und 6', () => {
  const mit = (klasse, zusatz = []) => ({ ...P.klasseSetzen(P.neuesProfil(), klasse, d('2026-09-01')), zusatz });
  const H1 = d('2026-10-01');
  const QUADRAT = { voreingestellt: ['Q1', 'Q2'], sichtbar: ['Q1', 'Q2', 'Q3', 'Q4'] };
  test.each([1, 2, 3, 4])('Klasse %i ohne Schalter: Quadratzahlen versteckt', (k) => {
    expect(P.inhalteFuer(mit(k), H1).quadrat).toEqual({ voreingestellt: [], sichtbar: [] });
  });
  test.each([3, 4])('Klasse %i mit Schalter „Klasse 5 und 6“: wie 5+', (k) => {
    expect(P.inhalteFuer(mit(k, ['unterstufe']), H1).quadrat).toEqual(QUADRAT);
  });
  test('Klasse 5+: Q1 und Q2 voreingestellt, alle sichtbar', () => {
    expect(P.inhalteFuer(mit(5), H1).quadrat).toEqual(QUADRAT);
  });
  test('Dezimalzahlen: D1 und D2 voreingestellt, D1 bis D5 sichtbar; Klasse 2 versteckt', () => {
    expect(P.inhalteFuer(mit(5), H1).komma).toEqual({ voreingestellt: ['D1', 'D2'], sichtbar: ['D1', 'D2', 'D3', 'D4', 'D5'] });
    expect(P.inhalteFuer(mit(2), H1).komma.sichtbar).toEqual([]);
  });
  test('Brüche: B1 und B2 voreingestellt, B1 bis B4 sichtbar; Klasse 2 versteckt', () => {
    expect(P.inhalteFuer(mit(5), H1).brueche).toEqual({ voreingestellt: ['B1', 'B2'], sichtbar: ['B1', 'B2', 'B3', 'B4'] });
    expect(P.inhalteFuer(mit(2), H1).brueche.sichtbar).toEqual([]);
  });
  test('Dezimalbrüche: U1 und U2 voreingestellt, U1 bis U4 sichtbar; Klasse 2 versteckt', () => {
    expect(P.inhalteFuer(mit(5), H1).dezimalbrueche).toEqual({ voreingestellt: ['U1', 'U2'], sichtbar: ['U1', 'U2', 'U3', 'U4'] });
    expect(P.inhalteFuer(mit(2), H1).dezimalbrueche.sichtbar).toEqual([]);
  });
  test('ohne Klasse: sichtbar', () => {
    expect(P.inhalteFuer(P.neuesProfil(), H1).quadrat).toEqual(QUADRAT);
    expect(P.inhalteFuer(null, H1).quadrat).toEqual(QUADRAT);
  });
  test('Schalter in Klasse 1 und 2 wirkt nicht (gibt es dort nicht)', () => {
    expect(P.inhalteFuer(mit(2, ['unterstufe']), H1).quadrat.sichtbar).toEqual([]);
  });
});
