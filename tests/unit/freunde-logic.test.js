// Spec „Freundes-Code Design“: Regeln der App ohne Oberfläche (Teile von FA3, FA4, FA6, FA8, FA9, FA26 und FA27).
const F = require('../../1x1-trainer/freunde-logic.js');

describe('Eingabe unter „Code eingeben“ (FC8b, FC30)', () => {
  test.each(['RW4K7PXM', 'rw4k7pxm', 'RW4K-7PXM', ' rw4k 7pxm ', 'RW4K–7PXM'])('%s ist ein ganzer Code', text => {
    expect(F.liesCode(text)).toEqual({ art: 'ganz', code: 'RW4K7PXM' });
  });
  test('leer und unvollständig', () => {
    expect(F.liesCode('')).toEqual({ art: 'teil', code: '' });
    expect(F.liesCode('rw4-')).toEqual({ art: 'teil', code: 'RW4' });
  });
  test.each(['0', '1', 'O', 'I', 'o', 'i'])('%s gibt es nicht, der Rest bleibt stehen', z => {
    expect(F.liesCode('RW4K7PX' + z)).toEqual({ art: 'zeichen', code: 'RW4K7PX' });
  });
  test('neun Zeichen gehen nie als ganzer Code durch', () => {
    expect(F.liesCode('RW4K7PXM2')).toEqual({ art: 'zulang', code: 'RW4K7PXM' });
  });
  test.each(['K7MP4XRT9WHC3FJN', 'K7MP-4XRT-9WHC-3FJN', 'k7mp-4xrt-9whc-3fjn', 'K7MP 4XRT 9WHC 3FJN', ' k7mp4xrt 9whc3fjn\n'])(
    'Eltern-Code %j wird erkannt und nicht behalten', text => expect(F.liesCode(text)).toEqual({ art: 'eltern', code: '' }));
  test('auch mit einem Tippfehler', () => expect(F.liesCode('K7MP-4XRT-9WHC-3FJ0').art).toBe('eltern'));
});

test('Eltern-Code in Viererblöcken', () => {
  expect(F.bloecke('K7MP4XRT9WHC3FJN')).toEqual(['K7MP', '4XRT', '9WHC', '3FJN']);
  expect(F.elternEingabe('k7mp4xrt 9whc3fjnXY')).toBe('K7MP-4XRT-9WHC-3FJN');
  expect(F.elternEingabe('k7mp4')).toBe('K7MP-4');
});

describe('Fehlertexte beim Einlösen (FC9, FC11, FC12)', () => {
  test.each([
    [404, 'code_ungueltig', 'Dieser Code gilt nicht. Frag nach einem neuen.'],
    [409, 'eigener_code', 'Das ist dein eigener Code. Gib ihn einem Freund.'],
    [409, 'schon_befreundet', 'Ihr seid schon Freunde.'],
    [409, 'liste_voll', 'Mehr als 20 Freunde gehen nicht.'],
    [429, undefined, 'Gerade wurden zu viele falsche Codes eingetippt. Warte 15 Minuten und versuch es dann noch einmal.'],
    [0, undefined, 'Dafür brauchst du Internet.'],
    [404, undefined, 'Das hat nicht geklappt. Versuch es später nochmal.'],
    [503, undefined, 'Das hat nicht geklappt. Versuch es später nochmal.'],
    [409, undefined, 'Das hat nicht geklappt. Versuch es später nochmal.'],
  ])('%s %s', (status, code, text) => expect(F.einloeseText(status, code)).toBe(text));
});

describe('Zeiten', () => {
  const am = (...a) => Math.floor(new Date(...a).getTime() / 1000);
  test('Gültigkeit des eigenen Codes', () => {
    const jetzt = am(2027, 1, 1, 15, 20);
    expect(F.giltText(am(2027, 1, 2, 15, 20), jetzt)).toBe('Gilt bis morgen, 15:20 Uhr, für einen Freund.');
    expect(F.giltText(am(2027, 1, 1, 23, 5), jetzt)).toBe('Gilt bis heute, 23:05 Uhr, für einen Freund.');
    expect(F.giltText(am(2027, 2, 1, 9, 0), am(2027, 1, 28, 9, 0))).toBe('Gilt bis morgen, 9:00 Uhr, für einen Freund.');
  });
  test('Freunde seit', () => {
    expect(F.seitText(am(2027, 0, 3), am(2027, 1, 1))).toBe('Freunde seit 3. Januar');
    expect(F.seitText(am(2026, 11, 3), am(2027, 1, 1))).toBe('Freunde seit 3. Dezember 2026');
    expect(F.seitText(am(2027, 1, 1, 8), am(2027, 1, 1, 20))).toBe('Freunde seit heute');
  });
});

describe('gemerkter eigener Code (FC8a)', () => {
  const code = { code: 'RW4K7PXM', gueltigBis: 1000 };
  test('gilt, solange der Server dasselbe Ende nennt', () => expect(F.eigenerCode(code, 1000, 900)).toEqual(code));
  test.each([
    ['benutzt', code, null, 900], ['auf einem anderen Gerät ersetzt', code, 2000, 900],
    ['abgelaufen', code, 1000, 1000], ['keiner gemerkt', null, 1000, 900],
  ])('%s: weg', (_, c, bis, jetzt) => expect(F.eigenerCode(c, bis, jetzt)).toBeNull());
  test('ohne Auskunft vom Server zählt nur das Ende', () => {
    expect(F.eigenerCode(code, undefined, 900)).toEqual(code);
    expect(F.eigenerCode(code, undefined, 1000)).toBeNull();
  });
});

describe('was für das Kind gilt (FC29, FC31)', () => {
  const mp = (o = {}) => ({ enabled: true, nickname: 'Ben', token: 'k1:5:x', groupCode: null, ...o });
  test.each([
    ['ohne beides', { enabled: false, nickname: null, token: null, groupCode: null }, false, false, false],
    ['nur Gruppe', mp({ groupCode: 'EINS-0001' }), true, false, false],
    ['nur Freunde', mp({ freunde: {} }), false, true, false],
    ['beides', mp({ groupCode: 'EINS-0001', freunde: {} }), true, true, false],
    ['abgemeldet ohne Gruppe', mp({ freunde: {}, abgelaufen: true }), false, true, true],
    ['abgelaufen in der Gruppe', mp({ groupCode: 'EINS-0001', freunde: {}, abgelaufen: true }), true, true, false],
  ])('%s', (_, stand, gruppe, freunde, abgemeldet) => expect(F.lage(stand)).toEqual({ gruppe, freunde, abgemeldet, schonDabei: false }));
  test('auf einem anderen Gerät einer Gruppe beigetreten (FC24b)', () => {
    const mp = { enabled: true, nickname: 'Ben', freunde: {}, inGruppe: true };
    expect(F.lage(mp).schonDabei).toBe(true);
    expect(F.lage({ ...mp, groupCode: 'EINS-0001' }).schonDabei).toBe(false);
    expect(F.lage({ ...mp, freunde: undefined }).schonDabei).toBe(false);
  });
});

describe('Eltern-Code eines anderen Kindes (FC35)', () => {
  test.each([
    ['dasselbe Kind', 'k1', 'k1:5:x', true], ['anderes Kind', 'k2', 'k1:5:x', false],
    ['beschädigte Anmeldung', 'k1', '%%%', false], ['keine alte Anmeldung', 'k1', null, false],
  ])('%s', (_, id, token, gleich) => expect(F.istDasselbeKind({ id }, { token })).toBe(gleich));
  test('die gespeicherte Kennung geht vor', () => {
    expect(F.istDasselbeKind({ id: 'k1' }, { kind: 'k1', token: '%%%' })).toBe(true);
    expect(F.istDasselbeKind({ id: 'k1' }, { kind: 'k2', token: 'k1:5:x' })).toBe(false);
  });
  test('ohne Kennung in der Antwort gilt es als anderes Kind', () => expect(F.istDasselbeKind({}, { token: '' })).toBe(false));
  test('Rückfrage in Einzahl und Mehrzahl', () => {
    expect(F.anderesKindText(1)).toBe('Hier wartet noch 1 Duell. Wenn ihr weitermacht, ist es weg.');
    expect(F.anderesKindText(2)).toBe('Hier warten noch 2 Duelle. Wenn ihr weitermacht, sind sie weg.');
  });
});
