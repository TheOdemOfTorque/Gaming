// Marco, 10.12.2026: Bei Fehlern im Training bleibt die Lösung länger stehen; die App hält den
// Bildschirm wach, solange das Kind sie benutzt.
const { rueckmeldeZeit, wachHaltenSoll, WACH_FRIST_MS } = require('../../1x1-trainer/logic.js');

describe('rueckmeldeZeit: wie lange die Rückmeldung stehen bleibt', () => {
  test('richtig: kurz, in jedem Modus', () => {
    for (const m of ['training', 'blitz', 'turnier']) expect(rueckmeldeZeit(true, m)).toBe(600);
  });
  test('falsch im Training: 4 Sekunden, damit die Lösung gelesen werden kann', () => {
    expect(rueckmeldeZeit(false, 'training')).toBe(4000);
  });
  test('falsch im Blitz und Marathon: wie bisher', () => {
    expect(rueckmeldeZeit(false, 'blitz')).toBe(1500);
    expect(rueckmeldeZeit(false, 'turnier')).toBe(2000);
  });
});

describe('wachHaltenSoll', () => {
  test('sichtbar und gerade benutzt: wach halten', () => {
    expect(wachHaltenSoll(true, 1000, 1000)).toBe(true);
    expect(wachHaltenSoll(true, 0, WACH_FRIST_MS - 1)).toBe(true);
  });
  test('nach der Frist ohne Antippen: loslassen, das iPhone sperrt dann wie eingestellt', () => {
    expect(WACH_FRIST_MS).toBe(2 * 60 * 1000);
    expect(wachHaltenSoll(true, 0, WACH_FRIST_MS)).toBe(false);
  });
  test('App im Hintergrund: nie', () => {
    expect(wachHaltenSoll(false, 1000, 1000)).toBe(false);
  });
});
