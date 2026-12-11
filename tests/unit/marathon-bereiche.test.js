// Marathon auch für Plus und Minus, mit eigenem Speicherplatz je Bereich (Marco, 10.12.2026):
// ein Kind kann je einen Einmaleins-, Plus- und Minus-Marathon offen haben.
const {
  marathonSicherung, marathonWiederherstellen, marathonSchluessel, neuesteMarathonSicherung,
} = require('../../1x1-trainer/logic.js');

const PM_FRAGE = { rechenart: 'minus', paket: 'P3', op: '-', a: 11, b: 1, ans: 10, luecke: false,
  key: '11-1', display: '11 − 1 = ?', choices: [10, 9, 12, 11] };
const EM_FRAGE = { a: 7, b: 8, rechenart: 'mult', ans: 56, display: '7 × 8 = ?', choices: [56, 54, 63, 48] };

function pmMarathon(over = {}) {
  return {
    mode: 'turnier', reihen: null, inputType: 'tap', sequence: null, perReihe: {},
    bereich: 'minus', pakete: ['P1', 'P3'],
    score: 20, correct: 2, wrong: 1, combo: 1, maxCombo: 2,
    lives: 2, timeLeft: 60, timer: null, xpEarned: 12, qCount: 3,
    answered: false, active: true, q: PM_FRAGE, rechenart: 'minus', pausiert: false,
    ...over,
  };
}

describe('marathonSchluessel: eigener Speicherplatz je Bereich', () => {
  test('Einmaleins behält den bisherigen Schlüssel (alte Sicherungen bleiben gültig)', () => {
    expect(marathonSchluessel('einmaleins')).toBe('henry_marathon');
    expect(marathonSchluessel(undefined)).toBe('henry_marathon');
  });
  test('Plus und Minus haben je einen eigenen', () => {
    expect(marathonSchluessel('plus')).toBe('henry_marathon_plus');
    expect(marathonSchluessel('minus')).toBe('henry_marathon_minus');
  });
  test('Klasse 5 und 6: je Bereich ein eigener', () => {
    expect(marathonSchluessel('quadrat')).toBe('henry_marathon_quadrat');
  });
});

describe('Sichern und Wiederherstellen mit Plus und Minus', () => {
  test('sichert Bereich, Aufgabentypen und Zeitpunkt', () => {
    const s = marathonSicherung(pmMarathon(), 1000);
    expect(s).toMatchObject({ bereich: 'minus', pakete: ['P1', 'P3'], rechenart: 'minus', gesichertUm: 1000, q: PM_FRAGE });
  });

  test('übersteht JSON und kommt als laufender Minus-Marathon zurück', () => {
    const s = JSON.parse(JSON.stringify(marathonSicherung(pmMarathon(), 1000)));
    const g = marathonWiederherstellen(s);
    expect(g).toMatchObject({ mode: 'turnier', bereich: 'minus', pakete: ['P1', 'P3'], rechenart: 'minus',
      lives: 2, qCount: 3, correct: 2, q: PM_FRAGE, pausiert: true });
  });

  test('Einmaleins-Sicherung ohne Bereich (alter Stand) gilt als Einmaleins', () => {
    const s = marathonSicherung({ ...pmMarathon(), bereich: undefined, pakete: null, rechenart: 'mult', q: EM_FRAGE }, 5);
    delete s.bereich; delete s.pakete; delete s.gesichertUm;
    const g = marathonWiederherstellen(s);
    expect(g.bereich).toBe('einmaleins');
    expect(g.pakete).toBeNull();
  });

  test.each([
    ['Plus-Rechenart im Einmaleins', { bereich: 'einmaleins', rechenart: 'plus' }],
    ['Einmaleins-Rechenart im Plus', { bereich: 'plus', rechenart: 'mult' }],
    ['Plus mit Minus-Rechenart', { bereich: 'plus', rechenart: 'minus' }],
    ['unbekannter Bereich', { bereich: 'geteilt' }],
    ['keine Aufgabentypen', { pakete: [] }],
    ['Aufgabentyp kein Text', { pakete: [3] }],
    ['Zeitpunkt kein Zahlwert', { gesichertUm: 'gestern' }],
  ])('ungültig: %s', (_, over) => {
    const s = Object.assign(marathonSicherung(pmMarathon(), 1000), over);
    expect(marathonWiederherstellen(s)).toBeNull();
  });
});

describe('neuesteMarathonSicherung: welcher Marathon beim Öffnen und auf der Startseite', () => {
  const s = (bereich, zeit, extra = {}) => Object.assign(
    marathonSicherung(pmMarathon({ bereich, rechenart: bereich === 'einmaleins' ? 'mult' : bereich,
      q: bereich === 'einmaleins' ? EM_FRAGE : Object.assign({}, PM_FRAGE, { rechenart: bereich }),
      pakete: bereich === 'einmaleins' ? null : ['P1'] }), zeit), extra);

  test('der zuletzt gesicherte gewinnt', () => {
    expect(neuesteMarathonSicherung([s('einmaleins', 10), s('plus', 30), s('minus', 20)]).bereich).toBe('plus');
  });
  test('alte Sicherung ohne Zeitpunkt zählt als ältester', () => {
    const alt = s('einmaleins', 10); delete alt.gesichertUm;
    expect(neuesteMarathonSicherung([alt, s('minus', 1)]).bereich).toBe('minus');
  });
  test('leere und ungültige Plätze werden übersprungen', () => {
    expect(neuesteMarathonSicherung([null, { kaputt: true }, s('minus', 5)]).bereich).toBe('minus');
    expect(neuesteMarathonSicherung([null, undefined])).toBeNull();
  });
  test('ein Filter grenzt ein, z. B. nur Marathons mit Leben', () => {
    const liste = [s('plus', 50, { lives: 0, q: null }), s('minus', 5)];
    expect(neuesteMarathonSicherung(liste, x => x.lives > 0).bereich).toBe('minus');
  });
});

describe('Marathon für Quadratzahlen', () => {
  const Q = { bereich: 'quadrat', paket: 'Q2', a: 14, b: 2, ans: 196, luecke: false, key: 'q:14',
    display: '14² = ?', choices: [196, 28, 169, 225] };
  test('übersteht Sichern und Wiederherstellen', () => {
    const s = JSON.parse(JSON.stringify(marathonSicherung(pmMarathon({ bereich: 'quadrat', rechenart: 'quadrat', pakete: ['Q1', 'Q2'], q: Q }), 7)));
    expect(marathonWiederherstellen(s)).toMatchObject({ bereich: 'quadrat', pakete: ['Q1', 'Q2'], q: Q });
  });
});

describe('Marathon mit Kommazahl-Aufgabe', () => {
  const K = { bereich: 'komma', paket: 'D1', a: 0.3, b: 0.5, ans: 0.8, luecke: false, key: 'k:0.3+0.5',
    display: '0,3 + 0,5 = ?', choices: [0.8, 0.7, 8, 0.9] };
  test('Kommazahlen als Antwort sind gültig', () => {
    const s = JSON.parse(JSON.stringify(marathonSicherung(pmMarathon({ bereich: 'komma', rechenart: 'komma', pakete: ['D1'], q: K }), 7)));
    expect(marathonWiederherstellen(s)).toMatchObject({ bereich: 'komma', q: K });
  });
  test('negative oder kaputte Antwort ist ungültig', () => {
    const s = marathonSicherung(pmMarathon({ bereich: 'komma', rechenart: 'komma', pakete: ['D1'], q: K }), 7);
    expect(marathonWiederherstellen(Object.assign({}, s, { q: Object.assign({}, K, { ans: 'x' }) }))).toBeNull();
    expect(marathonWiederherstellen(Object.assign({}, s, { q: Object.assign({}, K, { ans: -0.8, choices: [-0.8, 1, 2, 3] }) }))).toBeNull();
  });
});
