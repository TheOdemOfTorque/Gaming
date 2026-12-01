// Reihen-Auswahl in Blitz und Training (01.12.2026): nie leer, leer heißt „Alle Reihen“.
const { reiheUmschalten, alleReihenWaehlen, reihenAuswahlNormalisieren } = require('../../1x1-trainer/logic.js');

const ALLE = { rechenart: 'div', reihen: [], alleReihen: true };

describe('reiheUmschalten', () => {
  test('bei „Alle Reihen“: nur die angetippte Reihe, „Alle“ aus', () => {
    expect(reiheUmschalten(ALLE, 3)).toEqual({ rechenart: 'div', reihen: [3], alleReihen: false });
  });
  test('weitere Reihe dazu', () => {
    expect(reiheUmschalten({ ...ALLE, alleReihen: false, reihen: [3] }, 5).reihen).toEqual([3, 5]);
  });
  test('gewählte Reihe abwählen', () => {
    expect(reiheUmschalten({ ...ALLE, alleReihen: false, reihen: [3, 5] }, 3).reihen).toEqual([5]);
  });
  test('letzte Reihe abwählen → „Alle Reihen“', () => {
    expect(reiheUmschalten({ ...ALLE, alleReihen: false, reihen: [3] }, 3)).toEqual({ rechenart: 'div', reihen: [], alleReihen: true });
  });
  test('Höchstzahl: die fünfte verdrängt die älteste', () => {
    expect(reiheUmschalten({ ...ALLE, alleReihen: false, reihen: [1, 2, 3, 4] }, 5, 4).reihen).toEqual([2, 3, 4, 5]);
  });
  test('ohne Höchstzahl beliebig viele', () => {
    expect(reiheUmschalten({ ...ALLE, alleReihen: false, reihen: [1, 2, 3, 4] }, 5).reihen).toEqual([1, 2, 3, 4, 5]);
  });
  test('verändert das übergebene Objekt nicht', () => {
    const cfg = { ...ALLE, alleReihen: false, reihen: [3] };
    reiheUmschalten(cfg, 4);
    expect(cfg.reihen).toEqual([3]);
  });
});

describe('alleReihenWaehlen', () => {
  test('wählt alle, auch wenn schon alle gewählt sind (kein Leerzustand)', () => {
    expect(alleReihenWaehlen({ ...ALLE, alleReihen: false, reihen: [2, 7] })).toEqual(ALLE);
    expect(alleReihenWaehlen(ALLE)).toEqual(ALLE);
  });
});

describe('reihenAuswahlNormalisieren', () => {
  test('gar nichts gewählt (alter Spielstand) → „Alle Reihen“', () => {
    expect(reihenAuswahlNormalisieren({ rechenart: 'mult', reihen: [], alleReihen: false }))
      .toEqual({ rechenart: 'mult', reihen: [], alleReihen: true });
  });
  test('fehlende Reihenliste → „Alle Reihen“', () => {
    expect(reihenAuswahlNormalisieren({ rechenart: 'mult' })).toEqual({ rechenart: 'mult', reihen: [], alleReihen: true });
  });
  test('„Alle“ mit Resten in der Liste → Liste leer', () => {
    expect(reihenAuswahlNormalisieren({ rechenart: 'mult', reihen: [4], alleReihen: true }).reihen).toEqual([]);
  });
  test('gültige Einzelauswahl bleibt', () => {
    const cfg = { rechenart: 'mult', reihen: [4, 6], alleReihen: false };
    expect(reihenAuswahlNormalisieren(cfg)).toEqual(cfg);
  });
});
