// Gruppen-Seiten in allen Themen nach WCAG 1.4.3 lesbar, auch Fehlermeldungen und die Seite „Für Eltern“.
// Übernommen aus der Abnahme von PR 67: Die roten Meldungen standen direkt auf dem Hintergrundbild (3,89 bei Tag, 2,53 bei Dino).
const { test, expect } = require('./fixtures');
const { pruefeKontrast } = require('./helfer/bild-kontrast');
const { w, neueWelt, oeffne, zeige, feld, knopf, zumFormular } = require('./helfer/gruppen');

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
test.beforeEach(() => neueWelt());

for (const thema of ['tag', 'dino', 'nacht', 'sterne']) {
  test(`Gruppen-Seiten im Thema ${thema} lesbar`, async ({ page }) => {
    const fehler = {};
    const miss = async (name, sel) => {
      await expect(page.locator(sel)).toBeVisible();
      const r = await pruefeKontrast(page, sel);
      expect(r.geprueft, name).toBeGreaterThan(3);
      if (r.fehler.length) fehler[name] = r.fehler;
    };
    const falsch = async (art, name) => {
      await feld(page, `${art}-code`).fill('FALSCH-1');
      await feld(page, `${art}-nick`).fill('Lia');
      await feld(page, `${art}-pin`).fill('1111');
      await knopf(page, name).click();
      await expect(feld(page, `${art}-error`)).toBeVisible();
      await miss(name, '#screen-mp-join');
    };
    await oeffne(page, null);
    await page.evaluate(t => setzeHintergrund(t), thema);
    await zeige(page, 'mp-join');
    await miss('Freunde und Gruppe', '#screen-mp-join');
    await zumFormular(page);
    await page.evaluate(() => mpShowTab('login'));
    await falsch('login', 'Anmelden →');
    await knopf(page, 'Neu beitreten').click();
    await page.locator('#mp-eltern-ja').check();
    await miss('Für Eltern', '#screen-mp-join');
    await page.locator('#mp-eltern').getByRole('button', { name: 'Datenschutz lesen' }).click();
    await miss('Datenschutz', '#datenschutz-dialog');
    await expect(page.locator('#datenschutz-dialog')).not.toHaveClass(/frisch/);
    await page.locator('#datenschutz-zu').click();
    await expect(page.locator('#datenschutz-dialog')).toBeHidden();
    await page.locator('#mp-eltern-weiter').click();
    await falsch('join', 'Gruppe beitreten ✓');
    // Pause ohne Zustimmung, und das Zustimmen scheitert am Netz
    await page.evaluate(k => { Object.assign(state.mp, { enabled: true, groupCode: 'EINS-0001', nickname: 'Mia', token: k }); saveState(); }, w.token.Mia);
    await page.reload();
    w.env.PHASE_B_AB = '2027-02-01T06:00:00Z';
    w.db.prepare('UPDATE players SET zustimmung_at = NULL WHERE id = ?').run(w.id.Mia);
    await page.evaluate(() => mpCheckPendingChallenges());
    await expect(page.locator('#mp-eltern')).toBeVisible();
    w.stoerung = () => 'netz';
    await page.locator('#mp-eltern-ja').check();
    await page.locator('#mp-eltern-weiter').click();
    await expect(page.locator('#mp-eltern-fehler')).not.toHaveText('');
    await miss('Pause, Fehler', '#screen-mp-join');
    expect(fehler).toEqual({});
  });
}
