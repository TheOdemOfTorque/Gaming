// Test Engineer: Aufgabenfolge des Blitz für AV6. Aufruf: node antwort-folge-219.js <Ordner 1x1-trainer> > folge.json
// Zieht wie makeQuestion() in index.html, 6 Umfänge mal 50 Startwerte mal 30 Aufgaben.
const UMFANG = {
  'klein mal': { alleReihen: true, reihen: [], rechenart: 'mult', grosses1x1: false },
  'klein geteilt': { alleReihen: true, reihen: [], rechenart: 'div', grosses1x1: false },
  'klein gemischt': { alleReihen: true, reihen: [], rechenart: 'gemischt', grosses1x1: false },
  'Reihen 1, 7, 10 gemischt': { alleReihen: false, reihen: [1, 7, 10], rechenart: 'gemischt', grosses1x1: false },
  'groß mal': { alleReihen: true, reihen: [], rechenart: 'mult', grosses1x1: true, reiheMax: {} },
  'groß gemischt': { alleReihen: true, reihen: [], rechenart: 'gemischt', grosses1x1: true, reiheMax: { 12: 10, 7: 15 } },
};
function folge(L, cfg, seed, anzahl = 30) {
  L.initSeededRNG(seed);
  const f = []; let q = null;
  for (let i = 0; i < anzahl; i++) {
    const { a, b } = L.zieheOhneWiederholung(() => {
      const r = L.pickBlitzReihe(cfg, L.getMaxReihe(cfg)) ?? L.rnd(1, L.getMaxReihe(cfg));
      return { a: r, b: L.blitzZahl(L.getMaxFactor(cfg, r)) };
    }, q);
    const rechenart = L.resolveRechenart(cfg);
    q = { a, b, ...L.baueEinmaleinsFrage(a, b, rechenart) };
    f.push(q);
  }
  L.resetRNG();
  return f;
}
const startwerte = nr => Array.from({ length: 50 }, (_, i) => 1 + (nr * 50 + i) * 7919);
function alle(L) {
  return Object.fromEntries(Object.entries(UMFANG).map(([n, cfg], nr) =>
    [n, Object.fromEntries(startwerte(nr).map(s => [s, folge(L, cfg, s).map(q => q.display.replace(' = ?', '')).join('|')]))]));
}
module.exports = { UMFANG, folge, startwerte, alle };
if (require.main === module) console.log(JSON.stringify(alle(require(require('path').resolve(process.argv[2]) + '/logic.js')), null, 0));
