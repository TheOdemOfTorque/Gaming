// v15 → v16: Klassenstufen-Profil und Plus/Minus-Stand (#37, Spec Abschnitt 6.2).
const { migrateState, defaultState, STATE_VERSION } = require('../../1x1-trainer/logic.js');

function v15Stand(extra = {}) {
  const s = defaultState();
  delete s.profil; delete s.pm;
  s._version = 15;
  return Object.assign(s, extra);
}

describe('Migration v15 → v16', () => {
  test('STATE_VERSION ist mindestens 16 (v17: Blitz-Verdecken als Standard)', () => {
    expect(STATE_VERSION).toBeGreaterThanOrEqual(16);
  });
  test('frischer Spielstand hat Profil ohne Klasse und leeren Plus/Minus-Stand', () => {
    const s = defaultState();
    expect(s._version).toBe(STATE_VERSION);
    expect(s.profil).toEqual({ klasse: null, schuljahr: null, gefragtSchuljahr: null, abgelehnt: 0, abgelehntAm: null, zusatz: [] });
    // Seit v18 kommen die Bereiche für Klasse 5 und 6 dazu, alle mit demselben leeren Stand.
    const leer = { stats: {}, pakete: null, klasse: null, blitzRekord: 0, marathonRekord: 0, blitzListe: [], marathonListe: [] };
    expect(s.pm.plus).toEqual(leer);
    expect(s.pm.minus).toEqual(leer);
    Object.values(s.pm).forEach(b => expect(b).toEqual(leer));
  });
  test('alter Stand bekommt Profil ohne Klasse (löst die Klassenfrage aus)', () => {
    const s = migrateState(v15Stand({ xp: 1234, name: 'Henry' }));
    expect(s._version).toBe(STATE_VERSION);
    expect(s.profil.klasse).toBeNull();
    expect(s.pm.plus.stats).toEqual({});
    expect(s.xp).toBe(1234);
    expect(s.name).toBe('Henry');
  });
  test('großes 1×1 aus alten Einstellungen bleibt als Zusatz freigeschaltet', () => {
    const alt = v15Stand();
    alt.settings.grosses1x1 = true;
    const s = migrateState(alt);
    expect(s.profil.zusatz).toEqual(['grosses1x1']);
    expect(s.settings.grosses1x1).toBe(true);
  });
  test('vorhandene Felder werden nicht überschrieben', () => {
    const alt = v15Stand();
    alt.profil = { klasse: 3, schuljahr: 2026, gefragtSchuljahr: 2026, abgelehnt: 0, abgelehntAm: null, zusatz: [] };
    const s = migrateState(alt);
    expect(s.profil.klasse).toBe(3);
  });
  test('sehr alter Stand (v0) läuft bis zur aktuellen Version durch', () => {
    const s = migrateState({ name: 'Alt', xp: 5 });
    expect(s._version).toBe(STATE_VERSION);
    expect(s.profil.klasse).toBeNull();
    expect(s.pm.minus.blitzRekord).toBe(0);
  });
});
