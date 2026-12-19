const { test, expect } = require('./fixtures');

// Browser-Tests laufen unter den Bedingungen, die Kinder am häufigsten sehen (Marco, 08.12.2026):
// ohne eigene Wahl im Tag-Design, egal zu welcher Uhrzeit der Lauf startet (der Nachtlauf auf dem
// Mini würde sonst fast nur das Nacht-Design prüfen). PW_THEMA=nacht oder dino prüft die anderen.
const ERWARTET = process.env.PW_THEMA || 'tag';

test('Ohne eigene Wahl zeigt die App im Testlauf das Tag-Design, auch nachts', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 2, 15, 23, 30));
  await page.goto('/1x1-trainer/');
  await expect(page.locator('html')).toHaveAttribute('data-thema', ERWARTET);
  await expect(page.locator('#hintergrund-bild')).toHaveAttribute('data-motiv', ERWARTET);
});

test('Eine eigene Wahl des Kindes gilt auch im Testlauf', async ({ page }) => {
  // Eine Wahl, die sich vom Test-Design unterscheidet, sonst könnte der Test nichts unterscheiden.
  const wahl = ERWARTET === 'dino' ? 'nacht' : 'dino';
  await page.goto('/1x1-trainer/');
  await page.evaluate((w) => { state.settings.hintergrund = w; saveState(); }, wahl);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-thema', wahl);
});
