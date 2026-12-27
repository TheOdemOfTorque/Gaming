// Meldung einer Blitz-Runde an POST /api/blitz-runden (Marco, 14.12.2026): jede Runde, jeder Bereich.
const { buildBlitzRundePayload, zufallsSeed, blitzUmfang, namensAnzeige, htmlSicher } = require('../../1x1-trainer/logic.js');

describe('buildBlitzRundePayload', () => {
  test('Bereich, Datum, Aufgaben und Punkte', () => {
    expect(buildBlitzRundePayload({ bereich: 'plus', score: 120, correct: 12 }, '2026-12-14', false))
      .toEqual({ bereich: 'plus', datum: '2026-12-14', score: 120, correctCount: 12, offlinePlayed: false });
  });
  test('ohne Bereich: Einmaleins', () => {
    expect(buildBlitzRundePayload({ score: 5, correct: 1 }, '2026-12-14', true).bereich).toBe('einmaleins');
  });
  test('Einmaleins: umfang der Runde wird mitgeschickt', () => {
    expect(buildBlitzRundePayload({ score: 50, correct: 5, umfang: 'gross' }, '2026-12-14', false).umfang).toBe('gross');
  });
  test('andere Bereiche schicken keinen umfang', () => {
    expect(buildBlitzRundePayload({ bereich: 'plus', score: 50, correct: 5, umfang: 'klein' }, '2026-12-14', false))
      .not.toHaveProperty('umfang');
  });
  test('offline wird mitgeschickt', () => {
    expect(buildBlitzRundePayload({ bereich: 'minus', score: 0, correct: 0 }, '2026-12-14', true).offlinePlayed).toBe(true);
  });
});

describe('zufallsSeed', () => {
  test('ganze Zahl von 1 bis 2147483646, aus der Zufallsquelle', () => {
    expect(zufallsSeed(() => 0)).toBe(1);
    expect(zufallsSeed(() => 0.5)).toBe(1073741824);
    expect(zufallsSeed(() => 0.9999999999)).toBe(2147483646);
  });
  test('verschiedene Zufallswerte ergeben verschiedene Seeds', () => {
    expect(zufallsSeed(() => 0.25)).toBe(536870912);
    expect(zufallsSeed(() => 0.75)).toBe(1610612735);
  });
  test('ohne Argument: Math.random als Zufallsquelle', () => {
    const spion = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      expect(zufallsSeed()).toBe(1073741824);
      expect(spion).toHaveBeenCalledTimes(1);
    } finally {
      spion.mockRestore();
    }
  });
});

// Rangliste nur mit dem ganzen 1×1 (Marco, 15.12.2026).
describe('blitzUmfang', () => {
  const klein = { grosses1x1: false }, gross = { grosses1x1: true };
  test('alle Reihen, kleines 1×1: klein', () => {
    expect(blitzUmfang({ alleReihen: true, reihen: [] }, klein)).toBe('klein');
  });
  test('alle Reihen, großes 1×1 eingeschaltet: gross', () => {
    expect(blitzUmfang({ alleReihen: true, reihen: [] }, gross)).toBe('gross');
  });
  test('leere Auswahl gilt wie alle Reihen', () => {
    expect(blitzUmfang({ alleReihen: false, reihen: [] }, klein)).toBe('klein');
  });
  test('einzelne Reihen gewählt: zählt nicht', () => {
    expect(blitzUmfang({ alleReihen: false, reihen: [1, 10] }, klein)).toBe(null);
    expect(blitzUmfang({ alleReihen: false, reihen: [2, 5, 10] }, gross)).toBe(null);
  });
  test('ohne Auswahl oder Einstellungen: zählt nicht', () => {
    expect(blitzUmfang(null, klein)).toBe(null);
  });
});

// Namen anderer Kinder werden gekürzt und als Text eingesetzt (15.12.2026).
describe('namensAnzeige', () => {
  test('kurze Namen bleiben', () => { expect(namensAnzeige('Henry')).toBe('Henry'); });
  test('HTML-Zeichen werden unschädlich gemacht', () => {
    expect(namensAnzeige('<b onclick=a()>')).toBe('&lt;b onclick=a()&gt;');
    expect(namensAnzeige(`a"b'c&d\`e`)).toBe('a&quot;b&#39;c&amp;d&#96;e');
  });
  test('über 20 Zeichen: gekürzt mit …', () => {
    expect(namensAnzeige('A'.repeat(30))).toBe('A'.repeat(19) + '…');
  });
  test('Emoji zählen als ein Zeichen und werden nicht zerschnitten', () => {
    expect(namensAnzeige('🦄'.repeat(25))).toBe('🦄'.repeat(19) + '…');
  });
  test('kein Text: leer', () => { expect(namensAnzeige(null)).toBe(''); });
});

describe('htmlSicher', () => {
  test('macht HTML-Zeichen unschädlich und kürzt nicht', () => {
    expect(htmlSicher('<' + 'A'.repeat(30))).toBe('&lt;' + 'A'.repeat(30));
  });
  test('Zahlen und leere Werte', () => {
    expect(htmlSicher(12)).toBe('12');
    expect(htmlSicher(undefined)).toBe('');
  });
});
