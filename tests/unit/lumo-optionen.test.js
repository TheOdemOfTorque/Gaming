// Lumos drei Schalter im Spielstand der App (SB12, SB14, ZH47): Meldung jnr:optionen, Vertrag in jumpnrun/core/host.js.
const { applyJnrOptionen, defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const H = require('../../jumpnrun/core/host.js');
const R = require('../../jumpnrun/core/rewards.js');
const stand = () => migrateState(defaultState());
const MELDUNG = { type: 'jnr:optionen', steuerung: 'einfach', mathe: 'aus', farbhilfe: false };

test('übernimmt die drei Schalter, lässt alles andere stehen und verändert den alten Stand nicht', () => {
  const s = stand(), vorher = JSON.stringify(s);
  const neu = applyJnrOptionen(s, MELDUNG);
  expect(neu.jnr).toEqual({ ...s.jnr, options: { steuerung: 'einfach', mathe: 'aus', farbhilfe: false, musik: true } });
  expect({ ...neu, jnr: 0 }).toEqual({ ...s, jnr: 0 });
  expect(JSON.stringify(s)).toBe(vorher);
});

test.each([
  ['keine Meldung', null],
  ['unbekannte Steuerung', { ...MELDUNG, steuerung: 'fliegen' }],
  ['unbekannter Zahlen-Modus', { ...MELDUNG, mathe: true }],
  ['Farbhilfe als Text', { ...MELDUNG, farbhilfe: 'false' }],
  ['ein Schalter fehlt', { type: 'jnr:optionen', steuerung: 'einfach', mathe: 'aus' }]
])('%s ändert nichts', (_, msg) => {
  const s = stand();
  expect(applyJnrOptionen(s, msg)).toBe(s);
});

test('auch ein alter Stand ohne options bekommt sie', () => {
  const s = stand();
  delete s.jnr.options;
  expect(applyJnrOptionen(s, MELDUNG).jnr.options).toEqual({ steuerung: 'einfach', mathe: 'aus', farbhilfe: false });
});

test('was Lumo meldet, bekommt es beim nächsten Öffnen zurück, auch nach einem Sieg', () => {
  const s = applyJnrOptionen(stand(), H.buildOptionenMessage({ steuerung: 'einfach', mathe: 'aus', farbhilfe: false, musik: true }));
  const jnr = R.mergeResult(s.jnr, { level: '1-2', medaillen: 1, funken: 3 });
  expect(H.parseHostMessage({ type: 'jnr:init', jnr }).jnr.options).toEqual({ steuerung: 'einfach', mathe: 'aus', farbhilfe: false, musik: true });
});
