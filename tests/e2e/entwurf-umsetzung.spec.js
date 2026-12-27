const { test, expect } = require('./fixtures');
const { defaultState } = require('../../1x1-trainer/logic.js');
const { profilDerSeite, HEUTE, heuteEinsetzen } = require('./helfer/start');

// Umsetzung der Claude-Design-Entwürfe (#37): Startseite, Spiele-Seite, Spielbildschirm,
// Klassenfrage und Wechselfrage. Die Tests prüfen Aufbau und Verhalten, nicht Pixel.

async function stand(page, over = {}) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ over, profil }) => {
    const s = Object.assign(defaultState(), { name: 'Henry', changelogSeenVersion: '9.9', profil }, over);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { over: await heuteEinsetzen(page, over), profil: await profilDerSeite(page, 3) });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}

test.describe('Schrift und Knöpfe', () => {
  test('Nunito ist eingebunden, liegt lokal und ist geladen', async ({ page }) => {
    await stand(page);
    const familie = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(familie.split(',')[0].replace(/["']/g, '').trim()).toBe('Nunito');
    await expect.poll(() => page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('900 20px Nunito'); })).toBe(true);
    const quelle = await page.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } })
      .filter((r) => r instanceof CSSFontFaceRule).map((r) => r.style.getPropertyValue('src')).join(' '));
    expect(quelle).toContain('fonts/nunito.woff2');
    expect(quelle).not.toContain('googleapis');
  });

  test('Hauptknopf ist flach violett, ohne Verlauf', async ({ page }) => {
    await stand(page);
    await page.goto('/1x1-trainer/?heute=2030-08-03');
    const ja = page.locator('#schuljahr-ja');
    await expect(ja).toBeVisible();
    const st = await ja.evaluate((el) => { const c = getComputedStyle(el); return { bild: c.backgroundImage, farbe: c.backgroundColor }; });
    expect(st.bild).toBe('none');
    expect(st.farbe).toBe('rgb(95, 86, 242)'); // #5f56f2, Lesbarkeit 2.17
  });

  test('Vorlesen-Knöpfe zeigen ein Lautsprecher-Symbol statt eines Emojis', async ({ page }) => {
    await stand(page);
    await page.goto('/1x1-trainer/?heute=2030-08-03');
    const knopf = page.locator('#screen-schuljahr .vorlesen-btn');
    await expect(knopf.locator('svg')).toHaveCount(1);
    await expect(knopf).not.toContainText('🔊');
  });
});

test.describe('Startseite nach Entwurf', () => {
  test('Kopf: Begrüßung mit Name, Klasse, Einstellungen; keine Statistik-Kacheln mehr', async ({ page }) => {
    await stand(page, { streak: 12, xp: 500 });
    await expect(page.locator('#home-greeting')).toHaveText('Hallo Henry!');
    await expect(page.locator('#home-klasse')).toHaveText('Klasse 3');
    await expect(page.locator('#screen-home .stat-card')).toHaveCount(0);
    const avatar = await page.locator('#home-avatar').boundingBox();
    expect(avatar.height).toBeLessThanOrEqual(64);
  });

  test('XP-Karte: Titel, XP, Balken und die Tage-Serie in einem Satz', async ({ page }) => {
    // 700 XP: Stufe „Schüler“ beginnt bei 500, die nächste bei 900 (LEVELS in logic.js), also 200 von 400.
    await stand(page, { streak: 12, xp: 700 });
    const karte = page.locator('#screen-home .level-card');
    await expect(karte.locator('#level-title-home')).toHaveText('📚 Schüler');
    await expect(karte.locator('#level-xp-home')).toHaveText('200 / 400 XP');
    await expect(karte.locator('#xp-fill-home')).toHaveAttribute('style', /width:\s*50%/);
    await expect(karte.locator('#home-serie')).toHaveText('12 Tage hintereinander geübt');
  });

  test('Tage-Serie: Einzahl, null und Diamanten', async ({ page }) => {
    await stand(page, { streak: 1, diamonds: 2 });
    await expect(page.locator('#home-serie')).toHaveText('1 Tag hintereinander geübt · 💎 2');
    await stand(page, { streak: 0 });
    await expect(page.locator('#home-serie')).toHaveText('Heute schon gerechnet?');
  });

  test('Knobeln und Spiele sind je ein ganzer Knopf mit Linien-Symbol', async ({ page }) => {
    await stand(page, { streak: 5, stars: 2, lastRoundDate: HEUTE });
    for (const id of ['#kachel-knobeln', '#kachel-spiele']) {
      const k = page.locator(id);
      expect(await k.evaluate((el) => el.tagName)).toBe('BUTTON');
      await expect(k.locator('svg')).toHaveCount(1);
      await expect(k.locator('button')).toHaveCount(0);
    }
    await expect(page.locator('#kachel-spiele')).toContainText('20 min Stern-Zeit');
  });

  test('Knobeln gesperrt: Grund steht auf der Kachel, die Kachel ist aus', async ({ page }) => {
    await stand(page, { lastRoundDate: null });
    const k = page.locator('#kachel-knobeln');
    await expect(k).toContainText('Erst ein Training durchspielen');
    await expect(k).toHaveClass(/gesperrt/);
    await expect(k).toBeDisabled();
    await page.evaluate(() => openGame('knobel'));
    await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  });

  test('Knobeln frei: Antippen öffnet die Knobelwerkstatt', async ({ page }) => {
    await stand(page, { lastRoundDate: HEUTE });
    await page.locator('#kachel-knobeln').click();
    await expect(page.locator('#game-overlay')).toHaveClass(/active/);
  });
});

test.describe('Spiele-Seite nach Entwurf', () => {
  test('Stern-Zeit-Karte zeigt Minuten:Sekunden und die Zahl der Sterne', async ({ page }) => {
    await stand(page, { streak: 5, stars: 1, gameSecondsLeft: 150 });
    await page.locator('#kachel-spiele').click();
    await expect(page.locator('#spiele-sternzeit')).toHaveText('12:30');
    await expect(page.locator('#spiele-sterne')).toHaveText('1');
  });

  test('Spielkarten: Symbol, Name, Beschreibung, Knopf „Spielen“', async ({ page }) => {
    await stand(page, { streak: 5, stars: 2 });
    await page.locator('#kachel-spiele').click();
    for (const spiel of ['invader', 'jnr']) {
      const karte = page.locator(`#spiele-karten .game-card[data-game="${spiel}"]`);
      await expect(karte.locator('svg')).toHaveCount(1);
      await expect(karte.locator('button')).toHaveText('Spielen');
    }
  });

  test('gesperrt: der Grund steht als Satz auf der Karte, der Knopf ist aus', async ({ page }) => {
    await stand(page, { streak: 1, stars: 2 });
    await page.locator('#kachel-spiele').click();
    const karte = page.locator('#spiele-karten .game-card[data-game="invader"]');
    await expect(karte).toContainText('Spiele gibt es ab 3 Tagen hintereinander. Noch 2 Tage!');
    await expect(karte.locator('button')).toBeDisabled();
  });
});

test.describe('Spielbildschirm nach Entwurf', () => {
  test('Kopfzeile mit Bereich und Modus in der Bereichsfarbe, Fortschrittsbalken wächst', async ({ page }) => {
    await stand(page, { settings: Object.assign(defaultState().settings, { inputMode: 'tap' }) });
    await page.locator('#kachel-plus').click();
    await page.locator('.mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    const kopf = page.locator('#spiel-kopf');
    await expect(kopf).toHaveText('+ Plus · Training');
    const farben = await kopf.evaluate((el) => {
      const probe = document.createElement('span'); probe.style.color = 'var(--plus-text)'; document.body.appendChild(probe);
      const soll = getComputedStyle(probe).color; probe.remove();
      return { ist: getComputedStyle(el).color, soll };
    });
    expect(farben.ist).toBe(farben.soll); // --plus-text des aktuellen Themas
    const breite = () => page.locator('#spiel-fortschritt-balken').evaluate((el) => el.style.width);
    expect(await breite()).toBe('0%');
    // Richtige Antwort: nach 0,6 s kommt die zweite Aufgabe (eine falsche hielte die Lösung 4 s).
    const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
    await page.locator('#choice-' + idx).click();
    await expect.poll(breite).toBe('10%');
  });

  test('Einmaleins: Kopfzeile nennt Bereich und Modus, Karte hat keine Modus-Zeile mehr', async ({ page }) => {
    await stand(page, { settings: Object.assign(defaultState().settings, { inputMode: 'tap' }) });
    await page.locator('#kachel-einmaleins').click();
    await page.locator('#screen-einmaleins .mode-card.blitz').click();
    await page.locator('#blitz-start-btn').click();
    await expect(page.locator('#spiel-kopf')).toHaveText('×÷ Einmaleins · Blitz');
    await expect(page.locator('#game-mode-label')).toBeHidden();
  });

  test('„Runde beenden“ ist ein ruhiger Umriss-Knopf in voller Breite direkt unter den Antworten', async ({ page }) => {
    await stand(page, { settings: Object.assign(defaultState().settings, { inputMode: 'tap' }) });
    await page.locator('#kachel-plus').click();
    await page.locator('.mode-card.pm-training').click();
    await page.locator('#pm-start').click();
    const knopf = page.locator('#runde-beenden-btn');
    await expect(knopf).toHaveText('Runde beenden');
    const [k, grid] = await Promise.all([knopf.boundingBox(), page.locator('#choices-grid').boundingBox()]);
    expect(Math.abs(k.width - grid.width)).toBeLessThanOrEqual(2);
    expect(k.y - (grid.y + grid.height)).toBeLessThanOrEqual(80); // gleiche Grenze wie tastatur-querformat.spec.js
    expect(await knopf.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  });
});
