// Listen der besten 5 Runden in allen Bereichen (Spec „Schlanke Startseite Design“, F13 bis F20;
// Fälle SSU1 bis SSU22, SSU30, SSU31). „früher“ ist ein Eintrag ohne Datum.
const fs = require('fs');
const path = require('path');
const L = require('../../1x1-trainer/logic.js');
const S = require('../../1x1-trainer/sicherung-logic.js');

const BEREICHE = ['plus', 'minus', 'quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche'];
const ARTEN = ['blitz', 'marathon'];
const FAELLE = BEREICHE.flatMap(b => ARTEN.map(art => [b, art]));
const frueher = score => ({ score, datum: null });
const am = (score, datum = '05.12.2026') => ({ score, datum });
const KAPUTT = [null, 5, 'x', [], {}, { score: '40' }, { score: null }, { score: -3 }, { score: 0 }, { score: 2.5 }];
const ohne = (o, k) => { const n = { ...o }; delete n[k]; return n; };

// Stand der Fassung 20, wie 2.19 ihn schreibt: Bereiche ohne Listen
function stand20() {
  const s = L.defaultState();
  Object.assign(s, { _version: 20, name: 'Mia', xp: 1450, achievements: ['first', 'total100'] });
  BEREICHE.forEach(b => { delete s.pm[b].blitzListe; delete s.pm[b].marathonListe; });
  return s;
}
function mitBereich(b, art, rekord, liste, fassung = 20) {
  const s = stand20();
  s._version = fassung;
  if (rekord === undefined) delete s.pm[b][art + 'Rekord']; else s.pm[b][art + 'Rekord'] = rekord;
  if (liste !== undefined) s.pm[b][art + 'Liste'] = liste;
  return s;
}
function mitEinmaleins(werte, fassung = 20) {
  const s = stand20();
  s._version = fassung;
  Object.assign(s.highScores, werte);
  return s;
}
const lade = s => {
  const g = L.ladeSpielstand(JSON.stringify(s));
  expect(g.defekt).toBe(false);
  return g.state;
};
const ausSicherung = s => {
  const p = S.pruefeSicherung(JSON.stringify({ ...S.baueSicherung(stand20(), () => null, { appVersion: '2.19', jetzt: new Date() }), spielstand: ohne(s, 'mp') }));
  expect(p.fehler).toBeUndefined();
  return p.spielstand;
};
// SSU6, SSU22: Jeder Stand kommt auf jedem Weg gleich heraus, auch beim zweiten und dritten Laden.
function aufJedemWeg(s, pruefe) {
  const eins = lade(s);
  pruefe(eins);
  expect(lade(eins)).toEqual(eins);
  expect(lade(lade({ ...eins, _version: 20 }))).toEqual(eins);
  pruefe(ausSicherung(s));
}

test('Die Bereiche hier sind alle Bereiche der App, die Fassung ist 21', () => {
  expect(Object.keys(L.defaultState().pm)).toEqual(BEREICHE);
  expect(L.STATE_VERSION).toBe(21);
});

describe.each(FAELLE)('%s, %s', (b, art) => {
  const liste = s => s.pm[b][art + 'Liste'];
  const rekord = s => s.pm[b][art + 'Rekord'];
  const pruefe = (rekordVorher, listeVorher, rekordNachher, listeNachher, fassungen = [20, 21]) => fassungen.forEach(f =>
    aufJedemWeg(mitBereich(b, art, rekordVorher, listeVorher, f), s => {
      expect(liste(s)).toEqual(listeNachher);
      expect(rekord(s)).toBe(rekordNachher);
    }));

  test('SSU1: Der alte Bestwert steht als „früher“ da, die andere Liste bleibt leer', () => {
    pruefe(33, undefined, 33, [frueher(33)]);
    const andere = art === 'blitz' ? 'marathonListe' : 'blitzListe';
    expect(lade(mitBereich(b, art, 33)).pm[b][andere]).toEqual([]);
  });
  test('SSU7 bis SSU10: Rückweg über 2.19', () => {
    const alt = [am(33), am(20)];
    pruefe(37, alt, 37, [frueher(37), ...alt]);
    pruefe(0, alt, 0, []);
    pruefe(15, alt, 15, [frueher(15)]);
    pruefe(33, [am(33)], 33, [am(33)]);
  });
  test.each([[null], [5], ['x'], [{}], [undefined]])('SSU11: Liste ist %j', kaputt => { pruefe(33, kaputt, 33, [frueher(33)]); });
  test('SSU12: Nur brauchbare Einträge bleiben', () => { pruefe(12, [...KAPUTT, am(12)], 12, [am(12)]); });
  test.each([['33'], [null], [undefined], [{}]])('SSU13, SSU14: Bestwert ist %j', kaputt => {
    pruefe(kaputt, [am(21), am(9)], 21, [am(21), am(9)]);
    pruefe(kaputt, KAPUTT, 0, []);
  });
  test.each([[5], [{ a: 1 }], [['x']], [undefined]])('SSU31: Eintrag mit Datum %j bleibt', datum => {
    const s = lade(mitBereich(b, art, 12, [{ score: 12, datum }]));
    expect(liste(s)).toHaveLength(1);
    expect(liste(s)[0].score).toBe(12);
  });
  test('Eine zu lange oder ungeordnete Liste wird geordnet und gekürzt', () => {
    pruefe(15, [10, 12, 9, 15, 11, 8].map(n => am(n)), 15, [15, 12, 11, 10, 9].map(n => am(n)));
  });
});

test('SSU2: Sechs Runden ergeben die besten fünf', () => {
  expect([10, 12, 9, 15, 11, 8].reduce((l, n) => L.addBlitzListeEntry(l, am(n)), [])).toEqual([15, 12, 11, 10, 9].map(n => am(n)));
});

describe.each([
  ['blitzListe', ['blitz', 'blitzDiv', 'blitzGemischt']],
  ['marathonListe', ['turnier', 'turnierDiv', 'turnierGemischt']],
])('Einmaleins, %s', (liste, [mal, geteilt, gemischt]) => {
  const pruefe = (werte, nachher) => [20, 21].forEach(f =>
    aufJedemWeg(mitEinmaleins(werte, f), s => expect(s.highScores[liste]).toEqual(nachher)));
  const drei = { [mal]: 20, [geteilt]: 31, [gemischt]: 5 };
  const voll = score => ({ score, reihen: [], alleReihen: true, inputType: 'tap', rechenart: 'div', datum: '05.12.2026' });

  test('SSU3: Der höchste der drei Bestwerte, genau einmal', () => { pruefe({ ...drei, [liste]: [] }, [frueher(31)]); });
  test('SSU4: Vorhandene Einträge bleiben Feld für Feld gleich', () => { pruefe({ ...drei, [liste]: [voll(31), voll(20)] }, [voll(31), voll(20)]); });
  test('SSU5: Volle Liste, der fünfte Eintrag fällt weg', () => {
    pruefe({ [mal]: 40, [liste]: [30, 28, 25, 20, 11].map(voll) }, [frueher(40), ...[30, 28, 25, 20].map(voll)]);
  });
  test.each([[null], [5], ['x'], [{}], [undefined]])('SSU11: Liste ist %j', kaputt => {
    pruefe({ [mal]: 7, [geteilt]: 17, [gemischt]: 5, [liste]: kaputt }, [frueher(17)]);
  });
  test('SSU12: Nur brauchbare Einträge bleiben', () => { pruefe({ [mal]: 12, [liste]: [...KAPUTT, voll(12)] }, [voll(12)]); });
  test('SSU30: Ein Eintrag über den Bestwerten bleibt', () => { pruefe({ ...drei, [liste]: [voll(40)] }, [voll(40)]); });
  test('Ein unbrauchbarer Bestwert ergänzt nichts', () => { pruefe({ [mal]: '50', [geteilt]: null, [gemischt]: 2.5, [liste]: [voll(9)] }, [voll(9)]); });
});

test.each([[5], ['x'], [[]], [null]])('SSU16: pm.minus ist %j', kaputt => {
  const s = stand20();
  s.pm.plus.blitzRekord = 9;
  s.pm.minus = kaputt;
  aufJedemWeg(s, neu => {
    expect(neu.pm.minus).toEqual(L.defaultState().pm.minus);
    expect(neu.pm.plus.blitzRekord).toBe(9);
  });
});
test('SSU16: pm ist null', () => { aufJedemWeg({ ...stand20(), pm: null }, neu => expect(neu.pm).toEqual(L.defaultState().pm)); });

test.each([[undefined], [null], [5], [[]]])('SSU17: highScores ist %j, das gilt wie in 2.19 als defekt', kaputt => {
  expect(L.ladeSpielstand(JSON.stringify({ ...stand20(), highScores: kaputt }))).toEqual({ defekt: true, state: null });
});

describe('SSU18, SSU21: echte Spielstände', () => {
  const ORDNER = path.join(__dirname, 'fixtures', 'spielstaende');
  const minus = { 'v17-app-2.15.json': [11, 0], 'v18-app-2.16.json': [11, 0], 'v19-app-2.18.json': [11, 5], 'v20-app-2.19.json': [11, 5] };
  test.each(fs.readdirSync(ORDNER))('%s', datei => {
    const alt = JSON.parse(fs.readFileSync(path.join(ORDNER, datei), 'utf8'));
    const [blitz, marathon] = minus[datei] || [0, 0];
    [lade(alt), ausSicherung({ ...alt, name: 'Mia' })].forEach(s => {
      expect(s.pm.minus.blitzListe).toEqual(blitz ? [frueher(blitz)] : []);
      expect(s.pm.minus.marathonListe).toEqual(marathon ? [frueher(marathon)] : []);
      expect(s.highScores.blitzListe).toEqual(alt.highScores.blitzListe);
      expect(s.xp).toBe(alt.xp);
    });
  });
});

test('SSU19: Jeder Bereich hat eigene leere Listen', () => {
  const s = L.defaultState();
  const alle = BEREICHE.flatMap(b => [s.pm[b].blitzListe, s.pm[b].marathonListe]);
  expect(alle).toEqual(alle.map(() => []));
  expect(new Set(alle).size).toBe(14);
  expect(L.defaultState().pm.plus.blitzListe).not.toBe(s.pm.plus.blitzListe);
});

test('SSU20: Sichern und Holen erhält gefüllte Listen', () => {
  const s = lade(stand20());
  BEREICHE.forEach((b, i) => Object.assign(s.pm[b], { blitzRekord: 20 + i, blitzListe: [am(20 + i), am(5)], marathonRekord: 30 + i, marathonListe: [frueher(30 + i), am(7)] }));
  const p = S.pruefeSicherung(JSON.stringify(S.baueSicherung(s, () => null, { appVersion: '2.20', jetzt: new Date() })));
  expect(p.spielstand.pm).toEqual(s.pm);
});

// Review: Ein Bestwert, der keine ganze Zahl ab 0 ist, darf keinen brauchbaren Eintrag kosten.
test.each([2.5, -3, Infinity, NaN, '12', null])('Unbrauchbarer Bestwert %p: Die Einträge bleiben, der höchste gilt', wert => {
  const s = L.defaultState();
  const liste = [{ score: 12, datum: '05.12.2026' }, { score: 2, datum: '04.12.2026' }];
  Object.assign(s.pm.plus, { blitzRekord: wert, blitzListe: liste, marathonRekord: wert, marathonListe: [] });
  const p = L.migrateState(s).pm.plus;
  expect([p.blitzRekord, p.blitzListe, p.marathonRekord, p.marathonListe]).toEqual([12, liste, 0, []]);
});
