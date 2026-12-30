// Testdaten für die Sicherung, gemeinsam für Unit- und Browser-Tests: ein gut gefüllter Spielstand und seine Speicherplätze.
const { defaultState, marathonSicherung } = require('../../1x1-trainer/logic.js');
const { stand19 } = require('./defekte-spielstaende.js');

function voll() {
  const s = { ...stand19(), name: 'Mia', xp: 1450, streak: 12, stars: 3, diamonds: 2, gameSecondsLeft: 90, uebungSek: 44,
    totalCorrect: 321, totalGames: 17, trainedReihen: [2, 7], changelogSeenVersion: '2.17', achievements: ['first'],
    questionStats: { 7: { 8: { correct: 9, wrong: 2, consecutiveCorrect: 3 } } } };
  s.highScores = { ...defaultState().highScores, blitz: 21,
    blitzListe: [{ score: 21, reihen: [2, 7], alleReihen: false, rechenart: 'mult', inputType: 'tap', datum: '20.12.2026' }],
    marathonListe: [{ score: 33, rechenart: 'mult', inputType: 'type', datum: '21.12.2026' }] };
  s.reiheStats[7] = { sessions: 4, lastAccuracy: 88 };
  s.pm.plus = { ...s.pm.plus, blitzRekord: 14, blitzListe: [{ score: 14, datum: '19.12.2026' }], stats: { 'plus:3+4': { correct: 2, wrong: 0, consecutiveCorrect: 2 } } };
  return s;
}
function marathon(bereich) {
  const q = bereich === 'einmaleins'
    ? { display: '7 × 8 = ?', ans: 56, a: 7, b: 8, reihe: 7, factor: 8, choices: [56, 54, 63, 48] }
    : { display: '7 + 8 = ?', ans: 15, a: 7, b: 8, choices: [15, 14, 16, 13] };
  const s = marathonSicherung({ mode: 'turnier', inputType: 'tap', bereich, pakete: bereich === 'einmaleins' ? null : ['P1'],
    rechenart: bereich === 'einmaleins' ? 'mult' : bereich, lives: 2, q, score: 4, qCount: 5, correct: 4, wrong: 1, xpEarned: 20, combo: 0, maxCombo: 3, spielzeit: 60, active: true, ersterFehlerNach: 3 }, 1798000000000);
  return JSON.parse(JSON.stringify(s));
}
function speicherVoll() {
  return {
    henry_marathon: JSON.stringify(marathon('einmaleins')), henry_marathon_plus: JSON.stringify(marathon('plus')),
    henry_knobel: JSON.stringify({ v: 1, stufe: { mauer: 3, kaefige: 2, plus: 1 }, bestSek: { mauer: { 1: 40 }, kaefige: {}, plus: {} } }),
    henry_zahlenjagd: JSON.stringify({ v: 1, tutorialGesehen: true, rekorde: { 2: { medaillen: 2, fehler: 4 } } }),
    hiscores_0: JSON.stringify([{ name: 'MIA', score: 900 }]), hiscores_3: JSON.stringify([{ name: 'BEN', score: 80 }, { name: 'MIA', score: 20 }]),
  };
}
module.exports = { voll, marathon, speicherVoll };
