// Der Drehhinweis erscheint auch auf dem iPad. Er spricht deshalb vom „Gerät“ (Marco, 27.12.2026).
const fs = require('fs');
const path = require('path');

const seite = name => fs.readFileSync(path.join(__dirname, '..', '..', name, 'index.html'), 'utf8');

test('Lumo bittet, das Gerät quer zu drehen', () => {
  expect(seite('jumpnrun')).toContain('Dreh dein Gerät quer');
});

test('Die Knobelwerkstatt bittet, das Gerät hochkant zu drehen', () => {
  expect(seite('knobel')).toContain('Dreh dein Gerät hochkant');
});

test.each(['1x1-trainer', 'knobel', 'jumpnrun'])('%s: Kein Drehhinweis spricht mehr vom Handy', name => {
  expect(seite(name)).not.toMatch(/dreh[^<\n]*handy/i);
});
