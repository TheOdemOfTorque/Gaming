// TDD: Tests-first für Auto-Spend-Logik (#18 Folge-Härtung).
// Logik existiert aktuell DOM-gekoppelt in updateHomeUI. Diese Tests treiben
// die Extraktion in eine pure Funktion computeStreakProtection.
//
// Erwartetes API:
//   computeStreakProtection(state, todayStr) → {
//     state: {…},        // (immutable) neuer State nach Auto-Spend
//     saved: bool,       // true wenn Diamant eingelöst wurde
//     broken: bool,      // true wenn Streak gebrochen ist
//   }
// Pure: kein DOM, kein Toast, mutiert input-state NICHT.

const { computeStreakProtection } = require('../../1x1-trainer/logic.js');

// Fester Bezugstag statt echter Uhr: Donnerstag, 17.12.2026, 12:00 Uhr Ortszeit (Europe/Berlin,
// gesetzt in tests/unit/helfer/zeitzone.js). Die feste Uhr gilt auch für den Zeitstempel der Rettung.
const JETZT = new Date(2026, 11, 17, 12, 0);
beforeEach(() => jest.useFakeTimers({ now: JETZT }));
afterEach(() => jest.useRealTimers());

// Helper: Tagesabstand-strings relativ zum festen Bezugstag
function daysAgo(n) {
  const d = new Date(JETZT);
  d.setDate(d.getDate() - n);
  return d.toDateString();
}
const TODAY = JETZT.toDateString();
test('fester Bezugstag: TODAY und daysAgo sind die erwarteten Kalendertage', () => {
  expect(TODAY).toBe('Thu Dec 17 2026');
  expect(daysAgo(1)).toBe('Wed Dec 16 2026');
  expect(daysAgo(4)).toBe('Sun Dec 13 2026');
});

function makeState(over = {}) {
  return {
    streak: 5,
    diamonds: 0,
    lastPlayDate: TODAY,
    streakFreezeUsedDate: null,
    streakFreezeTotal: 0,
    ...over,
  };
}

describe('computeStreakProtection — keine Schutz-Aktion nötig', () => {
  test('lastPlayDate === heute → unchanged, weder saved noch broken', () => {
    const s = makeState({ lastPlayDate: TODAY });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(false);
    expect(r.broken).toBe(false);
    expect(r.state.streak).toBe(5);
    expect(r.state.diamonds).toBe(0);
  });

  test('lastPlayDate === gestern → unchanged (Streak noch heil)', () => {
    const s = makeState({ lastPlayDate: daysAgo(1) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(false);
    expect(r.broken).toBe(false);
    expect(r.state.streak).toBe(5);
  });

  test('streak === 0 → keine Aktion auch wenn Lücke', () => {
    const s = makeState({ streak: 0, lastPlayDate: daysAgo(5) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(false);
    expect(r.broken).toBe(false);
    expect(r.state.streak).toBe(0);
  });

  test('lastPlayDate fehlt (null) → keine Aktion', () => {
    const s = makeState({ lastPlayDate: null });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(false);
    expect(r.broken).toBe(false);
  });
});

describe('computeStreakProtection — Lücke mit 0 Diamanten = Streak bricht', () => {
  test('2-Tage-Lücke + 0 Diamanten → streak=0, broken=true, kein Toast', () => {
    const s = makeState({ streak: 5, diamonds: 0, lastPlayDate: daysAgo(2) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.broken).toBe(true);
    expect(r.saved).toBe(false);
    expect(r.state.streak).toBe(0);
    expect(r.state.diamonds).toBe(0);  // nichts ausgegeben
  });

  test('5-Tage-Lücke + 0 Diamanten → streak=0', () => {
    const s = makeState({ streak: 10, diamonds: 0, lastPlayDate: daysAgo(5) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.broken).toBe(true);
    expect(r.state.streak).toBe(0);
  });
});

describe('computeStreakProtection — Lücke mit Diamanten = Auto-Spend', () => {
  test('2-Tage-Lücke + 1 Diamant → saved=true, diamonds=0, streak bleibt', () => {
    const s = makeState({ streak: 5, diamonds: 1, lastPlayDate: daysAgo(2) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(true);
    expect(r.broken).toBe(false);
    expect(r.state.streak).toBe(5);
    expect(r.state.diamonds).toBe(0);
  });

  test('Auto-Spend setzt streakFreezeUsedDate + inkrementiert streakFreezeTotal', () => {
    const s = makeState({ streak: 7, diamonds: 2, lastPlayDate: daysAgo(2),
                          streakFreezeUsedDate: null, streakFreezeTotal: 4 });
    const r = computeStreakProtection(s, TODAY);
    expect(r.state.streakFreezeUsedDate).toBe('2026-12-17T11:00:00.000Z'); // feste Uhr, 12:00 Ortszeit
    expect(r.state.streakFreezeTotal).toBe(5);
  });

  test('Rettung setzt lastPlayDate auf gestern: der verpasste Tag ist überbrückt, heute zählt erst mit einer Runde', () => {
    const s = makeState({ streak: 3, diamonds: 1, lastPlayDate: daysAgo(2) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.state.lastPlayDate).toBe(daysAgo(1));
  });

  // Ein Diamant je verpasstem Tag (Marco, 16.12.2026). Vorher rettete ein Diamant jede Lücke.
  test('3 verpasste Tage + 1 Diamant → Serie bricht, der Diamant bleibt', () => {
    const s = makeState({ streak: 5, diamonds: 1, lastPlayDate: daysAgo(4) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(false);
    expect(r.broken).toBe(true);
    expect(r.state.streak).toBe(0);
    expect(r.state.diamonds).toBe(1);
  });

  test('3 verpasste Tage + 3 Diamanten → alle drei eingesetzt, Serie bleibt', () => {
    const s = makeState({ streak: 5, diamonds: 3, lastPlayDate: daysAgo(4), streakFreezeTotal: 1 });
    const r = computeStreakProtection(s, TODAY);
    expect(r.saved).toBe(true);
    expect(r.eingesetzt).toBe(3);
    expect(r.state.diamonds).toBe(0);
    expect(r.state.streak).toBe(5);
    expect(r.state.streakFreezeTotal).toBe(4);
  });

  test('2 verpasste Tage + 3 Diamanten → genau 2 eingesetzt', () => {
    const s = makeState({ streak: 5, diamonds: 3, lastPlayDate: daysAgo(3) });
    const r = computeStreakProtection(s, TODAY);
    expect(r.eingesetzt).toBe(2);
    expect(r.state.diamonds).toBe(1);
  });

  test('App nur geöffnet zählt nicht als Spieltag: zwei Tage später braucht es wieder Diamanten', () => {
    // Montag gespielt, Mittwoch nur geöffnet (Dienstag gerettet), Freitag wieder geöffnet:
    // Mittwoch und Donnerstag fehlen, mit nur noch einem Diamanten bricht die Serie.
    const mittwoch = daysAgo(2);
    const erst = computeStreakProtection(makeState({ streak: 5, diamonds: 2, lastPlayDate: daysAgo(4) }), mittwoch);
    expect(erst.saved).toBe(true);
    expect(erst.state.diamonds).toBe(1);
    const dann = computeStreakProtection(erst.state, TODAY);
    expect(dann.broken).toBe(true);
    expect(dann.state.diamonds).toBe(1);
  });
});

describe('computeStreakProtection — Reinheit', () => {
  test('mutiert input-state NICHT', () => {
    const s = makeState({ streak: 5, diamonds: 1, lastPlayDate: daysAgo(2) });
    const snapshot = JSON.parse(JSON.stringify(s));
    computeStreakProtection(s, TODAY);
    expect(s).toEqual(snapshot);
  });
});

describe('computeStreakProtection — Zeitumstellung', () => {
  test('gestern wird als Kalendertag bestimmt, auch am 25-Stunden-Tag der Winterzeit', () => {
    const today = new Date(2026, 9, 25).toDateString();      // So 25.10.2026, Umstellung um 3 Uhr
    const yesterday = new Date(2026, 9, 24).toDateString();
    const s = makeState({ lastPlayDate: yesterday });
    const r = computeStreakProtection(s, today);
    expect(r.broken).toBe(false);
    expect(r.state.streak).toBe(5);
  });
});
