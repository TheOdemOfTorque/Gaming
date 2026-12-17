// Befund 3 der Hilfeseite (Marco, 17.12.2026): Sterne sind eine eigene Währung für Spielzeit.
// Ein neuer Stern kostet keine XP mehr; die Stufe kann dadurch nicht sinken.
// Der Fortschritt zum nächsten Stern ist xp - sternBasis; ein Stern verschiebt nur die Basis.
const { sternVerdienen, getLevelInfo, STAR_COSTS } = require('../../1x1-trainer/logic.js');

const stand = (o) => Object.assign({ xp: 0, stars: 0, sternBasis: 0 }, o);

test('genug XP: ein Stern, XP bleiben gleich, die Basis rückt um den Preis vor', () => {
  const { state, neu } = sternVerdienen(stand({ xp: 2500 }));
  expect(neu).toBe(true);
  expect(state).toMatchObject({ xp: 2500, stars: 1, sternBasis: STAR_COSTS[0] });
});

test('knapp zu wenig: kein Stern', () => {
  const { state, neu } = sternVerdienen(stand({ xp: STAR_COSTS[0] - 1 }));
  expect(neu).toBe(false);
  expect(state).toMatchObject({ xp: STAR_COSTS[0] - 1, stars: 0, sternBasis: 0 });
});

test('genau der Preis reicht', () => {
  expect(sternVerdienen(stand({ xp: STAR_COSTS[0] })).neu).toBe(true);
});

test('der zweite Stern braucht den zweiten Preis ab der Basis', () => {
  const basis = STAR_COSTS[0];
  expect(sternVerdienen(stand({ xp: basis + STAR_COSTS[1] - 1, stars: 1, sternBasis: basis })).neu).toBe(false);
  const { state } = sternVerdienen(stand({ xp: basis + STAR_COSTS[1], stars: 1, sternBasis: basis }));
  expect(state).toMatchObject({ stars: 2, sternBasis: basis + STAR_COSTS[1], xp: basis + STAR_COSTS[1] });
});

test('höchstens ein Stern je Aufruf, auch bei sehr vielen XP', () => {
  const { state } = sternVerdienen(stand({ xp: 20000 }));
  expect(state.stars).toBe(1);
  expect(state.sternBasis).toBe(STAR_COSTS[0]);
});

test('alter Spielstand ohne sternBasis: zählt ab 0 wie bisher', () => {
  const alt = { xp: 2500, stars: 0 };
  const { state, neu } = sternVerdienen(alt);
  expect(neu).toBe(true);
  expect(state.sternBasis).toBe(STAR_COSTS[0]);
  expect(alt).toEqual({ xp: 2500, stars: 0 }); // Eingabe bleibt unverändert
});

test('die Stufe sinkt durch einen neuen Stern nicht', () => {
  const vorher = stand({ xp: 2500 });
  const { state } = sternVerdienen(vorher);
  expect(getLevelInfo(state.xp).level).toBe(getLevelInfo(vorher.xp).level);
});
