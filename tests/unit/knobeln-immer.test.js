// Knobeln immer offen, ohne XP (Spec „Knobeln immer offen Design“, Testfälle KOU3 bis KOU7).
// Die Dateien in fixtures/knobelstaende hat 2.19 (5b33d38) selbst gespeichert: je Rätselart ein angefangenes Rätsel,
// dazu ein gelöstes Tagesrätsel und die volle Tagesgrenze. tagesraetsel-2.19.json hält Prüfsummen der Rätsel fest.
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const K = require('../../knobel/knobel-logic.js');
const P = require('../../1x1-trainer/profil-logic.js');
const T = require('../../1x1-trainer/logic.js');

const WURZEL = path.join(__dirname, '..', '..');
const lies = (...teile) => fs.readFileSync(path.join(WURZEL, ...teile), 'utf8');
const lade = (...teile) => JSON.parse(lies('tests', 'unit', 'fixtures', ...teile));

describe('KOU3: Tagesrätsel wie in 2.19', () => {
  // Rätselarten je Klasse wie erlaubteModi(true) in knobel/index.html
  const modi = (klasse, zusatz = []) => {
    const k = P.inhalteFuer(klasse ? { klasse, zusatz } : null, new Date(2027, 0, 5)).knobel;
    return ['plus', 'mauer', 'kaefige', 'ziel'].filter(m => ({ plus: k.plusStufen.length, mauer: k.mal, kaefige: k.kaefige.length, ziel: k.ziel.length && k.zielTagesraetsel })[m]);
  };
  const TABELLE = {
    '2027-01-04': [['plus', 3324615966], ['plus', 3324615966], ['kaefige', 3701919104]],
    '2027-01-05': [['plus', 3341393585], ['kaefige', 3718696723], ['mauer', 1323883455]],
    '2027-01-06': [['plus', 3291060728], ['plus', 3291060728], ['plus', 3291060728]],
    '2027-01-07': [['plus', 3307838347], ['kaefige', 3752251961], ['ziel', 3280634735]],
  };
  const heute = (tag, m) => { const art = K.tagesModus(tag, m); return [art, K.dailySeed(tag, art)]; };
  test.each(Object.entries(TABELLE))('%s', (tag, [unten, mitte, oben]) => {
    for (const [klassen, soll] of [[[1, 2], unten], [[3, 4], mitte], [[5, null], oben]]) {
      for (const klasse of klassen) expect([klasse, ...heute(tag, modi(klasse))]).toEqual([klasse, ...soll]);
    }
  });
  test('Klasse 1 mit beiden Schaltern', () => {
    const m = modi(1, ['malPyramiden', 'kaefige']);
    expect(heute('2027-01-05', m)).toEqual(['kaefige', 3718696723]);
    expect(heute('2027-01-07', m)).toEqual(['mauer', 1357438693]);
  });
  test('gleiche Startzahl, gleiches Rätsel in jeder Stufe', () => {
    expect(K.GEN_VERSION).toBe(2);
    for (const [name, summen] of Object.entries(lade('knobelstaende', 'tagesraetsel-2.19.json'))) {
      const [art, seed] = name.split(' ');
      const neu = [1, 2, 3, 4, 5].map(stufe => createHash('sha256').update(JSON.stringify(K.generatePuzzle(art, stufe, +seed))).digest('hex').slice(0, 16));
      expect([name, ...neu]).toEqual([name, ...summen]);
    }
  });
});

test.each(['plus', 'mauer', 'kaefige', 'ziel'])('KOU4: der Stand aus 2.19 mit angefangenem Rätsel (%s) bleibt Feld für Feld', (art) => {
  const alt = lade('knobelstaende', `app-2.19-${art}.json`);
  expect([alt.laufend.modus, alt.tagesXp.xp, alt.tagesraetsel.geloest]).toEqual([art, 110, true]);
  const neu = K.knobelMigration(structuredClone(alt));
  expect(neu).toEqual(alt);
  expect(K.knobelMigration(structuredClone(neu))).toEqual(alt);
});

test.each(['v19-app-2.18.json', 'v20-app-2.19.json'])('KOU5: 5000 XP, Level und Trophäen aus %s bleiben', (datei) => {
  const alt = { ...lade('spielstaende', datei), xp: 5000, achievements: ['first', 'level5', 'level10'], lastRoundDate: 'Mon Dec 28 2026',
    knobel: { tagesXp: { datum: '2026-12-28', xp: 110 }, stufe: { mauer: 3, kaefige: 2 } } };
  const { defekt, state } = T.ladeSpielstand(JSON.stringify(alt));
  expect(defekt).toBe(false);
  expect(state).toMatchObject({ xp: 5000, achievements: alt.achievements, lastRoundDate: alt.lastRoundDate, knobel: alt.knobel });
  expect(T.getLevelInfo(state.xp).level).toBe(9);
});

test('KOU6: In der Knobelwerkstatt steht kein Text mit „XP“', () => {
  const ohneKommentare = s => s.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
  for (const datei of ['index.html', 'knobel-logic.js']) {
    const text = ohneKommentare(lies('knobel', datei));
    expect(text.length).toBeGreaterThan(20000);
    expect(text.match(/.*\bXP\b.*/g)).toBeNull();
  }
});

test('KOU7: Der Trainer lädt und speichert keine Knobel-Logik mehr, rewards.js bleibt', () => {
  for (const datei of ['index.html', 'sw.js']) {
    expect(lies('1x1-trainer', datei)).not.toMatch(/['"]\.\.\/knobel\/knobel-logic\.js/);
    expect(lies('1x1-trainer', datei)).toMatch(/['"]\.\.\/jumpnrun\/core\/rewards\.js/);
  }
});
