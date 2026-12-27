const { computeCameraTarget, LOOKAHEAD } = require('../../jumpnrun/core/camera.js');

// Touch-Button-Zonen (CSS-Pixel-Breite relativ zum Canvas, siehe jumpnrun/index.html):
// ◀▶ links bis ca. 200px + safe-area, Sprung rechts ab ca. 124px vor dem rechten Rand.
// Als Bildschirm-Bruchteil der Figur gefordert: ~35-40%, nie in der linken (<~0.30) oder
// rechten (>~0.70) Button-Zone, unabhängig von der Position im Level (auch am Rand).
function screenFraction(playerX, playerW, facing, VW) {
  const cam = computeCameraTarget(playerX, playerW, facing, VW);
  const centerX = playerX + playerW / 2;
  return (centerX - cam) / VW;
}

describe('jnr-camera computeCameraTarget', () => {
  test('Figur steht beim Laufen nach rechts bei knapp 42 % der Bildbreite (Mitte minus Vorausschau)', () => {
    const frac = screenFraction(400, 10, 1, 317);
    expect(frac).toBeCloseTo((317 / 2 - 26) / 317, 10); // 132,5 / 317 ≈ 0,418
    expect(frac).toBeGreaterThanOrEqual(0.35);
    expect(frac).toBeLessThanOrEqual(0.42);
  });

  test('Figur steht beim Laufen nach links bei gut 58 %, außerhalb der rechten Sprung-Button-Zone', () => {
    const frac = screenFraction(400, 10, -1, 317);
    expect(frac).toBeCloseTo((317 / 2 + 26) / 317, 10); // 184,5 / 317 ≈ 0,582
    expect(frac).toBeLessThan(0.7);
  });

  test('Levelstart (kleines playerX, iPhone-13-Breite): Figur nicht in der linken Button-Zone', () => {
    // Bug: die alte Kamera clampte auf 0 und schob die Figur hinter ◀▶.
    const frac = screenFraction(56, 10, 1, 317);
    expect(frac).toBeGreaterThanOrEqual(0.3);
  });

  test('Levelstart: Kamera darf vor x=0 liegen (negativ), damit die Figur nicht am Rand klebt', () => {
    const cam = computeCameraTarget(56, 10, 1, 317);
    expect(cam).toBe(-71.5); // Mitte der Figur 61 + Vorausschau 26 - halbe Bildbreite 158,5
  });

  test('Levelende (playerX nahe Weltrand): Figur nicht in der rechten Sprung-Button-Zone', () => {
    // Bug: die alte Kamera clampte auf levelPxW - VW und schob die Figur unter den Sprungknopf.
    const levelPxW = 1600;
    const frac = screenFraction(levelPxW - 10, 10, 1, 317);
    expect(frac).toBeLessThanOrEqual(0.42);
  });

  test('Bildschirmfraktion ist an jeder Levelstelle gleich (keine Randklammer)', () => {
    // Eine Klammer an Levelanfang oder -ende würde die Figur an diesen Stellen verschieben.
    const mitte = screenFraction(400, 10, 1, 317);
    [0, 5, 60, 1590, 5000, 100000].forEach(x => {
      expect(screenFraction(x, 10, 1, 317)).toBeCloseTo(mitte, 10);
      expect(screenFraction(x, 10, -1, 317)).toBeCloseTo(screenFraction(400, 10, -1, 317), 10);
    });
  });

  test('Desktop (VW=256): Figur bei knapp 40 %', () => {
    const frac = screenFraction(60, 10, 1, 256);
    expect(frac).toBe(102 / 256); // (128 - 26) / 256 = 0,3984375
  });

  test('Vorausschau (LOOKAHEAD) beträgt 26 Pixel (Spielgefühl unverändert)', () => {
    expect(LOOKAHEAD).toBe(26);
  });
});
