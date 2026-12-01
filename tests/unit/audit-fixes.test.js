// Befunde der UI-Prüfung vom 01.12.2026 (Marcos Freigabe: Punkte 1 bis 5, Trophäe „Alle Reihen“).
const { alleAufgabenTrainiert, perfekterMarathon, buildChallengePayload,
        defaultSettings } = require('../../1x1-trainer/logic.js');

function stats(reihen, faktoren, wert = { correct: 1, wrong: 0, consecutiveCorrect: 1 }) {
  const qs = {};
  for (const r of reihen) { qs[r] = {}; for (const f of faktoren) qs[r][f] = { ...wert }; }
  return qs;
}
const bis = (n) => Array.from({ length: n }, (_, i) => i + 1);

describe('alleAufgabenTrainiert (Trophäe „Alle Reihen trainiert“)', () => {
  const klein = defaultSettings();
  test('jede Aufgabe aller Reihen 1–10 einmal geübt → ja', () => {
    expect(alleAufgabenTrainiert(stats(bis(10), bis(10)), klein)).toBe(true);
  });
  test('eine einzige Aufgabe fehlt → nein', () => {
    const qs = stats(bis(10), bis(10));
    delete qs[7][8];
    expect(alleAufgabenTrainiert(qs, klein)).toBe(false);
  });
  test('Aufgabe nur falsch beantwortet zählt als geübt', () => {
    const qs = stats(bis(10), bis(10));
    qs[3][4] = { correct: 0, wrong: 2, consecutiveCorrect: 0 };
    expect(alleAufgabenTrainiert(qs, klein)).toBe(true);
  });
  test('Eintrag ohne Antworten (0/0) zählt nicht', () => {
    const qs = stats(bis(10), bis(10));
    qs[3][4] = { correct: 0, wrong: 0, consecutiveCorrect: 0 };
    expect(alleAufgabenTrainiert(qs, klein)).toBe(false);
  });
  test('großes 1×1: Reihen und Faktoren bis 20 nötig', () => {
    const gross = { ...defaultSettings(), grosses1x1: true };
    expect(alleAufgabenTrainiert(stats(bis(10), bis(10)), gross)).toBe(false);
    expect(alleAufgabenTrainiert(stats(bis(20), bis(20)), gross)).toBe(true);
  });
  test('leere Statistik → nein', () => {
    expect(alleAufgabenTrainiert({}, klein)).toBe(false);
  });
});

describe('perfekterMarathon (Trophäe „Perfekter Marathon“: die ersten 10 Aufgaben ohne Fehler)', () => {
  test.each([
    [{ mode: 'turnier', ersterFehlerNach: 10 }, true],
    [{ mode: 'turnier', ersterFehlerNach: 25 }, true],
    [{ mode: 'turnier', ersterFehlerNach: 9 }, false],
    [{ mode: 'turnier', ersterFehlerNach: 0 }, false],
    [{ mode: 'turnier', ersterFehlerNach: null, correct: 12, wrong: 0 }, true],
    [{ mode: 'turnier', ersterFehlerNach: null, correct: 4, wrong: 0 }, false],
    [{ mode: 'blitz', ersterFehlerNach: 30 }, false],
    [{ mode: 'training', ersterFehlerNach: null, correct: 20, wrong: 0 }, false],
  ])('%p → %p', (game, erwartet) => {
    expect(perfekterMarathon(game)).toBe(erwartet);
  });
});

describe('buildChallengePayload: tatsächlich gespielte Rechenart', () => {
  const basis = () => ({
    mp: { lastSeed: 1, lastSeedDate: '2026-12-01' },
    blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
    settings: { ...defaultSettings() },
  });
  test('Einstellung „Beides“: Rechenart aus dem Blitz-Dialog', () => {
    const s = basis(); s.settings.rechenart = 'both'; s.blitzConfig.rechenart = 'gemischt';
    expect(buildChallengePayload(s, 10, 2, 'Ben').reihenConfig.rechenart).toBe('gemischt');
  });
  test('Einstellung nur ÷: gesendet wird ÷, nicht die Auswahl im Blitz-Dialog', () => {
    const s = basis(); s.settings.rechenart = 'div'; s.blitzConfig.rechenart = 'mult';
    expect(buildChallengePayload(s, 10, 2, 'Ben').reihenConfig.rechenart).toBe('div');
  });
  test('ohne Einstellungen (alter Stand): Blitz-Dialog', () => {
    const s = basis(); delete s.settings; s.blitzConfig.rechenart = 'div';
    expect(buildChallengePayload(s, 10, 2, 'Ben').reihenConfig.rechenart).toBe('div');
  });
});
