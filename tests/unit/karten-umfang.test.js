// Auf der Karte „Training“ im Einmaleins steht „20 Aufgaben“ oder „20 oder 30 Aufgaben“ (UB25, WT2).
// Hier steht fest, dass das zu den wirklichen Runden passt.
const { generateTrainingSequence, defaultState } = require('../../1x1-trainer/logic.js');

const einst = (gross, max = {}) => {
  const s = defaultState().settings;
  s.grosses1x1 = gross;
  Object.assign(s.reiheMax, max);
  return s;
};
const alle = n => Array.from({ length: n }, (_, i) => i + 1);

test.each([['eine', [7]], ['mehrere', [2, 5, 9]], ['alle', alle(10)]])('Kleines Einmaleins, %s Reihen: immer 20 Aufgaben', (_, reihen) => {
  expect(generateTrainingSequence({}, einst(false), reihen)).toHaveLength(20);
  expect(generateTrainingSequence({}, einst(false, { 7: 20, 2: 12 }), reihen)).toHaveLength(20);
});

test('Großes Einmaleins: nur 20 oder 30 Aufgaben, und beides kommt vor', () => {
  const laengen = new Set();
  for (let max = 10; max <= 20; max++) for (const reihen of [[7], [13], [2, 13, 20], alle(20)]) {
    const grenzen = {}; alle(20).forEach(r => { grenzen[r] = max; });
    laengen.add(generateTrainingSequence({}, einst(true, grenzen), reihen).length);
  }
  expect([...laengen].sort()).toEqual([20, 30]);
});
