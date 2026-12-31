const { migrateState, ohnePruefwert, STATE_MIGRATIONS, STATE_VERSION } = require('../../1x1-trainer/logic.js');
const { defaultJnr } = require('../../jumpnrun/core/rewards.js');

describe('migrateState', () => {
  test('leerer State {} bekommt komplettes v11-Schema', () => {
    const result = migrateState({});
    expect(result._version).toBe(STATE_VERSION);
    expect(result.settings).toBeDefined();
    expect(result.settings.grosses1x1).toBe(false);
    expect(result.settings.inputMode).toBe('both');
    expect(result.settings.rechenart).toBe('both'); // v7: globale Rechenart
    expect(result.blitzConfig.rechenart).toBe('mult');
    expect(result.trainingConfig.rechenart).toBe('mult');
    // v8: trainingConfig kriegt reihen[] + alleReihen
    expect(result.trainingConfig.reihen).toEqual([]);
    expect(result.trainingConfig.alleReihen).toBe(false);
    expect(result.highScores.blitzDiv).toBe(0);
    expect(result.highScores.blitzListe).toEqual([]);
    // v5: turnier highscores resettet (Marathon-Modus, neue Semantik)
    expect(result.highScores.turnier).toBe(0);
    expect(result.highScores.turnierDiv).toBe(0);
    expect(result.highScores.turnierGemischt).toBe(0);
    // v6: mp-State
    expect(result.mp).toBeDefined();
    expect(result.mp.enabled).toBe(false);
    expect(result.mp.pendingUploads).toEqual([]);
    // v9: reiheStats kriegt lastAccuracy
    expect(result.reiheStats[1].lastAccuracy).toBeNull();
    // v10: changelogSeenVersion — leerer State bekommt '2.9' (Migration setzt es,
    // weil das Feld bei {} undefined ist; defaultState wäre null bei neuer
    // Installation aber Migration v9→v10 fängt das vor)
    expect(result.changelogSeenVersion).toBe('2.9');
    // v11: diamonds — leerer State bekommt 0 (kein streakFreezeTotal in {})
    expect(result.diamonds).toBe(0);
    // v12: state.knobel + state.jnr für die neuen Spiele
    expect(result.knobel).toEqual({ tagesXp: { datum: null, xp: 0 }, stufe: { mauer: 1, kaefige: 1 } });
    expect(result.jnr).toEqual(defaultJnr());
  });

  test('v1-State mit inputMode=tap wird auf both migriert', () => {
    const v1 = { _version: 1, settings: { grosses1x1: false, inputMode: 'tap', reiheMax: { 1: 20 } } };
    const result = migrateState(v1);
    expect(result._version).toBe(STATE_VERSION);
    expect(result.settings.inputMode).toBe('both');
  });

  test('v4-State mit altem turnier-Highscore wird auf 0 resettet (v4→v5)', () => {
    const v4 = { _version: 4, name: 'Henry', xp: 1000,
      settings: { grosses1x1: false, inputMode: 'both', reiheMax: {} },
      highScores: { turnier: 247, turnierDiv: 180, turnierGemischt: 99, blitz: 50, blitzListe: [] },
      blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
      trainingConfig: { rechenart: 'mult' }, turnierConfig: { rechenart: 'mult' },
      reiheStats: {}, questionStats: {},
    };
    const result = migrateState(v4);
    expect(result._version).toBe(STATE_VERSION);
    expect(result.highScores.turnier).toBe(0);
    expect(result.highScores.turnierDiv).toBe(0);
    expect(result.highScores.turnierGemischt).toBe(0);
    // Andere highscores NICHT angetastet
    expect(result.highScores.blitz).toBe(50);
    expect(result.name).toBe('Henry');
    expect(result.xp).toBe(1000);
  });

  test('v5-State ohne mp bekommt mp-Default (v5→v6)', () => {
    const v5 = { _version: 5, name: 'Henry', xp: 1000,
      settings: { grosses1x1: false, inputMode: 'both', reiheMax: {} },
      highScores: { turnier: 0, blitz: 42, blitzListe: [] },
      blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
      trainingConfig: { rechenart: 'mult' }, turnierConfig: { rechenart: 'mult' },
      reiheStats: {}, questionStats: {},
    };
    const result = migrateState(v5);
    expect(result._version).toBe(STATE_VERSION);
    expect(result.mp).toBeDefined();
    expect(result.mp.enabled).toBe(false);
    expect(result.mp.groupCode).toBeNull();
    expect(result.mp.pendingUploads).toEqual([]);
  });

  test('v6-State ohne settings.rechenart bekommt Default both (v6→v7)', () => {
    const v6 = { _version: 6, name: 'Henry', xp: 1000,
      settings: { grosses1x1: false, inputMode: 'both', reiheMax: {} }, // kein rechenart
      highScores: { turnier: 0, blitz: 42, blitzListe: [] },
      blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult' },
      trainingConfig: { rechenart: 'mult' }, turnierConfig: { rechenart: 'mult' },
      mp: { enabled: true, groupCode: 'KLASSE3', nickname: 'Henry',
            pinHash: 'x', token: 'y', pendingUploads: [],
            lastSeedDate: null, lastSeed: null, lastChallengeId: null },
      reiheStats: {}, questionStats: {},
    };
    const result = migrateState(v6);
    expect(result._version).toBe(STATE_VERSION);
    expect(result.settings.rechenart).toBe('both');
    // mp bleibt unverändert (war schon da)
    expect(result.mp.groupCode).toBe('KLASSE3');
  });

  test('idempotent: aktueller State unverändert', () => {
    const baseline = migrateState({});
    // Tiefe Kopie: sonst teilen sich Eingabe und Vergleichswert die inneren Objekte,
    // und eine Änderung in place fiele beim Vergleich nicht auf.
    const again = migrateState(structuredClone(baseline));
    expect(again).toEqual(baseline);
  });

  test('unbekannte Felder bleiben erhalten', () => {
    const input = { _version: 4, customField: 'hello', name: 'Henry' };
    const result = migrateState(input);
    expect(result.customField).toBe('hello');
    expect(result.name).toBe('Henry');
  });

  // Hält das heutige Verhalten fest: ein Spielstand aus einer neueren App-Version läuft
  // durch keine Migration, bekommt aber die eigene STATE_VERSION eingetragen. Ob er seine
  // höhere Version behalten soll, ist eine offene Produktfrage (Bericht Testprüfung 12/2026).
  test('_version > STATE_VERSION: Version wird auf STATE_VERSION gesetzt, foo bleibt erhalten', () => {
    const future = { _version: 99, foo: 'bar' };
    const result = migrateState(future);
    expect(result._version).toBe(STATE_VERSION);
    expect(result.foo).toBe('bar');
  });

  test('realistischer v11-Spielstand (Leitner-Boxen, Diamanten, Multiplayer) wandert ohne Datenverlust zu v12', () => {
    const v11 = {
      _version: 11,
      name: 'Henry',
      xp: 3450,
      achievements: ['erste_zehn', 'streak_7'],
      totalCorrect: 812,
      totalGames: 54,
      streak: 12,
      lastPlayDate: '2026-10-20',
      diamonds: 3,
      streakFreezeUsedDate: '2026-09-01',
      streakFreezeTotal: 5,
      stars: 2,
      gameSecondsLeft: 340,
      questionStats: {
        '3x7': { correct: 9, wrong: 1, consecutiveCorrect: 4 }, // Leitner-Box-Fortschritt
        '6x8': { correct: 2, wrong: 3, consecutiveCorrect: 0 },
      },
      reiheStats: { 3: { sessions: 10, totalCorrect: 90, totalQuestions: 100, consecutivePerfect: 2,
                          divConsecutivePerfect: 1, divCorrect: 20, divWrong: 2, lastAccuracy: 92 } },
      mp: { enabled: true, groupCode: 'KLASSE3', nickname: 'Henry', pinHash: 'abc123',
            token: 'tok-xyz', pendingUploads: [{ id: 1 }], lastSeedDate: '2026-10-20',
            lastSeed: 42, lastChallengeId: 'chall-9' },
      changelogSeenVersion: '2.9',
      settings: { grosses1x1: true, reiheMax: { 3: 20 }, inputMode: 'both', rechenart: 'both' },
    };
    const snapshot = JSON.parse(JSON.stringify(v11));
    const result = migrateState(v11);

    expect(result._version).toBe(STATE_VERSION);
    // v12 ergänzt knobel/jnr, lässt alle v11-Felder unangetastet
    expect(result.knobel).toEqual({ tagesXp: { datum: null, xp: 0 }, stufe: { mauer: 1, kaefige: 1 } });
    expect(result.jnr).toEqual(defaultJnr());
    for (const key of Object.keys(snapshot)) {
      if (key === '_version') continue; // wird bewusst auf STATE_VERSION angehoben
      if (key === 'mp') delete snapshot.mp.pinHash; // Prüfwert der PIN, gehört nicht aufs Gerät (G-17)
      expect(result[key]).toEqual(snapshot[key]);
    }
  });

  test('kaputter Spielstand ohne achievements-Feld crasht nicht und bekommt ein leeres Array', () => {
    const kaputt = { _version: 11, name: 'Henry', xp: 500 }; // achievements fehlt komplett
    const result = migrateState(kaputt);
    expect(Array.isArray(result.achievements)).toBe(true);
    expect(result.achievements).toEqual([]);
  });
});

describe('STATE_MIGRATIONS', () => {
  test('Anzahl entspricht STATE_VERSION', () => {
    expect(STATE_MIGRATIONS.length).toBe(STATE_VERSION);
  });

  test('Migration 2 (v2->v3) legt blitzConfig + blitzListe an', () => {
    const v2 = { _version: 2, highScores: { blitz: 0 } };
    const result = STATE_MIGRATIONS[2](v2);
    expect(result.blitzConfig).toBeDefined();
    expect(result.blitzConfig.alleReihen).toBe(true);
    expect(result.highScores.blitzListe).toEqual([]);
  });

  test('Migration 3 (v3->v4) legt rechenart + Division-Felder an', () => {
    const v3 = { _version: 3, blitzConfig: { reihen: [], alleReihen: true } };
    const result = STATE_MIGRATIONS[3](v3);
    expect(result.blitzConfig.rechenart).toBe('mult');
    expect(result.trainingConfig).toEqual({ rechenart: 'mult' });
    expect(result.turnierConfig).toEqual({ rechenart: 'mult' });
    expect(result.highScores.blitzDiv).toBe(0);
  });

  test('Migration 4 (v4->v5) resettet turnier-Highscores auf 0', () => {
    const v4 = { _version: 4,
      highScores: { turnier: 500, turnierDiv: 200, turnierGemischt: 100, blitz: 42 }
    };
    const result = STATE_MIGRATIONS[4](v4);
    expect(result.highScores.turnier).toBe(0);
    expect(result.highScores.turnierDiv).toBe(0);
    expect(result.highScores.turnierGemischt).toBe(0);
    expect(result.highScores.blitz).toBe(42); // unangetastet
  });

  test('Migration 5 (v5->v6) legt mp-Default an', () => {
    const v5 = { _version: 5 };
    const result = STATE_MIGRATIONS[5](v5);
    expect(result.mp).toBeDefined();
    expect(result.mp.enabled).toBe(false);
    expect(result.mp.pendingUploads).toEqual([]);
  });

  test('Migration 5 (v5->v6) lässt existierendes mp unangetastet', () => {
    const v5 = { _version: 5, mp: { enabled: true, groupCode: 'X', nickname: 'A',
                                     pinHash: 'h', token: 't', pendingUploads: [{ a: 1 }],
                                     lastSeedDate: '2026-05-17', lastSeed: 42, lastChallengeId: 'c1' } };
    const result = STATE_MIGRATIONS[5](v5);
    expect(result.mp.enabled).toBe(true);
    expect(result.mp.groupCode).toBe('X');
    expect(result.mp.pendingUploads).toEqual([{ a: 1 }]);
  });

  test('Migration 6 (v6->v7) setzt settings.rechenart auf both', () => {
    const v6 = { _version: 6,
      settings: { grosses1x1: false, inputMode: 'both', reiheMax: {} }
    };
    const result = STATE_MIGRATIONS[6](v6);
    expect(result.settings.rechenart).toBe('both');
  });

  test('Migration 6 (v6->v7) lässt existierendes rechenart unangetastet', () => {
    const v6 = { _version: 6,
      settings: { grosses1x1: false, inputMode: 'both', reiheMax: {}, rechenart: 'mult' }
    };
    const result = STATE_MIGRATIONS[6](v6);
    expect(result.settings.rechenart).toBe('mult');
  });

  test('Migration 7 (v7->v8) ergänzt trainingConfig.reihen + alleReihen', () => {
    const v7 = { _version: 7, trainingConfig: { rechenart: 'mult' } };
    const result = STATE_MIGRATIONS[7](v7);
    expect(result.trainingConfig.reihen).toEqual([]);
    expect(result.trainingConfig.alleReihen).toBe(false);
    expect(result.trainingConfig.rechenart).toBe('mult'); // unangetastet
  });

  test('Migration 7 (v7->v8) lässt existierende reihen-Auswahl unangetastet', () => {
    const v7 = { _version: 7,
      trainingConfig: { rechenart: 'div', reihen: [3, 7], alleReihen: false } };
    const result = STATE_MIGRATIONS[7](v7);
    expect(result.trainingConfig.reihen).toEqual([3, 7]);
    expect(result.trainingConfig.alleReihen).toBe(false);
    expect(result.trainingConfig.rechenart).toBe('div');
  });

  test('Migration 7 (v7->v8) legt trainingConfig komplett an wenn fehlend', () => {
    const v7 = { _version: 7 };
    const result = STATE_MIGRATIONS[7](v7);
    expect(result.trainingConfig).toBeDefined();
    expect(result.trainingConfig.reihen).toEqual([]);
    expect(result.trainingConfig.alleReihen).toBe(false);
  });

  test('Migration 8 (v8->v9) ergänzt lastAccuracy in reiheStats', () => {
    const v8 = { _version: 8, reiheStats: {
      1: { sessions: 5, totalCorrect: 80, totalQuestions: 100, consecutivePerfect: 3,
           divConsecutivePerfect: 0, divCorrect: 0, divWrong: 0 },
      2: { sessions: 0, totalCorrect: 0, totalQuestions: 0, consecutivePerfect: 0,
           divConsecutivePerfect: 0, divCorrect: 0, divWrong: 0 },
    }};
    const result = STATE_MIGRATIONS[8](v8);
    expect(result.reiheStats[1].lastAccuracy).toBeNull();
    expect(result.reiheStats[2].lastAccuracy).toBeNull();
    // Andere Felder unangetastet
    expect(result.reiheStats[1].sessions).toBe(5);
    expect(result.reiheStats[1].consecutivePerfect).toBe(3);
  });

  test('Migration 8 (v8->v9) lässt existierenden lastAccuracy unangetastet', () => {
    const v8 = { _version: 8, reiheStats: {
      1: { sessions: 5, totalCorrect: 80, totalQuestions: 100, consecutivePerfect: 3,
           divConsecutivePerfect: 0, divCorrect: 0, divWrong: 0, lastAccuracy: 75 },
    }};
    const result = STATE_MIGRATIONS[8](v8);
    expect(result.reiheStats[1].lastAccuracy).toBe(75);
  });

  test('Migration 9 (v9->v10) setzt changelogSeenVersion=2.9 für existierende User', () => {
    const v9 = { _version: 9 };
    const result = STATE_MIGRATIONS[9](v9);
    expect(result.changelogSeenVersion).toBe('2.9');
  });

  test('Migration 9 (v9->v10) lässt existierenden changelogSeenVersion unangetastet', () => {
    const v9 = { _version: 9, changelogSeenVersion: '2.7' };
    const result = STATE_MIGRATIONS[9](v9);
    expect(result.changelogSeenVersion).toBe('2.7');
  });

  test('Migration 10 (v10->v11): kein streakFreezeTotal → diamonds=0', () => {
    const v10 = { _version: 10 };
    const result = STATE_MIGRATIONS[10](v10);
    expect(result.diamonds).toBe(0);
  });

  test('Migration 10 (v10->v11): streakFreezeTotal=2 → diamonds=2 (Loyalty)', () => {
    const v10 = { _version: 10, streakFreezeTotal: 2 };
    const result = STATE_MIGRATIONS[10](v10);
    expect(result.diamonds).toBe(2);
    expect(result.streakFreezeTotal).toBe(2); // historischer Counter bleibt
  });

  test('Migration 10 (v10->v11): streakFreezeTotal=10 → diamonds=3 (Cap)', () => {
    const v10 = { _version: 10, streakFreezeTotal: 10 };
    const result = STATE_MIGRATIONS[10](v10);
    expect(result.diamonds).toBe(3);
  });

  test('Migration 10 (v10->v11): existierender diamonds-Wert unangetastet', () => {
    const v10 = { _version: 10, streakFreezeTotal: 5, diamonds: 1 };
    const result = STATE_MIGRATIONS[10](v10);
    expect(result.diamonds).toBe(1);
  });

  test('Migration 11 (v11->v12) legt state.knobel und state.jnr an', () => {
    const v11 = { _version: 11 };
    const result = STATE_MIGRATIONS[11](v11);
    expect(result.knobel).toEqual({ tagesXp: { datum: null, xp: 0 }, stufe: { mauer: 1, kaefige: 1 } });
    expect(result.jnr).toEqual(defaultJnr());
  });

  test('Migration 11 (v11->v12) lässt existierende knobel/jnr-Felder unangetastet', () => {
    const v11 = {
      _version: 11,
      knobel: { tagesXp: { datum: '2026-10-20', xp: 400 }, stufe: { mauer: 3, kaefige: 2 } },
      jnr: Object.assign(defaultJnr(), { funkenTotal: 77, lastLevel: '1-2' }),
    };
    const result = STATE_MIGRATIONS[11](v11);
    expect(result.knobel.tagesXp.xp).toBe(400);
    expect(result.knobel.stufe.mauer).toBe(3);
    expect(result.jnr.funkenTotal).toBe(77);
    expect(result.jnr.lastLevel).toBe('1-2');
  });
});

describe('v12 → v13: lastRoundDate', () => {
  test('alter State bekommt lastRoundDate = null (gesperrt bis zur naechsten Runde), auch bei gesetztem lastPlayDate', () => {
    const r = migrateState({ _version: 12, lastPlayDate: new Date().toDateString(), streak: 4 });
    expect(r.lastRoundDate).toBeNull();
  });
  test('vorhandenes lastRoundDate bleibt erhalten', () => {
    expect(migrateState({ _version: 12, lastRoundDate: 'Sun Oct 25 2026' }).lastRoundDate).toBe('Sun Oct 25 2026');
  });
  test('defaultState hat lastRoundDate null', () => {
    expect(require('../../1x1-trainer/logic.js').defaultState().lastRoundDate).toBeNull();
  });
});

describe('v13 → v14: Marathon-Rekordliste (Rekorde-Seite, 01.12.2026)', () => {
  test('vorhandene Marathon-Bestwerte werden Einträge ohne Datum, bester zuerst', () => {
    const r = migrateState({ _version: 13, highScores: { blitz: 5, turnier: 17, turnierDiv: 9, turnierGemischt: 0, blitzListe: [] } });
    expect(r.highScores.marathonListe).toEqual([
      { score: 17, rechenart: 'mult', inputType: null, datum: null },
      { score: 9, rechenart: 'div', inputType: null, datum: null },
    ]);
  });
  test('ohne Marathon-Bestwerte: leere Liste', () => {
    expect(migrateState({ _version: 13, highScores: { blitz: 5, turnier: 0, blitzListe: [] } }).highScores.marathonListe).toEqual([]);
  });
  test('ohne highScores überhaupt: leere Liste, kein Absturz', () => {
    expect(migrateState({ _version: 13 }).highScores.marathonListe).toEqual([]);
  });
  test('vorhandene Liste bleibt, ein höherer Bestwert kommt als „früher“ dazu', () => {
    const liste = [{ score: 3, rechenart: 'mult', inputType: 'tap', datum: '01.12.2026' }];
    expect(migrateState({ _version: 13, highScores: { turnier: 20, marathonListe: liste } }).highScores.marathonListe).toEqual([{ score: 20, datum: null }, ...liste]);
  });
  test('defaultState hat eine leere Marathon-Liste', () => {
    expect(require('../../1x1-trainer/logic.js').defaultState().highScores.marathonListe).toEqual([]);
  });
});

// v17 → v18: Bereiche für Klasse 5 und 6 im Plus/Minus-Stand (Spec „Klasse 5 und 6 … Design“, 6.2).
describe('Migration v17 → v18', () => {
  const leer = { stats: {}, pakete: null, klasse: null, blitzRekord: 0, marathonRekord: 0, blitzListe: [], marathonListe: [] };
  test('ergänzt Quadratzahlen, Plus behält alles und bekommt seine Bestwerte als „früher“ in die Listen', () => {
    const plus = { stats: { '3+4': { correct: 2, wrong: 1, consecutiveCorrect: 1 } }, pakete: ['P1'], klasse: 1, blitzRekord: 9, marathonRekord: 3 };
    const s = migrateState({ _version: 17, pm: { plus: JSON.parse(JSON.stringify(plus)), minus: { ...leer } } });
    expect(s._version).toBe(STATE_VERSION);
    expect(s.pm.plus).toEqual({ ...plus, blitzListe: [{ score: 9, datum: null }], marathonListe: [{ score: 3, datum: null }] });
    expect(s.pm.quadrat).toEqual(leer);
  });
  test('vorhandener Eintrag bleibt, fehlendes pm wird angelegt', () => {
    const q = { ...leer, blitzRekord: 12 };
    expect(STATE_MIGRATIONS[17]({ pm: { plus: { ...leer }, minus: { ...leer }, quadrat: q } }).pm.quadrat).toBe(q);
    expect(STATE_MIGRATIONS[17]({}).pm.quadrat).toEqual(leer);
  });
});

// Review-Befund: Ein Stand, der schon auf v18 steht, bekommt später hinzugekommene Bereiche trotzdem.
test('migrateState füllt fehlende Bereiche unabhängig von der Version auf', () => {
  const leer = { stats: {}, pakete: null, klasse: null, blitzRekord: 0, marathonRekord: 0, blitzListe: [], marathonListe: [] };
  const plus = { ...leer, blitzRekord: 5 };
  const s = migrateState({ _version: STATE_VERSION, pm: { plus, minus: { ...leer } } });
  expect(s.pm.plus).toBe(plus);
  expect(s.pm.quadrat).toEqual(leer);
  expect(s.pm.komma).toEqual(leer);
  expect(migrateState({ _version: STATE_VERSION }).pm.quadrat).toEqual(leer);
});

// v18 → v19: Sterne für Übungszeit (Marco, 18.12.2026). Vorhandene Sterne bleiben; der bisherige
// XP-Fortschritt zum nächsten Stern wird anteilig zu Übungssekunden (Hälfte → 900 s), unter 1800.
// Alte Preise je Stern: 2400, 4200, 6000, 8400 (danach 8400).
describe('Migration v18 → v19 (uebungSek)', () => {
  test('halber Weg zum ersten Stern (2.16 ohne sternBasis) wird 900 s, Sterne und XP bleiben', () => {
    const s = migrateState({ _version: 18, xp: 1200, stars: 0 });
    expect(s.uebungSek).toBe(900);
    expect(s.stars).toBe(0);
    expect(s.xp).toBe(1200);
  });

  test('mit sternBasis zählt nur der Fortschritt ab der Basis, zum Preis des nächsten Sterns', () => {
    // 1 Stern, Basis 2400, xp 2400 + 1050 → 1050 / 4200 = ein Viertel → 450 s
    const s = migrateState({ _version: 18, xp: 3450, stars: 1, sternBasis: 2400 });
    expect(s.uebungSek).toBe(450);
    expect(s.stars).toBe(1);
  });

  test('ab dem vierten Stern gilt der letzte Preis', () => {
    expect(migrateState({ _version: 18, xp: 4200, stars: 7 }).uebungSek).toBe(900);
  });

  test('mehr als 3 Sterne bleiben erhalten', () => {
    expect(migrateState({ _version: 18, xp: 0, stars: 5 }).stars).toBe(5);
  });

  test('Fortschritt am oder über dem Preis bleibt unter 1800', () => {
    expect(migrateState({ _version: 18, xp: 2400, stars: 0 }).uebungSek).toBe(1799);
    expect(migrateState({ _version: 18, xp: 99999, stars: 0 }).uebungSek).toBe(1799);
  });

  test('kein oder negativer Fortschritt wird 0, sternBasis fällt weg', () => {
    const s = migrateState({ _version: 18, xp: 100, stars: 1, sternBasis: 500 });
    expect(s.uebungSek).toBe(0);
    expect('sternBasis' in s).toBe(false);
    expect(migrateState({ _version: 18 }).uebungSek).toBe(0);
  });

  test('vorhandenes uebungSek bleibt', () => {
    expect(STATE_MIGRATIONS[18]({ uebungSek: 321, xp: 2000, stars: 0 }).uebungSek).toBe(321);
  });

  // Review K5: kaputte Werte im alten Stand dürfen keinen ungültigen Zähler ergeben.
  test('Bruch- oder ungültige Sternzahl und kaputte XP ergeben einen gültigen Zähler', () => {
    // 2,5 Sterne: abgerundet 2, Preis 6000; 3000 / 6000 = halb → 900
    const halb = migrateState({ _version: 18, xp: 3000, stars: 2.5 });
    expect(halb.uebungSek).toBe(900);
    expect(halb.stars).toBe(2);
    [{ stars: 'x' }, { stars: -3 }, { stars: NaN }, { stars: null }].forEach(o => {
      const s = migrateState({ _version: 18, xp: 1200, ...o });
      expect(s.uebungSek).toBe(900); // wie 0 Sterne
      expect(s.stars).toBe(0);
    });
    [{ xp: 'viel' }, { xp: NaN }, { xp: 1200, sternBasis: 'x' }].forEach(o => {
      const s = migrateState({ _version: 18, stars: 0, ...o });
      expect(Number.isInteger(s.uebungSek)).toBe(true);
      expect(s.uebungSek).toBeGreaterThanOrEqual(0);
      expect(s.uebungSek).toBeLessThan(1800);
    });
  });

  test('neuer Spielstand startet mit uebungSek 0 und ohne sternBasis', () => {
    const { defaultState } = require('../../1x1-trainer/logic.js');
    const d = defaultState();
    expect(d.uebungSek).toBe(0);
    expect('sternBasis' in d).toBe(false);
  });
});

describe('ohnePruefwert (G-17: Der Prüfwert der PIN gehört nicht aufs Gerät)', () => {
  const HASH = 'a1'.repeat(32);
  test('leert den Prüfwert und lässt jedes andere Zeichen stehen', () => {
    const text = JSON.stringify({ name: 'Mia', mp: { pinHash: HASH, token: 'tok.sig', nickname: 'pinHash' }, xp: 5 });
    expect(ohnePruefwert(text)).toBe(text.replace(HASH, ''));
  });
  test('findet ihn auch in einem abgeschnittenen Spielstand', () => {
    expect(ohnePruefwert(`{"xp":5,"mp":{"pinHash":"${HASH.slice(0, 20)}`)).toBe('{"xp":5,"mp":{"pinHash":"');
    expect(ohnePruefwert(`Hash":"${HASH}","xp":5}`)).toBe('Hash":"","xp":5}');
  });
  test('findet ihn in einem Spielstand, der als Text im Text steht', () => {
    const aussen = JSON.stringify({ stand: JSON.stringify({ mp: { pinHash: HASH }, xp: 5 }) });
    expect(ohnePruefwert(aussen)).toBe(aussen.replace(HASH, ''));
  });
  test('ändert nichts, wo kein Prüfwert steht', () => {
    for (const x of [null, undefined, '', '{"mp":{"pinHash":null,"token":"x"}}', 'kaputt']) expect(ohnePruefwert(x)).toBe(x);
  });
});
