// Das Skript im Seitenkopf setzt das Thema vor dem ersten Zeichnen. Es darf an einem defekten
// Spielstand nicht scheitern, sonst blitzt vor dem Hinweis die Nacht auf (KB1 zu K1).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { DEFEKT, stand19 } = require('../helfer/defekte-spielstaende');
const html = fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8');
const skript = /<script>([\s\S]*?)<\/script>/.exec(html)[1];

function thema(text, stunde) {
  const dataset = {};
  vm.runInNewContext(skript, {
    localStorage: { getItem: () => text }, window: {}, document: { documentElement: { dataset } },
    Date: class { getHours() { return stunde; } }, JSON,
  });
  return dataset.thema;
}

test.each(Object.keys(DEFEKT).filter(n => !/-(null|liste|fehlt)$/.test(n)))('%s: tags Tag, abends Nacht', name => {
  expect([thema(DEFEKT[name], 12), thema(DEFEKT[name], 21)]).toEqual(['tag', 'nacht']);
});
test('Heiler Stand: die eigene Wahl gilt', () => {
  const s = stand19(); s.settings.hintergrund = 'dino';
  expect(thema(JSON.stringify(s), 12)).toBe('dino');
});
