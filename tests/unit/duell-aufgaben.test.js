// Duell mit gleichen Aufgaben (Spec „Duell mit gleichen Aufgaben Design“, D1 bis D14).
// Den Aufgabenumfang bestimmt das herausfordernde Kind: Was es im Blitz wirklich gespielt hat, geht
// mit und gilt beim Annehmen statt der eigenen Einstellungen.
const { blitzRundenCfg, duellRundenCfg, duellUmfangText, blitzUmfang, getMaxReihe, getMaxFactor,
        buildChallengePayload, defaultState, defaultSettings } = require('../../1x1-trainer/logic.js');
const { inhalteFuer } = require('../../1x1-trainer/profil-logic.js');
const { neueUmgebung } = require('./helfer/worker-d1');

const DEZ = new Date(2026, 11, 28, 12), FEB = new Date(2027, 1, 1, 12);
const einmaleins = (klasse, datum = DEZ) => inhalteFuer({ klasse, zusatz: [] }, datum).einmaleins;
const settings = (over = {}) => ({ ...defaultSettings(), ...over });
const ALLE = { alleReihen: true, reihen: [], rechenart: 'mult' };

describe('blitzRundenCfg: was im Blitz wirklich gespielt wird', () => {
  test('D1: Klasse 2 im 1. Halbjahr, „Alle Reihen“ heißt Kernreihen', () => {
    expect(blitzRundenCfg(ALLE, settings(), einmaleins(2)))
      .toEqual({ alleReihen: false, reihen: [1, 2, 5, 10], rechenart: 'mult', grosses1x1: false });
  });
  test('D2: früher gespeicherte Reihen außerhalb der Klasse fallen weg', () => {
    const cfg = (reihen) => blitzRundenCfg({ alleReihen: false, reihen, rechenart: 'mult' }, settings(), einmaleins(2));
    expect(cfg([7, 5]).reihen).toEqual([5]);
    expect(cfg([7]).reihen).toEqual([1, 2, 5, 10]);
    expect(cfg([7]).alleReihen).toBe(false);
  });
  test.each(['gemischt', 'div'])('D3: Klasse 2 mit gespeicherter Rechenart „%s“ spielt nur Mal', (rechenart) => {
    expect(blitzRundenCfg({ ...ALLE, rechenart }, settings(), einmaleins(2)).rechenart).toBe('mult');
    expect(blitzRundenCfg(ALLE, settings({ rechenart }), einmaleins(2)).rechenart).toBe('mult');
  });
  test('D6: großes 1×1 mit der größten Zahl je Reihe von 1 bis 20', () => {
    const s = settings({ grosses1x1: true });
    s.reiheMax[17] = 12;
    const cfg = blitzRundenCfg(ALLE, s, einmaleins(4));
    expect(cfg).toEqual({ alleReihen: true, reihen: [], rechenart: 'mult', grosses1x1: true,
      reiheMax: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, i + 1 === 17 ? 12 : 20])) });
  });
  test('D7: Klasse 2 im 2. Halbjahr spielt alle Reihen', () => {
    expect(blitzRundenCfg(ALLE, settings(), einmaleins(2, FEB)))
      .toEqual({ alleReihen: true, reihen: [], rechenart: 'mult', grosses1x1: false });
  });
  test('Klasse 4: gewählte Reihen bleiben in ihrer Reihenfolge, die feste Rechenart geht vor', () => {
    const blitz = { alleReihen: false, reihen: [7, 3], rechenart: 'gemischt' };
    expect(blitzRundenCfg(blitz, settings(), einmaleins(4)))
      .toEqual({ alleReihen: false, reihen: [7, 3], rechenart: 'gemischt', grosses1x1: false });
    expect(blitzRundenCfg(blitz, settings({ rechenart: 'div' }), einmaleins(4)).rechenart).toBe('div');
  });
  test('D16: leere Auswahl heißt alle Reihen, in Klasse 2 die Kernreihen', () => {
    const leer = { alleReihen: false, reihen: [], rechenart: 'mult' };
    expect(blitzRundenCfg(leer, settings(), einmaleins(4))).toEqual({ ...ALLE, grosses1x1: false });
    expect(blitzRundenCfg(leer, settings(), einmaleins(2)).reihen).toEqual([1, 2, 5, 10]);
  });
  test('D18: gespeicherte Reihe 15 ohne großes 1×1 gilt weiter, der zweite Faktor höchstens 10', () => {
    const cfg = blitzRundenCfg({ alleReihen: false, reihen: [15], rechenart: 'mult' }, settings(), einmaleins(4));
    expect(cfg).toEqual({ alleReihen: false, reihen: [15], rechenart: 'mult', grosses1x1: false });
    expect(getMaxFactor(cfg, 15)).toBe(10);
    expect(duellUmfangText(cfg)).toBe('Reihen: 15');
  });
  test('gibt eigene Kopien zurück und ändert die Einstellungen nicht', () => {
    const blitz = { alleReihen: false, reihen: [7, 3], rechenart: 'mult' }, s = settings({ grosses1x1: true });
    const vorher = JSON.stringify([blitz, s]);
    const cfg = blitzRundenCfg(blitz, s, einmaleins(4));
    cfg.reihen.push(9); cfg.reiheMax[1] = 11;
    expect(JSON.stringify([blitz, s])).toBe(vorher);
  });
});

describe('duellRundenCfg: angenommenes Duell', () => {
  test('D8: die Rechenart kommt aus dem Duell, auch wenn das Kind selbst eine feste eingestellt hat', () => {
    expect(duellRundenCfg({ ...ALLE, rechenart: 'gemischt' }, { ...settings(), rechenart: 'mult' }).rechenart).toBe('gemischt');
  });

  const gross = () => { const s = settings({ grosses1x1: true }); s.reiheMax[3] = 15; return s; };
  test('D4: kleines 1×1 des Duells gilt auch bei eigenem großen 1×1', () => {
    const cfg = duellRundenCfg({ ...ALLE, grosses1x1: false }, gross());
    expect(cfg).toEqual({ ...ALLE, grosses1x1: false });
    expect(getMaxReihe(cfg)).toBe(10);
    expect(getMaxFactor(cfg, 7)).toBe(10);
  });
  test('D5/D6: großes 1×1 und größte Zahlen des Duells gelten statt der eigenen', () => {
    const cfg = duellRundenCfg({ ...ALLE, grosses1x1: true, reiheMax: { 17: 12 } }, settings());
    expect(getMaxReihe(cfg)).toBe(20);
    expect(getMaxFactor(cfg, 17)).toBe(12);
    expect(getMaxFactor(cfg, 3)).toBe(20);
  });
  test('D12: ohne grosses1x1 (altes Duell) gelten die eigenen Einstellungen', () => {
    const cfg = duellRundenCfg(ALLE, gross());
    expect(getMaxReihe(cfg)).toBe(20);
    expect(getMaxFactor(cfg, 3)).toBe(15);
    expect(getMaxReihe(duellRundenCfg(ALLE, settings()))).toBe(10);
  });
  test.each([['"ja"', 'ja'], ['1', 1], ['null', null]])('D13: grosses1x1 %s zählt als fehlend', (_, wert) => {
    expect(duellRundenCfg({ ...ALLE, grosses1x1: wert, reiheMax: { 3: 11 } }, gross())).toEqual(duellRundenCfg(ALLE, gross()));
    expect(duellRundenCfg({ ...ALLE, grosses1x1: wert }, settings()).grosses1x1).toBe(false);
  });
  test('D13: kaputte größte Zahlen gelten als 20, die Grenzen 10 und 20 bleiben', () => {
    const cfg = duellRundenCfg({ ...ALLE, grosses1x1: true,
      reiheMax: { 14: 10, 15: 9, 16: 12.5, 17: 999, 18: 'x', 19: '12', 20: null } }, settings());
    expect([14, 15, 16, 17, 18, 19, 20].map(r => getMaxFactor(cfg, r))).toEqual([10, 20, 20, 20, 20, 20, 20]);
    [null, 'x', 5].forEach(reiheMax =>
      expect(getMaxFactor(duellRundenCfg({ ...ALLE, grosses1x1: true, reiheMax }, settings()), 17)).toBe(20));
  });
  test.each([
    [['x', 99, null, 7], false, [7]], [[0, 1, 20, 21, 2.5, '3'], false, [1, 20]], [[10, 2], false, [10, 2]],
    [['x', 99, null], true, []], [[], true, []], [undefined, true, []], ['7', true, []], [{ 0: 7 }, true, []],
  ])('D13: reihen %j: es zählen nur ganze Zahlen von 1 bis 20, sonst alle Reihen', (reihen, alleReihen, erwartet) => {
    const roh = { alleReihen: false, reihen, rechenart: 'mult', grosses1x1: false };
    expect(duellRundenCfg(roh, settings())).toEqual({ alleReihen, reihen: erwartet, rechenart: 'mult', grosses1x1: false });
    expect(duellUmfangText(roh)).toBe(alleReihen ? 'alle Reihen, kleines 1×1' : `Reihen: ${erwartet.join(', ')}`);
  });
  test('ohne Angaben zum Duell null, fehlende Felder wie bisher', () => {
    expect(duellRundenCfg(null, settings())).toBeNull();
    expect(duellRundenCfg({}, settings())).toEqual({ ...ALLE, grosses1x1: false });
  });
});

describe('D11: Umfang für die Rangliste kommt aus der gespielten Runde', () => {
  test('klein, gross und einzelne Reihen', () => {
    const eigeneGross = settings({ grosses1x1: true });
    expect(blitzUmfang(duellRundenCfg({ ...ALLE, grosses1x1: false }, eigeneGross))).toBe('klein');
    expect(blitzUmfang(duellRundenCfg({ ...ALLE, grosses1x1: true }, settings()))).toBe('gross');
    expect(blitzUmfang(duellRundenCfg({ alleReihen: false, reihen: [3], rechenart: 'mult', grosses1x1: true }, settings()))).toBeNull();
  });
});

describe('D9: Umfang vor dem Annehmen', () => {
  test.each([
    [{ alleReihen: true, grosses1x1: false }, 'alle Reihen, kleines 1×1'],
    [{ alleReihen: true, grosses1x1: true }, 'alle Reihen, großes 1×1'],
    [{ alleReihen: false, reihen: [1, 2, 5, 10], grosses1x1: false }, 'Reihen: 1, 2, 5, 10'],
    [{ alleReihen: false, reihen: [3, 7], grosses1x1: true }, 'Reihen: 3, 7, großes 1×1'],
    [{ alleReihen: true }, 'alle Reihen'],
    [{ alleReihen: false, reihen: [3, 7] }, 'Reihen: 3, 7'],
    [{ alleReihen: true, grosses1x1: 'ja' }, 'alle Reihen'],
    [{ alleReihen: false, reihen: [3, '<b>x</b>'], grosses1x1: false }, 'Reihen: 3'],
  ])('%j', (cfg, text) => expect(duellUmfangText(cfg)).toBe(text));
});

test('buildChallengePayload verschickt genau den gespielten Umfang', () => {
  const s = defaultState();
  s.blitzConfig = { alleReihen: true, reihen: [], rechenart: 'gemischt' };
  const gespielt = blitzRundenCfg(s.blitzConfig, s.settings, einmaleins(2));
  expect(buildChallengePayload(s, 10, 2, 'Ben', gespielt).reihenConfig)
    .toEqual({ alleReihen: false, reihen: [1, 2, 5, 10], rechenart: 'mult', grosses1x1: false });
});

test('D14: der Server gibt grosses1x1 und reiheMax ein- und ausgehend unverändert zurück', async () => {
  const { anfrage, db } = neueUmgebung();
  db.prepare("INSERT INTO groups (id, code, name, admin_pin_hash, created_at) VALUES ('g1','TEST-0001','Test','admin',0)").run();
  const beitreten = async (nickname) => ({ 'X-Player-Token':
    (await anfrage('POST', '/api/players/join', { groupCode: 'TEST-0001', nickname, pinHash: 'p' })).body.token });
  const anna = await beitreten('Anna'), ben = await beitreten('Ben');
  const s = settings({ grosses1x1: true });
  s.reiheMax[17] = 12;
  const reihenConfig = blitzRundenCfg(ALLE, s, einmaleins(4));
  await anfrage('POST', '/api/challenges',
    { challengedNickname: 'Ben', seed: 1, seedDate: '2026-12-28', score: 10, correctCount: 1, reihenConfig }, anna);
  const eingehend = (await anfrage('GET', '/api/challenges/pending', undefined, ben)).body.challenges;
  const ausgehend = (await anfrage('GET', '/api/challenges/outgoing', undefined, anna)).body.challenges;
  expect(eingehend.map(c => c.reihen_config)).toEqual([reihenConfig]);
  expect(ausgehend.map(c => c.reihen_config)).toEqual([reihenConfig]);
});
