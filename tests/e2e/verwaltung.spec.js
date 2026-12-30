// Verwaltung, Teil 1: Gruppenseite und Verwaltung unter eigenen Adressen (AB1 bis AB20). Spec: Admin-Seite Design.
// Echter Server-Code, Datenbank im Speicher.
const { test, expect } = require('./fixtures');
const { STAND_2_19 } = require('../unit/helfer/worker-d1');
const { frischerStart } = require('./helfer/start');
const V = require('./helfer/verwaltung');
const { GRUPPE, BETREIBER, liefere, PASSWORT, PIN, TAG, hash, jetzt, weltzeit, deutsch, kurz, neuerServer, gespielt, antwort, verbinde, h1, knopf, alsAdmin, alsMaster, reiter } = V;

const NICHT = 'Das hat nicht geklappt.', NEU = 'Bitte melde dich neu an.';
const LANG = 'W'.repeat(20), BOESE = '<img src=x onerror=window.__xss=1>', BOESE2 = '"><script>window.__xss=1</script>';
// Der Server bearbeitet die nächste passende Anfrage, nur die Antwort geht verloren.
function ohneAntwort(teil) {
  w.stoerung = async (name, r) => {
    if (!name.includes(teil)) return undefined;
    w.stoerung = null;
    await w.worker.fetch(new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() ?? undefined }), w.env);
    return 'netz';
  };
}
const auswahl = (page, name) => page.getByRole('combobox', { name: new RegExp(`^${name}`) });
const dialog = page => page.getByRole('dialog');
const zeile = (page, name) => page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
const namen = page => page.getByRole('main').getByRole('rowheader'); // mit toHaveText prüfen: das wartet auf die Liste
const gruppenTabelle = page => page.locator('table.stack'); // Übersicht, ohne die Summen zu Freunden
let w, kinder;

test.beforeEach(async ({ page, context }) => {
  w = neuerServer();
  w.gruppe('EINS-0001', 'Klasse Eins');
  w.gruppe('ZWEI-0002', 'Klasse Zwei', '8888');
  kinder = Object.fromEntries([['EINS-0001', 'Tom'], ['EINS-0001', 'Mia'], ['EINS-0001', 'Ägidius'], ['ZWEI-0002', 'Eva']].map(([c, n]) => [n, w.kind(c, n)]));
  await verbinde(context, w);
  page.fehler = [];
  page.on('pageerror', e => page.fehler.push(String(e)));
  page.on('console', m => { if (/Content.Security|Refused to/i.test(m.text())) page.fehler.push(m.text()); });
});
test.afterEach(async ({ page }) => {
  if (!page.erlaubt) expect(page.fehler).toEqual([]);
  if (!page.isClosed()) expect(await page.locator('body').innerText().catch(() => '')).not.toMatch(/undefined|null|NaN|Invalid Date|\[object/);
});

test.describe('AB1: Anmelden', () => {
  const geheim = [PIN, PASSWORT, hash(PIN), hash(PASSWORT)];
  const spuren = page => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href, history.state,
    [...document.querySelectorAll('input')].map(i => i.value), document.documentElement.outerHTML]));

  for (const [art, rein, titel] of [['Gruppe', alsAdmin, 'Klasse Eins'], ['Betreiber', alsMaster, 'Alle Gruppen']]) {
    test(`${art}: Neu laden behält die Anmeldung, ein neuer Tab hat keine, PIN und Passwort stehen nirgends`, async ({ page, context }) => {
      await rein(page);
      await expect(h1(page)).toHaveText(titel);
      await page.reload();
      await expect(h1(page)).toHaveText(titel);
      const s = await spuren(page);
      for (const g of geheim) expect(s).not.toContain(g);
      expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 1]);
      const tab = await context.newPage();
      await tab.goto(page.url());
      await expect(h1(tab)).toHaveText('Anmelden');
      expect(w.anfragen.filter(a => a.startsWith('POST'))).toHaveLength(1); // PIN und Passwort gehen nur beim Anmelden raus
    });
    test(`${art}: Nach „Abmelden“ zeigt auch „Zurück“ im Browser nichts mehr`, async ({ page }) => {
      await page.goto(`${GRUPPE}/favicon.svg`);
      await rein(page);
      await expect(h1(page)).toHaveText(titel);
      await page.goto(`${GRUPPE}/favicon.svg`);
      await page.goBack();
      await expect(h1(page)).toHaveText(titel);
      await knopf(page, 'Abmelden').click();
      await expect(h1(page)).toHaveText('Anmelden');
      expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
      await page.reload();
      await expect(h1(page)).toHaveText('Anmelden');
      await page.goto(`${GRUPPE}/favicon.svg`);
      await page.goBack();
      await expect(h1(page)).toHaveText('Anmelden');
      await expect(page.locator('body')).not.toContainText('Klasse');
    });
  }
  test('Der Betreiber meldet sich in einer Gruppe ab: auch die Übersicht dahinter ist weg', async ({ page }) => {
    await alsMaster(page);
    await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click();
    await expect(h1(page)).toHaveText('Klasse Eins');
    await knopf(page, 'Abmelden').click();
    await expect(h1(page)).toHaveText('Anmelden');
    // Von hier führt ein Weg zum Master-Passwort, nur in dieser Fassung der Gruppenseite.
    await page.getByRole('link', { name: '← Alle Gruppen' }).click();
    await expect(page.getByLabel('Master-Passwort')).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel('Gruppen-Code')).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel('Master-Passwort')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Klasse');
  });
  test('Falsche PIN und unbekannter Code: gleicher Text, der Code bleibt stehen', async ({ page }) => {
    for (const [code, pin] of [['EINS-0001', '0000'], ['GIBTSNICHT', PIN], ['EINS-0001', '8888']]) {
      await alsAdmin(page, code, pin);
      await expect(page.getByRole('alert')).toHaveText('Der Code oder die PIN stimmt nicht.');
      await expect(page.getByLabel('Gruppen-Code')).toHaveValue(code);
      await expect(page.getByLabel('Admin-PIN')).toHaveValue('');
    }
    await alsMaster(page, 'falsch');
    await expect(page.getByRole('alert')).toHaveText('Das Passwort stimmt nicht.');
  });
  test('Unvollständige Eingaben gehen nicht an den Server, Kleinbuchstaben und Leerzeichen im Code schaden nicht', async ({ page }) => {
    for (const [code, pin] of [['', PIN], ['EINS-0001', ''], ['EINS-0001', '12'], ['EINS-0001', 'abcd']]) {
      await alsAdmin(page, code, pin);
      await expect(page.getByRole('alert')).toHaveText('Bitte Code und PIN mit 4 Ziffern eingeben.');
    }
    await alsMaster(page, '');
    await expect(page.getByRole('alert')).toHaveText('Bitte das Master-Passwort eingeben.');
    expect(w.anfragen).toEqual([]);
    await alsAdmin(page, ' eins-0001 ');
    await expect(h1(page)).toHaveText('Klasse Eins');
  });
  test('Zu viele falsche Versuche: Wartezeit für beide Formulare', async ({ page }) => {
    for (let i = 0; i < 6; i++) { await alsAdmin(page, 'EINS-0001', '0000'); await expect(page.getByRole('alert')).not.toBeEmpty(); }
    await expect(page.getByRole('alert')).toHaveText('Zu oft die falsche PIN. Versuch es in 15 Minuten noch einmal.');
    for (let i = 0; i < 6; i++) { await alsMaster(page, 'falsch'); await expect(page.getByRole('alert')).not.toBeEmpty(); }
    await expect(page.getByRole('alert')).toHaveText('Zu oft das falsche Passwort. Versuch es in 60 Minuten noch einmal.');
  });
  test('Doppeltipp schickt eine Anmeldung', async ({ page }) => {
    let los; w.stoerung = () => new Promise(r => { los = r; });
    await alsAdmin(page);
    await page.getByLabel('Admin-PIN').press('Enter');
    await expect.poll(() => typeof los).toBe('function');
    w.stoerung = null; los();
    await expect(h1(page)).toHaveText('Klasse Eins');
    expect(w.waren('POST')).toBe(1);
  });
});

test.describe('AB2: Fehler', () => {
  const FAELLE = { 401: () => antwort(401, {}), 403: () => antwort(403, {}), 429: () => antwort(429, { retryAfter: 600 }), 500: () => antwort(500, { error: TECHNIK }), 503: () => antwort(503, { error: 'x' }), netz: () => 'netz',
    'Fehlerseite ohne JSON': () => ({ ...antwort(502, {}), contentType: 'text/html', body: '<h1>Bad gateway</h1>' }),
    'Erfolg ohne JSON': () => ({ ...antwort(200, {}), contentType: 'text/html', body: '<h1>Portal</h1>' }) };
  const TECHNIK = 'D1_ERROR: no such table: groups: SQLITE_ERROR'; // darf nirgends erscheinen
  const ohneTechnik = page => expect(page.locator('body')).not.toContainText(/D1_ERROR|Bad gateway|Portal/);
  const stoere = (teil, fall) => { w.stoerung = name => (name.includes(teil) ? FAELLE[fall]() : undefined); };
  const textZu = fall => (fall === '429' ? 'Versuch es in 10 Minuten noch einmal.' : NICHT);

  const LADEN = [
    ['GET /api/admin/group/', 'Kinder', page => expect(h1(page)).toHaveText('Klasse Eins')],
    ['GET /api/admin/players/', 'Üben', page => expect(page.getByRole('main')).toContainText('Mia')],
    ['GET /api/admin/herausforderungen/', 'Herausforderungen', page => expect(page.getByRole('main')).toContainText('Tom gegen Mia')],
    ['GET /api/leaderboard/', 'Rangliste', page => expect(page.getByRole('main')).toContainText('Tom')],
  ];
  for (const [teil, wo, da] of LADEN) {
    test(`Laden von ${teil}`, async ({ page }) => {
      w.duell(kinder.Tom, kinder.Mia); w.blitz(kinder.Tom, 12);
      for (const fall of Object.keys(FAELLE)) {
        stoere(teil, fall);
        await alsAdmin(page);
        if (['401', '403'].includes(fall)) {
          if (wo === 'Rangliste') await reiter(page, wo).catch(() => {});
          await expect(h1(page)).toHaveText('Anmelden');
          await expect(page.getByRole('alert')).toHaveText(NEU);
          await expect(page.getByLabel('Gruppen-Code')).toHaveValue('EINS-0001');
          expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
          continue;
        }
        await reiter(page, wo);
        await expect(page.getByRole('main').getByRole('alert')).toContainText(textZu(fall));
      await ohneTechnik(page);
        w.stoerung = null;
        const vorher = w.anfragen.length;
        await knopf(page, 'Noch einmal versuchen').click();
        await da(page);
        await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
        expect(w.anfragen.slice(vorher).filter(a => !a.includes(teil.slice(4)))).toEqual([]); // nur, was fehlte
        expect(w.anfragen.length - vorher).toBe(1);
        await page.evaluate(() => sessionStorage.clear());
      }
    });
  }
  test('Laden der Übersicht', async ({ page }) => {
    for (const fall of Object.keys(FAELLE)) {
      stoere('GET /api/super/gruppen', fall);
      await alsMaster(page);
      if (['401', '403'].includes(fall)) {
        await expect(page.getByRole('alert')).toHaveText(NEU);
        await expect(page.getByLabel('Master-Passwort')).toBeVisible();
        continue;
      }
      await expect(page.getByRole('main').getByRole('alert')).toContainText(textZu(fall));
      await ohneTechnik(page);
      await expect(page.locator('body')).not.toContainText('Es gibt noch keine Gruppe');
      w.stoerung = null;
      await knopf(page, 'Noch einmal versuchen').click();
      await expect(page.getByRole('main')).toContainText('Klasse Zwei');
      await page.evaluate(() => sessionStorage.clear());
    }
  });
  test('Anmelden: 429, 500, 503 und kein Netz', async ({ page }) => {
    for (const fall of Object.keys(FAELLE).filter(f => !['401', '403'].includes(f))) {
      stoere('POST', fall);
      await alsAdmin(page);
      await expect(page.getByRole('alert')).toContainText(textZu(fall));
      await ohneTechnik(page);
      await alsMaster(page);
      await expect(page.getByRole('alert')).toContainText(textZu(fall));
      await ohneTechnik(page);
    }
  });

  const kindWeg = async page => { await knopf(page, 'Mia öffnen').click(); await knopf(dialog(page), 'Mia löschen …').click(); await knopf(dialog(page), 'Löschen').click(); };
  const tagWeg = async page => { await reiter(page, 'Verwalten'); await knopf(page, 'Ergebnisse löschen …').click(); await knopf(dialog(page), 'Löschen').click(); };
  const gruppeWeg = async page => { await reiter(page, 'Verwalten'); await knopf(page, 'Gruppe löschen …').click(); await dialog(page).getByRole('textbox').fill('EINS-0001'); await knopf(dialog(page), 'Gruppe löschen').click(); };
  for (const [was, teil, tu] of [['Kind', 'DELETE /api/admin/players/', kindWeg], ['Tag', 'DELETE /api/admin/scores/', tagWeg], ['Gruppe', 'DELETE /api/admin/group/', gruppeWeg]]) {
    test(`Löschen: ${was}`, async ({ page }) => {
      w.blitz(kinder.Tom, 12);
      for (const fall of Object.keys(FAELLE)) {
        await page.goto('about:blank');
        await alsAdmin(page);
        await expect(h1(page)).toHaveText('Klasse Eins');
        stoere(teil, fall);
        await tu(page);
        if (['401', '403'].includes(fall)) {
          await expect(page.getByRole('alert')).toHaveText(NEU);
          await expect(dialog(page)).toHaveCount(0);
        } else {
          await expect(dialog(page).getByRole('alert')).toContainText(textZu(fall));
          await ohneTechnik(page);
          await expect(page.locator('body')).not.toContainText(/(ist|sind) gelöscht\./);
          expect([w.zahl('groups'), w.zahl('players'), w.zahl('blitz_runden')]).toEqual([2, 4, 1]);
          await page.evaluate(() => sessionStorage.clear());
        }
        w.stoerung = null;
      }
    });
  }
  for (const fall of ['500', 'netz', 'Erfolg ohne JSON']) {
    test(`Kind gelöscht, das Nachladen danach scheitert (${fall})`, async ({ page }) => {
      await alsAdmin(page);
      await expect(knopf(page, 'Mia öffnen')).toBeVisible();
      stoere('GET /api/admin/players/', fall);
      await kindWeg(page);
      await expect(page.locator('#toast')).toHaveText('Mia ist gelöscht.');
      await expect(page.getByRole('main').getByRole('alert')).toContainText(NICHT);
      await ohneTechnik(page);
      w.stoerung = null;
      await knopf(page, 'Noch einmal versuchen').click();
      await expect(namen(page)).toHaveText(['Ägidius', 'Tom']);
    });
  }
  test('Kind ist schon gelöscht (Antwort ging verloren): die Liste stimmt danach', async ({ page }) => {
    await alsAdmin(page);
    await knopf(page, 'Mia öffnen').click();
    await knopf(dialog(page), 'Mia löschen …').click();
    w.db.prepare('DELETE FROM players WHERE id = ?').run(kinder.Mia.id);
    await knopf(dialog(page), 'Löschen').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('Mia');
  });
});

test.describe('AB3, AB4: Betreiber und Betreuende', () => {
  test('„Öffnen“, zurück, nächste Gruppe', async ({ page }) => {
    await alsMaster(page);
    for (const [name, kind] of [['Klasse Eins', 'Tom'], ['Klasse Zwei', 'Eva']]) {
      await page.getByRole('link', { name: `${name} öffnen` }).click();
      await expect(h1(page)).toHaveText(name);
      await expect(page.getByRole('main')).toContainText(kind);
      await page.getByRole('link', { name: '← Alle Gruppen' }).click();
      await expect(h1(page)).toHaveText('Alle Gruppen');
    }
    expect(w.waren('POST')).toBe(1);
  });
  test('Betreuende sehen keinen Weg zur Übersicht', async ({ page }) => {
    await page.goto(`${GRUPPE}/`);
    await expect(page.locator('a')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Master|Alle Gruppen|Betreiber/);
    await alsAdmin(page);
    await expect(h1(page)).toHaveText('Klasse Eins');
    await expect(page.locator('a')).toHaveCount(0);
    await page.goto(`${BETREIBER}/`); // die Anmeldung einer Gruppe gilt dort nicht, auch nicht von Hand hineingelegt
    await expect(page.getByLabel('Master-Passwort')).toBeVisible();
    await page.evaluate(() => sessionStorage.setItem('rechenheld-anmeldung', JSON.stringify({ art: 'gruppe', anmeldung: 'x', code: 'EINS-0001' })));
    await page.reload();
    await expect(page.getByLabel('Master-Passwort')).toBeVisible();
    expect(w.waren('/api/super/')).toBe(0);
  });
  test('Gruppenseite mit einer Anmeldung des Betreibers, von Hand hineingelegt: nur das Formular', async ({ page }) => {
    await alsMaster(page);
    await expect(h1(page)).toHaveText('Alle Gruppen');
    const speicher = await page.evaluate(() => ({ ...sessionStorage }));
    await page.goto(`${GRUPPE}/?gruppe=EINS-0001`);
    await page.evaluate(s => Object.entries(s).forEach(([k, v]) => sessionStorage.setItem(k, v)), speicher);
    await page.reload();
    await expect(page.getByLabel('Gruppen-Code')).toHaveValue('EINS-0001');
    await expect(page.locator('a')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Tom|Alle Gruppen/);
  });
  test('Adresse mit ?gruppe= ohne passende Anmeldung: Formular mit Code, nie die andere Gruppe', async ({ page }) => {
    await page.goto(`${GRUPPE}/?gruppe=zwei-0002`);
    await expect(page.getByLabel('Gruppen-Code')).toHaveValue('ZWEI-0002');
    await alsAdmin(page);
    await expect(h1(page)).toHaveText('Klasse Eins');
    await page.waitForLoadState('networkidle'); // sonst zählen noch Abrufe der ersten Seite mit
    const vorher = w.anfragen.length;
    await page.goto(`${GRUPPE}/?gruppe=ZWEI-0002`);
    await expect(page.getByLabel('Gruppen-Code')).toHaveValue('ZWEI-0002');
    await expect(page.locator('body')).not.toContainText('Tom');
    expect(w.anfragen.length).toBe(vorher);
    await page.getByLabel('Admin-PIN').fill('8888');
    await knopf(page, 'Gruppe öffnen').click();
    await expect(h1(page)).toHaveText('Klasse Zwei');
  });
  test('Beim Verlassen ist die Seite leer, beim Zurückholen kommt die Gruppe wieder', async ({ page }) => {
    await alsAdmin(page);
    await expect(page.getByRole('main')).toContainText('Tom');
    // So hebt der Browser die Seite für „Zurück“ auf.
    const verlassen = await page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); return document.body.textContent; });
    expect(verlassen).not.toMatch(/Tom|Mia|Klasse Eins|EINS-0001/);
    await page.evaluate(() => { dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });
    await expect(page.getByRole('main')).toContainText('Tom');
  });
  test('Aus ?gruppe=ZWEI heraus an Gruppe Eins angemeldet: Neu laden bleibt bei Eins', async ({ page }) => {
    await page.goto(`${GRUPPE}/?gruppe=ZWEI-0002`);
    await page.getByLabel('Gruppen-Code').fill('EINS-0001');
    await page.getByLabel('Admin-PIN').fill(PIN);
    await knopf(page, 'Gruppe öffnen').click();
    await expect(h1(page)).toHaveText('Klasse Eins');
    await page.reload();
    await expect(h1(page)).toHaveText('Klasse Eins');
  });
  test('Betreiber mit einer Gruppe, die es nicht gibt', async ({ page }) => {
    await alsMaster(page);
    await expect(h1(page)).toHaveText('Alle Gruppen');
    await page.goto(`${BETREIBER}/gruppe?gruppe=WEG`);
    await expect(page.getByRole('main')).toContainText('Diese Gruppe gibt es nicht.');
    await page.getByRole('link', { name: '← Alle Gruppen' }).click();
    await expect(h1(page)).toHaveText('Alle Gruppen');
  });
  test('Code mit Umlaut und Leerzeichen', async ({ page }) => {
    w.gruppe('GRÜNE 3/4#A', 'Grüne');
    await alsMaster(page);
    await page.getByRole('link', { name: 'Grüne öffnen' }).click();
    await expect(h1(page)).toHaveText('Grüne');
    await expect(page.getByRole('main')).toContainText('GRÜNE 3/4#A');
    w.blitz({ ...w.kind('GRÜNE 3/4#A', 'Uwe') }, 9);
    await reiter(page, 'Rangliste');
    await expect(page.getByRole('rowheader')).toHaveText('Uwe');
  });
});

test.describe('Nach dem Abmelden', () => {
  test('kein Name, kein Code, Fokus auf der Überschrift', async ({ page }) => {
    await alsAdmin(page);
    await knopf(page, 'Mia öffnen').click();
    await knopf(dialog(page), 'Mia löschen …').click();
    await knopf(dialog(page), 'Löschen').click();
    await expect(page.locator('#toast')).toHaveText('Mia ist gelöscht.');
    await knopf(page, 'Abmelden').focus();
    await page.keyboard.press('Enter');
    await expect(h1(page)).toHaveText('Anmelden');
    await expect(h1(page)).toBeFocused();
    await expect(page.locator('body')).not.toContainText('Mia');
    await expect(page.getByLabel('Gruppen-Code')).toHaveValue('');
  });
  test('Verweise behalten den Fokus, wenn eine Antwort ankommt', async ({ page }) => {
    let los = [];
    w.stoerung = n => (n.includes('/players/') ? new Promise(f => { los.push(f); }) : undefined);
    await alsMaster(page);
    await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click();
    await expect.poll(() => los.length).toBe(1);
    const zurueck = page.getByRole('link', { name: '← Alle Gruppen' });
    await zurueck.focus();
    los[0]();
    await expect(page.getByRole('main')).toContainText('Mia');
    await expect(zurueck).toBeFocused();
  });
  test('Ohne sichere Verbindung geht das Anmelden nicht, und das steht da', async ({ page }) => {
    page.erlaubt = true;
    await page.addInitScript(() => Object.defineProperty(crypto, 'subtle', { value: undefined }));
    await alsAdmin(page);
    await expect(page.getByRole('alert')).toHaveText(NICHT);
  });
});

test.describe('AB5 bis AB7: Schutz der Seiten', () => {
  test('Namen mit HTML erscheinen überall als Text und machen nichts breiter', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    w.gruppe('BOES-0003', BOESE2 + LANG);
    const a = w.kind('BOES-0003', BOESE), b = w.kind('BOES-0003', LANG);
    w.blitz(a, 9); w.blitz(b, 8); w.stand(a, { 1: { totalCorrect: 1 } }); w.duell(a, b, gespielt(9, 90, 9, 80)); w.duell(b, a);
    const pruefe = async () => {
      expect(await page.evaluate(() => [window.__xss, document.querySelectorAll('img').length, document.querySelectorAll('body script').length,
        document.documentElement.scrollWidth - document.documentElement.clientWidth])).toEqual([undefined, 0, 0, 0]);
      const d = dialog(page);
      if (await d.count()) expect(await d.evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0);
    };
    await alsMaster(page);
    await expect(page.getByRole('main')).toContainText(BOESE2);
    await pruefe();
    await page.getByRole('link', { name: `${BOESE2}${LANG} öffnen` }).click();
    await expect(h1(page)).toHaveText(BOESE2 + LANG);
    for (const r of ['Kinder', 'Üben', 'Rangliste', 'Herausforderungen']) {
      await reiter(page, r);
      await expect(page.getByRole('main')).toContainText(BOESE);
      await expect(page.getByRole('main')).toContainText(LANG);
      await pruefe();
    }
    await reiter(page, 'Kinder');
    await knopf(page, `${BOESE} öffnen`).click();
    await expect(dialog(page)).toContainText(BOESE); await pruefe();
    await knopf(dialog(page), `${BOESE} löschen …`).click();
    await expect(dialog(page).getByRole('heading')).toHaveText(`${BOESE} löschen?`); await pruefe();
    await page.keyboard.press('Escape');
    await reiter(page, 'Verwalten');
    await knopf(page, 'Gruppe löschen …').click();
    await expect(dialog(page)).toContainText(BOESE2); await pruefe();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: '← Alle Gruppen' }).click();
    await neueGruppe(page, BOESE, 'NEU-1', '1234');
    await expect(dialog(page)).toContainText(BOESE); await pruefe();
  });
  for (const [seite, rein] of [['Gruppenseite', alsAdmin], ['Verwaltung', alsMaster]]) {
    test(`${seite}: Die Regel der Seite hält eingeschleusten Code, fremde Skripte und fremde Adressen auf`, async ({ page }) => {
      page.erlaubt = true;
      await page.route('https://fremd.example/**', r => r.fulfill({ body: 'window.__xss = 2', contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
      await rein(page);
      await expect(h1(page)).not.toHaveText('Anmelden');
      expect(page.fehler).toEqual([]);
      const netz = await page.evaluate(async boese => {
        document.querySelector('h1').innerHTML = boese;
        const s = document.createElement('script'); s.src = 'https://fremd.example/x.js'; document.head.append(s);
        const t = document.createElement('script'); t.textContent = 'window.__xss = 3'; document.head.append(t);
        const r = await fetch('https://fremd.example/x').then(() => 'offen', () => 'zu');
        await new Promise(f => setTimeout(f, 300));
        return r;
      }, BOESE);
      expect([netz, await page.evaluate(() => window.__xss)]).toEqual(['zu', undefined]);
    });
    test(`${seite}: in einem fremden Rahmen leer`, async ({ page }) => {
      await rein(page);
      await expect(h1(page)).not.toHaveText('Anmelden');
      const adresse = page.url();
      for (const mehr of ['', 'sandbox', 'sandbox="allow-scripts allow-same-origin"']) {
        await page.route('**/rahmen.html', r => r.fulfill({ contentType: 'text/html', body: `<iframe ${mehr} src="${adresse}"></iframe>` }));
        page.erlaubt = true; // sandbox ohne Skripte meldet sich in der Konsole
        await page.goto('/rahmen.html');
        const rahmen = page.frameLocator('iframe');
        await expect(rahmen.locator('body')).toHaveCount(1);
        await page.waitForTimeout(300);
        expect(await rahmen.locator('body').innerText()).not.toMatch(/Klasse|Gruppen|Rechenheld|Anmelden/); // höchstens die Meldung des Browsers
        await expect(rahmen.locator('input, dialog')).toHaveCount(0);
      }
      // Fehlen die Kopfzeilen einmal, hält das Skript die Seite leer.
      await page.context().unrouteAll();
      await verbinde(page.context(), w, { mitKopfzeilen: false });
      await page.route('**/rahmen.html', r => r.fulfill({ contentType: 'text/html', body: `<iframe src="${adresse}"></iframe>` }));
      await page.goto('/rahmen.html');
      await expect(page.frameLocator('iframe').locator('script[src*="seite.js"]')).toHaveCount(1); // die Seite selbst ist da
      await page.waitForTimeout(300);
      expect((await page.frameLocator('iframe').locator('body').innerHTML()).trim()).toBe('');
    });
  }
  test('Ohne Skripte leer', async ({ browser }) => {
    const k = await browser.newContext({ javaScriptEnabled: false });
    await liefere(k);
    const s = await k.newPage();
    for (const adresse of [`${GRUPPE}/`, `${BETREIBER}/`, `${BETREIBER}/gruppe`]) {
      await s.goto(adresse);
      expect((await s.locator('body').innerText()).trim()).toBe('');
    }
    await k.close();
  });
});

test.describe('AB8: Kinder und Üben', () => {
  for (const zone of ['Europe/Berlin', 'Pacific/Auckland', 'America/Los_Angeles']) {
    test.describe(zone, () => {
      test.use({ timezoneId: zone });
      test('Kinder: Reihenfolge, zuletzt aktiv, aktive Tage', async ({ page }) => {
        const { Tom, Mia } = kinder, Alt = w.kind('EINS-0001', 'Alt', 200);
        w.zeit(Mia, 'training', 60); w.zeit(Mia, 'training', 60, 1); w.zeit(Mia, 'blitz', 60, 9); w.zeit(Tom, 'training', 60, 12);
        await alsAdmin(page);
        await expect(page.getByRole('heading', { name: '1 von 4 Kindern war in den letzten 7 Tagen aktiv' })).toBeVisible();
        await expect(namen(page)).toHaveText(['Mia', 'Tom', 'Ägidius', 'Alt']);
        const spalten = async n => (await zeile(page, n).getByRole('cell').allTextContents()).slice(0, 2);
        expect(await spalten('Mia')).toEqual(['heute', '3']);
        expect(await spalten('Tom')).toEqual(['vor 12 Tagen', '1']);
        expect(await spalten('Ägidius')).toEqual(['noch nie', '0']);
        expect(await spalten('Alt')).toEqual(['schon lange nicht', '0']);
        await knopf(page, 'Alt öffnen').click();
        const seit = deutsch(200);
        await expect(dialog(page)).toContainText(`Dabei seit ${kurz(seit)}${seit.slice(0, 4)}`);
        await expect(dialog(page)).toContainText('An 0 der letzten 30 Tage aktiv, zuletzt schon lange nicht.');
      });
    });
  }
  test('Üben: Zeiten, Lernstand, Alphabet, Satz zu den übrigen Bereichen', async ({ page }) => {
    const { Tom, Mia } = kinder;
    w.zeit(Tom, 'training', 3660); w.zeit(Tom, 'training', 60, 3); w.zeit(Tom, 'blitz', 60, 2); w.zeit(Tom, 'turnier', 600); w.zeit(Tom, 'training', 6000, 8);
    w.stand(Tom, { 1: { consecutivePerfect: 6, totalCorrect: 60 }, 2: { consecutivePerfect: 5, totalCorrect: 50 }, 3: { consecutivePerfect: 0, totalCorrect: 1 }, 4: { consecutivePerfect: 0, totalCorrect: 0 } });
    w.stand(Mia, 'kaputt');
    await alsAdmin(page);
    await reiter(page, 'Üben');
    await expect(namen(page)).toHaveText(['Ägidius', 'Mia', 'Tom', 'Ägidius', 'Mia', 'Tom']);
    const zeiten = page.getByRole('table').first(), stand = page.getByRole('table').nth(1);
    expect((await zeiten.locator('tbody tr').nth(2).getByRole('cell').allTextContents()).map(t => t.replace(/\u00a0/g, ' '))).toEqual(['1 Std. 2 Min.', '1 Min.', '10 Min.']);
    expect(await zeiten.locator('tbody tr').nth(0).getByRole('cell').allTextContents()).toEqual(['–', '–', '–']);
    const tom = stand.locator('tbody tr').nth(2);
    await expect(tom).toContainText('1 von 10');
    const reihen = await tom.getByRole('listitem').allTextContents();
    expect(reihen).toHaveLength(10);
    expect(reihen.slice(0, 4).map(t => t.replace(/^\d+(?=\d+er)/, ''))).toEqual(['1er-Reihe: sicher', '2er-Reihe: übt noch', '3er-Reihe: übt noch', '4er-Reihe: noch nicht geübt']);
    await expect(page.getByRole('main')).toContainText('Den Lernstand dieser Bereiche schickt die App bisher nicht. Blitz-Runden daraus stehen in der Rangliste.');
    await expect(page.locator('body')).not.toContainText(/Durchschnitt|kommt später|kommt mit/);
  });
});

test.describe('AB9: Rangliste', () => {
  test('Woche, Bereich und Reihenfolge wie vom Server, „Aufgaben“ nur im Einmaleins', async ({ page }) => {
    const { Tom, Mia, Ägidius } = kinder, t = jetzt();
    w.blitz(Tom, 12, { submitted_at: t }); w.blitz(Mia, 12, { submitted_at: t - 9, umfang: 'gross' }); w.blitz(Ägidius, 12, { score: 999 });
    w.blitz(Tom, 5, { bereich: 'plus' }); w.blitz(Mia, 7, { bereich: 'plus', datum: weltzeit(7), submitted_at: t - 7 * TAG });
    await alsAdmin(page);
    expect(w.waren('/api/leaderboard/')).toBe(0); // erst beim Öffnen
    await reiter(page, 'Rangliste');
    const reihen = () => page.locator('tbody tr').evaluateAll(l => l.map(z => [...z.children].map(c => c.textContent).join('|')));
    await expect.poll(reihen).toEqual(['1|Ägidius|12|kleines 1×1', '2|Mia|12|großes 1×1', '3|Tom|12|kleines 1×1']);
    await expect(page.getByRole('main')).toContainText('Im Einmaleins zählen nur Runden mit allen Reihen.');
    await auswahl(page, 'Bereich').focus();
    await auswahl(page, 'Bereich').selectOption({ label: 'Plus' });
    await expect.poll(reihen).toEqual(['1|Tom|5']);
    await expect(auswahl(page, 'Bereich')).toBeFocused();
    await expect(page.getByRole('main')).not.toContainText('Im Einmaleins');
    await auswahl(page, 'Woche').selectOption({ index: 1 });
    await expect.poll(reihen).toEqual(['1|Mia|7']);
    await auswahl(page, 'Woche').selectOption({ index: 3 });
    await expect(page.getByRole('main')).toContainText('In dieser Woche hat noch niemand einen Blitz in „Plus“ gespielt.');
    await expect(page.getByRole('table')).toHaveCount(0);
  });
  test('dieselbe Liste wie in der App', async ({ page, context }) => {
    const { Tom, Mia, Ägidius } = kinder, t = jetzt();
    w.blitz(Tom, 12, { submitted_at: t }); w.blitz(Mia, 12, { submitted_at: t - 9, umfang: 'gross' }); w.blitz(Ägidius, 12, { score: 999 }); w.blitz(Tom, 9);
    const app = await context.newPage();
    await frischerStart(app);
    await app.evaluate(() => {
      state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'EINS-0001', nickname: 'Tom', token: 'x', pendingUploads: [] };
      return mpShowLeaderboard(null, 'einmaleins');
    });
    const inDerApp = app.locator('#mp-leaderboard-body tr');
    await expect(inDerApp).toHaveCount(3);
    await alsAdmin(page);
    await reiter(page, 'Rangliste');
    await expect(page.locator('tbody tr')).toHaveCount(3);
    const hier = await page.locator('tbody tr').evaluateAll(l => l.map(z => [...z.children].slice(1).map(c => c.textContent)));
    for (const [i, teile] of hier.entries()) for (const text of teile) await expect(inDerApp.nth(i)).toContainText(text);
  });
  test('Späte Antwort landet nicht im falschen Bereich', async ({ page }) => {
    w.blitz(kinder.Tom, 12); w.blitz(kinder.Mia, 7, { bereich: 'plus' });
    const los = [];
    w.stoerung = n => (n.includes('bereich=einmaleins') ? new Promise(r => los.push(r)) : undefined);
    await alsAdmin(page);
    await reiter(page, 'Rangliste');
    await expect.poll(() => los.length).toBe(1);
    await auswahl(page, 'Bereich').selectOption({ label: 'Plus' });
    await expect(page.getByRole('main')).toContainText('Mia');
    los[0]();
    await page.waitForTimeout(300);
    await expect(namen(page)).toHaveText(['Mia']);
  });
});

test('AB10: „heute“ und „gestern“ stimmen kurz nach Mitternacht, auch wenn die Kinder fehlen', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T23:30:00Z'));
  w.stoerung = n => (n.includes('/players/') ? antwort(500, {}) : n.includes('/herausforderungen/')
    ? antwort(200, { herausforderungen: [{ am: Date.parse('2026-12-29T22:00:00Z') / 1000, von: 'Tom', an: 'Mia', stand: 'offen', vonRichtig: 1, aufgaben: {} }] }) : undefined);
  await alsAdmin(page);
  await reiter(page, /Herausforderungen/);
  await expect(page.locator('tbody tr')).toContainText('gestern, 23:00');
});
test('AB10: Herausforderungen mit allen Ständen und Filtern', async ({ page }) => {
  const { Tom, Mia, Ägidius } = kinder, t = jetzt();
  const c = o => ({ reihen_config: JSON.stringify(o) });
  w.duell(Tom, Mia, { created_at: t - 60, challenger_correct: 31, ...c({ alleReihen: true, rechenart: 'mult' }) });
  w.duell(Tom, Ägidius, { created_at: t - 120, ...gespielt(29, 300, 29, 290), ...c({ alleReihen: false, reihen: [3, 4], rechenart: 'div' }) });
  w.duell(Mia, Tom, { created_at: t - 180, ...gespielt(9, 1, 12, 1), ...c({ bereich: 'plus' }) });
  w.duell(Mia, Tom, { created_at: t - 240, ...gespielt(9, 1, 9, 1), reihen_config: 'kaputt' });
  w.duell(Mia, Tom, { created_at: t - 300, status: 'declined' });
  w.duell(Mia, Tom, { created_at: t - 29 * TAG });
  w.duell(Mia, Tom, { created_at: t - 31 * TAG });
  await alsAdmin(page);
  const r = page.getByRole('navigation').getByRole('button', { name: /Herausforderungen/ });
  await expect(r).toHaveText(/^Herausforderungen\s*2$/);
  await reiter(page, /Herausforderungen/);
  await expect(page.getByRole('heading', { name: '2 Herausforderungen warten auf eine Antwort' })).toBeVisible();
  const alles = () => page.locator('tbody tr').evaluateAll(l => l.map(z => [...z.children].map(c => c.textContent)).map(([wer, , ...rest]) => [wer, ...rest].join('|')));
  await expect.poll(alles).toEqual([
    'Tom gegen Mia|Einmaleins, alle Reihen|wartet|31, Antwort fehlt noch', 'Tom gegen Ägidius|Geteilt, Reihen: 3, 4|gespielt|29 : 29, Tom gewinnt nach Punkten',
    'Mia gegen Tom|Plus|gespielt|9 : 12, Tom gewinnt', 'Mia gegen Tom|Einmaleins, alle Reihen|gespielt|9 : 9, unentschieden',
    'Mia gegen Tom|Einmaleins, alle Reihen|abgelehnt|–', 'Mia gegen Tom|Einmaleins, alle Reihen|wartet|10, Antwort fehlt noch']);
  await knopf(page, 'Offen').click();
  await expect(knopf(page, 'Offen')).toHaveAttribute('aria-pressed', 'true');
  await expect(knopf(page, 'Offen')).toBeFocused();
  expect((await alles()).map(z => z.split('|')[2])).toEqual(['wartet', 'wartet']);
  await knopf(page, 'Beendet').click();
  expect((await alles()).map(z => z.split('|')[2])).toEqual(['gespielt', 'gespielt', 'gespielt', 'abgelehnt']);
  await expect(page.getByRole('main')).toContainText('Die letzten 30 Tage, neueste zuerst. Hier stehen nur Herausforderungen innerhalb der Gruppe.');
});

test.describe('AB11: Löschen', () => {
  test('Kind: Abbruch in jedem Schritt, danach zwei Kinder nacheinander, Doppeltipp ist eine Anfrage', async ({ page }) => {
    const Lang = w.kind('EINS-0001', LANG);
    await alsAdmin(page);
    for (const schritte of [['Schließen'], ['Mia löschen …', 'Zurück', 'Schließen']]) {
      await knopf(page, 'Mia öffnen').click();
      for (const s of schritte) await knopf(dialog(page), s).click();
      await expect(dialog(page)).toHaveCount(0);
      await expect(knopf(page, 'Mia öffnen')).toBeFocused();
    }
    await knopf(page, 'Mia öffnen').click();
    await knopf(dialog(page), 'Mia löschen …').click();
    await page.keyboard.press('Escape');
    expect(w.waren('DELETE')).toBe(0);
    for (const [k, name] of [[kinder.Mia, 'Mia'], [Lang, LANG]]) {
      await knopf(page, `${name} öffnen`).click();
      await knopf(dialog(page), `${name} löschen …`).click();
      await expect(dialog(page).getByRole('heading')).toHaveText(`${name} löschen?`);
      await knopf(dialog(page), 'Löschen').dblclick();
      await expect(page.locator('#toast')).toHaveText(`${name} ist gelöscht.`);
      await expect(dialog(page)).toHaveCount(0);
      await expect(page.getByRole('main')).not.toContainText(name);
      expect(w.anfragen.filter(a => a.startsWith('DELETE')).at(-1)).toBe(`DELETE /api/admin/players/${k.id}?group=EINS-0001`);
    }
    expect(w.waren('DELETE')).toBe(2);
    await expect(page.getByRole('heading', { name: /^0 von 2 Kindern/ })).toBeVisible();
    await expect(page.getByRole('banner')).toContainText('2 Kinder');
  });
  // Browser lassen einen Dialog bei wiederholtem Escape trotzdem zu gehen.
  for (const [ende, gut] of [['scheitert', false], ['gelingt spät', true]]) {
    test(`Rückfrage mit Escape geschlossen, während das Löschen läuft, es ${ende}`, async ({ page }) => {
      await alsAdmin(page);
      await knopf(page, 'Mia öffnen').click();
      await knopf(dialog(page), 'Mia löschen …').click();
      let los;
      w.stoerung = n => (n.startsWith('DELETE') ? new Promise(f => { los = () => f(gut ? undefined : antwort(500, {})); }) : undefined);
      await knopf(dialog(page), 'Löschen').click();
      await expect.poll(() => !!los).toBe(true);
      await page.evaluate(() => document.querySelector('dialog').close());
      await knopf(page, 'Tom öffnen').click();
      los();
      if (gut) await expect(dialog(page).getByRole('status')).toHaveText('Mia ist gelöscht.');
      await expect(dialog(page)).toHaveAccessibleName('Tom');
      if (!gut) { // „Das hat nicht geklappt.“ gehört nicht zu Tom, die Meldung wartet
        await page.evaluate(() => new Promise(r => setTimeout(r, 300)));
        await expect(dialog(page)).not.toContainText(NICHT);
        await knopf(dialog(page), 'Schließen').click();
        await expect(page.locator('#toast')).toHaveText(NICHT);
      }
      expect(w.zahl('players')).toBe(gut ? 3 : 4);
    });
  }
  test('Tag löschen, die Gruppe gibt es nicht mehr: kein „gab es keine Ergebnisse“', async ({ page }) => {
    await alsMaster(page);
    await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click();
    await reiter(page, 'Verwalten');
    w.db.prepare("UPDATE groups SET code = 'WEG' WHERE code = 'EINS-0001'").run();
    await knopf(page, 'Ergebnisse löschen …').click();
    await knopf(dialog(page), 'Löschen').click();
    await expect(dialog(page).getByRole('alert')).toHaveText(NICHT);
  });
  test('Doppeltipp auf „… löschen“ bestätigt nicht gleich die Rückfrage', async ({ page }) => {
    await alsAdmin(page);
    await knopf(page, 'Mia öffnen').click();
    const k = await knopf(dialog(page), 'Mia löschen …').boundingBox();
    await page.evaluate(() => { // die Rückfrage genau unter den Finger legen
      new MutationObserver(() => { const j = [...document.querySelectorAll('dialog button')].find(b => b.textContent === 'Löschen'); if (j) Object.assign(j.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh' }); })
        .observe(document.querySelector('dialog'), { childList: true, subtree: true });
    });
    await page.mouse.dblclick(k.x + k.width / 2, k.y + k.height / 2);
    await expect(dialog(page).getByRole('heading')).toHaveText('Mia löschen?');
    await page.waitForTimeout(600);
    expect(w.waren('DELETE')).toBe(0);
    await knopf(dialog(page), 'Löschen').click();
    await expect.poll(() => w.waren('DELETE')).toBe(1);
  });
  test('Gruppe: falscher Code, Abbruch, Kleinbuchstaben, danach ist sie weg', async ({ page }) => {
    await alsAdmin(page);
    await reiter(page, 'Verwalten');
    await knopf(page, 'Gruppe löschen …').click();
    await expect(dialog(page)).toContainText('Alle 3 Kinder und ihre Ergebnisse werden gelöscht.');
    for (const falsch of ['', 'EINS', 'ZWEI-0002']) {
      await dialog(page).getByRole('textbox').fill(falsch);
      await knopf(dialog(page), 'Gruppe löschen').click();
      await expect(dialog(page).getByRole('alert')).toHaveText('Der Code stimmt nicht.');
    }
    await knopf(dialog(page), 'Abbrechen').click();
    expect(w.waren('DELETE')).toBe(0);
    await knopf(page, 'Gruppe löschen …').click();
    await dialog(page).getByRole('textbox').fill(' eins-0001 ');
    await knopf(dialog(page), 'Gruppe löschen').dblclick();
    await expect(h1(page)).toHaveText('Anmelden');
    await expect(page.locator('#toast')).toHaveText('Klasse Eins ist gelöscht.');
    expect([w.waren('DELETE'), w.zahl('groups'), w.zahl('players')]).toEqual([1, 1, 1]);
    expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  });
  test('Gruppe als Betreiber: zurück in die Übersicht', async ({ page }) => {
    await alsMaster(page);
    await page.getByRole('link', { name: 'Klasse Zwei öffnen' }).click();
    await reiter(page, 'Verwalten');
    await knopf(page, 'Gruppe löschen …').click();
    await expect(dialog(page)).toContainText('Das eine Kind und seine Ergebnisse werden gelöscht.');
    await dialog(page).getByRole('textbox').fill('ZWEI-0002');
    await dialog(page).getByRole('textbox').press('Enter');
    await expect(h1(page)).toHaveText('Alle Gruppen');
    await expect(page.getByRole('main')).toContainText('Klasse Eins');
    await expect(page.getByRole('main')).not.toContainText('Klasse Zwei');
  });
});

test.describe('AB12: Ergebnisse eines Tages löschen', () => {
  test('jeder der sieben Tage: genau das angezeigte Datum geht raus, die Zahl steht da', async ({ page }) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j <= i % 3; j++) w.blitz(kinder.Tom, 9, { datum: weltzeit(i), submitted_at: jetzt() - i * TAG });
    w.blitz(kinder.Eva, 9);
    await alsAdmin(page);
    await reiter(page, 'Verwalten');
    await expect(page.getByLabel('Tag').getByRole('option')).toHaveCount(7);
    for (let i = 0; i < 7; i++) {
      await page.getByLabel('Tag').selectOption({ index: i });
      const text = await page.getByLabel('Tag').evaluate(s => s.selectedOptions[0].textContent);
      expect(text).toBe(['Heute, ', 'Gestern, '][i] ? ['Heute, ', 'Gestern, '][i] + kurz(weltzeit(i)) : kurz(weltzeit(i)));
      await knopf(page, 'Ergebnisse löschen …').click();
      await expect(dialog(page)).toContainText(kurz(weltzeit(i)));
      await knopf(dialog(page), 'Löschen').dblclick();
      await expect(dialog(page)).toHaveCount(0);
      await expect(page.locator('#toast')).toHaveText(i % 3 ? `${i % 3 + 1} Ergebnisse vom ${kurz(weltzeit(i))} sind gelöscht.` : `1 Ergebnis vom ${kurz(weltzeit(i))} ist gelöscht.`);
      expect(w.anfragen.filter(a => a.startsWith('DELETE'))).toHaveLength(i + 1);
      expect(w.anfragen.filter(a => a.startsWith('DELETE')).at(-1)).toContain(`date=${weltzeit(i)}`);
    }
    expect(w.zahl('blitz_runden')).toBe(3); // der achte Tag (zwei) und Eva
    await knopf(page, 'Ergebnisse löschen …').click();
    await knopf(dialog(page), 'Löschen').click();
    await expect(page.locator('#toast')).toHaveText(`Am ${kurz(weltzeit(6))} gab es keine Ergebnisse.`);
  });
  test('um 0:30 Uhr deutscher Zeit nennt „Heute“ noch den Tag nach Weltzeit', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-29T23:30:00Z'));
    await alsAdmin(page);
    await reiter(page, 'Verwalten');
    await knopf(page, 'Ergebnisse löschen …').click();
    await expect(dialog(page)).toContainText('29.12.');
    await knopf(dialog(page), 'Löschen').click();
    await expect(dialog(page)).toHaveCount(0);
    expect(w.anfragen.filter(a => a.startsWith('DELETE'))).toEqual(['DELETE /api/admin/scores/EINS-0001?date=2026-12-29']);
  });
  test('nach Mitternacht bei offener Seite: gelöscht wird der Tag aus der Rückfrage', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-29T23:59:00Z'));
    await alsAdmin(page);
    await reiter(page, 'Verwalten');
    await knopf(page, 'Ergebnisse löschen …').click();
    await page.clock.setFixedTime(new Date('2026-12-30T00:01:00Z'));
    await expect(dialog(page)).toContainText('29.12.');
    await knopf(dialog(page), 'Löschen').click();
    await expect.poll(() => w.waren('date=2026-12-29')).toBe(1);
  });
});

test.describe('AB13: Übersicht', () => {
  test('ohne Gruppe', async ({ page }) => {
    w.db.exec('DELETE FROM players; DELETE FROM groups');
    await alsMaster(page);
    await expect(page.getByRole('main')).toContainText('Es gibt noch keine Gruppe.');
    await expect(gruppenTabelle(page)).toHaveCount(0);
  });
  test('Zahlen, Balken und Stille, Reihenfolge vom Server', async ({ page }) => {
    const { Tom, Mia, Eva } = kinder;
    w.gruppe('LEER-0003', 'Leer');
    w.blitz(Tom, 9); w.blitz(Tom, 8); w.zeit(Mia, 'training', 60, 0); w.zeit(Mia, 'training', 60, 6); w.zeit(Eva, 'training', 60, 20);
    w.duell(Tom, Mia); w.duell(Tom, Mia, gespielt(9, 1, 8, 1)); w.duell(Mia, Tom, gespielt(9, 1, 8, 1));
    await alsMaster(page);
    await expect(gruppenTabelle(page).getByRole('rowheader')).toHaveText(['Klasse EinsEINS-0001', 'Klasse ZweiZWEI-0002', 'LeerLEER-0003']);
    await expect(page.getByRole('banner')).toContainText(/3\s*Gruppen/);
    await expect(page.getByRole('banner')).toContainText(/4\s*Kinder in Gruppen/);
    await expect(page.getByRole('banner')).toContainText(/2\s*davon aktiv in den letzten 7 Tagen/);
    await expect(page.getByRole('banner')).toContainText(/1\s*offene Heraus/);
    const r = n => page.locator('tbody tr').nth(n - 1);
    await expect(r(1)).toContainText('2 von 3');
    await expect(r(1)).toContainText('heute');
    await expect(r(1)).toContainText('2 Blitz-Runden');
    await expect(r(1)).toContainText('Duelle: 2 gespielt, 1 offen');
    await expect(r(1).getByRole('img')).toHaveAccessibleName('Aktive Kinder je Tag, heute zuletzt: 1, 0, 0, 0, 0, 0, 2');
    const hoehen = await r(1).getByRole('img').locator('i').evaluateAll(l => l.map(e => e.getBoundingClientRect().height));
    expect(hoehen).toHaveLength(7);
    expect(hoehen[6]).toBeGreaterThan(hoehen[0] * 1.8); expect(hoehen[0]).toBeGreaterThan(hoehen[1] * 2);
    await expect(r(2)).toContainText('vor 20 Tagen'); await expect(r(2)).toContainText('seit 20 Tagen still'); await expect(r(2)).toContainText('keine Runden');
    await expect(r(2)).not.toContainText('Duelle');
    await expect(r(3)).toContainText('0 von 0'); await expect(r(3)).toContainText('noch nie'); await expect(r(3)).not.toContainText('still');
    for (const n of ['Tom', 'Mia', 'Eva']) await expect(page.locator('body')).not.toContainText(n);
  });
  test('fünfzig Gruppen', async ({ page }) => {
    for (let i = 0; i < 48; i++) w.gruppe(`VIEL-${i}`);
    await alsMaster(page);
    await expect(gruppenTabelle(page).locator('tbody tr')).toHaveCount(50);
    expect(w.waren('GET')).toBe(1);
  });
});

async function neueGruppe(page, name, anfang, pin) {
  await knopf(page, 'Neue Gruppe').click();
  const d = dialog(page);
  await d.getByLabel('Name der Gruppe').fill(name);
  await d.getByLabel('Anfang des Codes, freiwillig').fill(anfang);
  await d.getByLabel('Admin-PIN').fill(pin);
  await knopf(d, 'Gruppe anlegen').click();
}
test.describe('AB14, AZ11: Neue Gruppe', () => {
  const TEXT = code => `Deine Rechenheld-Gruppe „Klasse 4a“ ist angelegt.\n\nFür die Kinder: Code ${code}. In Rechenheld auf „Freunde und Gruppe“ tippen und den Code eingeben. Die Eltern stimmen einmal in der App zu.\n\nNur für dich: Auf https://rechenheld-gruppe.marco-moebus.workers.dev/ siehst du, wie die Gruppe übt. Melde dich dort mit dem Code und deiner Admin-PIN 9753 an. Heb die PIN gut auf und gib sie nicht an die Kinder weiter.`;
  const neuerCode = () => w.db.prepare("SELECT code FROM groups WHERE name = 'Klasse 4a'").get()?.code;
  test('Text zum Weitergeben, kopieren, danach ist die PIN nirgends mehr', async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await alsMaster(page);
    await neueGruppe(page, 'Klasse 4a', ' igel ', '9753');
    await expect(dialog(page)).toContainText('Die Gruppe ist angelegt');
    const code = neuerCode();
    expect(code).toMatch(/^IGEL-[A-Z2-9]{6}$/);
    await expect(dialog(page).getByText('Für die Kinder')).toHaveText(TEXT(code), { useInnerText: true });
    if (browserName === 'chromium') {
      await knopf(dialog(page), 'Text kopieren').click();
      await expect(dialog(page).getByRole('status')).toHaveText('Der Text ist kopiert.');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(TEXT(code));
    }
    await knopf(dialog(page), 'Fertig').click();
    await expect(page.getByRole('link', { name: 'Klasse 4a öffnen' })).toBeVisible();
    await expect(page.locator('dialog')).toBeEmpty(); // der Dialog leert sich erst mit dem Ereignis „close“
    const rest = await page.evaluate(() => document.documentElement.outerHTML + JSON.stringify({ ...sessionStorage, ...localStorage }) + location.href);
    for (const x of ['9753', hash('9753')]) expect(rest).not.toContain(x);
    await alsAdmin(page, code, '9753');
    await expect(h1(page)).toHaveText('Klasse 4a');
  });
  test('Kopieren verboten: Hinweis, der Text lässt sich markieren', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await alsMaster(page);
    await neueGruppe(page, 'Klasse 4a', 'IGEL', '9753');
    await knopf(dialog(page), 'Text kopieren').click();
    await expect(dialog(page).getByRole('status')).toHaveText('Kopieren geht hier nicht. Bitte von Hand markieren.');
    // Von Hand markiert bleiben die Absätze, in WebKit nur mit white-space: pre-wrap.
    const markiert = await dialog(page).getByText('Für die Kinder').evaluate(e => { getSelection().selectAllChildren(e); return String(getSelection()); });
    expect(markiert.trim()).toBe(TEXT(neuerCode()));
  });
  test('Ohne Anfang würfelt der Server den ganzen Code', async ({ page }) => {
    await alsMaster(page);
    await neueGruppe(page, 'Klasse 4a', '', '9753');
    await expect(dialog(page)).toContainText('Die Gruppe ist angelegt');
    expect(neuerCode()).toMatch(/^[A-Z2-9]{6}$/);
    await expect(dialog(page).getByText('Für die Kinder')).toHaveText(TEXT(neuerCode()), { useInnerText: true });
  });
  test('Fehlende Angaben und Fehler vom Server: Eingaben bleiben', async ({ page }) => {
    await alsMaster(page);
    const d = dialog(page), werte = () => d.getByRole('textbox').evaluateAll(l => l.map(e => e.value));
    w.stoerung = n => (n.startsWith('POST /api/groups') ? antwort(500, {}) : undefined);
    await neueGruppe(page, 'Klasse 4a', 'IGEL', '9753');
    await expect(d.getByRole('alert')).toHaveText(NICHT);
    expect(await werte()).toEqual(['Klasse 4a', 'IGEL', '9753']);
    const vorher = w.waren('POST');
    for (const [feld, wert] of [['Name der Gruppe', ' '], ['Admin-PIN', '12'], ['Admin-PIN', '12ab']]) {
      const f = d.getByLabel(feld), alt = await f.inputValue();
      await f.fill(wert);
      await knopf(d, 'Gruppe anlegen').click();
      await expect(d.getByRole('alert')).toHaveText('Bitte einen Namen und eine PIN mit 4 Ziffern eingeben.');
      await f.fill(alt);
    }
    expect(w.waren('POST')).toBe(vorher);
    w.stoerung = null;
    await knopf(d, 'Gruppe anlegen').dblclick();
    await expect(d).toContainText('Die Gruppe ist angelegt');
    expect(w.zahl('groups')).toBe(3);
  });
  test('Antwort ging verloren: Die Seite sagt es, und die neue Gruppe steht in der Liste', async ({ page }) => {
    await alsMaster(page);
    await expect(gruppenTabelle(page)).toBeVisible();
    ohneAntwort('POST /api/groups');
    await neueGruppe(page, 'Klasse 4a', 'IGEL', '9753');
    await expect(dialog(page).getByRole('alert')).toHaveText('Es kam keine Antwort. Vielleicht gibt es die Gruppe schon. Sieh in der Liste nach, bevor du sie noch einmal anlegst.');
    await knopf(dialog(page), 'Abbrechen').click();
    await expect(page.getByRole('link', { name: 'Klasse 4a öffnen' })).toBeVisible();
    expect(w.zahl('groups')).toBe(3);
  });
});

// „Gruppen schützen“, G-18, G-18a und G-19b: GB9, GB12 und GB23, mit beiden Anmeldungen (AD35)
test.describe('Neue PIN und Beitritt', () => {
  const FEHLER = 'Das hat nicht geklappt. Versuch es noch einmal.';
  const OHNE = 'Es kam keine Antwort. Vielleicht gilt die neue PIN schon. Speichere sie zur Sicherheit noch einmal.';
  const alsMasterInEins = async page => { await alsMaster(page); await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click(); };
  const oeffnePin = async (page, name) => {
    await knopf(page, `${name} öffnen`).click();
    await knopf(dialog(page), 'Neue PIN geben').click();
    await expect(dialog(page).getByRole('heading')).toHaveText(`Neue PIN für ${name}`);
  };
  const speichere = async (page, pin) => { await dialog(page).getByLabel('Neue PIN').fill(pin); await knopf(dialog(page), 'Speichern').click(); };
  const anmeldung = async (nickname, pin) => {
    const r = await w.worker.fetch(new Request(`${V.API}/api/players/auth`, { method: 'POST', body: JSON.stringify({ groupCode: 'EINS-0001', nickname, pinHash: hash(pin) }) }), w.env);
    return r.status;
  };
  const meldung = page => page.locator('#toast');

  for (const [art, rein] of [['Admin-PIN', alsAdmin], ['Master-Passwort', alsMasterInEins]]) {
    test(`GB9: neue PIN je Kind (${art})`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      w.db.prepare('UPDATE players SET pin_hash = ? WHERE id = ?').run(hash('2222'), kinder.Tom.id);
      expect(await anmeldung('Tom', '2222')).toBe(200);
      await rein(page);
      await oeffnePin(page, 'Tom');
      const d = dialog(page);
      await expect(d).toContainText('Die alte PIN gilt dann nicht mehr, und das Kind muss sich auf allen Geräten neu anmelden. Seine Ergebnisse bleiben.');
      for (const pin of ['123', 'abcd', '12 4', '']) {
        await speichere(page, pin);
        await expect(d.getByRole('alert')).toHaveText('Die PIN hat 4 Ziffern.');
      }
      expect(w.waren('/pin?')).toBe(0);
      await speichere(page, '7777');
      await expect(d).toHaveCount(0);
      await expect(meldung(page)).toHaveText('Tom hat jetzt eine neue PIN.');
      await expect(knopf(page, 'Tom öffnen')).toBeFocused();
      expect([await anmeldung('Tom', '7777'), await anmeldung('Tom', '2222')]).toEqual([200, 401]);
      expect(await page.evaluate(() => document.documentElement.outerHTML)).not.toContain('7777');
    });

    test(`GB12: Beitritt schließen und öffnen (${art})`, async ({ page }) => {
      await rein(page);
      const schalter = page.getByLabel('Niemand soll mehr beitreten');
      await expect(schalter).not.toBeChecked();
      for (const zu of [true, false]) {
        await schalter.click();
        await expect(schalter).toBeChecked({ checked: zu });
        await expect(page.getByRole('heading', { name: zu ? 'Die Gruppe ist geschlossen' : 'Die Gruppe ist offen' })).toBeVisible();
        await expect(schalter).toBeFocused();
        expect(w.db.prepare("SELECT beitritt_zu z FROM groups WHERE code = 'EINS-0001'").get().z).toBe(zu ? 1 : 0);
        await page.reload();
        await expect(schalter).toBeChecked({ checked: zu });
      }
      expect(w.db.prepare("SELECT beitritt_zu z FROM groups WHERE code = 'ZWEI-0002'").get().z).toBe(0);
    });
  }

  test('GB9: Name mit HTML erscheint als Text, „Zurück“ führt zum Kind', async ({ page }) => {
    w.kind('EINS-0001', BOESE);
    await alsAdmin(page);
    await oeffnePin(page, BOESE);
    await expect(page.locator('dialog img')).toHaveCount(0);
    await knopf(dialog(page), 'Zurück').click();
    await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText(BOESE);
    expect(w.waren('/pin?')).toBe(0);
  });

  test('GB23: neue PIN, Fehler vom Server und Antwort verloren', async ({ page }) => {
    await alsAdmin(page);
    await oeffnePin(page, 'Tom');
    const fehler = dialog(page).getByRole('alert');
    w.stoerung = n => (n.includes('/pin?') ? antwort(500, {}) : undefined);
    await speichere(page, '7777');
    await expect(fehler).toHaveText(FEHLER);
    expect(await anmeldung('Tom', '7777')).toBe(401);
    w.stoerung = n => (n.includes('/pin?') ? antwort(429, { retryAfter: 600 }) : undefined);
    await speichere(page, '7777');
    await expect(fehler).toContainText('Versuch es in 10 Minuten noch einmal.');
    ohneAntwort('/pin?');
    await speichere(page, '7777');
    await expect(fehler).toHaveText(OHNE);
    expect(await anmeldung('Tom', '7777')).toBe(200);
    await knopf(dialog(page), 'Speichern').click();
    await expect(meldung(page)).toHaveText('Tom hat jetzt eine neue PIN.');
  });

  for (const [ausgang, ende, text] of [['scheitert', 'netz', `Neue PIN für Mia: ${OHNE}`], ['gelingt', undefined, 'Mia hat jetzt eine neue PIN.']]) {
    test(`GB23: Eine späte Antwort zu Mia (${ausgang}) erscheint nicht bei Tom`, async ({ page }) => {
      await alsAdmin(page);
      let los; const zu = new Promise(r => { los = r; });
      w.stoerung = n => (n.includes(`${kinder.Mia.id}/pin?`) ? zu : undefined);
      await oeffnePin(page, 'Mia');
      await speichere(page, '5555');
      await expect.poll(() => w.waren('/pin?')).toBe(1);
      await knopf(dialog(page), 'Zurück').click();
      await knopf(dialog(page), 'Schließen').click();
      await oeffnePin(page, 'Tom');
      await expect(dialog(page).getByLabel('Neue PIN')).toHaveValue('');
      const da = page.waitForEvent(ausgang === 'gelingt' ? 'requestfinished' : 'requestfailed', r => r.method() === 'POST' && r.url().includes('/pin?'));
      los(ende);
      await da;
      await page.evaluate(() => new Promise(r => setTimeout(r, 100))); // Frist, in der die Antwort in der Seite ankäme
      await expect(dialog(page)).not.toContainText('Mia');
      await expect(dialog(page).getByRole('alert')).toBeEmpty();
      await expect(dialog(page).getByRole('heading')).toHaveText('Neue PIN für Tom');
      await page.keyboard.press('Escape');
      await expect(meldung(page)).toHaveText(text);
      await oeffnePin(page, 'Tom');
      await speichere(page, '7777');
      await expect(meldung(page)).toHaveText('Tom hat jetzt eine neue PIN.');
    });
  }

  test('Mias Meldung wartet, während Toms PIN gespeichert wird: Beides steht danach da', async ({ page }) => {
    await alsAdmin(page);
    let los; const zu = new Promise(r => { los = r; });
    w.stoerung = n => (n.includes(`${kinder.Mia.id}/pin?`) ? zu : undefined);
    await oeffnePin(page, 'Mia');
    await speichere(page, '5555');
    await expect.poll(() => w.waren('/pin?')).toBe(1);
    await knopf(dialog(page), 'Zurück').click();
    await knopf(dialog(page), 'Schließen').click();
    // Es läuft immer nur eine Aktion. Die Seite sagt das, statt stumm nichts zu tun.
    const MOMENT = 'Einen Moment, die letzte Änderung wird noch gespeichert.';
    await page.getByLabel('Niemand soll mehr beitreten').click();
    await expect(meldung(page)).toHaveText(MOMENT);
    await oeffnePin(page, 'Tom');
    await speichere(page, '7777');
    await expect(dialog(page).getByRole('alert')).toHaveText(MOMENT);
    expect([w.waren('/pin?'), w.waren('/beitritt/')]).toEqual([1, 0]);
    const da = page.waitForEvent('requestfailed', r => r.method() === 'POST' && r.url().includes('/pin?'));
    los('netz');
    await da;
    await page.evaluate(() => new Promise(r => setTimeout(r, 100)));
    await knopf(dialog(page), 'Speichern').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(meldung(page)).toHaveText(`Tom hat jetzt eine neue PIN. Neue PIN für Mia: ${OHNE}`);
  });

  test('GB23: Beitritt schließen, Fehler vom Server und Antwort verloren', async ({ page }) => {
    await alsAdmin(page);
    const schalter = page.getByLabel('Niemand soll mehr beitreten'), fehler = page.getByRole('main').getByRole('alert');
    w.stoerung = n => (n.includes('/beitritt/') ? antwort(500, {}) : undefined);
    await schalter.click();
    await expect(fehler).toHaveText(FEHLER);
    await expect(schalter).not.toBeChecked();
    ohneAntwort('/beitritt/');
    await schalter.click();
    await expect(fehler).toHaveText('Es kam keine Antwort. Lade die Seite neu, dann siehst du den aktuellen Stand.');
    await page.reload();
    await expect(schalter).toBeChecked();
  });

  test('GB23: Eine späte Absage erreicht die nächste Gruppe nicht', async ({ page }) => {
    await alsAdmin(page);
    let los; const zu = new Promise(r => { los = r; });
    w.stoerung = n => (n.includes('/beitritt/') ? zu : undefined);
    await page.getByLabel('Niemand soll mehr beitreten').click();
    await expect.poll(() => w.waren('/beitritt/')).toBe(1);
    await knopf(page, 'Abmelden').click();
    await page.getByLabel('Gruppen-Code').fill('ZWEI-0002');
    await page.getByLabel('Admin-PIN').fill('8888');
    await knopf(page, 'Gruppe öffnen').click();
    await expect(h1(page)).toHaveText('Klasse Zwei');
    const da = page.waitForEvent('requestfinished', r => r.method() === 'POST' && r.url().includes('/beitritt/'));
    los(antwort(500, {}));
    await da;
    await page.evaluate(() => new Promise(r => setTimeout(r, 100)));
    await expect(page.locator('body')).not.toContainText(FEHLER);
    w.stoerung = null;
    await page.getByLabel('Niemand soll mehr beitreten').click(); // nichts blockiert die neue Gruppe
    await expect(page.getByLabel('Niemand soll mehr beitreten')).toBeChecked();
  });

  test('G-14: Die Rangliste kommt auch in Phase B', async ({ page }) => {
    w.env.PHASE_B_AB = '2020-01-01T00:00:00Z';
    // Mias Eltern haben nicht zugestimmt, sie fehlt in der Rangliste (G-7).
    w.db.prepare('UPDATE players SET zustimmung_at = 1 WHERE id = ?').run(kinder.Tom.id);
    w.blitz(kinder.Tom, 12); w.blitz(kinder.Mia, 15);
    await alsAdmin(page);
    await reiter(page, 'Rangliste');
    await expect(namen(page)).toHaveText(['Tom']);
  });
});

test.describe('AB15: Breiten, Tastatur, ohne Farbe', () => {
  const MASSE = () => {
    const raus = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const d = document.querySelector('dialog[open]');
    const klein = [...(d || document).querySelectorAll('button, a, input, select')].filter(e => e.getClientRects().length).map(e => [e.textContent.trim() || e.name || e.type, (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect()])
      .filter(([, r]) => r.height < 43.5 || (!e_nav(r) && (r.left < -0.5 || r.right > innerWidth + 0.5))).map(([t]) => t);
    function e_nav(r) { const n = document.querySelector('nav')?.getBoundingClientRect(); return n && r.top >= n.top - 1 && r.bottom <= n.bottom + 1; } // die Reiter lassen sich schieben
    // Kurze Knöpfe wie „Öffnen“ stehen in einer Zeile
    const umbruch = [...document.querySelectorAll('td .k')].filter(e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1; }).length;
    return { raus, dialog: d ? d.scrollWidth - d.clientWidth : 0, klein, umbruch };
  };
  for (const breite of [320, 390, 768, 1200]) {
    test(`${breite} Pixel`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: 800 });
      const L = w.kind('EINS-0001', LANG), { Tom } = kinder;
      w.zeit(L, 'training', 7500); w.zeit(L, 'blitz', 7500); w.zeit(L, 'turnier', 7500); w.blitz(L, 31, { umfang: 'gross' });
      w.stand(L, { 1: { consecutivePerfect: 7, totalCorrect: 9 } }); w.duell(L, Tom, { ...gespielt(29, 2, 29, 1), reihen_config: JSON.stringify({ reihen: [1, 2, 3, 4, 5, 6, 7, 8, 9], grosses1x1: true, rechenart: 'gemischt' }) });
      const gut = async wo => expect({ wo, ...await page.evaluate(MASSE) }).toEqual({ wo, raus: 0, dialog: 0, klein: [], umbruch: 0 });
      await page.goto(`${BETREIBER}/`); await gut('Anmelden Betreiber');
      await alsMaster(page);
      await expect(h1(page)).toHaveText('Alle Gruppen'); await expect(gruppenTabelle(page)).toBeVisible(); await gut('Übersicht');
      await knopf(page, 'Neue Gruppe').click(); await gut('Neue Gruppe'); await page.keyboard.press('Escape');
      await page.getByRole('link', { name: 'Klasse Eins öffnen' }).click();
      for (const r of ['Kinder', 'Üben', 'Rangliste', /Herausforderungen/, 'Verwalten']) {
        await reiter(page, r);
        if (r !== 'Verwalten') await expect(page.getByRole('main')).toContainText(LANG);
        await gut(String(r));
        const sicht = await page.getByRole('navigation').getByRole('button', { name: r }).boundingBox();
        expect(sicht.x).toBeGreaterThanOrEqual(-1); expect(sicht.x + sicht.width).toBeLessThanOrEqual(breite + 1);
      }
      await knopf(page, 'Gruppe löschen …').click(); await gut('Gruppe löschen'); await page.keyboard.press('Escape');
      await reiter(page, 'Kinder');
      await knopf(page, `${LANG} öffnen`).click(); await gut('Kind');
      await knopf(dialog(page), 'Neue PIN geben').click(); await gut('Neue PIN'); await knopf(dialog(page), 'Zurück').click();
      await knopf(dialog(page), `${LANG} löschen …`).click(); await gut('Kind löschen');
    });
  }
  test('nur mit der Tastatur: anmelden, Reiter wechseln, Kind öffnen, Fokus bleibt im Dialog und kehrt zurück', async ({ page, browserName, isMobile }) => {
    test.skip(isMobile || browserName === 'webkit', 'Safari erreicht Knöpfe mit Option+Tab');
    await page.goto(`${GRUPPE}/`);
    await expect(page.getByLabel('Gruppen-Code')).toBeVisible();
    await page.keyboard.press('Tab'); await page.keyboard.type('EINS-0001');
    await page.keyboard.press('Tab'); await page.keyboard.type(PIN); await page.keyboard.press('Enter');
    await expect(h1(page)).toBeFocused();
    await expect(h1(page)).toHaveText('Klasse Eins');
    for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
    await expect(page.getByRole('navigation').getByRole('button', { name: 'Üben' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('navigation').getByRole('button', { name: 'Üben' })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Lernstand im Einmaleins' })).toBeVisible();
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter');
    await knopf(page, 'Mia öffnen').focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveAccessibleName('Mia');
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => { const a = document.activeElement; return a === document.body || !!a.closest('dialog'); })).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(knopf(page, 'Mia öffnen')).toBeFocused();
  });
  test('Lernstand ist auch in Graustufen zu unterscheiden', async ({ page }) => {
    w.stand(kinder.Tom, { 1: { consecutivePerfect: 7, totalCorrect: 9 }, 2: { totalCorrect: 1 } });
    await alsAdmin(page);
    await reiter(page, 'Üben');
    const grau = await page.getByRole('row').filter({ hasText: '1 von 10' }).getByRole('listitem').evaluateAll(l => l.slice(0, 3).map(e => {
      const s = getComputedStyle(e), [r, g, b, a = 1] = s.backgroundColor.match(/[\d.]+/g).map(Number);
      return { hell: a ? Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b) : 255, rand: s.borderTopStyle !== 'none' && !/, 0\)$/.test(s.borderTopColor) };
    }));
    expect(grau[1].hell - grau[0].hell).toBeGreaterThan(80);
    expect([grau[1].rand, grau[2].rand]).toEqual([false, true]);
  });
});

test.describe('AB16: Leere Seiten und fehlende Angaben', () => {
  test('Gruppe ohne Kinder', async ({ page }) => {
    w.gruppe('LEER-0003', 'Leer');
    await alsAdmin(page, 'LEER-0003');
    await expect(page.getByRole('main')).toContainText('Noch ist kein Kind dabei. Gib den Code weiter, dann geht es los.');
    await expect(page.getByRole('main')).toContainText('LEER-0003');
    await expect(page.getByRole('table')).toHaveCount(0);
    await reiter(page, 'Üben');
    await expect(page.getByRole('main')).toContainText('Noch ist kein Kind dabei. Gib den Code weiter, dann geht es los.');
    await expect(page.getByRole('table')).toHaveCount(0);
    await reiter(page, /Herausforderungen/);
    await expect(page.getByRole('main')).toContainText('In den letzten 30 Tagen gab es keine Herausforderungen.');
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('navigation').getByRole('button', { name: /Herausforderungen/ })).toHaveText('Herausforderungen');
  });
  test('Noch kein Lernstand; Filter ohne Treffer', async ({ page }) => {
    w.duell(kinder.Tom, kinder.Mia);
    await alsAdmin(page);
    await reiter(page, 'Üben');
    await expect(page.getByRole('main')).toContainText('Der Lernstand erscheint nach dem ersten Training mit Internet.');
    await expect(page.getByRole('table')).toHaveCount(1);
    await knopf(page, 'Kinder').click();
    await knopf(page, 'Mia öffnen').click();
    await expect(dialog(page)).toContainText('Der Lernstand erscheint nach dem ersten Training mit Internet.');
    await page.keyboard.press('Escape');
    await reiter(page, /Herausforderungen/);
    await knopf(page, 'Beendet').click();
    await expect(page.getByRole('main')).toContainText('Hier ist gerade nichts.');
    await expect(page.getByRole('table')).toHaveCount(0);
  });
  test('Felder fehlen oder sind null', async ({ page }) => {
    const kind = { id: 'x', nickname: 'Nur Name' };
    w.stoerung = n => {
      if (n.includes('/api/admin/players/')) return antwort(200, { heute: deutsch(), players: [kind, { ...kind, id: 'y', reiheStats: null, sessions7d: null, activeDays30d: null, aktiv7d: null, zuletzt: null, dabeiSeit: null }] });
      if (n.includes('/api/admin/herausforderungen/')) return antwort(200, { herausforderungen: [{ am: jetzt(), von: 'A', an: 'B', stand: 'gespielt', vonRichtig: 1, anRichtig: 2, ausgang: null, aufgaben: null }] });
      if (n.includes('/api/leaderboard/')) return antwort(200, { entries: [{ nickname: 'A', correct_count: 3, umfang: null }] });
      return undefined;
    };
    await alsAdmin(page);
    for (const r of ['Kinder', 'Üben', 'Rangliste', /Herausforderungen/]) {
      await reiter(page, r);
      await expect(page.getByRole('table').first()).toBeVisible();
      expect(await page.locator('body').innerText()).not.toMatch(/undefined|null|NaN|Invalid/);
    }
    await reiter(page, 'Kinder');
    await page.getByRole('button', { name: 'Nur Name öffnen' }).first().click();
    await expect(dialog(page)).toContainText('An 0 der letzten 30 Tage aktiv, zuletzt noch nie.');
  });
  test('Antwort hängt: Hinweis, dass geladen wird, keine leeren Angaben', async ({ page }) => {
    w.stoerung = n => (n.startsWith('GET') ? new Promise(() => {}) : undefined);
    await alsAdmin(page);
    await expect(page.getByRole('main')).toContainText('Lädt …');
    await expect(h1(page)).toHaveText('Klasse Eins'); // der Name kommt schon mit der Anmeldung
    await alsMaster(page);
    await expect(page.getByRole('main')).toContainText('Lädt …');
    await expect(page.locator('body')).not.toContainText('Es gibt noch keine Gruppe');
  });
});

test.describe('AB18: Server aus 2.19', () => {
  test('Alte Seite aus 2.19 mit dem neuen Server: vollständig bedienbar', async ({ page }) => {
    page.erlaubt = true;
    await page.route('**/1x1-trainer/admin.html', r => r.fulfill({ path: require('path').join(STAND_2_19, 'admin.html'), contentType: 'text/html' }));
    page.on('dialog', d => (d.type() === 'prompt' ? d.accept('EINS-0001') : d.accept()).catch(() => {}));
    w.blitz(kinder.Tom, 12); w.zeit(kinder.Tom, 'training', 600); w.stand(kinder.Tom, { 1: { consecutivePerfect: 6, totalCorrect: 9 } });
    await page.goto('/1x1-trainer/admin.html');
    await page.fill('#l-code', 'EINS-0001'); await page.fill('#l-pin', PIN);
    await page.click('button:has-text("Anmelden")');
    await expect(page.locator('#players-body')).toContainText('Mia');
    await page.click('.tab:has-text("Rangliste")');
    await expect(page.locator('#leaderboard-body')).toContainText('Tom');
    await expect(page.locator('#reihenpower-container')).toContainText('Tom');
    await page.click('button:has-text("Scores zurücksetzen")');
    await expect.poll(() => w.zahl('blitz_runden')).toBe(0);
    await page.click('.tab >> nth=0');
    await page.locator('#players-body tr', { hasText: 'Mia' }).getByRole('button').click();
    await expect.poll(() => w.zahl('players')).toBe(3);
  });
  test('Neue Seiten: Hinweis statt „stimmt nicht“', async ({ page, context }) => {
    const alt = neuerServer(STAND_2_19);
    alt.gruppe('EINS-0001');
    await context.unrouteAll();
    await verbinde(context, alt);
    for (const rein of [alsAdmin, alsMaster]) {
      await rein(page);
      await expect(page.getByRole('alert')).toHaveText('Der Server ist noch nicht auf dem neuen Stand. Bitte versuch es später noch einmal.');
    }
  });
});

test.describe('AB20: Hinweis unter der alten Adresse', () => {
  for (const breite of [320, 1200]) {
    test(`${breite} Pixel: ein Link zur Gruppenseite, keine Eingabe, kein Server, auch ohne Skripte`, async ({ browser, baseURL }) => {
      const k = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport: { width: breite, height: 600 } });
      await verbinde(k, w);
      const p = await k.newPage();
      await p.goto('/1x1-trainer/admin.html?gruppe=EINS-0001');
      await expect(h1(p)).toBeVisible();
      await expect(p.getByRole('link')).toHaveCount(1);
      await expect(p.getByRole('link')).toHaveAttribute('href', 'https://rechenheld-gruppe.marco-moebus.workers.dev/');
      await expect(p.locator('input, form, button, script')).toHaveCount(0);
      const r = await p.getByRole('link').boundingBox();
      expect(r.height).toBeGreaterThanOrEqual(44);
      expect(r.x >= 0 && r.x + r.width <= breite).toBe(true);
      expect(w.anfragen).toEqual([]);
      await k.close();
    });
  }
});
