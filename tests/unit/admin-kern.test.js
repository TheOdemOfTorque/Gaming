// Verwaltung: reine Funktionen der neuen Admin-Seiten (AK1 bis AK5). Spec: Admin-Seite Design, Abschnitte 3.2 bis 3.4.
const fs = require('fs');
const path = require('path');
const K = require('../../_verwaltung/quellen/kern.js');
const lies = datei => fs.readFileSync(path.join(__dirname, '../..', datei), 'utf8');

describe('AK1: Lernstand einer Reihe', () => {
  test.each([
    [{ consecutivePerfect: 0, totalCorrect: 0 }, 'noch nicht geübt'], [{ consecutivePerfect: 0, totalCorrect: 1 }, 'übt noch'],
    [{ consecutivePerfect: 5, totalCorrect: 50 }, 'übt noch'], [{ consecutivePerfect: 6, totalCorrect: 60 }, 'sicher'], [{ consecutivePerfect: 7, totalCorrect: 1 }, 'sicher'],
    [{ totalCorrect: 3 }, 'übt noch'], [{ consecutivePerfect: 2 }, 'noch nicht geübt'], [{}, 'noch nicht geübt'], [null, 'noch nicht geübt'], [undefined, 'noch nicht geübt'],
    [{ consecutivePerfect: null, totalCorrect: 'x' }, 'noch nicht geübt'],
  ])('%j: %s', (stand, wort) => expect(K.lernstand({ 3: stand })[2]).toEqual({ reihe: 3, wort }));
  test('immer zehn Reihen, auch ohne Daten', () => {
    for (const s of [null, undefined, {}, { 11: { consecutivePerfect: 9 } }]) {
      expect(K.lernstand(s).map(r => r.reihe)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(K.lernstand(s).map(r => r.wort))).toEqual(new Set(['noch nicht geübt']));
    }
  });
});

test('AK2: Namen nach dem deutschen Alphabet', () => {
  const soll = ['4ever', 'Ägidius', 'Anna', 'anna B', 'Oskar', 'Österreich', 'Strasse', 'Straße', 'Straßen', 'Tom', 'Tommy', 'Zoe'];
  const gemischt = [...soll].reverse().map(nickname => ({ nickname }));
  expect(K.nachName(gemischt).map(k => k.nickname)).toEqual(soll);
  expect(gemischt[0].nickname).toBe('Zoe'); // die Eingabe bleibt, wie sie ist
});
test('Zuletzt aktive Kinder stehen oben, ohne Aktivität unten, bei Gleichstand nach dem Alphabet', () => {
  const k = (nickname, zuletzt) => ({ nickname, zuletzt });
  expect(K.nachAktivitaet([k('Zoe', null), k('Ben', '2026-12-01'), k('Tom', '2026-12-29'), k('Ämil', '2026-12-29'), k('Ida', null)]).map(x => x.nickname))
    .toEqual(['Ämil', 'Tom', 'Ben', 'Ida', 'Zoe']);
});

describe('AK3: Zeitangaben', () => {
  const heute = '2026-12-29';
  test.each([['2026-12-29', 'heute'], ['2026-12-28', 'gestern'], ['2026-12-27', 'vor 2 Tagen'], ['2026-12-22', 'vor 7 Tagen'], ['2026-11-29', 'vor 30 Tagen'], ['2026-12-30', 'heute']])('%s: %s', (tag, text) => {
    expect(K.zuletztText(tag, heute, '2026-01-01')).toBe(text);
  });
  test('über die Zeitumstellung und den Jahreswechsel', () => {
    expect(K.zuletztText('2027-03-27', '2027-03-29')).toBe('vor 2 Tagen');
    expect(K.zuletztText('2026-12-31', '2027-01-01')).toBe('gestern');
  });
  test.each([['2026-12-29', 'noch nie'], ['2026-09-30', 'noch nie'], ['2026-09-29', 'schon lange nicht'], ['2020-01-01', 'schon lange nicht'], [null, 'noch nie'], [undefined, 'noch nie']])('ohne Aktivität, dabei seit %s: %s', (seit, text) => {
    for (const nie of [null, undefined]) expect(K.zuletztText(nie, heute, seit)).toBe(text);
  });
  test('Stille einer Gruppe', () => {
    expect(['2026-12-29', '2026-12-23', '2026-12-22', '2026-09-02', null].map(t => K.stilleText(t, heute))).toEqual(['', '', 'seit 7 Tagen still', 'seit 118 Tagen still', '']);
    expect([K.tage(1), K.tage(2), K.tage(0)]).toEqual(['1 Tag', '2 Tagen', '0 Tagen']);
  });
  test('Datum und Zeitpunkt in deutscher Zeit', () => {
    expect(K.datum('2026-09-01')).toBe('1.9.2026');
    expect([K.datum(null), K.datum(undefined)]).toEqual(['unbekannt', 'unbekannt']);
    const um = iso => K.zeitpunkt(Date.parse(iso) / 1000, heute);
    expect(um('2026-12-28T23:05:00Z')).toBe('heute, 00:05');
    expect(um('2026-12-28T22:59:00Z')).toBe('gestern, 23:59');
    expect(um('2026-12-22T12:00:00Z')).toBe('22.12.');
  });
  test('Übungszeit', () => {
    expect([undefined, 0, 1, 59, 60, 89, 90, 3599, 3600, 7500].map(K.dauer)).toEqual(['–', '–', 'unter 1 Min.', 'unter 1 Min.', '1 Min.', '1 Min.', '2 Min.', '1 Std.', '1 Std.', '2 Std. 5 Min.']);
  });
});

describe('AK4: Herausforderungen in Worten', () => {
  const d = mehr => ({ von: 'Luna 7', an: 'Ben', stand: 'gespielt', vonRichtig: 29, anRichtig: 29, ausgang: 'unentschieden', nachPunkten: false, ...mehr });
  test.each([
    [{ ausgang: 'von', nachPunkten: true }, '29 : 29, Luna 7 gewinnt nach Punkten'], [{ ausgang: 'an', nachPunkten: true }, '29 : 29, Ben gewinnt nach Punkten'],
    [{}, '29 : 29, unentschieden'], [{ vonRichtig: 0, anRichtig: 0 }, '0 : 0, unentschieden'],
    [{ vonRichtig: 12, anRichtig: 9, ausgang: 'von' }, '12 : 9, Luna 7 gewinnt'], [{ vonRichtig: 9, anRichtig: 12, ausgang: 'an' }, '9 : 12, Ben gewinnt'],
    [{ stand: 'offen', vonRichtig: 31, anRichtig: null, ausgang: null }, '31, Antwort fehlt noch'], [{ stand: 'abgelehnt', anRichtig: null, ausgang: null }, '–'],
  ])('%j: %s', (mehr, text) => expect(K.ausgangText(d(mehr))).toBe(text));

  test.each([
    [{ alleReihen: true, rechenart: 'mult' }, 'Einmaleins, alle Reihen'], [{ alleReihen: false, reihen: [3, 4, 6], rechenart: 'mult' }, 'Einmaleins, Reihen: 3, 4, 6'],
    [{ alleReihen: true, rechenart: 'div', grosses1x1: true }, 'Geteilt, alle Reihen, großes 1×1'], [{ alleReihen: true, rechenart: 'gemischt', grosses1x1: false }, 'Mal und geteilt, alle Reihen, kleines 1×1'],
    [{ reihen: [], rechenart: 'mult' }, 'Einmaleins, alle Reihen'], [{ bereich: 'plus', rechenart: 'mult' }, 'Plus'], [{ bereich: 'bruchrechnen' }, 'Bruchrechnen'],
    [{ bereich: 'gibtsnicht', rechenart: 'mult' }, 'Einmaleins, alle Reihen'], [null, 'Einmaleins, alle Reihen'], [undefined, 'Einmaleins, alle Reihen'],
  ])('Aufgaben %j: %s', (c, text) => expect(K.aufgabenText(c)).toBe(text));
});

test('AK5: Die Auswahl der Rangliste enthält genau die Bereiche des Servers', () => {
  const server = /const BLITZ_BEREICHE = \[([^\]]*)\]/.exec(lies('cloudflare/worker.js'))[1];
  expect(K.BEREICHE.map(b => b[0])).toEqual([...server.matchAll(/'(\w+)'/g)].map(m => m[1]));
  expect(K.BEREICHE.every(b => b[1])).toBe(true);
});

test('Wochen und Tage zur Auswahl zählen wie der Server nach Weltzeit', () => {
  const um = Date.parse('2026-12-28T23:30:00Z'); // Dienstag, 0:30 Uhr in Deutschland
  expect(K.wochen(um)).toEqual([['2026-12-28', 'Diese Woche, ab 28.12.'], ['2026-12-21', 'Letzte Woche, ab 21.12.'], ['2026-12-14', 'Ab 14.12.'], ['2026-12-07', 'Ab 7.12.']]);
  const tage = K.loeschTage(um);
  expect(tage.slice(0, 3)).toEqual([['2026-12-28', 'Heute, 28.12.'], ['2026-12-27', 'Gestern, 27.12.'], ['2026-12-26', '26.12.']]);
  expect(tage).toHaveLength(7);
  expect(K.wochen(Date.parse('2027-01-03T12:00:00Z'))[0][0]).toBe('2026-12-28'); // Sonntag
});

test('Hinweis bei Sperre wie in der App', () => {
  const { sperrHinweis } = require('../../1x1-trainer/logic.js');
  for (const s of [undefined, null, 0, 59, 60, 61, 900, 3600]) {
    expect(K.sperrHinweis(s)).toBe(sperrHinweis(s));
    expect(K.sperrHinweis(s, 'das falsche Passwort')).toBe(sperrHinweis(s).replace('die falsche PIN', 'das falsche Passwort'));
  }
});

test('Einzahl und Mehrzahl in den Überschriften', () => {
  expect([[0, 1], [1, 1], [1, 8], [6, 8], [0, 8]].map(a => K.aktivSatz(...a))).toEqual([
    '0 von 1 Kind war in den letzten 7 Tagen aktiv', '1 von 1 Kind war in den letzten 7 Tagen aktiv', '1 von 8 Kindern war in den letzten 7 Tagen aktiv',
    '6 von 8 Kindern waren in den letzten 7 Tagen aktiv', '0 von 8 Kindern waren in den letzten 7 Tagen aktiv']);
  expect([0, 1, 2].map(K.wartenSatz)).toEqual(['Keine Herausforderung wartet auf eine Antwort', '1 Herausforderung wartet auf eine Antwort', '2 Herausforderungen warten auf eine Antwort']);
  expect([0, 1, 2].map(n => K.anzahl(n, 'Kind', 'Kinder'))).toEqual(['0 Kinder', '1 Kind', '2 Kinder']);
});
