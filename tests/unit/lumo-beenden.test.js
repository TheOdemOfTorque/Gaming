const { lumoBeendenGewuenscht, LUMO_BEENDEN_FALLBACK_MS } = require('../../1x1-trainer/logic.js');

// Lumo meldet per jnr:beenden, dass es verlassen werden will (Knopf "Zurueck zum Trainer" im Menue
// oder im Dialog "Deine Stern-Zeit ist vorbei"). Der Trainer schliesst das Overlay dann selbst.
// Vertrag: jumpnrun/core/host.js.
describe('Lumo beenden (jnr:beenden)', () => {
  test('nur jnr:beenden vom laufenden Lumo schliesst das Overlay', () => {
    expect(lumoBeendenGewuenscht('jnr', { type: 'jnr:beenden' })).toBe(true);
  });

  test('andere Nachrichten oder ein anderes Spiel im Overlay aendern nichts', () => {
    expect(lumoBeendenGewuenscht('jnr', { type: 'jnr:aktiv', aktiv: false })).toBe(false);
    expect(lumoBeendenGewuenscht('jnr', { type: 'jnr:result' })).toBe(false);
    expect(lumoBeendenGewuenscht('knobel', { type: 'jnr:beenden' })).toBe(false);
    expect(lumoBeendenGewuenscht(null, { type: 'jnr:beenden' })).toBe(false);
    expect(lumoBeendenGewuenscht('jnr', null)).toBe(false);
    expect(lumoBeendenGewuenscht('jnr', 'jnr:beenden')).toBe(false);
    expect(lumoBeendenGewuenscht('jnr', {})).toBe(false);
  });

  test('Fallback: schickt ein altes Lumo nach jnr:timeup weder jnr:zeitende noch jnr:beenden, schliesst der Trainer nach 5 s', () => {
    expect(LUMO_BEENDEN_FALLBACK_MS).toBe(5000);
  });

  // Das neue Lumo bestaetigt jnr:timeup sofort; der Trainer loescht dann den Fallback (Review X1).
  const { lumoZeitendeBestaetigt } = require('../../1x1-trainer/logic.js');
  test('jnr:zeitende vom laufenden Lumo bestaetigt den Dialog', () => {
    expect(lumoZeitendeBestaetigt('jnr', { type: 'jnr:zeitende' })).toBe(true);
  });
  test('andere Nachrichten, anderes Spiel oder Muell bestaetigen nichts', () => {
    expect(lumoZeitendeBestaetigt('jnr', { type: 'jnr:beenden' })).toBe(false);
    expect(lumoZeitendeBestaetigt('jnr', { type: 'jnr:aktiv', aktiv: false })).toBe(false);
    expect(lumoZeitendeBestaetigt('knobel', { type: 'jnr:zeitende' })).toBe(false);
    expect(lumoZeitendeBestaetigt(null, { type: 'jnr:zeitende' })).toBe(false);
    expect(lumoZeitendeBestaetigt('jnr', null)).toBe(false);
    expect(lumoZeitendeBestaetigt('jnr', 'jnr:zeitende')).toBe(false);
  });
});

// „← Zurück“ in der Leiste über dem Spiel: Das Spiel geht selbst einen Schritt zurück und antwortet mit
// der Nummer des Tipps, ob es geschlossen werden soll (Vertrag jumpnrun/core/host.js).
describe('Antwort eines Spiels auf „← Zurück“', () => {
  const { spielZurueckAntwort } = require('../../1x1-trainer/logic.js');
  const antwort = (nr, raus) => ({ type: 'spiel:zurueck', nr, raus });
  test('Das Spiel ist einen Schritt gegangen oder will hinaus', () => {
    expect(spielZurueckAntwort(3, antwort(3, false))).toBe('bleiben');
    expect(spielZurueckAntwort(3, antwort(3, true))).toBe('schliessen');
  });
  test('Eine Antwort auf einen anderen Tipp zählt nicht, ebenso wenig, wenn keiner wartet', () => {
    expect(spielZurueckAntwort(3, antwort(2, true))).toBeNull();
    expect(spielZurueckAntwort(null, antwort(3, true))).toBeNull();
    expect(spielZurueckAntwort(null, antwort(null, true))).toBeNull();
    expect(spielZurueckAntwort(null, antwort(undefined, true))).toBeNull();
  });
  test.each([[null], ['x'], [{}], [{ type: 'jnr:beenden', nr: 3, raus: true }], [antwort(3)], [antwort(3, 1)], [antwort('3', true)]])('ungültig: %j', d => {
    expect(spielZurueckAntwort(3, d)).toBeNull();
  });
});
