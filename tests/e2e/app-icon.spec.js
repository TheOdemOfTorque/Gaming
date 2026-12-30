// Beim ersten Start begrüßt das App-Icon das Kind (vorher ein Stern als Emoji).
const { test, expect } = require('./fixtures');

for (const [breite, hoehe] of [[390, 844], [320, 456], [844, 390]]) {
  test(`Willkommen zeigt das App-Icon, „Los geht's“ ist erreichbar (${breite} × ${hoehe})`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: hoehe });
    await page.goto('/1x1-trainer/');
    const bild = page.locator('#screen-name img');
    await expect(bild).toBeVisible();
    expect(await bild.evaluate((el) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
    expect(await bild.boundingBox()).toMatchObject({ width: 96, height: 96 });
    await expect(bild).toHaveAttribute('alt', ''); // reine Zier, der Text daneben sagt alles
    await expect(page.locator('#screen-name')).not.toContainText('🌟');
    await page.locator('#name-input').fill('Mia');
    await page.locator('#screen-name .btn-primary').click();
    await expect(page.locator('#screen-klasse')).toBeVisible();
  });
}
