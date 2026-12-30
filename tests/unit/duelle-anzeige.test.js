// Spec „Duelle rund machen Design“, Abschnitt 5: Texte und Regeln der App (Testfälle HL1 bis HL3).
const { duellAusgangText, duellAuswahlHinweis, duellStandAbstand } =
  require('../../1x1-trainer/logic.js');

const JETZT = 1798329600, TAG = 86400;

test.each([
  ['won', '🏆 Gewonnen gegen Mia!'],
  ['tied', '🤝 Unentschieden mit Mia!'],
  ['lost', '💪 Mia war diesmal besser.'],
])('HL1: Ausgang %s', (result, text) => expect(duellAusgangText(result, 'Mia')).toBe(text));

describe('HL2: Hinweis in der Auswahlliste', () => {
  const ein = (n = 'Mia') => ({ id: 'e', challenger_nickname: n });
  const aus = (alter = 0, n = 'Mia') => ({ id: 'a', challenged_nickname: n, created_at: JETZT - alter });
  const hinweis = (eingehend, ausgehend) => duellAuswahlHinweis('Mia', eingehend, ausgehend, JETZT);
  const WARTET = { text: 'fordert dich heraus', gesperrt: false };
  const NOCH_NICHT = { text: 'hat noch nicht gespielt', gesperrt: false };
  const VOLL = { text: 'Warte, bis Mia gespielt hat', gesperrt: true };

  test('nichts offen, auch wenn andere Kinder etwas offen haben', () => {
    expect(hinweis([], [])).toBeNull();
    expect(hinweis([ein('Ben')], [aus(0, 'Ben'), aus(0, 'Ben'), aus(0, 'Ben')])).toBeNull();
  });
  test('eingehend, ausgehend, beides', () => {
    expect(hinweis([ein()], [])).toEqual(WARTET);
    expect(hinweis([], [aus()])).toEqual(NOCH_NICHT);
    expect(hinweis([ein()], [aus(), aus()])).toEqual(WARTET);
  });
  test('drei ausgehende sperren und gehen dem eingehenden vor', () => {
    expect(hinweis([], [aus(), aus(), aus()])).toEqual(VOLL);
    expect(hinweis([ein()], [aus(), aus(), aus()])).toEqual(VOLL);
  });
  test('genau 7 Tage alt zählt nicht mit, eine Sekunde jünger zählt', () => {
    expect(hinweis([], [aus(), aus(), aus(7 * TAG)])).toEqual(NOCH_NICHT);
    expect(hinweis([], [aus(), aus(), aus(7 * TAG - 1)])).toEqual(VOLL);
  });
});

test('HL3: Abstand nach 0 bis 6 Fehlern in Minuten, nach Erfolg wieder 1', () => {
  expect([0, 1, 2, 3, 4, 5, 6, 0].map(f => duellStandAbstand(f) / 60000)).toEqual([1, 2, 4, 8, 10, 10, 10, 1]);
});
