// Verwaltung, Teil 2: fehlende Zustimmung und Löschdatum (AZ1 bis AZ6, AZ9, AZ10). Spec: Admin-Seite Design, Abschnitt 3.6.
// Echter Server-Code, Datenbank im Speicher.
const { test, expect } = require('./fixtures');
const V = require('./helfer/verwaltung');
const { deutsch, neuerServer, antwort, verbinde, h1, knopf, alsAdmin, alsMaster } = V;

const JO = 'Käpt’n Jo', TOM = 'Tiger Tom';
let w, kinder;
const zugestimmt = (k, fassung = 'eltern-1') => w.db.prepare('UPDATE players SET zustimmung_at = 1, zustimmung_fassung = ? WHERE id = ?').run(fassung, k.id);
// Beginn der Pause so, dass der Löschtag in `tage` Tagen ist. Gibt ihn zurück: ['JJJJ-MM-TT', 'T.M.JJJJ']
function pause(tage = 200) {
  const tag = deutsch(-tage), ab = `${+tag.slice(0, 4) - 1}${tag.slice(4)}T12:00:00Z`.replace('-02-29', '-03-01');
  w.env.PHASE_B_AB = ab;
  w.db.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(Date.parse(ab)));
  return [tag, `${+tag.slice(8)}.${+tag.slice(5, 7)}.${tag.slice(0, 4)}`];
}
const alsMasterInEins = async page => { await alsMaster(page); await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click(); };
const dialog = page => page.getByRole('dialog');
const hinweis = page => page.locator('main .hinweis');
const zelle = (page, name, spalte) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name }) }).locator(`[data-l="${spalte}"]`);
const alles = page => page.evaluate(() => document.documentElement.innerText);

test.beforeEach(async ({ page, context }) => {
  w = neuerServer();
  w.gruppe('EINS-0001', 'Klasse Eins');
  w.gruppe('ZWEI-0002', 'Klasse Zwei', '8888');
  kinder = Object.fromEntries([['EINS-0001', JO], ['EINS-0001', TOM], ['EINS-0001', 'Mila'], ['ZWEI-0002', 'Eva']].map(([c, n]) => [n, w.kind(c, n)]));
  zugestimmt(kinder.Mila); zugestimmt(kinder.Eva);
  await verbinde(context, w);
  page.fehler = [];
  page.on('pageerror', e => page.fehler.push(String(e)));
});
test.afterEach(async ({ page }) => {
  expect(page.fehler).toEqual([]);
  expect(await alles(page)).not.toMatch(/undefined|null|NaN|Invalid Date|\[object/);
});

for (const [wer, rein] of [['Betreuende', alsAdmin], ['Betreiber', alsMasterInEins]]) {
  test(`AZ1: Hinweis und Tabelle folgen dem Server (${wer})`, async ({ page }) => {
    const [, am] = pause();
    await rein(page);
    await expect(hinweis(page).getByRole('heading')).toHaveText('Bei 2 Kindern fehlt die Zustimmung der Eltern');
    await expect(hinweis(page)).toContainText(`${JO} und ${TOM}: Die Gruppe macht für sie Pause, bis die Eltern zustimmen.`);
    await expect(hinweis(page)).toContainText(`Ohne Zustimmung werden ihre Daten in der Gruppe am ${am} gelöscht.`);
    for (const [n, text] of [[JO, 'Zustimmung fehlt'], [TOM, 'Zustimmung fehlt'], ['Mila', 'zugestimmt']]) await expect(zelle(page, n, 'Eltern')).toHaveText(text);
    await knopf(page, `${TOM} öffnen`).click();
    await expect(dialog(page)).toContainText('Die Zustimmung der Eltern fehlt, die Gruppe macht Pause.');
    await expect(dialog(page)).toContainText(`Ohne Zustimmung werden die Daten am ${am} gelöscht.`);
    await page.keyboard.press('Escape');
    await knopf(page, 'Mila öffnen').click();
    await expect(dialog(page)).toContainText('Dabei seit');
    await expect(dialog(page)).not.toContainText(/Zustimmung|Pause/);

    zugestimmt(kinder[TOM], 'eine-alte-fassung');
    await page.reload();
    await expect(hinweis(page).getByRole('heading')).toHaveText('Bei 1 Kind fehlt die Zustimmung der Eltern');
    await expect(hinweis(page)).toContainText(`${JO}: Die Gruppe macht für dieses Kind Pause, bis die Eltern zustimmen.`);
    await expect(hinweis(page)).not.toContainText(TOM);
    await expect(zelle(page, TOM, 'Eltern')).toHaveText('zugestimmt');

    zugestimmt(kinder[JO]);
    await page.reload();
    await expect(zelle(page, JO, 'Eltern')).toHaveText('zugestimmt');
    await expect(hinweis(page)).toHaveCount(0);
    expect(await alles(page)).not.toContain(am);
  });
}

for (const timezoneId of ['America/New_York', 'Asia/Tokyo']) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId });
    test('AZ2: Der Löschtag kommt unverändert vom Server', async ({ page }) => {
      const [, am] = pause();
      await alsAdmin(page);
      await expect(hinweis(page)).toContainText(`am ${am} gelöscht.`);
    });
  });
}

// Kontrast des Textes auf seinem Hintergrund, in Graustufen zählt nur die Schriftstärke
const aussehen = ort => ort.evaluate(e => {
  const hell = f => { const [r, g, b] = f.match(/[\d.]+/g).slice(0, 3).map(x => { const c = x / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  let u = e; while (/, 0\)$|transparent/.test(getComputedStyle(u).backgroundColor)) u = u.parentElement;
  const s = getComputedStyle(e), [a, b] = [hell(s.color), hell(getComputedStyle(u).backgroundColor)].sort((x, y) => y - x);
  return { fett: +s.fontWeight >= 800, stark: !!e.closest('strong'), farbe: s.color, kontrast: (a + 0.05) / (b + 0.05) };
});
for (const [tage, bald] of [[31, false], [30, true], [1, true], [0, true]]) {
  test(`AZ3: ${tage} Tage vorher ${bald ? 'fett und orange' : 'ruhig'}`, async ({ page }) => {
    const [, am] = pause(tage);
    const pruefe = wo => expect(async () => { // Kommt noch eine Antwort an, zeichnet die Seite neu.
      const a = await aussehen(wo.getByText(new RegExp(`am ${am.replace(/\./g, '\\.')} gelöscht`)));
      expect([a.fett, a.stark, a.farbe === 'rgb(138, 63, 0)']).toEqual([bald, bald, bald]);
      expect(a.kontrast).toBeGreaterThan(4.5);
    }).toPass({ timeout: 5000 });
    await alsAdmin(page);
    await pruefe(hinweis(page));
    await knopf(page, `${TOM} öffnen`).click();
    await pruefe(dialog(page));
    await alsMaster(page);
    await expect(h1(page)).toHaveText('Alle Gruppen');
    await pruefe(page.getByRole('main'));
  });
}

for (const [art, ab] of [['leer', ''], ['in der Zukunft', '2999-01-01T00:00:00Z'], ['ungültig', 'morgen']]) {
  test(`AZ4: PHASE_B_AB ${art}: nichts von Pause und Löschdatum`, async ({ page }) => {
    w.env.PHASE_B_AB = ab;
    const ohne = async () => expect(await alles(page)).not.toMatch(/Pause|(werden|wird|wir sie) .*gelöscht|löschen wir/);
    await alsAdmin(page);
    await expect(hinweis(page)).toContainText('Bei 2 Kindern fehlt noch die Zustimmung der Eltern');
    await expect(hinweis(page)).toContainText(`${JO} und ${TOM} können vorerst weiter mitmachen.`);
    await ohne();
    await knopf(page, `${TOM} öffnen`).click();
    await expect(dialog(page)).toContainText('Die Zustimmung der Eltern fehlt noch.');
    await ohne();
    await page.keyboard.press('Escape');
    await knopf(page, 'Text für die Eltern').click();
    await expect(dialog(page).locator('.zitat')).toContainText('wie du es löschst.\n\nMöchtest du nicht zustimmen, kannst du die Daten dort gleich löschen. Der Spielstand auf dem Gerät bleibt.', { useInnerText: true });
    await ohne();
    zugestimmt(kinder[JO]);
    await page.reload();
    await expect(hinweis(page)).toContainText('Bei 1 Kind fehlt noch die Zustimmung der Eltern');
    await expect(hinweis(page)).toContainText(`${TOM} kann vorerst weiter mitmachen.`);
    await alsMaster(page);
    await expect(zelle(page, 'Klasse Eins', 'Zustimmung der Eltern')).toHaveText('fehlt bei 1');
    await expect(zelle(page, 'Klasse Zwei', 'Zustimmung der Eltern')).toHaveText('vollständig');
    await expect(page.getByRole('heading', { name: 'Anstehendes Löschen' })).toHaveCount(0);
    await ohne();
  });
}

test.describe('AZ5: Text für die Eltern', () => {
  const NAME = 'Käpt’n & <b>Co</b>';
  const zeige = async page => {
    w.db.prepare("UPDATE groups SET name = ? WHERE code = 'EINS-0001'").run(NAME);
    const [, am] = pause();
    await alsAdmin(page);
    await knopf(page, 'Text für die Eltern').click();
    await expect(dialog(page).getByRole('heading')).toHaveText('Text für die Eltern');
    await expect(dialog(page)).toContainText('Schick ihn den Eltern, bei denen die Zustimmung fehlt.');
    const text = await dialog(page).locator('.zitat').innerText();
    expect(text).toContain(`Rechenheld-Gruppe „${NAME}“. Dafür`);
    expect(text).toContain(`Sonst löschen wir sie am ${am}.`);
    expect(text.split('\n\n')).toHaveLength(3);
    return text;
  };
  test('Erst mit dem Namen der Gruppe gibt es den Text, nie mit ihrem Code', async ({ page }) => {
    pause();
    let weiter;
    const warte = new Promise(r => { weiter = r; });
    w.stoerung = n => (n.startsWith('GET /api/admin/group/') ? warte : undefined);
    await alsMasterInEins(page);
    await expect(hinweis(page)).toBeVisible();
    await expect(knopf(page, 'Text für die Eltern')).toHaveCount(0);
    weiter();
    await knopf(page, 'Text für die Eltern').click();
    await expect(dialog(page).locator('.zitat')).toContainText('Rechenheld-Gruppe „Klasse Eins“.');
  });
  const ersetze = (page, art) => page.addInitScript(a => Object.defineProperty(navigator, 'clipboard', {
    value: { fehlt: undefined, verboten: { writeText: () => Promise.reject(new Error('nein')) }, geht: { writeText: async t => { window.__kopie = t; } } }[a] }), art);

  test('kopiert wörtlich, was dasteht', async ({ page }) => {
    await ersetze(page, 'geht');
    const text = await zeige(page);
    await knopf(dialog(page), 'Text kopieren').click();
    await expect(dialog(page).getByRole('status')).toHaveText('Der Text ist kopiert.');
    expect(await page.evaluate(() => window.__kopie)).toBe(text);
    await knopf(dialog(page), 'Schließen').click();
    await expect(knopf(page, 'Text für die Eltern')).toBeFocused();
  });
  for (const art of ['verboten', 'fehlt']) {
    test(`Kopieren ${art}: Hinweis, der ganze Text lässt sich markieren`, async ({ page }) => {
      await ersetze(page, art);
      const text = await zeige(page);
      await knopf(dialog(page), 'Text kopieren').click();
      await expect(dialog(page).getByRole('status')).toHaveText('Kopieren geht hier nicht. Bitte von Hand markieren.');
      await dialog(page).locator('.zitat').click();
      expect((await page.evaluate(() => { const s = getSelection(); if (!String(s)) s.selectAllChildren(document.querySelector('dialog .zitat')); return String(s); })).trim()).toBe(text);
    });
  }
});

test('AZ6: Die Übersicht nennt nur Zahlen, bei 0 „vollständig“, ohne Kinder nichts', async ({ page }) => {
  w.gruppe('DREI-0003', 'Klasse Leer', '9999');
  const [, am] = pause();
  await alsMaster(page);
  await expect(zelle(page, 'Klasse Eins', 'Zustimmung der Eltern')).toHaveText('fehlt bei 2');
  await expect(zelle(page, 'Klasse Zwei', 'Zustimmung der Eltern')).toHaveText('vollständig');
  await expect(zelle(page, 'Klasse Zwei', 'Zustimmung der Eltern').locator('.schild')).toHaveCount(0); // ruhig, ohne Farbe
  await expect(zelle(page, 'Klasse Leer', 'Zustimmung der Eltern')).toHaveText('');
  const loeschen = page.locator('section', { has: page.getByRole('heading', { name: 'Anstehendes Löschen' }) }).last();
  await expect(loeschen).toContainText(`Bei 2 Kindern fehlt die Zustimmung der Eltern. Ihre Daten in der Gruppe werden am ${am} gelöscht:`);
  await expect(loeschen.getByRole('listitem')).toHaveText(['Klasse Eins: 2']);
  expect(await alles(page)).not.toMatch(new RegExp(`${JO}|${TOM}|Mila|Eva`));
  zugestimmt(kinder[JO]);
  await page.reload();
  await expect(loeschen).toContainText(`Bei 1 Kind fehlt die Zustimmung der Eltern. Seine Daten in der Gruppe werden am ${am} gelöscht:`);
  zugestimmt(kinder[TOM]);
  await page.reload();
  await expect(zelle(page, 'Klasse Eins', 'Zustimmung der Eltern')).toHaveText('vollständig');
  await expect(loeschen).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(zelle(page, 'Klasse Eins', 'Zustimmung der Eltern')).toBeVisible();
  await expect(zelle(page, 'Klasse Leer', 'Zustimmung der Eltern')).toBeHidden(); // schmal stünde sonst nur die Beschriftung da
});

for (const breite of [320, 768]) {
  test(`AZ9: Namen mit HTML und 20-mal „W“ bei ${breite} Pixeln`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 800 });
    const boese = '<img src=x onerror=window.__xss=1>', lang = 'W'.repeat(20);
    w.kind('EINS-0001', boese); w.kind('EINS-0001', lang);
    pause(10);
    const passt = async () => expect(await page.evaluate(() => {
      const d = document.querySelector('dialog[open]');
      return [document.documentElement.scrollWidth <= innerWidth, !d || d.scrollWidth <= d.clientWidth, [...document.querySelectorAll('.hinweis, .hinweis *')].every(e => e.getBoundingClientRect().right <= innerWidth), window.__xss];
    })).toEqual([true, true, true, undefined]);
    await alsAdmin(page);
    await expect(hinweis(page)).toContainText(boese);
    await expect(hinweis(page)).toContainText(lang);
    await passt();
    await knopf(page, 'Text für die Eltern').click();
    await passt();
    await page.keyboard.press('Escape');
    await knopf(page, `${lang} öffnen`).click();
    await passt();
    await alsMaster(page);
    await expect(zelle(page, 'Klasse Eins', 'Zustimmung der Eltern')).toHaveText('fehlt bei 4');
    await passt();
  });
}

test('AZ10: Server ohne die neuen Felder: kein Hinweis, keine Spalte', async ({ page }) => {
  pause();
  w.stoerung = async (name, r) => {
    if (!/^GET \/api\/(admin\/players|super\/gruppen)/.test(name)) return undefined;
    const body = await (await w.worker.fetch(new Request(r.url(), { headers: r.headers() }), w.env)).json();
    delete body.loeschtag;
    for (const x of [...(body.players || []), ...(body.gruppen || [])]) { delete x.zugestimmt; delete x.ohneZustimmung; }
    return antwort(200, body);
  };
  await alsAdmin(page);
  await expect(knopf(page, `${TOM} öffnen`)).toBeVisible();
  expect(await alles(page)).not.toMatch(/Zustimmung|zugestimmt|Eltern|Pause/);
  await knopf(page, `${TOM} öffnen`).click();
  await expect(dialog(page)).toContainText('Dabei seit');
  expect(await alles(page)).not.toMatch(/Zustimmung|Eltern|Pause/);
  await alsMaster(page);
  await expect(page.getByRole('link', { name: 'Klasse Eins öffnen' })).toBeVisible();
  expect(await alles(page)).not.toMatch(/Zustimmung|Eltern|Löschen/);
});
