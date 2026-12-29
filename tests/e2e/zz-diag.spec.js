const { test, expect } = require('./fixtures');
const { gruppe, oeffne, zeige, waehle } = require('./helfer/duell');
test.use({ serviceWorkers: 'block' });
const blur = p => p.evaluate(() => document.activeElement.blur());
const wo = p => p.evaluate(() => { const a = document.activeElement; return (a === document.body ? 'BODY' : `${a.tagName}#${a.id}:${a.textContent.replace(/\s+/g, ' ').trim().slice(0, 14)}@${a.closest('.screen')?.id || '-'}${a.getClientRects().length ? '' : ' VERSTECKT'}`) + (document.hasFocus() ? '' : ' OHNE-FOKUS'); });
const mia = p => p.locator('#challenge-player-list button', { hasText: 'Mia' });
const direkt = p => p.evaluate(() => oeffneVorDuell({ richtung: 'neu', id: 'x', name: 'Mia' }));
const FAELLE = {
  'A klick, blur, Tab': [async p => { await waehle(p, 'Mia'); await blur(p); }, 'Tab'],
  'B klick, ohne blur, Tab': [p => waehle(p, 'Mia'), 'Tab'],
  'C klick, blur, Alt+Tab': [async p => { await waehle(p, 'Mia'); await blur(p); }, 'Alt+Tab'],
  'D klick, 600 ms, Tab': [async p => { await waehle(p, 'Mia'); await p.waitForTimeout(600); await blur(p); }, 'Tab'],
  'E nur Tastatur: Fokus auf Mia, Enter, Tab': [async p => { await mia(p).focus(); await p.keyboard.press('Enter'); await expect(p.locator('#screen-mp-vor')).toBeVisible(); }, 'Tab'],
  'F ohne Klick geöffnet, Tab': [direkt, 'Tab'],
  'G klick, blur, Shift+Tab': [async p => { await waehle(p, 'Mia'); await blur(p); }, 'Shift+Tab'],
  'H tippen, Tab': [async p => { await mia(p).tap(); await expect(p.locator('#screen-mp-vor')).toBeVisible(); }, 'Tab', true],
  'I klick, dann Klick auf den Satz, Tab': [async p => { await waehle(p, 'Mia'); await p.waitForTimeout(600); await p.locator('#duell-vor-satz').click(); }, 'Tab'],
  'K klick auf Satz in der Auswahl, Seite bleibt, Tab': [p => p.locator('#screen-mp-challenge-send .bereich-titel, #screen-mp-challenge-send h2').first().click(), 'Tab'],
};
for (const [name, [vor, taste, touch]] of Object.entries(FAELLE)) test(name, async ({ page, hasTouch }) => {
  test.skip(!!touch && !hasTouch);
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-challenge-send');
  await expect(page.locator('#challenge-player-list button')).toHaveCount(2);
  await vor(page);
  const weg = [await wo(page)];
  for (let i = 0; i < 8; i++) { await page.keyboard.press(taste); weg.push(await wo(page)); }
  console.log(`DIAG ${test.info().project.name} | ${name} | ${weg.join(' > ')}`);
});
