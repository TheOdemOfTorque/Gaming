// Defekter Spielstand (Spec „Spielstand sichern und wiederherstellen Design“, K1, K5, K6, K9;
// Testfälle KU1 bis KU6): ladeSpielstand entscheidet, ob ein gespeicherter Text lesbar ist.
const L = require('../../1x1-trainer/logic.js');
const { HEIL, DEFEKT, AUSWAHL, stand19, varianten } = require('../helfer/defekte-spielstaende');

const migriert = text => L.migrateState(JSON.parse(text));

describe('ladeSpielstand', () => {
  test.each(Object.keys(DEFEKT))('KU1/KU4: %s gilt als defekt', name => {
    expect(L.ladeSpielstand(DEFEKT[name])).toEqual({ defekt: true, state: null });
  });

  test.each([['nichts gespeichert', null], ['leerer Text', '']])('KU2: %s ist ein neues Gerät', (_, text) => {
    expect(L.ladeSpielstand(text)).toEqual({ defekt: false, state: L.defaultState() });
  });

  test.each([...Object.entries(HEIL), ['Version 19', JSON.stringify(stand19())]])(
    'KU3: %s wird wie bisher umgewandelt', (_, text) => {
      expect(L.ladeSpielstand(text)).toEqual({ defekt: false, state: migriert(text) });
    });

  test.each([...Array(13).keys(), 99])('K6: ein vollständiger Stand der Version %i startet', version => {
    const s = { ...stand19(), _version: version };
    expect(L.ladeSpielstand(JSON.stringify(s))).toEqual({ defekt: false, state: migriert(JSON.stringify(s)) });
  });

  test.each(['name', 'xp', 'profil', 'pm', 'knobel', 'jnr'])('KU5: ohne %s ist der Stand (Version 19) nicht defekt', teil => {
    expect(L.ladeSpielstand(JSON.stringify(varianten(teil).fehlt)).defekt).toBe(false);
  });

  describe.each(AUSWAHL)('KU6: %s', teil => {
    test.each(['fehlt', 'null', 'liste'])('%s: Vorgabe eingesetzt, alles andere bleibt', art => {
      const erg = L.ladeSpielstand(JSON.stringify(varianten(teil)[art]));
      expect(erg.defekt).toBe(false);
      expect(erg.state).toEqual({ ...stand19(), _version: L.STATE_VERSION, [teil]: L.defaultState()[teil] });
    });
  });

  test('K9: eine gültige Auswahl bleibt, wie das Kind sie gewählt hat', () => {
    const s = { ...stand19(), blitzConfig: { reihen: [7], alleReihen: false, rechenart: 'div', verdecken: null, ueberspringen: null } };
    expect(L.ladeSpielstand(JSON.stringify(s)).state.blitzConfig).toEqual(s.blitzConfig);
  });
});
