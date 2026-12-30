// Verwaltung, Teil 3: Summen zu Freunden und die beiden Hinweise (AF1, AF3, AF5 bis AF7). Spec: Admin-Seite Design, Abschnitt 3.7.
// Echter Server-Code, Datenbank im Speicher.
const { test, expect } = require('./fixtures');
const V = require('./helfer/verwaltung');
const { deutsch, neuerServer, gespielt, antwort, verbinde, h1, knopf, alsAdmin, alsMaster, reiter } = V;

const TECHNIK = 'reservierte-gruppe', SATZ = 'Kinder, die nur über diese Gruppe angemeldet sind, verlieren auch ihre Freunde.';
let w, k;
const ohneGruppe = (nickname, zugestimmt = true) => {
  const id = `frei-${nickname}`;
  w.db.prepare('INSERT INTO players (id, group_id, nickname, pin_hash, created_at, zustimmung_at) VALUES (?, ?, ?, ?, 1, ?)').run(id, TECHNIK, nickname, 'x', zugestimmt ? 1 : null);
  return { id, gruppe: TECHNIK, name: nickname };
};
const befreunde = (a, b) => w.db.prepare('INSERT INTO freundschaften (id, a_id, b_id, created_at) VALUES (?, ?, ?, 1)').run(`f-${a.id}-${b.id}`, ...[a.id, b.id].sort());
function pause(tage = 200) {
  const tag = deutsch(-tage), ab = `${+tag.slice(0, 4) - 1}${tag.slice(4)}T12:00:00Z`.replace('-02-29', '-03-01');
  w.env.PHASE_B_AB = ab;
  w.db.prepare("INSERT OR REPLACE INTO einstellungen VALUES ('phase_b_gesehen', ?)").run(String(Date.parse(ab)));
  return `${+tag.slice(8)}.${+tag.slice(5, 7)}.${tag.slice(0, 4)}`;
}
const dialog = page => page.getByRole('dialog');
const bereich = (page, name) => page.locator('main section', { has: page.getByRole('heading', { level: 2, name, exact: true }) });
const summen = async (page, ...zahlen) => {
  const zeilen = bereich(page, 'Freunde ohne Gruppe').getByRole('row');
  await expect(zeilen).toHaveText(['Kinder ohne Gruppe', 'Freundschaften', 'Duelle unter Freunden, letzte 7 Tage'].map((t, i) => `${t}${zahlen[i]}`));
};
const alles = page => page.evaluate(() => document.documentElement.innerText);

test.beforeEach(async ({ page, context }) => {
  w = neuerServer();
  w.gruppe('EINS-0001', 'Klasse Eins');
  w.gruppe('ZWEI-0002', 'Klasse Zwei', '8888');
  k = { Tom: w.kind('EINS-0001', 'Tom'), Mia: w.kind('EINS-0001', 'Mia'), Eva: w.kind('ZWEI-0002', 'Eva') };
  w.db.exec('UPDATE players SET zustimmung_at = 1');
  await verbinde(context, w);
  page.fehler = [];
  page.on('pageerror', e => page.fehler.push(String(e)));
});
test.afterEach(async ({ page }) => {
  expect(page.fehler).toEqual([]);
  expect(await alles(page)).not.toMatch(/undefined|null|NaN|Invalid Date|\[object/);
});

test('AF1: Die Übersicht zeigt die drei Summen, ohne Namen', async ({ page }) => {
  await alsMaster(page);
  await summen(page, 0, 0, 0);
  const ben = ohneGruppe('Ben'), ida = ohneGruppe('Ida');
  befreunde(k.Tom, ben); befreunde(ben, ida); befreunde(k.Tom, k.Mia);
  w.duell(ben, ida, gespielt(1, 1, 2, 2)); w.duell(ida, ben);
  await page.reload();
  await summen(page, 2, 3, 1);
  await expect(bereich(page, 'Freunde ohne Gruppe')).toContainText('Nur Summen. Namen und einzelne Kinder zeigt diese Seite nicht.');
  expect(await alles(page)).not.toMatch(/Ben|Ida|Tom|Mia|reserviert/);
});

test('AF1: ohne jede Gruppe stehen die Summen auch da', async ({ page }) => {
  w.db.exec(`DELETE FROM players; DELETE FROM groups WHERE id <> '${TECHNIK}'`);
  ohneGruppe('Ben');
  await alsMaster(page);
  await expect(page.getByRole('main')).toContainText('Es gibt noch keine Gruppe.');
  await summen(page, 1, 0, 0);
});

test.describe('AF3: Kinder ohne Gruppe ohne Zustimmung', () => {
  const satz = (n, am) => `Bei ${n === 1 ? '1 Kind' : `${n} Kindern`} ohne Gruppe fehlt die Zustimmung. ${n === 1 ? 'Seine' : 'Ihre'} Daten werden am ${am} gelöscht. Das sollte nicht vorkommen, bitte prüfen lassen.`;

  test('Hinweis bei den anstehenden Löschungen, allein und neben einer Gruppe', async ({ page }) => {
    const am = pause(), loeschen = bereich(page, 'Anstehendes Löschen');
    ohneGruppe('Jan');
    await alsMaster(page);
    await summen(page, 1, 0, 0);
    await expect(loeschen).toHaveCount(0);
    ohneGruppe('Ben', false);
    await page.reload();
    await expect(loeschen.locator('p')).toHaveText([satz(1, am)]);
    await expect(loeschen.getByRole('listitem')).toHaveCount(0);
    ohneGruppe('Ida', false);
    w.db.prepare('UPDATE players SET zustimmung_at = NULL WHERE id = ?').run(k.Tom.id);
    await page.reload();
    await expect(loeschen.locator('p')).toHaveText([`Bei 1 Kind fehlt die Zustimmung der Eltern. Seine Daten in der Gruppe werden am ${am} gelöscht:`, satz(2, am)]);
    await expect(loeschen.getByRole('listitem')).toHaveText(['Klasse Eins: 1']);
    expect(await alles(page)).not.toMatch(/Ben|Ida|Jan|Tom|frei-|reserviert/);
  });

  test('vor der Pause nichts, Betreuende sehen es nie', async ({ page }) => {
    ohneGruppe('Ben', false);
    await alsMaster(page);
    await summen(page, 1, 0, 0);
    expect(await alles(page)).not.toContain('Anstehendes Löschen');
    expect(await alles(page)).not.toContain('ohne Gruppe fehlt');
    pause();
    await alsAdmin(page);
    for (const r of ['Kinder', 'Verwalten']) {
      await reiter(page, r);
      expect(await alles(page)).not.toMatch(/ohne Gruppe|Freund|Zustimmung fehlt/i);
    }
  });
});

test.describe('AF5: Satz zu den Freunden vor dem Löschen einer Gruppe', () => {
  for (const [wer, rein] of [['Betreuende', alsAdmin], ['Betreiber', async page => { await alsMaster(page); await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click(); }]]) {
    test(`${wer}: immer gleich, beim einzelnen Kind steht nichts`, async ({ page }) => {
      await rein(page);
      const lies = async () => {
        await reiter(page, 'Verwalten');
        await knopf(page, 'Gruppe löschen …').click();
        await expect(dialog(page).getByText(SATZ, { exact: true })).toBeVisible();
        const gruppe = await dialog(page).innerText();
        await knopf(dialog(page), 'Abbrechen').click();
        await reiter(page, 'Kinder');
        await knopf(page, 'Tom öffnen').click();
        await expect(dialog(page)).toContainText('Dabei seit');
        const kind = await dialog(page).innerText();
        await knopf(dialog(page), 'Tom löschen …').click();
        await expect(dialog(page)).toContainText('lässt sich nicht rückgängig machen');
        return [gruppe, kind, await dialog(page).innerText()];
      };
      const ohne = await lies();
      const ben = ohneGruppe('Ben');
      befreunde(k.Tom, ben); befreunde(k.Tom, k.Mia); w.duell(ben, { ...k.Tom, gruppe: TECHNIK });
      await page.reload();
      expect(await lies()).toEqual(ohne);
      for (const text of ohne.slice(1)) expect(text).not.toMatch(/Freund/);
    });
  }

  test('Gelöscht werden nur Tom, Mia und ihre Freundschaften', async ({ page }) => {
    const ben = ohneGruppe('Ben'), ida = ohneGruppe('Ida');
    befreunde(k.Tom, ben); befreunde(k.Tom, k.Mia); befreunde(ben, ida); befreunde(k.Eva, ben);
    const lies = () => [w.db.prepare("SELECT * FROM players WHERE nickname IN ('Eva','Ben','Ida') ORDER BY id").all(), w.db.prepare('SELECT id FROM freundschaften ORDER BY id').all().map(z => z.id)];
    const [kinder] = lies();
    await alsAdmin(page);
    await reiter(page, 'Verwalten');
    await knopf(page, 'Gruppe löschen …').click();
    await dialog(page).getByRole('textbox').fill('EINS-0001');
    await knopf(dialog(page), 'Gruppe löschen').click();
    await expect(h1(page)).toHaveText('Anmelden');
    expect(lies()).toEqual([kinder, [`f-${ben.id}-${ida.id}`, `f-${k.Eva.id}-${ben.id}`].sort()]);
    expect(w.zahl('players')).toBe(3);
  });

  test('Gruppe ohne Kinder: Der Satz steht auch da', async ({ page }) => {
    w.gruppe('LEER-0003', 'Leer', '7777');
    await alsAdmin(page, 'LEER-0003', '7777');
    await reiter(page, 'Verwalten');
    await knopf(page, 'Gruppe löschen …').click();
    await expect(dialog(page)).toContainText('Es ist kein Kind dabei.');
    await expect(dialog(page).getByText(SATZ, { exact: true })).toBeVisible();
  });
});

test('AF6: Server ohne die Summen: Der Bereich fehlt ganz', async ({ page }) => {
  pause();
  ohneGruppe('Ben', false);
  w.stoerung = async (name, r) => {
    if (name !== 'GET /api/super/gruppen') return undefined;
    const body = await (await w.worker.fetch(new Request(r.url(), { headers: r.headers() }), w.env)).json();
    delete body.freunde;
    return antwort(200, body);
  };
  await alsMaster(page);
  await expect(page.getByRole('link', { name: 'Klasse Eins öffnen' })).toBeVisible();
  expect(await alles(page)).not.toMatch(/Freund|ohne Gruppe|Anstehendes/);
});

for (const breite of [320, 1200]) {
  test(`AF7: Summen und Hinweis bei ${breite} Pixeln`, async ({ page }) => {
    await page.setViewportSize({ width: breite, height: 800 });
    pause(20);
    const freie = Array.from({ length: 60 }, (_, i) => ohneGruppe(`F${i}`, i > 1));
    for (const a of freie) for (const b of freie) if (a.id < b.id) befreunde(a, b);
    w.db.prepare('UPDATE players SET zustimmung_at = NULL WHERE id = ?').run(k.Tom.id);
    await alsMaster(page);
    await summen(page, 60, 1770, 0);
    for (const name of ['Kinder ohne Gruppe', 'Freundschaften', 'Duelle unter Freunden, letzte 7 Tage']) await expect(page.getByRole('rowheader', { name, exact: true })).toBeVisible();
    expect(await page.evaluate(() => [document.documentElement.scrollWidth, ...[...document.querySelectorAll('main *')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth).map(e => e.tagName)])).toEqual([breite]);
    // Jede Zahl steht in einer Zeile
    expect(await bereich(page, 'Freunde ohne Gruppe').locator('td').evaluateAll(l => l.map(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length; }))).toEqual([1, 1, 1]);
    if (process.env.BILD) await page.screenshot({ path: `/tmp/af7-${breite}.png`, fullPage: true });
  });
}
