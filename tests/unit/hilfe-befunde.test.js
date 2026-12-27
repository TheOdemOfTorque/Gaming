// Befunde aus der Hilfeseite (Marco, 16.12.2026): Auto zeigt abends „Nacht“ (seit 2.16 ist
// „Sterne“ ein eigener Hintergrund), und die höchste Stufe heißt „Rechen-Legende“.
const fs = require('fs');
const path = require('path');
const { LEVELS } = require('../../1x1-trainer/logic.js');
const html = fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8');

test('Hinweis zu Auto nennt abends die Nacht', () => {
  expect(html).toContain('Auto: 7 bis 19 Uhr Himmel, danach Nacht');
  expect(html).not.toContain('danach Sterne');
});

test('höchste Stufe heißt Rechen-Legende', () => {
  expect(LEVELS[LEVELS.length - 1].title).toBe('👑 Rechen-Legende');
  expect(JSON.stringify(LEVELS)).not.toContain('Einmaleins-Legende');
});
