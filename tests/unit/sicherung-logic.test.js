// Spielstand sichern und wiederherstellen (Spec „Spielstand sichern und wiederherstellen Design“, S1 bis S8, W1 bis W12).
const S = require('../../1x1-trainer/sicherung-logic.js');
const { defaultState, migrateState, STATE_VERSION, marathonSchluessel } = require('../../1x1-trainer/logic.js');
const { HEIL, stand19 } = require('../helfer/defekte-spielstaende.js');
const { voll, speicherVoll, marathon } = require('../helfer/sicherung-stand.js');

const JETZT = new Date('2026-12-28T10:00:00.000Z');
const lies = plaetze => k => (k in plaetze ? plaetze[k] : null);
const baue = (stand = voll(), plaetze = speicherVoll()) => S.baueSicherung(stand, lies(plaetze), { appVersion: '2.18', jetzt: JETZT });
const datei = (aenderung = {}, stand = {}) => { const s = baue(); return JSON.stringify({ ...s, ...aenderung, spielstand: { ...s.spielstand, ...stand } }); };
const ohne = (obj, k) => { const o = { ...obj }; delete o[k]; return o; };

describe('Sichern', () => {
  test('S2: Aufbau der Datei', () => {
    const s = baue();
    expect(Object.keys(s).sort()).toEqual(['appVersion', 'art', 'erstellt', 'inGruppe', 'invader', 'knobel', 'marathons', 'spielstand', 'version', 'zahlenjagd']);
    expect(s).toMatchObject({ art: 'rechenheld-sicherung', version: 1, appVersion: '2.18', erstellt: '2026-12-28T10:00:00.000Z', inGruppe: false });
    expect(Object.keys(s.marathons).sort()).toEqual(['einmaleins', 'plus']);
    expect(Object.keys(s.invader)).toEqual(['0', '3']);
    expect(s.spielstand).toEqual(ohne(voll(), 'mp'));
  });

  test('fehlende und unbrauchbare Teile kommen nicht in die Datei', () => {
    const s = baue(voll(), { henry_knobel: 'kaputt', henry_zahlenjagd: '[]', hiscores_0: '{}', henry_marathon: '{"v":1}' });
    expect(Object.keys(s)).not.toEqual(expect.arrayContaining(['knobel']));
    expect('zahlenjagd' in s).toBe(false);
    expect(s.marathons).toEqual({});
    expect(s.invader).toEqual({});
  });

  test.each([['Mia', 'Rechenheld-Mia-2026-12-28.txt'], ['Jörg-Uwe 2', 'Rechenheld-Jörg-Uwe2-2026-12-28.txt'],
    ['Jo\u0308rg', 'Rechenheld-Jörg-2026-12-28.txt'], ['🦄/..', 'Rechenheld-2026-12-28.txt'], ['../../x', 'Rechenheld-x-2026-12-28.txt'], ['Ä ß', 'Rechenheld-Äß-2026-12-28.txt']])(
    'S2: Dateiname für %s', (name, erwartet) => { expect(S.dateiname(name, new Date(2026, 11, 28, 23, 30))).toBe(erwartet); });
  // 0:30 Uhr in Berlin (npm run test:unit stellt die Zeitzone) ist in Weltzeit noch der Vortag.
  test('S2: Der Dateiname nennt den Tag in Ortszeit', () => { expect(S.dateiname('Mia', new Date(2026, 11, 28, 0, 30))).toBe('Rechenheld-Mia-2026-12-28.txt'); });

  test('S3: nichts aus der Gruppe steht in der Datei, auch kein künftiges Feld', () => {
    const mp = {};
    [...Object.keys(defaultState().mp), 'spaeterNeu'].forEach((k, i) => { mp[k] = 'GEHEIM-' + i; });
    mp.enabled = true;
    const text = JSON.stringify(baue({ ...voll(), mp }));
    expect(text).not.toMatch(/GEHEIM-/);
    expect(text).not.toMatch(/token|pinHash|groupCode|nickname|pendingUploads|"mp"/);
    expect(JSON.parse(text).inGruppe).toBe(true);
  });

  test('S7: der übergebene Stand bleibt unverändert', () => {
    const stand = voll();
    baue(stand);
    expect(stand).toEqual(voll());
  });

  test.each([[undefined, 0], [12.5, 12], [-3, 0], ['7', 0], [NaN, 0]])('S7: xp %s wird %s und die Datei angenommen', (xp, erwartet) => {
    const p = S.pruefeSicherung(JSON.stringify(baue({ ...voll(), xp })));
    expect(p.spielstand.xp).toBe(erwartet);
  });
});

describe('Prüfen', () => {
  const fehler = t => S.pruefeSicherung(t).fehler;
  test.each([
    ['leer', ''], ['kein JSON', '\u0089PNG'], ['abgeschnitten', datei().slice(0, 200)], ['null', 'null'], ['Liste', '[]'],
    ['ohne art', datei({ art: undefined })], ['ohne spielstand', JSON.stringify(ohne(baue(), 'spielstand'))], ['spielstand Liste', JSON.stringify({ ...baue(), spielstand: [] })],
    ['Name fehlt', datei({}, { name: undefined })], ['Name leer', datei({}, { name: '  ' })], ['Name Zahl', datei({}, { name: 5 })],
    ['xp fehlt', datei({}, { xp: undefined })], ['xp Text', datei({}, { xp: '5' })], ['xp negativ', datei({}, { xp: -1 })], ['xp Komma', datei({}, { xp: 1.5 })],
    ['xp unendlich', datei({}, { xp: 777 }).replace('777', '1e999')],
    ['erstellt fehlt', datei({ erstellt: undefined })], ['erstellt Unsinn', datei({ erstellt: 'gestern' })], ['erstellt Zahl', datei({ erstellt: 5 })],
    ['version fehlt', datei({ version: undefined })], ['version Text', datei({ version: '1' })],
    ['_version fehlt', datei({}, { _version: undefined })], ['_version 0', datei({}, { _version: 0 })], ['_version Komma', datei({}, { _version: 18.5 })],
    ['ohne settings', datei({}, { settings: undefined })],
    ['Umwandeln bricht ab', JSON.stringify({ ...baue(), spielstand: ohne(ohne({ ...voll(), _version: 3 }, 'mp'), 'blitzConfig') })],
  ])('W4 keine Sicherung: %s', (_, text) => { expect(fehler(text)).toBe('keine'); });

  test.each([[{ version: 2 }, {}], [{}, { _version: STATE_VERSION + 1 }], [{ version: 2 }, { _version: STATE_VERSION + 1, name: undefined }]])(
    'W5 neuere Version %#', (a, s) => { expect(fehler(datei(a, s))).toBe('neuer'); });

  test('W4: unbrauchbare Einträge in den Rekordlisten fallen weg, die übrigen bleiben', () => {
    const gut = { score: 9, rechenart: 'mult', inputType: 'tap', datum: '01.12.2026' };
    const liste = [null, gut, 5, 'x', [], {}, { score: 'viele' }];
    const stand = voll();
    Object.assign(stand.highScores, { blitzListe: liste, marathonListe: liste });
    const p = S.pruefeSicherung(JSON.stringify({ ...S.baueSicherung(voll(), () => null, { appVersion: '2.18', jetzt: new Date() }), spielstand: stand }));
    expect(p.fehler).toBeUndefined();
    expect([p.spielstand.highScores.blitzListe, p.spielstand.highScores.marathonListe]).toEqual([[{ score: 21, datum: null }, gut], [gut]]);
  });

  test('W4: mp aus der Datei wird verworfen, fehlende Vorauswahl ergänzt', () => {
    const p = S.pruefeSicherung(datei({}, { mp: { enabled: true, token: 'fremd' }, blitzConfig: undefined }));
    expect(p.fehler).toBeUndefined();
    expect(p.spielstand.mp).toEqual(defaultState().mp);
    expect(p.spielstand.blitzConfig).toEqual(defaultState().blitzConfig);
  });

  test.each(Object.keys(HEIL))('W6: echter Stand %s wie beim App-Update', v => {
    const alt = JSON.parse(HEIL[v]);
    const p = S.pruefeSicherung(JSON.stringify({ ...baue(), spielstand: { ...ohne(alt, 'mp'), name: 'Mia', xp: alt.xp || 0 } }));
    expect(ohne(p.spielstand, 'mp')).toEqual(ohne(migrateState({ ...JSON.parse(HEIL[v]), name: 'Mia', xp: alt.xp || 0 }), 'mp'));
  });

  test('W8, W8a: unbrauchbare Teile fallen weg, der Rest bleibt', () => {
    const p = S.pruefeSicherung(datei({ marathons: { plus: marathon('plus'), minus: { v: 1 }, quatsch: marathon('plus') }, knobel: [], zahlenjagd: 'x', invader: { 0: [{ name: 'A', score: 1 }], 1: 'x', 2: [null], 7: [] } }));
    const pl = S.plaetze(p);
    expect(JSON.parse(pl[marathonSchluessel('plus')])).toEqual({ ...marathon('plus'), spaeter: true });
    ['einmaleins', 'minus'].forEach(b => expect(pl[marathonSchluessel(b)]).toBeNull());
    expect([pl.henry_knobel, pl.henry_zahlenjagd, pl.hiscores_1, pl.hiscores_2, pl.hiscores_3]).toEqual([null, null, null, null, null]);
    expect(JSON.parse(pl.hiscores_0)).toEqual([{ name: 'A', score: 1 }]);
    expect(Object.keys(pl)).not.toEqual(expect.arrayContaining(['hiscores_7']));
    expect(Object.keys(pl).filter(k => /_ui|sb_settings|quatsch/.test(k))).toEqual([]);
  });

  test('ein Marathon unter falschem Bereich fällt weg', () => {
    const pl = S.plaetze(S.pruefeSicherung(datei({ marathons: { minus: marathon('plus') } })));
    expect(pl[marathonSchluessel('minus')]).toBeNull();
  });

  test.each([
    ['trainedReihen', { trainedReihen: 5 }, p => p.trainedReihen, []],
    ['settings', { settings: {} }, p => p.settings, defaultState().settings],
    ['profil fehlt', { profil: undefined }, p => p.profil, defaultState().profil],
    ['profil.zusatz', { profil: { ...voll().profil, zusatz: 'x' } }, p => p.profil.zusatz, []],
    ['blitzListe', { highScores: { ...voll().highScores, blitzListe: {} } }, p => p.highScores.blitzListe, [{ score: 21, datum: null }]],
    ['pm', { pm: { plus: null } }, p => p.pm, defaultState().pm],
    ['achievements', { achievements: null }, p => p.achievements, []],
    ['diamonds', { diamonds: '3' }, p => p.diamonds, 0],
  ])('W4: %s mit falscher Art wird ergänzt, damit die App damit startet', (_, stand, lies, erwartet) => {
    const p = S.pruefeSicherung(datei({}, stand));
    expect(lies(p.spielstand)).toEqual(erwartet);
    expect(p.spielstand.xp).toBe(1450);
  });

  test('W12: __proto__ und constructor richten nichts an, der Name wird auf 20 Zeichen gekürzt', () => {
    const text = datei({}, { name: '<img src=x onerror="window.__xss=1">' }).replace('"questionStats":{', '"questionStats":{"__proto__":{"boese":1},"constructor":{"boese":1},');
    const p = S.pruefeSicherung(text);
    expect({}.boese).toBeUndefined();
    expect(p.spielstand.questionStats.boese).toBeUndefined();
    expect(p.spielstand.name).toBe('<img src=x onerror="');
    expect(S.pruefeSicherung(datei({}, { name: 'a'.repeat(19) + '🦄' })).spielstand.name).toBe('a'.repeat(19));
  });
});

test('W1: Rundreise mit 200 zufällig gefüllten Ständen', () => {
  let saat = 7;
  const z = n => { saat = (saat * 16807) % 2147483647; return saat % n; };
  for (let i = 0; i < 200; i++) {
    const stand = { ...voll(), name: 'Kind ' + i, xp: z(99999), stars: z(20), streak: z(400), trainedReihen: [z(10) + 1] };
    for (let k = 0; k < 20; k++) stand.questionStats[z(20) + 1] = { [z(20)]: { correct: z(50), wrong: z(9), consecutiveCorrect: z(8) } };
    const sp = speicherVoll();
    const p = S.pruefeSicherung(JSON.stringify(baue(stand, sp)));
    expect(ohne(p.spielstand, 'mp')).toEqual({ ...ohne(stand, 'mp'), _version: defaultState()._version });
    const pl = S.plaetze(p);
    ['henry_knobel', 'henry_zahlenjagd', 'hiscores_0', 'hiscores_3'].forEach(k => expect(JSON.parse(pl[k])).toEqual(JSON.parse(sp[k])));
  }
});

describe('W9: Gruppe', () => {
  const MP = { ...defaultState().mp, enabled: true, nickname: 'Mia7', groupCode: 'ABC', token: 't', pendingUploads: [{ a: 1 }] };
  const geraet = (name, angemeldet) => ({ ...stand19(), name, mp: angemeldet ? MP : defaultState().mp });
  test.each([
    ['Mia', true, true, 'bleibt', false], ['Mia', true, false, 'bleibt', false],
    ['Ben', true, true, 'leer', true], ['Ben', true, false, 'leer', true],
    ['Mia', false, true, 'leer', true], ['Mia', false, false, 'leer', false],
    ['Ben', false, true, 'leer', true], ['Ben', false, false, 'leer', false],
  ])('Gerät %s, angemeldet %s, Sicherung inGruppe %s', (name, angemeldet, inGruppe, mp, neuAnmelden) => {
    const p = S.pruefeSicherung(datei({ inGruppe }));
    const r = S.gruppeNachHolen(p, geraet(name, angemeldet));
    expect(r).toEqual({ mp: mp === 'bleibt' ? MP : defaultState().mp, neuAnmelden });
  });
});

describe('Mit Freunden, aber ohne Gruppe (Freundes-Code)', () => {
  const mp = { ...defaultState().mp, enabled: true, nickname: 'Ben', groupCode: null, token: 't', freunde: {} };
  test('die Datei nennt keine Gruppe', () => expect(baue({ ...voll(), mp }).inGruppe).toBe(false));
  test('nach dem Holen für ein anderes Kind keine Aufforderung zur Gruppe', () => {
    const p = S.pruefeSicherung(datei({ inGruppe: false }));
    expect(S.gruppeNachHolen(p, { ...stand19(), name: 'Mia', mp })).toEqual({ mp, neuAnmelden: false });
    expect(S.gruppeNachHolen(p, { ...stand19(), name: 'Ben', mp })).toEqual({ mp: defaultState().mp, neuAnmelden: false });
  });
});

describe('W7: alles oder nichts', () => {
  const speicher = (inhalt, scheitertBei = Infinity) => {
    const m = new Map(Object.entries(inhalt));
    let n = 0;
    return { getItem: k => (m.has(k) ? m.get(k) : null), removeItem: k => m.delete(k),
      setItem: (k, v) => { if (++n === scheitertBei) throw new Error('voll'); m.set(k, v); }, alles: () => Object.fromEntries(m) };
  };
  const ALT = { a: '1', b: '2', fremd: 'x' }, NEU = { a: '10', b: null, c: '30', d: '40' };
  test('klappt', () => {
    const s = speicher(ALT);
    expect(S.schreibeAlles(s, NEU)).toBe(true);
    expect(s.alles()).toEqual({ a: '10', c: '30', d: '40', fremd: 'x' });
  });
  test.each([1, 2, 3])('scheitert beim %i. Schreiben: alles wie vorher', n => {
    const s = speicher(ALT, n);
    expect(S.schreibeAlles(s, NEU)).toBe(false);
    expect(s.alles()).toEqual(ALT);
  });
});
