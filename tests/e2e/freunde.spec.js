// Freundes-Code, App: gemeinsame Seite, Einschalten, Eltern-Code, Freundesliste
// (Spec „Freundes-Code Design“, Testfälle FA1, FA2, FA8, FA20, FA21).
const { test, expect } = require('./fixtures');
const crypto = require('crypto');
const { w, zeige, elternJa } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls, seite, titel, druecke, karte, zuFreunde, erlaube, pfade, gespeichert, mp } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
test.beforeEach(() => neueFreundeWelt());

const ELTERN = [
  'Mit Freunden kann dein Kind andere Kinder im Einmaleins herausfordern. Freund wird nur, wer den Code deines Kindes bekommt.',
  'Ein Server im Internet speichert dafür: Spitzname, Freunde und Ergebnisse der Duelle. Später kommen Ergebnisse von Spielen wie Space Invader dazu.',
  'Ein Freund sieht nur den Spitznamen und die Ergebnisse gemeinsamer Duelle.',
  'Du kannst jederzeit löschen, unter „Freunde und Gruppe“: einen einzelnen Freund mit dem ×, oder alles über „Für Eltern“ und „Freunde ausschalten“.',
];
const ZWOELF = 'War dein Kind zwölf Monate lang nicht online, löschen wir seine Daten auf dem Server.';
const PRIVAT = 'Rechenheld ist ein privates Projekt ohne kommerzielles Interesse.';
const absaetze = page => seite(page).locator('.eltern p');
const nick = page => seite(page).getByLabel('So sehen dich deine Freunde');
const zettel = page => seite(page).locator('.zettel code');
const anlegen = async (page, name = 'Blitzfuchs') => { await erlaube(page); await nick(page).fill(name); await druecke(page, 'Weiter'); };

test.describe('FA8: Startseite und gemeinsame Seite', () => {
  test('ohne beides: eine Karte, dahinter zwei Wege', async ({ page }) => {
    await oeffneAls(page, null);
    await expect(page.locator('#mp-home-card b')).toHaveText('Freunde und Gruppe');
    await expect(page.locator('#mp-home-desc')).toHaveText('Zusammen macht Rechnen mehr Spaß');
    await page.locator('#mp-home-card').click();
    await expect(titel(page)).toHaveText('Freunde und Gruppe');
    await expect(page.locator('#screen-mp-join')).toContainText('Fordere andere Kinder im Einmaleins heraus. Dafür gibt es zwei Wege.');
    await expect(karte(page, 'Freunde')).toContainText('Mit einem Code, auch ohne Gruppe');
    await expect(karte(page, 'Gruppe')).toContainText('Für Klasse, Familie oder Verein. Den Code hat ein Erwachsener.');
    await expect(page.getByRole('button', { name: 'Jemanden herausfordern' })).toBeHidden();
    await expect(page.locator('#mp-form-panel')).toBeHidden();
    await karte(page, 'Gruppe').click();
    await expect(titel(page)).toHaveText('Gruppe');
    await expect(page.locator('#mp-eltern-titel')).toBeVisible();
    await druecke(page, '← Zurück');
    await expect(titel(page)).toHaveText('Freunde und Gruppe');
    await druecke(page, '← Zurück');
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(w.anfragen).toEqual([]);
  });

  for (const [wer, freunde, was] of [['Ben', true, 'nur Freunde'], ['Mia', false, 'nur Gruppe'], ['Mia', true, 'beides']]) {
    test(`${was}: Duelle und beide Karten`, async ({ page }) => {
      if (wer === 'Ben') { await w.kind('Ben'); await w.kind('Ida'); await w.befreunde('Ben', 'Ida'); }
      else if (freunde) await w.einschalten('Mia');
      await oeffneAls(page, wer, { freunde });
      await expect(page.locator('#mp-home-desc')).toHaveText('Fordere jemanden heraus');
      await page.locator('#mp-home-card').click();
      const s = page.locator('#screen-mp-join');
      await expect(s.getByRole('heading', { level: 2, name: 'Deine Leute' })).toBeVisible();
      await expect(s.getByRole('button', { name: 'Jemanden herausfordern' })).toBeVisible();
      await expect(s).not.toContainText('Dafür gibt es zwei Wege', { useInnerText: true });
      await expect(karte(page, 'Freunde')).toContainText(wer === 'Ben' ? '1 Freund' : freunde ? 'Noch keine Freunde' : 'Mit einem Code, auch ohne Gruppe');
      if (wer === 'Mia') {
        await expect(page.locator('#mp-gruppe-karte')).toHaveText('Gruppe EINS-0001Du heißt hier Mia');
        await expect(karte(page, 'Rangliste')).toBeVisible();
      } else {
        await expect(karte(page, 'Gruppe')).toContainText('Für Klasse, Familie oder Verein.');
        await expect(karte(page, 'Rangliste')).toBeHidden();
      }
    });
  }
});

test.describe('FC1c: Karte „Gruppe“ mit dem Code', () => {
  for (const code of ['EINS-0001', 'WWWWWWWWWWWWWWWWWWWW-WWWWWW']) {
    test(`${code} ist bei 320 Pixel Breite ganz zu lesen, in einer Schrift`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await oeffneAls(page, 'Mia', {});
      await page.evaluate(c => { state.mp.groupCode = c; saveState(); }, code);
      await page.locator('#mp-home-card').click();
      const titel = page.locator('#mp-karte-gruppe');
      await expect(titel).toHaveText(`Gruppe ${code}`);
      const m = await titel.evaluate(b => {
        const r = document.createRange(); r.selectNodeContents(b);
        const k = b.closest('button').getBoundingClientRect(), pfeil = b.closest('button').querySelector('.zs-pfeil').getBoundingClientRect();
        const s = getComputedStyle(b);
        return { rechts: Math.max(...[...r.getClientRects()].map(x => x.right)), unten: r.getBoundingClientRect().bottom, karteUnten: k.bottom, pfeil: pfeil.left,
          kinder: b.children.length, gekuerzt: s.textOverflow, zeilen: s.whiteSpace, breit: document.documentElement.scrollWidth };
      });
      expect(m).toMatchObject({ kinder: 0, gekuerzt: 'clip', zeilen: 'normal', breit: 320 });
      expect(m.rechts).toBeLessThanOrEqual(m.pfeil);
      expect(m.unten).toBeLessThanOrEqual(m.karteUnten);
      await titel.scrollIntoViewIfNeeded();
      if (process.env.BILD) await page.screenshot({ path: `/tmp/fc1c-${code.length}.png` });
    });
  }
});

test.describe('FA1: Einschalten', () => {
  test('ohne Gruppe: Häkchen, Spitzname, Eltern-Code, dann die Freundesliste', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    await expect(seite(page).getByRole('heading', { name: 'Hol bitte einen Erwachsenen dazu' })).toBeVisible();
    await expect(absaetze(page)).toHaveText([...ELTERN, ZWOELF, PRIVAT]);
    expect(await seite(page).locator('.eltern p').last().evaluate(p => p.nextElementSibling.textContent)).toBe('Datenschutz lesen');
    await expect(seite(page).getByRole('button', { name: 'Weiter', exact: true })).toBeDisabled();
    await seite(page).getByLabel('Ich bin Mutter, Vater oder sorgeberechtigt und erlaube, dass mein Kind mitmacht.').check();
    await druecke(page, 'Zurück');
    await expect(titel(page)).toHaveText('Freunde und Gruppe');
    await karte(page, 'Freunde').click();
    await expect(seite(page).getByRole('checkbox')).not.toBeChecked();
    await erlaube(page);
    await expect(seite(page)).toContainText('Denk dir einen Namen aus. Nimm nicht deinen echten.');
    await expect(nick(page)).toHaveValue('');
    await expect(nick(page)).toHaveAttribute('placeholder', 'z.B. Blitzfuchs');
    await expect(seite(page).getByRole('button', { name: 'Weiter', exact: true })).toBeDisabled();
    expect(w.anfragen).toEqual([]);
    await nick(page).fill('Blitzfuchs');
    await druecke(page, 'Weiter');
    await expect(titel(page)).toHaveText('Für deine Eltern');
    await druecke(page, 'Aufgeschrieben');
    await expect(titel(page)).toHaveText('Freunde');
    await expect(seite(page)).toContainText('Noch keine Freunde');
    expect(w.kinder()).toEqual(['Blitzfuchs']);
  });

  test('mit Gruppe: nur das Häkchen, kein Spitzname, kein Eltern-Code, kein Satz zu zwölf Monaten', async ({ page }) => {
    await oeffneAls(page, 'Mia', { freunde: false });
    await zuFreunde(page);
    await expect(absaetze(page)).toHaveText([...ELTERN, PRIVAT]);
    await expect(seite(page).getByRole('button', { name: /Neues Gerät/ })).toHaveCount(0);
    await erlaube(page);
    await expect(titel(page)).toHaveText('Freunde');
    await expect(seite(page)).toContainText('Noch keine Freunde');
    expect(w.db.prepare('SELECT freunde_fassung AS f FROM players WHERE id = ?').get(w.id.Mia).f).toBe('freunde-1');
  });

  test('FA21: In der Pause fragt die App nur nach der Gruppe, danach geht das Einschalten', async ({ page }) => {
    await oeffneAls(page, 'Mia', { freunde: false });
    w.db.prepare('UPDATE players SET zustimmung_at = NULL, zustimmung_fassung = NULL WHERE id = ?').run(w.id.Mia);
    await zeige(page, 'mp-join');
    await expect(page.locator('#mp-eltern-titel')).toHaveText('Neu: Deine Eltern müssen zustimmen');
    await expect(karte(page, 'Freunde')).toBeHidden();
    await elternJa(page);
    await expect(seite(page)).toBeHidden();
    await karte(page, 'Freunde').click();
    await expect(absaetze(page)).toHaveText([...ELTERN, PRIVAT]);
  });

  test('FA21: Ohne Antippen erscheint keine Seite für Eltern', async ({ page }) => {
    await oeffneAls(page, null);
    for (const s of ['mp-join', 'home']) { await zeige(page, s); await expect(page.locator(`#screen-${s}`)).toBeVisible(); }
    await page.reload();
    await expect(page.locator('#screen-home')).toBeVisible();
    expect(w.anfragen).toEqual([]);
  });

  test('Ohne Netz und bei einem Fehler bleibt alles stehen', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    for (const [antwort, text] of [['netz', 'Dafür brauchst du Internet.'], [[500, {}], 'Das hat nicht geklappt. Versuch es später nochmal.'],
      [[404, {}], 'Das hat nicht geklappt. Versuch es später nochmal.'], [[503, { error: 'aus' }], 'Das hat nicht geklappt. Versuch es später nochmal.'],
      [[400, { error: 'nickname invalid' }], 'Dein Name darf höchstens 20 Zeichen haben: Buchstaben, Ziffern, Leerzeichen, . - _ und Emoji.']]) {
      w.stoerung = () => antwort;
      if (await seite(page).getByRole('checkbox').isVisible()) { await erlaube(page); await nick(page).fill('Blitzfuchs'); }
      await druecke(page, 'Weiter');
      await expect(seite(page).getByRole('alert')).toHaveText(text);
      await expect(nick(page)).toHaveValue('Blitzfuchs');
    }
    expect((await mp(page)).token).toBeFalsy();
  });
});

test.describe('FA2: Eltern-Code', () => {
  for (const [breite, hoehe] of [[320, 568], [390, 664], [568, 320]]) {
    test(`FC28b: Kopieren scheitert, ${breite}×${hoehe}: Der Hinweis passt in den Knopf`, async ({ page }) => {
      await page.setViewportSize({ width: breite, height: hoehe });
      await oeffneAls(page, null);
      await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('gesperrt'); } }, configurable: true }); });
      await zuFreunde(page);
      await anlegen(page);
      await druecke(page, 'Kopieren');
      const knopf = seite(page).getByRole('button', { name: 'Kopieren geht hier nicht, schreib den Code ab' });
      await expect(knopf).toBeVisible();
      expect(await knopf.evaluate(k => [k.scrollWidth <= k.clientWidth, k.scrollHeight <= k.clientHeight + 1, document.documentElement.scrollWidth <= innerWidth])).toEqual([true, true, true]);
    });
  }

  test('einmal zu sehen, lässt sich kopieren und steht danach nirgends auf dem Gerät', async ({ page }) => {
    await oeffneAls(page, null);
    await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window._kopiert = t; } }, configurable: true }); });
    await zuFreunde(page);
    await anlegen(page);
    await expect(zettel(page).locator('span')).toHaveCount(4);
    const code = (await zettel(page).locator('span').allTextContents()).join('-');
    expect(code).toMatch(/^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
    for (const t of ['Schreibt diesen Code auf', 'Damit kommst du auf einem neuen Gerät wieder an deine Freunde. Gib ihn niemandem sonst. Ohne ihn sind deine Freunde auf dem neuen Gerät weg. Dein Lernstand hängt nicht daran.',
      'Die App zeigt ihn nur dieses eine Mal.']) await expect(seite(page)).toContainText(t);
    await druecke(page, 'Kopieren');
    await expect(seite(page).getByRole('button', { name: 'Kopiert ✓' })).toBeVisible();
    expect(await page.evaluate(() => window._kopiert)).toBe(code);
    const roh = code.replaceAll('-', '');
    for (const t of [code, roh]) expect(await gespeichert(page)).not.toContain(t);
    await druecke(page, 'Aufgeschrieben');
    expect(await page.content()).not.toContain(code.slice(0, 4) + '</span>');
    await druecke(page, '← Zurück');
    await expect(titel(page)).toHaveText('Freunde und Gruppe');
  });

  test('App vorher geschlossen: „Neuen Eltern-Code holen“ führt weiter, der alte gilt nicht mehr', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    await anlegen(page);
    const alt = (await zettel(page).locator('span').allTextContents()).join('-');
    await page.reload();
    await zuFreunde(page);
    await expect(titel(page)).toHaveText('Freunde');
    await druecke(page, 'Für Eltern');
    await expect(seite(page)).toContainText('Der alte gilt dann nicht mehr. Alle anderen Geräte sind abgemeldet.');
    await druecke(page, 'Neuen Eltern-Code holen');
    const d = page.locator('#sicherung-dialog');
    await expect(d).toContainText('Neuen Eltern-Code holen?');
    await expect(d).not.toHaveClass(/frisch/);
    await d.getByRole('button', { name: 'Zurück' }).click();
    expect(pfade()).not.toContain('POST freunde/eltern-code');
    await druecke(page, 'Neuen Eltern-Code holen');
    await expect(d).not.toHaveClass(/frisch/);
    await d.getByRole('button', { name: 'Neuen Code holen' }).click();
    await expect(titel(page)).toHaveText('Für deine Eltern');
    const neu = (await zettel(page).locator('span').allTextContents()).join('-');
    expect(neu).not.toBe(alt);
    // Die neue Anmeldung ist sofort einmal benutzt.
    await expect.poll(() => pfade().slice(-2)).toEqual(['POST freunde/eltern-code', 'GET freunde']);
    expect((await w.ruf('POST', 'freunde/anmelden', null, { elternCode: alt })).status).toBe(401);
    expect((await w.ruf('POST', 'freunde/anmelden', null, { elternCode: neu })).status).toBe(200);
  });

  test('Neues Gerät: mit dem Eltern-Code sind Freunde und Duelle da', async ({ page }) => {
    await w.kind('Ben'); await w.kind('Ida');
    const fs = await w.befreunde('Ben', 'Ida');
    expect((await w.ruf('POST', 'challenges', 'Ida', { id: crypto.randomUUID(), freundschaft: fs, seed: 5, seedDate: '2027-02-01', score: 100, correctCount: 7, reihenConfig: { alleReihen: true, rechenart: 'mult' } })).status).toBe(200);
    await oeffneAls(page, null);
    await zuFreunde(page);
    await druecke(page, /Neues Gerät\? Hier geht es mit dem Eltern-Code weiter/);
    await expect(titel(page)).toHaveText('Eltern-Code');
    const feld = seite(page).getByLabel('Eltern-Code vom Zettel');
    await expect(seite(page).getByRole('button', { name: 'Anmelden' })).toBeDisabled();
    await feld.fill('ABCD-EFGH-JKLM-NPQR');
    w.stoerung = p => (p === '/api/freunde/anmelden' ? [429, { retryAfter: 900 }] : undefined);
    await druecke(page, 'Anmelden');
    await expect(seite(page).getByRole('alert')).toHaveText('Gerade wurden zu viele falsche Codes eingetippt. Warte 15 Minuten und versuch es dann noch einmal.');
    w.stoerung = null;
    await druecke(page, 'Anmelden');
    await expect(seite(page).getByRole('alert')).toHaveText('Dieser Eltern-Code gilt nicht. Nehmt den, den ihr zuletzt aufgeschrieben habt.');
    await expect(feld).toHaveValue('ABCD-EFGH-JKLM-NPQR');
    await feld.fill(w.eltern.Ben.replaceAll('-', ' ').toLowerCase());
    await druecke(page, 'Anmelden');
    await expect(titel(page)).toHaveText('Freunde');
    await expect(seite(page).locator('.fr-name')).toContainText('Ida');
    await expect(seite(page).locator('.fr-name small')).toHaveText('Freunde seit heute');
    await druecke(page, '← Zurück');
    await expect(page.locator('#duell-einladungen .dl')).toContainText('Ida fordert dich heraus!');
    for (const a of w.anfragen.filter(x => x.url.endsWith('freunde/anmelden'))) expect(a.token).toBeUndefined();
  });
});

test.describe('FA20: Das Anlegen gelingt genau einmal', () => {
  const kennungen = () => w.anfragen.filter(a => a.url.endsWith('/freunde/kind')).map(a => JSON.parse(a.body).kennung);

  test('Nach dem Erfolg genau ein Aufruf mit der Anmeldung, dann ist die Kennung weg', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    await anlegen(page);
    await expect(zettel(page)).toBeVisible();
    await expect.poll(async () => (await mp(page)).kennung).toBeUndefined();
    expect(pfade()).toEqual(['POST freunde/kind', 'GET freunde']);
    expect(w.anfragen[0].token).toBeUndefined();
    expect(w.anfragen[1].token).toBeTruthy();
    for (const a of w.anfragen) expect(a.url).not.toContain(kennungen()[0]);
    expect(await gespeichert(page)).not.toContain(kennungen()[0]);
  });

  test('Antwort verloren, App neu gestartet: dieselbe Kennung, nur ein Kind', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    w.stoerung = async (p, methode, inhalt) => {
      if (p !== '/api/freunde/kind') return undefined;
      await w.anfrage(methode, p, JSON.parse(inhalt));
      return 'netz';
    };
    await anlegen(page);
    await expect(seite(page).getByRole('alert')).toHaveText('Dafür brauchst du Internet.');
    const datei = await page.evaluate(() => JSON.stringify(SicherungLogic.baueSicherung(state, k => localStorage.getItem(k), { appVersion: 'x', jetzt: new Date() })));
    expect(datei).not.toContain(kennungen()[0]);
    w.stoerung = null;
    await page.reload();
    await zuFreunde(page);
    await anlegen(page);
    await expect(zettel(page)).toBeVisible();
    expect(new Set(kennungen()).size).toBe(1);
    expect(w.kinder()).toEqual(['Blitzfuchs']);
  });

  test('409 ohne Anmeldung: von selbst ein neuer Versuch mit neuer Kennung', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    let erste = true;
    w.stoerung = p => (p === '/api/freunde/kind' && erste ? (erste = false, [409, { code: 'kennung_verbraucht' }]) : undefined);
    await anlegen(page);
    await expect(zettel(page)).toBeVisible();
    expect(new Set(kennungen()).size).toBe(2);
    await expect(seite(page).getByRole('alert')).toHaveCount(0);
  });

  test('App zwischen Erfolg und erster Meldung geschlossen: beim Start holt sie die Meldung nach', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    w.stoerung = p => (p === '/api/freunde' ? 'netz' : undefined);
    await anlegen(page);
    await expect(zettel(page)).toBeVisible();
    expect((await mp(page)).kennung).toBe(kennungen()[0]);
    w.stoerung = null;
    await page.reload();
    await expect.poll(async () => (await mp(page)).kennung).toBeUndefined();
    await zuFreunde(page);
    await expect(titel(page)).toHaveText('Freunde');
    expect(kennungen()).toHaveLength(1);
  });

  test('Ein Doppeltipp legt nur ein Kind an', async ({ page }) => {
    await oeffneAls(page, null);
    await zuFreunde(page);
    await erlaube(page);
    await nick(page).fill('Blitzfuchs');
    await seite(page).getByRole('button', { name: 'Weiter', exact: true }).evaluate(b => { b.click(); b.click(); });
    await expect(zettel(page)).toBeVisible();
    expect(kennungen()).toHaveLength(1);
  });
});
