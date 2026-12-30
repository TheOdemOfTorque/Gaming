// Zählen der Rekorde und Ordnen der Trophäen für „Mein Fortschritt“
// (Spec „Schlanke Startseite Design“, F3 bis F9; Fälle SSU23 bis SSU29).
const { defaultState } = require('../../1x1-trainer/logic.js');
const P = require('../../1x1-trainer/profil-logic.js');
const F = require('../../1x1-trainer/fortschritt-logic.js');

const BEREICHE = Object.keys(defaultState().pm);
const ZAHL = s => F.rekordZahl(s, BEREICHE), LISTE = s => F.rekorde(s, BEREICHE);
const eintrag = score => ({ score, datum: '05.12.2026' });
const fuenf = [9, 8, 7, 6, 5].map(eintrag);
function stand(aendere) { const s = defaultState(); aendere(s); return s; }

describe('Rekorde', () => {
  test('SSU23: Einmaleins zählt je Modus einmal, auch mit fünf Einträgen', () => {
    const s = stand(x => Object.assign(x.highScores, { blitz: 9, blitzDiv: 8, blitzGemischt: 7, turnier: 9, turnierDiv: 8, turnierGemischt: 7, blitzListe: fuenf, marathonListe: fuenf }));
    expect(ZAHL(s)).toBe(2);
    expect(LISTE(s)).toEqual([{ bereich: 'einmaleins', blitz: fuenf, marathon: fuenf }]);
  });
  test('SSU24: Plus nur mit Blitz zählt 1, alles zusammen 16', () => {
    expect(ZAHL(stand(s => { s.pm.plus.blitzListe = fuenf; }))).toBe(1);
    const voll = stand(s => {
      Object.assign(s.highScores, { blitzListe: fuenf, marathonListe: fuenf });
      BEREICHE.forEach(b => Object.assign(s.pm[b], { blitzListe: fuenf, marathonListe: fuenf }));
    });
    expect(ZAHL(voll)).toBe(16);
    expect(LISTE(voll).map(r => r.bereich)).toEqual(['einmaleins', ...BEREICHE]);
  });
  test('SSU25: Die Klasse ändert die Zahl nicht', () => {
    const s = stand(x => { x.pm.brueche.marathonListe = fuenf; x.highScores.blitzListe = fuenf; });
    const zahlen = [5, 1].map(klasse => ZAHL({ ...s, profil: { ...s.profil, klasse } }));
    expect(zahlen).toEqual([2, 2]);
  });
  test('Die Reihenfolge kommt aus der App, unbekannte Bereiche im Stand stören nicht', () => {
    const s = stand(x => { x.pm.brueche.blitzListe = fuenf; x.pm.plus.blitzListe = fuenf; });
    s.pm = { spaeterNeu: { blitzRekord: 4 }, brueche: s.pm.brueche, ...s.pm };
    expect(LISTE(s).map(r => r.bereich)).toEqual(['plus', 'brueche']);
  });
  test('Ohne Rekord ist die Liste leer', () => { expect([LISTE(defaultState()), ZAHL(defaultState())]).toEqual([[], 0]); });
});

const reihen = (von, bis) => Array.from({ length: bis - von + 1 }, (_, i) => `reihe${von + i}`);
const NUR_EINMALEINS = ['perfect', 'blitz30', 'blitz50'];
const GROSS = [...reihen(11, 20), 'grosses1x1'];
const KERN = [...[3, 4, 6, 7, 8, 9].map(n => `reihe${n}`), ...GROSS, 'allreihen', 'kleines1x1'];
const ALLE = [...reihen(1, 20), 'grosses1x1', 'allreihen', 'kleines1x1', ...NUR_EINMALEINS];
const HERBST = new Date(2026, 9, 5), JANUAR = new Date(2027, 0, 31), FEBRUAR = new Date(2027, 1, 1);
const KLASSEN = [
  ['1', 1, [], HERBST, ALLE],
  ['1 mit Einmaleins', 1, ['einmaleins'], HERBST, KERN],
  ['2 am 31. Januar', 2, [], JANUAR, KERN],
  ['2 am 1. Februar', 2, [], FEBRUAR, GROSS],
  ['3', 3, [], HERBST, GROSS],
  ['3 mit großem 1×1', 3, ['grosses1x1'], HERBST, []],
  ['4', 4, [], HERBST, []],
  ['5+', 5, [], HERBST, []],
  ['ohne Klasse', null, [], HERBST, []],
];

describe.each(KLASSEN)('Trophäen in Klasse %s', (_, klasse, zusatz, tag, spaeter) => {
  const gruppen = erreicht => {
    const g = F.trophaeen(erreicht, P.inhalteFuer({ ...defaultState().profil, klasse, zusatz }, tag).einmaleins);
    return { geschafft: g.geschafft.map(t => t.id), offen: g.offen.map(t => t.id), spaeter: g.spaeter.map(t => t.id) };
  };
  test('SSU27: „Für später“ wie in der Tabelle, jede der 45 genau einmal', () => {
    const g = gruppen([]);
    expect(g.geschafft).toEqual([]);
    expect(g.spaeter.slice().sort()).toEqual(spaeter.slice().sort());
    const alle = [...g.offen, ...g.spaeter];
    expect([alle.length, new Set(alle).size]).toEqual([45, 45]);
  });
  test('SSU29: Alle erreicht, dann gibt es nur „Geschafft“', () => {
    const g = gruppen(F.TROPHAEEN.map(t => t.id));
    expect([g.geschafft.length, g.offen, g.spaeter]).toEqual([45, [], []]);
  });
});

test('SSU26: Unbekannte und doppelte Trophäen zählen nicht', () => {
  expect(F.trophaeen(['first', 'reihe3', 'gibtesnicht', 'first'], P.inhalteFuer(null).einmaleins).geschafft.map(t => t.id)).toEqual(['first', 'reihe3']);
});
test('SSU28: Erreichte stehen auch in Klasse 1 unter „Geschafft“', () => {
  const g = F.trophaeen(['reihe7', 'grosses1x1', 'blitz50'], P.inhalteFuer({ ...defaultState().profil, klasse: 1 }, HERBST).einmaleins);
  expect([g.geschafft.map(t => t.id).sort(), g.spaeter.length]).toEqual([['blitz50', 'grosses1x1', 'reihe7'], 23]);
});
test('F8a: Die drei Einmaleins-Trophäen nennen das Einmaleins', () => {
  expect(NUR_EINMALEINS.map(id => F.TROPHAEEN.find(t => t.id === id).desc)).toEqual([
    'Die ersten 10 Aufgaben im Einmaleins-Marathon ohne Fehler', '30 oder mehr richtig im Einmaleins-Blitz', '50 oder mehr richtig im Einmaleins-Blitz']);
});
