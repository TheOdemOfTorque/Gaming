// Spec „Klare Duelle Design“: Regeln der App ohne Oberfläche (Testfälle KR, KW und KG).
const D = require('../../1x1-trainer/duell-logic.js');
const JETZT = 1798329600;

describe('Uhr (KD13)', () => {
  const lauf = (...schritte) => schritte.reduce((u, [date, perf]) => D.uhrSchritt(u, date, perf), D.uhrStart(1000000, 500, 60000));
  test('beide Uhren laufen gleich', () => expect(lauf([1010000, 10500]).restMs).toBe(50000));
  test('Gerät schläft: nur Date läuft', () => expect(lauf([1040000, 500]).restMs).toBe(20000));
  test('Geräteuhr zurückgestellt: performance.now zählt weiter', () => {
    expect(lauf([1010000, 10500], [1010000 - 3600000, 10500], [1010000 - 3590000, 20500]).restMs).toBe(40000);
  });
  test('zurückgestellt im selben Takt', () => expect(lauf([1000000 - 3599000, 1500]).restMs).toBe(59000));
  test('nie unter 0', () => expect(lauf([1100000, 100500]).restMs).toBe(0));
  test('Sekunden werden aufgerundet', () => {
    expect(D.uhrSekunden({ restMs: 60000 })).toBe(60);
    expect(D.uhrSekunden({ restMs: 59001 })).toBe(60);
    expect(D.uhrSekunden({ restMs: 1 })).toBe(1);
    expect(D.uhrSekunden({ restMs: 0 })).toBe(0);
  });
});

describe('Kennung (KD30)', () => {
  const FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  test('mit randomUUID, immer klein', () => expect(D.neueKennung({ randomUUID: () => 'ABCDEF01-2345-4678-9ABC-DEF012345678' })).toMatch(FORM));
  test('ohne randomUUID', () => {
    const k = { getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = 255 - i; return a; } };
    expect(D.neueKennung(k)).toMatch(FORM);
  });
});

describe('Wartende Einträge', () => {
  const neu = () => D.wartendesNeu({ id: 'n1', name: 'Mia', richtig: 5, punkte: 70, payload: { seed: 1 }, jetzt: 7 });
  const antwort = () => D.wartendeAntwort({ id: 'a1', name: 'Tom', richtig: 0, punkte: 0, jetzt: 7 });
  test('Pfad und Inhalt', () => {
    expect(neu()).toEqual({ type: 'challenges', payload: { seed: 1, id: 'n1' }, createdAt: 7,
      duell: { richtung: 'neu', id: 'n1', name: 'Mia', richtig: 5, punkte: 70 } });
    expect(antwort()).toEqual({ type: 'challenges/a1/respond', payload: { score: 0, correctCount: 0 }, createdAt: 7,
      duell: { richtung: 'antwort', id: 'a1', name: 'Tom', richtig: 0, punkte: 0 } });
  });
  test('Duelle gehen vor Blitz-Runden raus, sonst bleibt die Reihenfolge', () => {
    const b = { type: 'blitz-runden' }, b2 = { type: 'scores' }, n = neu(), a = antwort();
    expect(D.sendeFolge([b, n, b2, a])).toEqual([n, a, b, b2]);
  });

  describe('angefangene Runde (KD20, KD21)', () => {
    const roh = mehr => JSON.stringify({ richtung: 'antwort', id: 'a1', name: 'Tom', richtig: 3, punkte: 39, token: 't', ...mehr });
    test('Mia: wird zum wartenden Ergebnis', () => {
      expect(D.ausAngefangen(roh(), 't', [], 9)).toEqual(D.wartendeAntwort({ id: 'a1', name: 'Tom', richtig: 3, punkte: 39, jetzt: 9 }));
    });
    test('Tom, anderes Kind, abgemeldet, kaputt: nichts', () => {
      for (const [r, t] of [[roh({ richtung: 'neu' }), 't'], [roh(), 'x'], [roh({ token: undefined }), undefined], [roh(), null],
        ['{', 't'], ['null', 't'], [null, 't'], [roh({ id: 5 }), 't'], [roh({ richtig: 'x' }), 't'], [roh({ punkte: -1 }), 't']]) {
        expect(D.ausAngefangen(r, t, [], 9)).toBeNull();
      }
    });
    test('dasselbe Kind mit verlängerter Anmeldung (Kennung vorn gleich): zählt', () => {
      const wer = token => D.ausAngefangen(roh({ token: 'mia:1:a' }), token, [], 9);
      expect([wer('mia:2:b')?.duell.id, wer('tom:1:a'), wer('')]).toEqual(['a1', null, null]);
    });
    test('wartet das Ergebnis schon, kommt es nicht doppelt', () => expect(D.ausAngefangen(roh(), 't', [antwort()], 9)).toBeNull());
  });
});

describe('Antworten des Servers (KD33, KD34)', () => {
  const FAELLE = [
    ['neu', 200, undefined, 'ok'], ['neu', 409, undefined, 'endgueltig'], ['neu', 400, undefined, 'endgueltig'],
    ['neu', 404, 'kind_fehlt', 'endgueltig'], ['neu', 404, 'duell_beendet', 'warten'], ['neu', 404, undefined, 'warten'],
    ['neu', 404, 'neuer_code', 'warten'], ['neu', 401, undefined, 'warten'], ['neu', 429, undefined, 'warten'],
    ['neu', 403, 'zustimmung_fehlt', 'warten'], ['neu', 500, undefined, 'warten'], ['neu', 503, undefined, 'warten'],
    ['antwort', 200, undefined, 'ok'], ['antwort', 404, 'duell_beendet', 'endgueltig'], ['antwort', 400, undefined, 'endgueltig'],
    ['antwort', 409, undefined, 'endgueltig'], ['antwort', 404, 'kind_fehlt', 'warten'], ['antwort', 404, undefined, 'warten'],
    ['antwort', 401, undefined, 'warten'], ['antwort', 429, undefined, 'warten'], ['antwort', 503, undefined, 'warten'],
  ];
  test.each(FAELLE)('%s %s %s: %s', (richtung, status, code, soll) => expect(D.ordneEin(richtung, status, code)).toBe(soll));
  test.each([
    ['neu', 409, 'Nicht abgeschickt: Warte, bis Mia gespielt hat.'],
    ['neu', 404, 'Nicht abgeschickt: Mia ist nicht mehr in der Gruppe.'],
    ['neu', 400, 'Nicht abgeschickt: Die Herausforderung an Mia hat nicht geklappt.'],
    ['antwort', 404, 'Dieses Duell ist schon beendet.'],
    ['antwort', 400, 'Das hat nicht geklappt. Versuch es später nochmal.'],
  ])('Meldung %s %s', (richtung, status, text) => expect(D.endText(richtung, status, 'Mia')).toBe(text));
});

describe('Duelle unter Freunden (Freundes-Code FC14, FC19, FC31)', () => {
  test('Die Freundschaft geht mit dem wartenden Eintrag und der angefangenen Runde mit', () => {
    const w = { id: 'n1', name: 'Mia', richtig: 5, punkte: 70, jetzt: 7, freundschaft: 'f1' };
    expect(D.wartendesNeu({ ...w, payload: {} }).duell.freundschaft).toBe('f1');
    expect(D.wartendeAntwort(w).duell.freundschaft).toBe('f1');
    const roh = f => JSON.stringify({ richtung: 'antwort', id: 'a1', name: 'Tom', richtig: 3, punkte: 39, token: 't', freundschaft: f });
    expect(D.ausAngefangen(roh('f1'), 't', [], 9).duell.freundschaft).toBe('f1');
    expect('freundschaft' in D.ausAngefangen(roh(undefined), 't', [], 9).duell).toBe(false);
  });
  test('Gibt es die Freundschaft nicht mehr, ist die Herausforderung erledigt', () => {
    expect(D.ordneEin('neu', 404, 'freundschaft_fehlt')).toBe('endgueltig');
    expect(D.ordneEin('antwort', 404, 'freundschaft_fehlt')).toBe('warten');
    expect(D.endSatz(404, 'Mia', 'freundschaft_fehlt')).toBe('Mia ist nicht mehr in deiner Freundesliste.');
    expect(D.endText('neu', 404, 'Mia', 'freundschaft_fehlt')).toBe('Nicht abgeschickt: Mia ist nicht mehr in deiner Freundesliste.');
  });
  test('Wer gemeint ist: bei zwei Freundschaften die Kennung, über beide Wege der Name', () => {
    const f = (name, freundschaft) => ({ name, ...(freundschaft && { freundschaft }) });
    expect(D.gleichesKind(f('Mia', 'f1'), f('Mia', 'f2'))).toBe(false);
    expect(D.gleichesKind(f('Mia', 'f1'), f('Anders', 'f1'))).toBe(true);
    expect(D.gleichesKind(f('Mia', 'f1'), f('Mia'))).toBe(true);
    expect(D.gleichesKind(f('Mia'), f('Mia', 'f1'))).toBe(true);
    expect(D.gleichesKind(f('Mia'), f('Tom'))).toBe(false);
  });
});

describe('Startseite (KD1)', () => {
  const e = name => ({ name }), r = name => ({ name, neu: true, status: 'completed' });
  test.each([
    [[], [], 'Fordere jemanden heraus', 0],
    [[e('Tom')], [], 'Tom fordert dich heraus!', 1],
    [[e('Tom'), e('Ben')], [], '2 Herausforderungen an dich', 2],
    [[], [r('Mia')], 'Dein Duell mit Mia ist fertig', 1],
    [[], [r('Mia'), r('Ben')], '2 neue Ergebnisse', 2],
    [[e('Tom')], [r('Mia'), r('Ben')], 'Tom fordert dich heraus!', 3],
  ])('%j %j', (ein, neu, text, zahl) => expect(D.startText(ein, neu)).toEqual({ text, zahl }));
});

describe('Ergebnisse (KD4 bis KD6)', () => {
  const vonMir = (id, alter, mehr = {}) => ({ id, challenged_nickname: 'Mia', status: 'completed', result: 'won', myCorrect: 9, myScore: 100,
    theirCorrect: 3, theirScore: 30, responded_at: JETZT - alter, neu: false, ...mehr });
  const anMich = (id, alter) => ({ id, challenger_nickname: 'Tom', result: 'lost', myCorrect: 2, myScore: 20, theirCorrect: 8, theirScore: 90, responded_at: JETZT - alter });
  test('beide Richtungen, neue zuerst, dann nach Zeit', () => {
    const l = D.ergebnisse([vonMir('a', 10), vonMir('b', 500, { neu: true })], [anMich('c', 5), anMich('d', 900)], new Set(['d']));
    expect(l.map(x => [x.id, x.name, x.neu])).toEqual([['b', 'Mia', true], ['d', 'Tom', true], ['c', 'Tom', false], ['a', 'Mia', false]]);
  });
  test('Server von 2.19 ohne gespielt', () => expect(D.ergebnisse([vonMir('a', 1)], undefined, new Set()).map(x => x.id)).toEqual(['a']));
  test('Absage bleibt als Absage erkennbar', () => {
    expect(D.ergebnisse([vonMir('a', 1, { status: 'declined' })], [], new Set())[0].status).toBe('declined');
  });
  test('Satz unter dem Ausgang (KD25)', () => {
    const satz = m => D.punkteSatz({ name: 'Tom', myCorrect: 5, theirCorrect: 5, myScore: 120, theirScore: 130, ...m });
    expect(satz()).toBe('Gleich viele richtig, darum zählen die Punkte: Du 120, Tom 130.');
    expect(satz({ theirScore: 120 })).toBe('Gleich viele richtig, gleich viele Punkte.');
    expect(satz({ theirCorrect: 4 })).toBe('');
  });
});

describe('Umfang der Einladung (KD3)', () => {
  test.each([
    [{ alleReihen: true, rechenart: 'mult' }, 'Einmaleins, alle Reihen'],
    [{ alleReihen: true, rechenart: 'div' }, 'Geteilt, alle Reihen'],
    [{ alleReihen: true, rechenart: 'gemischt' }, 'Mal und geteilt, alle Reihen'],
    [{ alleReihen: false, reihen: [3, 7], rechenart: 'mult' }, 'Einmaleins, Reihen: 3, 7'],
    [null, 'Einmaleins, alle Reihen'],
  ])('%j', (cfg, text) => expect(D.umfangText(cfg, c => require('../../1x1-trainer/logic.js').duellUmfangText(c))).toBe(text));
});
