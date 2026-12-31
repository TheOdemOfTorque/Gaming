// Abnahme „Bruchrechnen zweiter Schnitt“, BR6 und BR17: Vergleich mit der festen Fassung aus 2.21 (1a65362, PR 132).
// Die Fassung liegt in fixtures/bruchrechnen. Neu aufnehmen nur auf einem Stand OHNE R3, R5, R6: AUFNEHMEN=1.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const J = '../../1x1-trainer/';
const L = require(J + 'logic.js'), P = require(J + 'plusminus-logic.js'), U = require(J + 'unterstufe-logic.js');
const AL = require(J + 'album-logic.js'), { DINOS } = require(J + 'dinos.js');
const DATEI = path.join(__dirname, 'fixtures/bruchrechnen/fassung-2.21.json');
const NEU = ['R3', 'R5', 'R6'];
const eier = () => AL.EIER.map(e => ({ id: e.id, dino: DINOS.L[e.zeichnung][e.nr][0], muster: (e.muster ?? e.nr) % 3 }));
const start = t => parseInt(crypto.createHash('md5').update(t).digest('hex').slice(0, 7), 16); // hängt am Namen, nicht am Platz
function folge(logik, bereich, pakete) {
  const rng = L.mulberry32(start(bereich + pakete));
  const seq = logik.erzeugeSequenz(bereich, pakete, {}, 300, rng);
  const text = seq.map(q => [q.key, q.display, q.ans, ...logik.ablenker(q, rng)].join('|'));
  return { erste: text.slice(0, 3), summe: crypto.createHash('sha256').update(text.join('\n')).digest('hex') };
}
function folgen() {
  const r = {};
  const nimm = (logik, b, alle) => [...alle.map(p => [p]), alle].forEach(ps => { r[b + ' ' + ps.join('+')] = folge(logik, b, ps); });
  ['plus', 'minus'].forEach(b => nimm(P, b, P.PAKETE));
  U.BEREICHE.forEach(b => nimm(U, b, U.PAKETE_JE_BEREICH[b].filter(p => !(b === 'bruchrechnen' && NEU.includes(p)))));
  return r;
}
if (process.env.AUFNEHMEN) test('aufnehmen', () => {
  expect(U.PAKETE_JE_BEREICH.bruchrechnen).toEqual(['R1', 'R2', 'R4']);
  fs.writeFileSync(DATEI, JSON.stringify({ stand: '2.21, 1a65362', eier: eier(), folgen: folgen() }, null, 1) + '\n');
}); else {
  const alt = JSON.parse(fs.readFileSync(DATEI, 'utf8'));
  test('BR6: gleiche Startwerte, gleiche Aufgaben und Antworten wie 2.21', () => expect(folgen()).toEqual(alt.folgen));
  test('BR17: die 50 bisherigen Eier behalten Dino und Muster', () => {
    const jetzt = eier();
    expect(alt.eier).toHaveLength(50);
    expect(jetzt.filter(e => alt.eier.some(a => a.id === e.id))).toEqual(alt.eier);
    expect(new Set(jetzt.map(e => e.dino)).size).toBe(jetzt.length);
  });
  test('BR17: die drei neuen Eier', () => expect(eier().filter(e => !alt.eier.some(a => a.id === e.id))).toEqual([
    { id: 'bruchrechnen:R3', dino: 'Dacentrurus', muster: 0 },
    { id: 'bruchrechnen:R5', dino: 'Prenocephale', muster: 1 },
    { id: 'bruchrechnen:R6', dino: 'Borealopelta', muster: 0 }]));
}
