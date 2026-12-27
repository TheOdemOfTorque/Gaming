// Spec „Wartende Runden sicher nachsenden Design“: Nach dem Senden verlässt genau der gesendete Eintrag die Liste.
const { ohneEintrag } = require('../../1x1-trainer/logic.js');
const runde = n => ({ type: 'blitz-runden', payload: { score: n }, createdAt: n });

test('entfernt nur den gemeinten Eintrag', () => {
  const [a, b, c] = [1, 2, 3].map(runde), liste = [a, b, c];
  expect(ohneEintrag(liste, b)).toEqual([a, c]);
  expect(liste).toEqual([a, b, c]);
});
test('ein Eintrag, der nicht mehr da ist, ändert nichts', () => {
  const liste = [1, 2].map(runde);
  expect(ohneEintrag(liste, runde(9))).toEqual(liste);
});
test('von zwei inhaltsgleichen Einträgen geht nur der gesendete', () => {
  const a = runde(1), b = runde(1), rest = ohneEintrag([a, b], b);
  expect(rest).toHaveLength(1);
  expect(rest[0]).toBe(a);
});
