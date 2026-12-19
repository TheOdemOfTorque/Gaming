// Sterne für echte Übungszeit (Marco, 18.12.2026): Je 30 Minuten aktives Üben gibt es einen Stern.
// uebungSek zählt die Übungssekunden (je Aufgabe höchstens 30 s). Ab 3 Sternen ruht der Zähler.
// XP und Stufe bleiben unberührt.
const { uebungZaehlen, sternVerdienen, sternFortschrittText, getLevelInfo,
        STERN_UEBUNG_SEK, STERN_VORRAT_MAX, UEBUNG_MAX_JE_AUFGABE_SEK } = require('../../1x1-trainer/logic.js');

const stand = (o) => Object.assign({ xp: 0, stars: 0, uebungSek: 0 }, o);

describe('Konstanten', () => {
  test('30 Minuten je Stern, Vorrat 3, je Aufgabe höchstens 30 s', () => {
    expect(STERN_UEBUNG_SEK).toBe(1800);
    expect(STERN_VORRAT_MAX).toBe(3);
    expect(UEBUNG_MAX_JE_AUFGABE_SEK).toBe(30);
  });
});

describe('uebungZaehlen', () => {
  test('zählt die Sekunden einer Aufgabe dazu', () => {
    expect(uebungZaehlen(stand({ uebungSek: 100 }), 4).uebungSek).toBe(104);
  });

  test('eine Aufgabe zählt höchstens 30 s', () => {
    expect(uebungZaehlen(stand({ uebungSek: 100 }), 95).uebungSek).toBe(130);
  });

  test('rundet auf ganze Sekunden', () => {
    expect(uebungZaehlen(stand(), 2.6).uebungSek).toBe(3);
    expect(uebungZaehlen(stand(), 2.4).uebungSek).toBe(2);
  });

  test('ungültige oder negative Zeit zählt nichts', () => {
    [-5, NaN, undefined, null, 'x', Infinity].forEach(v => {
      expect(uebungZaehlen(stand({ uebungSek: 50 }), v).uebungSek).toBe(50);
    });
  });

  test('alter Spielstand ohne uebungSek zählt ab 0', () => {
    expect(uebungZaehlen({ stars: 0 }, 5).uebungSek).toBe(5);
  });

  // Review W2: wüchse der Zähler in einer Runde über 1800, läge nach dem dritten Stern schon der
  // nächste bereit (2 Sterne + 3590 s → 3 Sterne + 1810 Rest). Er bleibt deshalb bei 1800 stehen,
  // der eine bereitliegende Stern kommt am Rundenende.
  test('mit 2 Sternen wächst er höchstens bis 1800 (der dritte Stern liegt dann bereit)', () => {
    expect(uebungZaehlen(stand({ stars: 2, uebungSek: 1795 }), 10).uebungSek).toBe(1800);
  });

  // Review Runde 2: ein Deckel bei 1800 ließ in langen Runden Zeit still verfallen (1790 + 2 × 20 s → 1800).
  // Der Deckel ist (3 − Sterne) × 1800: der Rest bleibt, aber Sterne plus Zähler ergeben nie mehr als 3.
  test('ohne Sterne bleibt der Rest über 1800 erhalten, gedeckelt bei (3 − Sterne) × 1800', () => {
    let s = stand({ stars: 0, uebungSek: 1790 });
    s = uebungZaehlen(s, 20); s = uebungZaehlen(s, 20);
    expect(s.uebungSek).toBe(1830);
    expect(sternVerdienen(s)).toMatchObject({ neu: true, state: { stars: 1, uebungSek: 30 } });
    expect(uebungZaehlen(stand({ stars: 0, uebungSek: 5395 }), 30).uebungSek).toBe(5400);
    expect(uebungZaehlen(stand({ stars: 1, uebungSek: 3590 }), 30).uebungSek).toBe(3600);
  });

  test('2 Sterne und eine sehr lange Runde: nach dem dritten Stern liegt kein weiterer bereit', () => {
    let s = stand({ stars: 2, uebungSek: 1790 });
    for (let i = 0; i < 60; i++) s = uebungZaehlen(s, 30);
    const { state } = sternVerdienen(s);
    expect(state).toMatchObject({ stars: 3, uebungSek: 0 });
  });

  test('ein kaputter negativer Zähler zählt ab 0', () => {
    expect(uebungZaehlen(stand({ uebungSek: -50 }), 5).uebungSek).toBe(5);
  });

  test('ab 3 Sternen ruht der Zähler', () => {
    expect(uebungZaehlen(stand({ stars: 3, uebungSek: 400 }), 10).uebungSek).toBe(400);
    expect(uebungZaehlen(stand({ stars: 5, uebungSek: 0 }), 10).uebungSek).toBe(0);
  });

  test('ändert die Eingabe nicht, XP bleiben', () => {
    const vorher = stand({ xp: 777, uebungSek: 10 });
    const nachher = uebungZaehlen(vorher, 5);
    expect(vorher.uebungSek).toBe(10);
    expect(nachher.xp).toBe(777);
  });
});

describe('sternVerdienen', () => {
  test('ab 1800 Übungssekunden ein Stern, der Zähler zieht 1800 ab', () => {
    const { state, neu } = sternVerdienen(stand({ uebungSek: 1850 }));
    expect(neu).toBe(true);
    expect(state).toMatchObject({ stars: 1, uebungSek: 50 });
  });

  test('genau 1800 reicht', () => {
    expect(sternVerdienen(stand({ uebungSek: 1800 }))).toMatchObject({ neu: true, state: { stars: 1, uebungSek: 0 } });
  });

  test('knapp zu wenig: kein Stern, nichts ändert sich', () => {
    const { state, neu } = sternVerdienen(stand({ uebungSek: 1799 }));
    expect(neu).toBe(false);
    expect(state).toMatchObject({ stars: 0, uebungSek: 1799 });
  });

  test('höchstens ein Stern je Aufruf, der Rest bleibt im Zähler', () => {
    const { state } = sternVerdienen(stand({ uebungSek: 4000 }));
    expect(state).toMatchObject({ stars: 1, uebungSek: 2200 });
  });

  test('mit 3 Sternen kein vierter, der Zähler bleibt', () => {
    const { state, neu } = sternVerdienen(stand({ stars: 3, uebungSek: 1900 }));
    expect(neu).toBe(false);
    expect(state).toMatchObject({ stars: 3, uebungSek: 1900 });
  });

  test('der dritte Stern geht noch', () => {
    expect(sternVerdienen(stand({ stars: 2, uebungSek: 1800 })).state.stars).toBe(3);
  });

  test('XP und Stufe bleiben unberührt, Eingabe bleibt unverändert', () => {
    const vorher = stand({ xp: 2500, uebungSek: 2000 });
    const { state } = sternVerdienen(vorher);
    expect(state.xp).toBe(2500);
    expect(getLevelInfo(state.xp).level).toBe(getLevelInfo(2500).level);
    expect(vorher).toEqual(stand({ xp: 2500, uebungSek: 2000 }));
  });
});

describe('sternFortschrittText', () => {
  test('zeigt die fehlenden Minuten, aufgerundet', () => {
    expect(sternFortschrittText(stand({ uebungSek: 0 }))).toBe('Noch 30 min üben bis zum nächsten Stern.');
    expect(sternFortschrittText(stand({ uebungSek: 1 }))).toBe('Noch 30 min üben bis zum nächsten Stern.');
    expect(sternFortschrittText(stand({ uebungSek: 61 }))).toBe('Noch 29 min üben bis zum nächsten Stern.');
    expect(sternFortschrittText(stand({ uebungSek: 1799 }))).toBe('Noch 1 min üben bis zum nächsten Stern.');
  });

  test('Zähler schon voll (Stern kommt am Rundenende): noch eine Runde', () => {
    expect(sternFortschrittText(stand({ uebungSek: 1800 }))).toBe('Nach deiner nächsten Runde gibt es einen Stern.');
  });

  test('voller Vorrat: erst spielen, dann weiter sammeln', () => {
    expect(sternFortschrittText(stand({ stars: 3, uebungSek: 500 })))
      .toBe('Du hast 3 Sterne. Setz erst einen Stern beim Spielen ein, dann sammelst du weiter.');
    expect(sternFortschrittText(stand({ stars: 4 })))
      .toBe('Du hast 4 Sterne. Setz erst einen Stern beim Spielen ein, dann sammelst du weiter.');
  });

  test('alter Spielstand ohne Felder', () => {
    expect(sternFortschrittText({})).toBe('Noch 30 min üben bis zum nächsten Stern.');
  });
});
