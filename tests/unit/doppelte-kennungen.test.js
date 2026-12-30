// Zwei Zweige haben unabhängig voneinander dieselbe Kennung vergeben: Einzeln
// war alles grün, zusammen fand getElementById das falsche Element.
const fs = require('fs');
const path = require('path');

test.each(['1x1-trainer/index.html', 'knobel/index.html', 'jumpnrun/index.html'])('%s: jede Kennung steht nur einmal im festen Teil der Seite', datei => {
  // Vorlagen im Skript zählen nicht, davon steht immer nur eine auf der Seite.
  const html = fs.readFileSync(path.join(__dirname, '../..', datei), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});
