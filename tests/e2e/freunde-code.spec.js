// Freundes-Code, App: „Mein Code“, „Code eingeben“, Meldung für neue Freunde, Entfernen
// (Spec „Freundes-Code Design“, Testfälle FA3 bis FA7, FA12 zum Entfernen).
const { test, expect } = require('./fixtures');
const { w } = require('./helfer/gruppen');
const { neueFreundeWelt, oeffneAls, seite, titel, druecke, zuFreunde, pfade, gespeichert, mp } = require('./helfer/freunde');

test.use({ serviceWorkers: 'block' });
test.beforeEach(async () => { await neueFreundeWelt(); await w.kind('Ben'); await w.kind('Ida'); });

const kacheln = page => seite(page).locator('.fcode span');
const feld = page => seite(page).getByLabel('Code deines Freundes, 8 Zeichen');
const los = page => seite(page).getByRole('button', { name: 'Freunde werden' });
const fehler = page => seite(page).getByRole('alert');
const dialog = page => page.locator('#sicherung-dialog');
const antworte = async (page, knopf) => {
  await expect(dialog(page)).toHaveClass(/active/);
  await expect(dialog(page)).not.toHaveClass(/frisch/);
  await dialog(page).getByRole('button', { name: knopf, exact: true }).click();
};
const zaehle = pfad => pfade().filter(p => p === `POST freunde/${pfad}`).length;
async function meinCode(page) {
  await zuFreunde(page);
  await druecke(page, 'Mein Code');
  await expect(kacheln(page)).toHaveCount(8);
  return (await kacheln(page).allTextContents()).join('');
}
async function zurEingabe(page) {
  await zuFreunde(page);
  await druecke(page, 'Code eingeben');
  await expect(titel(page)).toHaveText('Code eingeben');
}

test.describe('FA3: Mein Code', () => {
  test('derselbe Code nach dem Neustart, ohne einen neuen zu holen', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    const code = await meinCode(page);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    await expect(titel(page)).toHaveText('Mein Code');
    await expect(seite(page)).toContainText('Lies deinem Freund diesen Code vor:');
    await expect(seite(page)).toContainText(/Gilt bis morgen, \d{1,2}:\d\d Uhr, für einen Freund\./);
    await expect(seite(page)).toContainText('Gib ihn nur einem Kind, das du kennst.');
    await page.reload();
    expect(await meinCode(page)).toBe(code);
    await druecke(page, '← Zurück');
    await expect(titel(page)).toHaveText('Freunde');
    expect(zaehle('code')).toBe(1);
    const datei = await page.evaluate(() => JSON.stringify(SicherungLogic.baueSicherung(state, k => localStorage.getItem(k), { appVersion: 'x', jetzt: new Date() })));
    expect(datei).not.toContain(code);
    expect((await w.ruf('POST', 'freunde/einloesen', 'Ida', { code })).status).toBe(200);
  });

  test('„Neuer Code“ fragt nach, danach gilt der alte nicht mehr', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    const alt = await meinCode(page);
    await druecke(page, 'Neuer Code');
    await expect(dialog(page)).toContainText('Neuen Code holen?');
    await expect(dialog(page)).toContainText('Der alte Code gilt dann nicht mehr.');
    await antworte(page, 'Zurück');
    expect(zaehle('code')).toBe(1);
    await druecke(page, 'Neuer Code');
    await antworte(page, 'Neuer Code');
    await expect.poll(async () => (await kacheln(page).allTextContents()).join('')).not.toBe(alt);
    const neu = (await kacheln(page).allTextContents()).join('');
    expect((await w.ruf('POST', 'freunde/einloesen', 'Ida', { code: alt })).status).toBe(404);
    expect((await w.ruf('POST', 'freunde/einloesen', 'Ida', { code: neu })).status).toBe(200);
  });

  test('nach der Benutzung ist er vom Gerät verschwunden', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    const code = await meinCode(page);
    await w.ruf('POST', 'freunde/einloesen', 'Ida', { code });
    await page.evaluate(() => showScreen('home'));
    await antworte(page, 'Schön!');
    expect(await gespeichert(page)).not.toContain(code);
    expect(await meinCode(page)).not.toBe(code);
  });

  test('nach 24 Stunden ist er vom Gerät verschwunden, auch ohne Netz', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    const code = await meinCode(page);
    w.stoerung = () => 'netz';
    await page.evaluate(() => { const echt = Date.now; Date.now = () => echt() + 86401e3; showScreen('home'); });
    await zuFreunde(page);
    await druecke(page, 'Mein Code');
    await expect(fehler(page)).toHaveText('Dafür brauchst du Internet.');
    await expect(kacheln(page)).toHaveCount(0);
    expect(await gespeichert(page)).not.toContain(code);
  });

  test('nach dem Abmelden ist er vom Gerät verschwunden', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    const code = await meinCode(page);
    expect(await gespeichert(page)).toContain(code);
    await page.evaluate(() => mpLogout());
    expect(await gespeichert(page)).not.toContain(code);
  });

  test('Eine Antwort von vor dem neuen Code löscht ihn nicht', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    let weiter;
    const warte = new Promise(r => { weiter = r; });
    w.stoerung = async (p, methode) => {
      if (methode !== 'GET' || p !== '/api/freunde') return undefined;
      const alt = await w.ruf('GET', 'freunde', 'Ben');
      await warte;
      return [alt.status, alt.body];
    };
    const code = await meinCode(page);
    weiter();
    await page.waitForLoadState('networkidle');
    expect((await mp(page)).freunde.code.code).toBe(code);
    await expect(kacheln(page)).toHaveCount(8);
  });
});

test.describe('FA4: Code eingeben', () => {
  test.beforeEach(async ({ page }) => { await oeffneAls(page, 'Ida'); });

  test('tippen, löschen und absenden', async ({ page }) => {
    const code = await w.code('Ben');
    await zurEingabe(page);
    await expect(seite(page)).toContainText('Welchen Code hat dein Freund?');
    await expect(kacheln(page)).toHaveCount(8);
    await expect(feld(page)).toBeFocused();
    await page.keyboard.type(code.slice(0, 5).toLowerCase() + 'z');
    await expect(kacheln(page).nth(5)).toHaveText('Z');
    await expect(los(page)).toBeDisabled();
    await page.keyboard.press('Backspace');
    await expect(kacheln(page).nth(5)).toHaveText('');
    // Der Cursor steht immer am Ende: Das nächste Zeichen kommt in die nächste Kachel.
    await page.keyboard.press('Home');
    await page.keyboard.type(code.slice(5));
    expect((await kacheln(page).allTextContents()).join('')).toBe(code);
    await los(page).evaluate(b => { b.click(); b.click(); });
    await expect(dialog(page)).toContainText('Du und Ben seid jetzt Freunde!');
    expect(zaehle('einloesen')).toBe(1);
    await antworte(page, 'Fertig');
    await expect(titel(page)).toHaveText('Freunde');
    await expect(seite(page).locator('.fr-name')).toContainText('Ben');
  });

  for (const [was, form] of [['Bindestrich', c => c.slice(0, 4) + '-' + c.slice(4)], ['Leerzeichen und klein', c => ` ${c.slice(0, 4)} ${c.slice(4)} `.toLowerCase()]]) {
    test(`eingefügt mit ${was}, abgeschickt mit Enter`, async ({ page }) => {
      const code = await w.code('Ben');
      await zurEingabe(page);
      await feld(page).fill(form(code));
      expect((await kacheln(page).allTextContents()).join('')).toBe(code);
      await feld(page).press('Enter');
      await antworte(page, 'Gleich herausfordern');
      await expect(page.locator('#screen-mp-vor')).toBeVisible();
      await expect(page.locator('#duell-vor-satz')).toHaveText('Du fängst an. Danach ist Ben dran.');
    });
  }

  test('0, 1, O und I: Hinweis, nichts geht raus', async ({ page }) => {
    await zurEingabe(page);
    for (const t of ['RW4K7PX0', 'RW4K7PX1', 'rw4k7pxo', 'RW4K7PXI', 'RW4K7PXM0']) {
      await feld(page).fill(t);
      await expect(fehler(page)).toHaveText('Null, Eins, O und I gibt es in diesem Code nicht. Schau noch mal genau hin.');
      await expect(los(page)).toBeDisabled();
      await feld(page).press('Enter');
    }
    expect(zaehle('einloesen')).toBe(0);
    await feld(page).fill('RW4K7PXM');
    await expect(fehler(page)).toBeHidden();
    await expect(los(page)).toBeEnabled();
  });

  test('Neun Zeichen gehen nicht raus, nach dem Löschen des letzten schon', async ({ page }) => {
    const code = await w.code('Ben');
    await zurEingabe(page);
    await page.keyboard.type(code + 'A');
    await expect(fehler(page)).toHaveText('Der Code von deinem Freund hat 8 Zeichen.');
    await expect(los(page)).toBeDisabled();
    await page.keyboard.press('Backspace');
    await expect(fehler(page)).toBeHidden();
    await expect(los(page)).toBeEnabled();
  });

  test('Der Eltern-Code verlässt das Gerät nicht, in fünf Schreibweisen', async ({ page }) => {
    const e = w.eltern.Ida, roh = e.replaceAll('-', '');
    await zurEingabe(page);
    for (const t of [e, roh, e.toLowerCase(), e.replaceAll('-', ' '), null]) {
      if (t) await feld(page).fill(t); else await page.keyboard.type(e);
      await expect(fehler(page)).toHaveText('Das ist ein Eltern-Code. Den behältst du für dich. Der Code von deinem Freund hat 8 Zeichen.');
      await expect(feld(page)).toHaveValue('');
      await expect(los(page)).toBeDisabled();
      await feld(page).press('Enter');
    }
    expect(zaehle('einloesen')).toBe(0);
    expect(await gespeichert(page)).not.toContain(roh);
  });
});

test('FA5: Vorlesehilfe liest Zeichen für Zeichen', async ({ page }) => {
  await oeffneAls(page, 'Ben');
  const code = await meinCode(page);
  await expect(seite(page).getByRole('img', { name: [...code].join(' '), exact: true })).toBeVisible();
  for (const [i, z] of [...code].entries()) await expect(kacheln(page).nth(i)).toHaveClass(/\d/.test(z) ? /\bz\b/ : /^$/);
  await druecke(page, '← Zurück');
  await druecke(page, 'Code eingeben');
  await expect(feld(page)).toHaveAttribute('autocapitalize', 'characters');
  await expect(seite(page).locator('.fcode')).toHaveAttribute('aria-hidden', 'true');
});

test.describe('FA6: Anlässe', () => {
  for (const [was, stoerung, text] of [
    ['falsch', null, 'Dieser Code gilt nicht. Frag nach einem neuen.'],
    ['eigener', null, 'Das ist dein eigener Code. Gib ihn einem Freund.'],
    ['schon Freunde', null, 'Ihr seid schon Freunde.'],
    ['zu viele Versuche', [429, { retryAfter: 900 }], 'Gerade wurden zu viele falsche Codes eingetippt. Warte 15 Minuten und versuch es dann noch einmal.'],
    ['Liste voll', [409, { code: 'liste_voll' }], 'Mehr als 20 Freunde gehen nicht.'],
    ['kein Netz', 'netz', 'Dafür brauchst du Internet.'],
  ]) {
    test(was, async ({ page }) => {
      let code = 'RW4K7PXM';
      if (was === 'schon Freunde') { await w.befreunde('Ida', 'Ben'); code = await w.code('Ben'); }
      await oeffneAls(page, 'Ida');
      if (was === 'eigener') code = await w.code('Ida');
      await zurEingabe(page);
      if (stoerung) w.stoerung = p => (p === '/api/freunde/einloesen' ? stoerung : undefined);
      await feld(page).fill(code);
      await los(page).click();
      await expect(fehler(page)).toHaveText(text);
      expect((await kacheln(page).allTextContents()).join('')).toBe(code);
      await expect(los(page)).toBeEnabled();
      w.stoerung = null;
      const vorher = zaehle('einloesen');
      await page.reload();
      await expect(page.locator('#screen-home')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(zaehle('einloesen')).toBe(vorher); // keine Warteschlange
    });
  }
});

test.describe('FA7: Der Code wurde benutzt', () => {
  const text = 'Ida hat deinen Code eingetippt. Ist das das Kind, dem du ihn gegeben hast? Wenn nicht, tippe auf Entfernen.';
  const loese = async wer => expect((await w.ruf('POST', 'freunde/einloesen', wer, { code: await w.code('Ben') })).status).toBe(200);
  const ruhig = async page => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(600); };

  test('Meldung genau einmal', async ({ page }) => {
    await loese('Ida');
    await oeffneAls(page, 'Ben');
    await expect(dialog(page)).toContainText('Ida und du seid jetzt Freunde!');
    await expect(dialog(page)).toContainText(text);
    await antworte(page, 'Schön!');
    await expect.poll(async () => (await w.freunde('Ben'))[0].neu).toBe(false);
    await page.reload();
    await ruhig(page);
    await expect(dialog(page)).not.toHaveClass(/active/);
  });

  test('Kommt „gesehen“ nicht an, erscheint sie trotzdem nicht noch einmal', async ({ page }) => {
    await loese('Ida');
    w.stoerung = p => (p === '/api/freunde/gesehen' ? 'netz' : undefined);
    await oeffneAls(page, 'Ben');
    await antworte(page, 'Schön!');
    await page.reload();
    await ruhig(page);
    await expect(dialog(page)).not.toHaveClass(/active/);
    w.stoerung = null;
    await page.reload();
    await expect.poll(async () => (await w.freunde('Ben'))[0].neu).toBe(false);
  });

  test('„Entfernen“ geht direkt', async ({ page }) => {
    await loese('Ida');
    await oeffneAls(page, 'Ben');
    await antworte(page, 'Entfernen');
    await expect.poll(() => w.freunde('Ben')).toEqual([]);
    expect(await w.freunde('Ida')).toEqual([]);
    await zuFreunde(page);
    await expect(seite(page)).toContainText('Noch keine Freunde');
  });

  test('zwei neue Freunde: nacheinander je eine Meldung', async ({ page }) => {
    await w.kind('Ole');
    await loese('Ida'); await loese('Ole');
    await oeffneAls(page, 'Ben');
    for (const name of ['Ida', 'Ole']) {
      await expect(dialog(page)).toContainText(`${name} und du seid jetzt Freunde!`);
      await antworte(page, 'Schön!');
    }
    await ruhig(page);
    await expect(dialog(page)).not.toHaveClass(/active/);
  });

  test('nie über einer laufenden Runde', async ({ page }) => {
    await oeffneAls(page, 'Ben');
    await loese('Ida');
    await page.evaluate(() => { startGame('training', [2], 'einmaleins'); holeFreunde(); });
    await expect(page.locator('#screen-game')).toBeVisible();
    await ruhig(page);
    await expect(dialog(page)).not.toHaveClass(/active/);
    await page.evaluate(() => { quitGame(true); showScreen('home'); });
    await expect(dialog(page)).toContainText('Ida und du seid jetzt Freunde!');
  });
});

test.describe('FA12: Freund entfernen', () => {
  test.beforeEach(async ({ page }) => {
    await w.befreunde('Ben', 'Ida');
    await oeffneAls(page, 'Ben');
    await zuFreunde(page);
    await druecke(page, 'Ida entfernen');
  });

  test('Rückfrage, Abbruch, dann weg', async ({ page }) => {
    await expect(dialog(page)).toContainText('Ida entfernen?');
    await expect(dialog(page)).toContainText('Eure offenen und alten Duelle verschwinden. Ihr könnt mit einem neuen Code wieder Freunde werden.');
    await expect(dialog(page).getByRole('button', { name: 'Behalten' })).toHaveClass(/btn-primary/);
    await antworte(page, 'Behalten');
    expect(zaehle('entfernen')).toBe(0);
    await druecke(page, 'Ida entfernen');
    await antworte(page, 'Entfernen');
    await expect(seite(page)).toContainText('Noch keine Freunde');
    expect(await w.freunde('Ida')).toEqual([]);
  });

  test('ohne Netz bleibt der Freund', async ({ page }) => {
    w.stoerung = () => 'netz';
    await antworte(page, 'Entfernen');
    await expect(seite(page)).toContainText('Dafür brauchst du Internet.');
    await expect(seite(page).locator('.fr-name')).toContainText('Ida');
    w.stoerung = null;
    expect(await w.freunde('Ben')).toHaveLength(1);
  });
});
