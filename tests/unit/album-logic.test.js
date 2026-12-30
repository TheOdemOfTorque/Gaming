// Dino-Sammelalbum, Regeln und Daten (Spec „Dino-Sammelalbum Design“, A1 bis A10).
const AL = require('../../1x1-trainer/album-logic.js');
const PM = require('../../1x1-trainer/plusminus-logic.js');
const US = require('../../1x1-trainer/unterstufe-logic.js');
const Profil = require('../../1x1-trainer/profil-logic.js');
const { DINOS } = require('../../1x1-trainer/dinos.js');
const L = require('../../1x1-trainer/logic.js');

const TAG1 = '2026-12-27', TAG2 = '2026-12-28', TAG3 = '2026-12-29';
const paket = (key, o = {}) => ({ bereich: 'plus', paket: 'P4', key, ok: true, modus: 'training', tag: TAG1, ...o });
const reihe = (a, b, o = {}) => ({ bereich: 'einmaleins', a, b, ok: true, modus: 'training', tag: TAG1, ...o });
const AUFGABEN = ['2+9', '3+9', '4+9', '5+9', '6+9', '7+9', '8+9', '9+9', '8+5', '8+6', '8+7'];
const spiele = (album, liste, runde = AL.neueRunde()) => { liste.forEach(q => AL.antwort(album, runde, q)); return runde; };
const punkte = (album, id) => (album.faecher[id] ? album.faecher[id].punkte : []);
const inhalte = (klasse, zusatz = []) => Profil.inhalteFuer({ klasse, zusatz }, new Date(2026, 11, 27));
const fach = (n, o = {}) => ({ punkte: Array.from({ length: n }, (_, i) => String(i + 1)), tag: null, heute: 0, da: null, ...o });
const album = faecher => ({ eingefuehrt: false, faecher });

describe('Eier', () => {
  test('Jedes Paket der App und jede Reihe bis 10 hat ein Ei und einen eigenen Dino', () => {
    const erwartet = [...PM.PAKETE.flatMap(p => ['plus:' + p, 'minus:' + p]), ...Array.from({ length: 10 }, (_, i) => 'reihe:' + (i + 1)),
      ...US.BEREICHE.flatMap(b => US.PAKETE_JE_BEREICH[b].map(p => `${b}:${p}`))];
    expect(AL.EIER.map(e => e.id).sort()).toEqual(erwartet.sort());
    const namen = AL.EIER.map(e => DINOS.L[e.zeichnung][e.nr][0]);
    expect(new Set(namen).size).toBe(50);
    expect(Object.values(DINOS.L).flat()).toHaveLength(50);
  });

  test('Sichtbar ist, was die Klasse anbietet, in der Reihenfolge der Klasse', () => {
    const leer = AL.leeresAlbum();
    expect([1, 3, 5].map(k => AL.sichtbareEier(inhalte(k), leer).length)).toEqual([10, 30, 50]);
    expect(AL.sichtbareEier(inhalte(3, ['unterstufe']), leer)[0]).toBe('plus:P1');
    expect(AL.sichtbareEier(inhalte(5), leer)[0]).toBe('quadrat:Q1');
    expect(AL.sichtbareEier(inhalte(null), leer)[0]).toBe('quadrat:Q1');
  });

  test('Volle Eier und Dinos bleiben sichtbar, auch wenn die Klasse sie nicht anbietet', () => {
    const a = album({ 'reihe:7': fach(10), 'plus:P10': fach(10, { da: TAG1 }), 'plus:P9': fach(3, { da: TAG1 }), 'reihe:8': fach(9) });
    const s = AL.sichtbareEier(inhalte(1), a);
    expect(s).toHaveLength(13);
    expect(s).toEqual(expect.arrayContaining(['reihe:7', 'plus:P10', 'plus:P9']));
  });
});

describe('Punkte', () => {
  test('Jede Aufgabe zählt einmal, höchstens 4 je Ei und Tag und 10 insgesamt', () => {
    const a = AL.leeresAlbum();
    spiele(a, [paket('8+5'), paket('8+5')]);
    expect(punkte(a, 'plus:P4')).toEqual(['8+5']);
    for (const [tag, n] of [[TAG1, 4], [TAG2, 8], [TAG3, 10]]) {
      spiele(a, AUFGABEN.map(k => paket(k, { tag })));
      expect(punkte(a, 'plus:P4')).toHaveLength(n);
    }
    expect(a.faecher['plus:P4']).toMatchObject({ tag: TAG3, heute: 2, da: null });
  });

  test('Ein Fehler sperrt die Aufgabe für diese Runde, auch in einem anderen Paket', () => {
    const a = AL.leeresAlbum(), m = o => paket('16-2', { bereich: 'minus', ...o });
    const r = spiele(a, [m({ paket: 'P7', ok: false }), m({ paket: 'P3' })]);
    expect(a.faecher).toEqual({});
    spiele(a, [m({ paket: 'P3' })], AL.neueRunde(JSON.parse(JSON.stringify(r.falsch))));
    expect(a.faecher).toEqual({});
    spiele(a, [m({ paket: 'P3' })]);
    expect(punkte(a, 'minus:P3')).toEqual(['16-2']);
  });

  test('Eine unlesbare Fehlerliste aus der Sicherung gilt als leer', () => {
    for (const alt of [undefined, null, 'x', 5, {}, [null, 3]]) expect(AL.neueRunde(alt).falsch).toEqual([]);
  });

  test('Reihen zählen mal 1 bis mal 10, Blitz zählt nie, Marathon schon', () => {
    const a = AL.leeresAlbum();
    spiele(a, [reihe(7, 0), reihe(7, 11), reihe(11, 3), reihe(7, 4, { modus: 'blitz' })]);
    expect(a.faecher).toEqual({});
    spiele(a, [reihe(7, 4), reihe(7, 4), reihe(7, 5, { modus: 'turnier' })]);
    expect(a.faecher).toEqual({ 'reihe:7': { punkte: ['4', '5'], tag: TAG1, heute: 2, da: null } });
  });
});

describe('Vorhandenen Lernstand umrechnen', () => {
  const s = (n, wrong = 0) => ({ correct: 1, wrong, consecutiveCorrect: n });
  test('Zuletzt richtige Aufgaben zählen für das erste passende Paket, Verdoppeln und Halbieren zusätzlich', () => {
    const state = { pm: { minus: { stats: { '16-2': s(1), '14-7': s(2), '13-6': s(0, 1) } }, plus: { stats: { '10+10': s(1) } }, quadrat: { stats: { 'q:15': s(1) } } } };
    const vorher = JSON.stringify(state), a = AL.umrechnen(state);
    expect(Object.fromEntries(Object.entries(a.faecher).map(([id, f]) => [id, f.punkte])))
      .toEqual({ 'minus:P3': ['16-2'], 'minus:P4': ['14-7'], 'minus:P5': ['14-7'], 'plus:P5': ['10+10'], 'plus:P6': ['10+10'], 'quadrat:Q2': ['q:15'] });
    expect(JSON.stringify(state)).toBe(vorher);
  });

  test('Ohne Tagesmaß, höchstens 10, und am selben Tag sind noch 4 neue Punkte möglich', () => {
    const a = AL.umrechnen({ pm: { plus: { stats: Object.fromEntries(AUFGABEN.map(k => [k, s(1)])) } }, questionStats: { 3: { 1: s(1), 2: s(1), 0: s(1), 11: s(1) } } });
    expect(punkte(a, 'plus:P4')).toHaveLength(10);
    spiele(a, [3, 4, 5, 6, 7].map(b => reihe(3, b)));
    expect(punkte(a, 'reihe:3')).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  test('Mit der Trophäe einer Reihe ist das Ei voll', () => {
    const a = AL.umrechnen({ achievements: ['reihe7', 'reihe12'], questionStats: { 7: { 4: s(0, 1) } } });
    expect(Object.keys(a.faecher)).toEqual(['reihe:7']);
    expect(a.faecher['reihe:7']).toEqual(fach(10));
  });

  test('Kaputte Statistik wirft nicht', () => {
    for (const x of [{}, { pm: null, questionStats: null, achievements: null }, { pm: { plus: null, minus: { stats: { x: null } } }, questionStats: { 3: null } }]) {
      expect(AL.umrechnen(x)).toEqual(AL.leeresAlbum());
    }
  });
});

describe('Laden', () => {
  test('Ein unlesbares Album gilt als nicht vorhanden', () => {
    for (const x of [undefined, null, [], 'x', 7, {}, { faecher: [] }]) expect(AL.ladeAlbum(x)).toBeNull();
  });
  test('Unlesbare Teile fallen heraus, der Rest bleibt', () => {
    const a = AL.ladeAlbum({ eingefuehrt: 1, faecher: { 'plus:P99': fach(2), 'plus:P1': null, 'plus:P2': { punkte: ['a', 'a', 5, 'b'], tag: 'gestern', heute: -3, da: '2026-02-30' },
      'plus:P3': fach(7, { da: TAG1 }), 'plus:P4': fach(30, { tag: TAG1, heute: 99 }), '__proto__x': fach(1) } });
    expect(Object.keys(a.faecher)).toEqual(['plus:P2', 'plus:P3', 'plus:P4']);
    expect(a.faecher['plus:P2']).toEqual({ punkte: ['a', 'b'], tag: null, heute: 0, da: null });
    expect(a.faecher['plus:P3']).toEqual(fach(7, { da: TAG1 }));
    expect(a.faecher['plus:P4'].punkte).toHaveLength(10);
    expect(a.faecher['plus:P4'].heute).toBe(4);
    expect(AL.ladeAlbum(JSON.parse(JSON.stringify(a)))).toEqual(a);
  });
});

describe('Schlüpfen und Anzeige', () => {
  test('Nur ein volles Ei schlüpft, und nur einmal', () => {
    const a = album({ 'plus:P1': fach(9), 'plus:P2': fach(10) });
    expect([AL.schluepfen(a, 'plus:P1', TAG1), AL.schluepfen(a, 'plus:P2', TAG1), AL.schluepfen(a, 'plus:P2', TAG2), AL.schluepfen(a, 'plus:P3', TAG1)]).toEqual([false, true, false, false]);
    expect([a.faecher['plus:P1'].da, a.faecher['plus:P2'].da]).toEqual([null, TAG1]);
  });
  test('Rissstufen', () => { expect([0, 1, 3, 4, 6, 7, 9, 10].map(AL.risse)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]); });
  test('Das nächste Ei hat die meisten Punkte, bei Gleichstand steht es weiter vorn', () => {
    const ids = AL.sichtbareEier(inhalte(3), AL.leeresAlbum());
    expect(AL.naechstesEi(AL.leeresAlbum(), ids)).toBe('plus:P1');
    expect(AL.naechstesEi(album({ 'plus:P1': fach(10, { da: TAG1 }), 'reihe:2': fach(5), 'minus:P2': fach(5) }), ids)).toBe('minus:P2');
    expect(AL.naechstesEi(album({ 'plus:P1': fach(10, { da: TAG1 }) }), ['plus:P1'])).toBeNull();
  });

  const karte = (a, liste, klasse = 3) => AL.karte(a, spiele(a, liste), AL.sichtbareEier(inhalte(klasse), a));
  test('Karte: Riss, wärmer, voll und der Satz zum Tagesmaß', () => {
    const a = AL.leeresAlbum(), p = (von, bis, tag) => AUFGABEN.slice(von, bis).map(k => paket(k, { tag }));
    expect(karte(a, p(0, 1, TAG1))).toEqual({ ei: 'plus:P4', art: 'riss', weitere: 0, satt: false });
    expect(karte(a, p(1, 2, TAG1))).toMatchObject({ art: 'waermer', satt: false });
    expect(karte(a, p(2, 4, TAG1))).toMatchObject({ art: 'riss', satt: true });
    expect(karte(a, p(4, 6, TAG1))).toEqual({ ei: 'plus:P4', art: 'satt', weitere: 0, satt: true });
    expect(karte(a, p(0, 4, TAG1))).toBeNull();
    karte(a, p(4, 8, TAG2));
    expect(karte(a, p(8, 10, TAG3))).toEqual({ ei: 'plus:P4', art: 'voll', weitere: 0, satt: false });
    expect(karte(a, p(10, 11, TAG3))).toBeNull();
  });
  test('Wird das Ei mit dem vierten Punkt des Tages voll, heißt es nicht mehr satt', () => {
    const a = AL.leeresAlbum(), p = (von, bis, tag) => AUFGABEN.slice(von, bis).map(k => paket(k, { tag }));
    karte(a, p(0, 4, TAG1));
    karte(a, p(4, 6, TAG2));
    expect(karte(a, p(6, 10, TAG3))).toEqual({ ei: 'plus:P4', art: 'voll', weitere: 0, satt: false });
  });

  test('Karte bei mehreren Eiern: meiste Punkte, satte Eier zählen nicht als weitere', () => {
    const a = album({ 'plus:P4': fach(4, { tag: TAG1, heute: 4 }), 'reihe:3': fach(5) });
    expect(karte(a, [paket('8+5'), reihe(5, 1), reihe(3, 9), reihe(2, 2)])).toEqual({ ei: 'reihe:3', art: 'waermer', weitere: 2, satt: false });
  });
});

describe('Spielstand', () => {
  test('Das Album kommt mit der Migration als null dazu, der übrige Stand bleibt', () => {
    const alt = { ...L.defaultState(), _version: 19, xp: 321 };
    delete alt.album;
    const neu = L.migrateState(JSON.parse(JSON.stringify(alt)));
    expect([neu._version, neu.album, neu.xp]).toEqual([L.STATE_VERSION, null, 321]);
    expect(L.defaultState().album).toBeNull();
  });

  // Rückweg auf 2.18: Die ältere App setzt die Fassung auf 19 zurück und lässt das Album stehen.
  test('Ein vorhandenes Album übersteht die Umstellung von Fassung 19', () => {
    const mitPunkten = { eingefuehrt: true, faecher: { 'plus:P4': fach(4, { tag: TAG1, heute: 4 }) } };
    const neu = L.migrateState({ ...L.defaultState(), _version: 19, album: JSON.parse(JSON.stringify(mitPunkten)) });
    expect(neu.album).toEqual(mitPunkten);
  });
  test('Die Marathon-Sicherung nimmt die Fehler der Runde mit, eine alte ohne sie bleibt gültig', () => {
    const spiel = { mode: 'turnier', active: true, bereich: 'einmaleins', rechenart: 'mult', inputType: 'tap', lives: 2, answered: true, q: null,
      correct: 1, wrong: 1, combo: 0, maxCombo: 1, xpEarned: 5, score: 10, qCount: 2, difficulty: 1, albumRunde: { falsch: ['reihe:7x4'] } };
    const s = JSON.parse(JSON.stringify(L.marathonSicherung(spiel, 1)));
    expect(s.falsch).toEqual(['reihe:7x4']);
    const g = L.marathonWiederherstellen(s);
    expect(g && g.falsch).toEqual(['reihe:7x4']);
    delete s.falsch;
    expect(L.marathonWiederherstellen(s)).toMatchObject({ falsch: [] });
  });
});

describe('Anzeige im Album', () => {
  test('jedes Ei hat einen kurzen Titel und ein Beispiel, Halbieren heißt nicht Verdoppeln', () => {
    AL.EIER.forEach(e => { expect(e.titel).toMatch(/\S/); expect(e.beispiel).toMatch(/\S/); });
    expect(['plus:P5', 'minus:P5', 'plus:P7', 'minus:P7', 'reihe:7', 'bruchrechnen:R4'].map(id => AL.EI[id].titel))
      .toEqual(['Verdoppeln', 'Halbieren', 'Zweistellig plus einstellig', 'Zweistellig minus einstellig', '7er-Reihe', 'Bruch von einer Zahl']);
    expect(['plus:P4', 'minus:P4', 'reihe:3', 'brueche:B4'].map(id => AL.EI[id].beispiel)).toEqual(['8 + 5', '13 − 6', '3 × 7', '12/18']);
  });

  test('zuletzt geschlüpft: neuester Tag zuerst, am selben Tag der zuletzt geöffnete, auch nach dem Laden', () => {
    const voll = Array.from({ length: 10 }, (_, i) => 'x' + i);
    let album = { eingefuehrt: true, faecher: {} };
    ['plus:P1', 'plus:P2', 'plus:P3', 'plus:P4'].forEach(id => { album.faecher[id] = { punkte: voll.slice(), tag: null, heute: 0, da: null }; });
    AL.schluepfen(album, 'plus:P3', '2026-12-28');
    AL.schluepfen(album, 'plus:P2', '2026-12-27');
    AL.schluepfen(album, 'plus:P1', '2026-12-28');
    album = AL.ladeAlbum(JSON.parse(JSON.stringify(album)));
    expect(AL.zuletztGeschluepft(album)).toEqual(['plus:P1', 'plus:P3', 'plus:P2']);
  });

  test.each([[1, 'etwa 1 m, mit Schwanz', null, 0], [2, 'etwa 2 m, wie ein Bett', 'bett', 1], [3, 'etwa 3 m, wie 2 Betten', 'bett', 2],
    [4.5, 'etwa 4,5 m, wie ein Auto', 'auto', 1], [9, 'etwa 9 m, wie 2 Autos', 'auto', 2], [30, 'etwa 30 m, wie 7 Autos', 'auto', 7],
  ])('Länge %s m', (m, text, art, anzahl) => expect(AL.laenge(m)).toEqual({ text, art, anzahl }));
});

test('Karte nach Mitternacht: Ein Ei von gestern ist nicht mehr satt', () => {
  const album = AL.leeresAlbum(), runde = AL.neueRunde(), ids = ['plus:P4'];
  const gib = (key, tag) => AL.antwort(album, runde, { bereich: 'plus', paket: 'P4', key, ok: true, modus: 'turnier', tag });
  ['a', 'b', 'c', 'd', 'e'].forEach(key => gib(key, '2027-01-10'));
  expect(AL.karte(album, runde, ids, '2027-01-10')).toMatchObject({ satt: true });
  expect(AL.karte(album, runde, ids, '2027-01-11')).toMatchObject({ satt: false });
  const nurSatt = AL.neueRunde();
  AL.antwort(album, nurSatt, { bereich: 'plus', paket: 'P4', key: 'f', ok: true, modus: 'turnier', tag: '2027-01-10' });
  expect(AL.karte(album, nurSatt, ids, '2027-01-10')).toMatchObject({ art: 'satt' });
  expect(AL.karte(album, nurSatt, ids, '2027-01-11')).toBeNull();
});
