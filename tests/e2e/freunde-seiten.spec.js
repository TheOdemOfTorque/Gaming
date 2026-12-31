// Freundes-Code, App: alle neuen Seiten in vier Größen und vier Themen (Spec „Freundes-Code Design“, FC32, Testfall FA18).
const path = require('path');
const { test, expect } = require('./fixtures');
const { pruefeKontrast } = require('./helfer/bild-kontrast');
const { w } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls, titel, antworte } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
const LANG = 'W'.repeat(20), HTML = '<b>Ida</b>';
test.beforeEach(async () => {
  await neueFreundeWelt();
  await w.kind('Ben', LANG); await w.kind('Ida'); await w.kind('Uwe', 'WWWWWWWWWWWWWWWWWWWW');
  w.db.prepare('UPDATE players SET anzeigename = ? WHERE id = ?').run(HTML, w.id.Ida);
  await w.befreunde('Ben', 'Ida'); await w.befreunde('Ben', 'Uwe');
  await w.einschalten('Mia');
});

const geh = seite => page => page.evaluate(s => geheFreunde(s), seite);
const setze = mp => page => page.evaluate(m => { Object.assign(state.mp, m); showScreen('mp-join'); }, mp);
const dialog = [async () => {}, '#sicherung-dialog'];
// Name: [Weg dorthin, was geprüft wird]
const OHNE = {
  einstieg: [page => page.evaluate(() => showScreen('mp-join'))],
  eltern: [geh('eltern')],
  spitzname: [async page => { await geh('spitzname')(page); await page.locator('#fx-nick').fill('??'); w.stoerung = () => 'netz'; await page.locator('[data-tu="anlegen"]').click(); await expect(page.locator('#freunde-fehler')).not.toHaveText(''); w.stoerung = null; }],
  anmelden: [async page => { await geh('anmelden')(page); await page.locator('#fx-eltern-code').fill('ABCDEFGHJKLMNPQR'); await page.locator('[data-tu="anmelden"]').click(); await expect(page.locator('#freunde-fehler')).not.toHaveText(''); }],
};
const MIT = {
  gemeinsam: [page => page.evaluate(() => showScreen('mp-join'))],
  liste: [async page => { await geh('freunde')(page); await expect(page.locator('.fr')).toHaveCount(2); }],
  'mein Code': [async page => { await geh('meincode')(page); await expect(page.locator('.fcode').first()).toBeVisible(); }],
  eingeben: [async page => { await geh('eingeben')(page); await page.locator('#fx-code').pressSequentially('AB7O'); }],
  'Eltern-Code': [page => page.evaluate(() => { _elternCode = 'ABCDEFGH23456789'; geheFreunde('elterncode'); })],
  verwalten: [geh('verwalten')],
  'Dialog Ausschalten': [async page => { await geh('verwalten')(page); await page.locator('[data-tu="ausschalten"]').click(); }, '#sicherung-dialog'],
  Wen: [async page => { await antworte(page, 'Zurück'); await page.evaluate(() => showScreen('mp-challenge-send')); await expect(page.locator('#wen-freunde .zs-karte')).toHaveCount(2); }],
  Beitritt: [async page => { await page.evaluate(() => showScreen('mp-beitritt')); await page.locator('#mp-eltern-ja').check(); await page.locator('#mp-eltern-weiter').click(); await expect(page.locator('#mp-umzug')).toBeVisible(); }],
  'schon dabei': [async page => { await page.route('**/api/freunde', r => r.abort()); await setze({ inGruppe: true })(page); await expect(page.locator('#mp-schon-karte .schon-dabei')).toBeVisible(); }],
  'schon dabei, Für Eltern': [geh('verwalten')],
  abgemeldet: [async page => { await page.route('**/api/challenges/**', r => r.abort()); await setze({ inGruppe: undefined, abgelaufen: true })(page); await expect(page.locator('#mp-abgemeldet')).toBeVisible(); }],
  'kein Code': [geh('keincode')],
  geloescht: [page => page.evaluate(() => { mpLogout(); state.mp.geloescht = 'freunde'; showScreen('mp-join'); })],
};
const GRUPPE = {
  'gemeinsam mit Gruppe': [page => page.evaluate(() => showScreen('mp-join'))],
  'verwalten mit PIN': [async page => { await geh('verwalten')(page); await page.locator('#fx-pin').fill('12'); await page.locator('[data-tu="ausschalten"]').click(); await expect(page.locator('#aus-fehler')).toBeVisible(); }],
};

async function rundgang(page, pruefe) {
  for (const [wer, seiten] of [[null, OHNE], ['Ben', MIT], ['Mia', GRUPPE]]) {
    await page.unrouteAll();
    await oeffneAls(page, wer, { mehr: wer === 'Ben' ? { nickname: LANG } : {} });
    await pruefe.start();
    for (const [name, [hin, was]] of Object.entries(seiten)) {
      await hin(page);
      await pruefe.seite(name, was || '.screen.active');
    }
  }
}
const bild = async (page, name) => { // nur zum Ansehen: BILDER=<Ordner>
  if (process.env.BILDER) await page.screenshot({ path: path.join(process.env.BILDER, `${name.replace(/[^\wäöüß-]+/gi, '-')}.png`), fullPage: true });
};

// „Sterne“ hat kein Bild hinter den Texten, dort ist die Größe gleich.
for (const [width, height] of [[390, 760], [320, 568], [734, 343], [1280, 720]]) for (const thema of ['tag', 'dino', 'nacht', ...(width === 390 ? ['sterne'] : [])]) {
  test(`FA18: lesbar im Thema ${thema} bei ${width} × ${height}`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height });
    const fehler = {};
    await rundgang(page, {
      start: () => page.evaluate(t => setzeHintergrund(t), thema),
      seite: async (name, sel) => {
        if (sel !== '.screen.active') await expect(page.locator(sel)).not.toHaveClass(/frisch/);
        const r = await pruefeKontrast(page, sel);
        expect(r.geprueft, name).toBeGreaterThan(2);
        if (r.fehler.length) fehler[name] = r.fehler;
        await bild(page, `${thema}-${name}`);
      },
    });
    expect(fehler).toEqual({});
  });
}

for (const [breite, hoehe] of [[390, 760], [320, 568], [734, 343], [1100, 800]]) {
  test(`FA18: ${breite}×${hoehe}, nichts abgeschnitten, Knöpfe groß genug, Namen als Text`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: breite, height: hoehe });
    const fehler = [];
    await rundgang(page, {
      start: async () => {},
      seite: async (name, sel) => {
        fehler.push(...(await page.evaluate(sel => {
          const wurzel = document.querySelector(sel), aus = [];
          const da = e => e.checkVisibility({ visibilityProperty: true });
          if (document.documentElement.scrollWidth > innerWidth) aus.push(`Seite ${document.documentElement.scrollWidth} breit`);
          for (const e of wurzel.querySelectorAll('*')) {
            if (!da(e) || e.closest('svg') || !e.getBoundingClientRect().width) continue;
            const r = e.getBoundingClientRect(), wer = `${e.tagName}#${e.id}.${e.className} „${e.textContent.trim().slice(0, 25)}“`;
            if (r.left < -0.5 || r.right > innerWidth + 0.5) aus.push(`ragt hinaus: ${wer}`);
            if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'hidden') aus.push(`abgeschnitten: ${wer}`);
            if (e.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) aus.push(`klein ${Math.round(r.width)}×${Math.round(r.height)}: ${wer}`);
          }
          return aus;
        }, sel)).map(t => `${name}: ${t}`));
        await bild(page, `${breite}-${name}`);
        if (name === 'liste') {
          await expect(titel(page)).toHaveText('Freunde');
          await expect(page.locator('.fr-name').filter({ hasText: HTML })).toHaveCount(1);
        }
      },
    });
    expect(fehler).toEqual([]);
  });
}

test('FA18: nur mit der Tastatur: Freunde → Für Eltern → Ausschalten → Zurück', async ({ page }) => {
  await oeffneAls(page, 'Ben', { mehr: { nickname: LANG } });
  const tab = async name => {
    const ziel = page.locator('.screen.active').getByRole('button', { name, exact: true });
    await expect(ziel).toBeVisible();
    for (let i = 0; i < 25 && !await ziel.evaluate(e => e === document.activeElement); i++) await page.keyboard.press('Tab');
    await expect(ziel).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await page.evaluate(() => geheFreunde('freunde'));
  await expect(titel(page)).toBeFocused();
  await tab('Für Eltern');
  await expect(titel(page)).toHaveText('Für Eltern');
  await tab('Freunde ausschalten');
  await expect(page.locator('#sicherung-abbrechen')).toBeFocused();
  await expect(page.locator('#sicherung-dialog')).not.toHaveClass(/frisch/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#sicherung-dialog')).toBeHidden();
  await expect(page.locator('[data-tu="ausschalten"]')).toBeFocused();
});
