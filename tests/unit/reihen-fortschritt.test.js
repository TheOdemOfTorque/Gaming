// „Gemeistert“ einheitlich (Marcos Entscheidung, Option 1, 01.12.2026): Eine Reihe ist gemeistert,
// wenn jede ihrer Aufgaben 6-mal in Folge richtig beantwortet wurde. Fortschritt: „N von M Aufgaben sicher“.
const { reiheFortschritt, gemeisterteReihen, defaultSettings } = require('../../1x1-trainer/logic.js');

const KLEIN = defaultSettings();
function qs(eintraege) {
  const s = {};
  for (const [r, f, cc, c = cc, w = 0] of eintraege) {
    s[r] = s[r] || {};
    s[r][f] = { correct: c, wrong: w, consecutiveCorrect: cc };
  }
  return s;
}
const alle = (r, cc) => Array.from({ length: 10 }, (_, i) => [r, i + 1, cc]);

describe('reiheFortschritt', () => {
  test('nie geübt', () => {
    expect(reiheFortschritt({}, KLEIN, 3)).toEqual({ sicher: 0, gesamt: 10, gemeistert: false, geuebt: false });
  });
  test('jede Aufgabe 6× in Folge richtig → gemeistert', () => {
    expect(reiheFortschritt(qs(alle(3, 6)), KLEIN, 3)).toEqual({ sicher: 10, gesamt: 10, gemeistert: true, geuebt: true });
  });
  test('7 von 10 Aufgaben sicher, Rest geübt', () => {
    const e = [...alle(4, 2)].map(([r, f]) => [r, f, f <= 7 ? 6 : 2]);
    expect(reiheFortschritt(qs(e), KLEIN, 4)).toEqual({ sicher: 7, gesamt: 10, gemeistert: false, geuebt: true });
  });
  test('5× in Folge reicht nicht', () => {
    expect(reiheFortschritt(qs(alle(5, 5)), KLEIN, 5).sicher).toBe(0);
  });
  test('nur falsch beantwortet zählt als geübt, nicht als sicher', () => {
    expect(reiheFortschritt(qs([[6, 3, 0, 0, 2]]), KLEIN, 6)).toEqual({ sicher: 0, gesamt: 10, gemeistert: false, geuebt: true });
  });
  test('großes 1×1: Faktoren bis zur eingestellten Grenze', () => {
    const gross = { ...defaultSettings(), grosses1x1: true };
    const e = Array.from({ length: 20 }, (_, i) => [12, i + 1, 6]);
    expect(reiheFortschritt(qs(e), gross, 12)).toMatchObject({ sicher: 20, gesamt: 20, gemeistert: true });
  });
});

describe('gemeisterteReihen', () => {
  test('zählt nur Reihen bis zur Höchstreihe', () => {
    const gross = { ...defaultSettings(), grosses1x1: true };
    const s = qs([...alle(3, 6), ...alle(7, 6)]);
    expect(gemeisterteReihen(s, KLEIN)).toBe(2);
    expect(gemeisterteReihen({}, KLEIN)).toBe(0);
    expect(gemeisterteReihen(s, gross)).toBe(0); // im großen 1×1 fehlen die Faktoren 11–20
  });
});
