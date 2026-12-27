// Spec „Duelle rund machen Design“, Abschnitt 5: Texte und Regeln der App (Testfälle HL1 bis HL3).
const { duellErgebnisZeilen, duellEinblendung, duellAuswahlHinweis, duellStandAbstand } =
  require('../../1x1-trainer/logic.js');

const JETZT = 1798329600, TAG = 86400;
const ergebnis = (mehr = {}) => ({ id: 'd1', challenged_nickname: 'Mia', status: 'completed', result: 'won',
  myCorrect: 12, theirCorrect: 9, myScore: 180, theirScore: 130, responded_at: JETZT - TAG, neu: true, ...mehr });

describe('HL1: Texte zum Ausgang', () => {
  test.each([
    ['won', '🏆 Gewonnen gegen Mia!'],
    ['tied', '🤝 Unentschieden mit Mia!'],
    ['lost', '💪 Mia war diesmal besser.'],
  ])('%s', (result, titel) => {
    expect(duellErgebnisZeilen(ergebnis({ result }), JETZT))
      .toEqual({ titel, zeile: 'Du 12 richtig · Mia 9 richtig · gestern' });
  });

  test('abgelehnt: zweite Zeile nur das Alter', () => {
    const e = { id: 'd1', challenged_nickname: 'Mia', status: 'declined', myCorrect: 12, myScore: 180, responded_at: JETZT - 7200 };
    expect(duellErgebnisZeilen(e, JETZT)).toEqual({ titel: 'Mia möchte gerade nicht spielen.', zeile: 'vor 2 Stunden' });
  });

  test('gleich viele richtige, verschiedene Punkte: Punkte stehen dabei', () => {
    expect(duellErgebnisZeilen(ergebnis({ theirCorrect: 12, theirScore: 170 }), JETZT).zeile)
      .toBe('Du 12 richtig, 180 Punkte · Mia 12 richtig, 170 Punkte · gestern');
  });

  test('gleich viele richtige und gleiche Punkte: ohne Punkte', () => {
    expect(duellErgebnisZeilen(ergebnis({ result: 'tied', theirCorrect: 12, theirScore: 180 }), JETZT).zeile)
      .toBe('Du 12 richtig · Mia 12 richtig · gestern');
  });

  test('Einblendung: Ausgang und beide Zahlen', () => {
    const e = { result: 'won', theirNickname: 'Tom', myCorrect: 12, theirCorrect: 9, myScore: 180, theirScore: 130 };
    expect(duellEinblendung(e)).toBe('🏆 Gewonnen gegen Tom! Du 12 richtig, Tom 9 richtig.');
    expect(duellEinblendung({ ...e, result: 'lost', theirCorrect: 12, theirScore: 190 }))
      .toBe('💪 Tom war diesmal besser. Du 12 richtig, 180 Punkte · Tom 12 richtig, 190 Punkte.');
  });
});

describe('HL2: Hinweis in der Auswahlliste', () => {
  const ein = (n = 'Mia') => ({ id: 'e', challenger_nickname: n });
  const aus = (alter = 0, n = 'Mia') => ({ id: 'a', challenged_nickname: n, created_at: JETZT - alter });
  const hinweis = (eingehend, ausgehend) => duellAuswahlHinweis('Mia', eingehend, ausgehend, JETZT);
  const WARTET = { text: '📬 wartet auf dich', gesperrt: false };
  const NOCH_NICHT = { text: '📤 hat noch nicht gespielt', gesperrt: false };
  const VOLL = { text: '📤 Warte, bis Mia gespielt hat', gesperrt: true };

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
