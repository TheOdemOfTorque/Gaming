// Texte im Trainer (Marco, 08.12.2026): keine Erklärsätze zu Offensichtlichem, kindgerechte
// Wörter statt Englisch und Technik. Space Invader und das Dev-Panel sind ausgenommen.
const fs = require('fs');
const path = require('path');
// Die Texte der Trophäen stehen in fortschritt-logic.js
const html = ['index.html', 'fortschritt-logic.js'].map(d => fs.readFileSync(path.join(__dirname, '../../1x1-trainer', d), 'utf8')).join('\n');

const WEG = [
  'Die Aufgabe ist versteckt',
  'Tippe auf „Weiter“, wenn du bereit bist',
  'Hier siehst du, wen du herausgefordert hast',
  'Dein Score',
  'Wähle einen Gegner',
  'Herausfordern → du spielst sofort Blitz',
  "'Rangliste heute'",
  'Möchtest du einen einsetzen und weiterspielen?',
  'Welche Reihen sollen abgefragt werden?',
  'Was-ist-neu</div>',
  'Letzte Updates',
  'Keine Updates gespeichert',
  'Sie können neue Gruppen einrichten',
  'Offene Challenges',
  'Offene Herausforderungen',
  'Deine Herausforderungen',
  'Ausgehende Challenges',
  'Keine ausgehenden Challenges',
  'Keine offenen Challenges',
  '📬 Challenges',
  'Tage-Streak',
  'Streak gerettet',
  '× Mult',
  '÷ Div',
  'Faktor',
  'Netzwerkfehler',
  'synchronisiert',
  'Fehler ${res.status}',
  'korrekt ausfüllen',
  "'heute frei'",
  'rückgängig gemacht werden',
  'Voll —',
  'Highscores zurücksetzen',
  'Highscores wirklich',
  'er-Combo',
  'Super-Combo',
  'UNAUFHALTBAR',
  'Unstoppable',
  'LEVEL UP',
  'Einloggen',
  'Super-Serie',
  'Challenge-Ergebnis',
  'Level 5 erreicht',
  'Offline — keine Rangliste',
];

const DA = [
  'Du spielst danach sofort Blitz.',
  '📰 Was ist neu?',
  'Du brauchst einen <strong>Gruppen-Code</strong> von Marco oder deinen Eltern.',
  'Herausforderungen an dich',
  'Herausforderungen von dir',
  '× Mal',
  '÷ Geteilt',
  'Kein Internet? Versuch es nochmal.',
  'Rätsel gehen immer',
  'Das kannst du nicht rückgängig machen.',
  'Rekorde zurücksetzen',
  'Ergebnis der Herausforderung',
  'Stufe 5 erreicht',
];

describe('Texte im Trainer-Quelltext (index.html)', () => {
  test.each(WEG)('Quelltext enthält nicht mehr: %s', (text) => {
    expect(html.includes(text)).toBe(false);
  });
  test.each(DA)('Quelltext enthält: %s', (text) => {
    expect(html.includes(text)).toBe(true);
  });
});
