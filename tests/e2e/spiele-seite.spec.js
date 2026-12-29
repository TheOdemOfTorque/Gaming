const { test, expect } = require('./fixtures');
const { defaultState } = require('../../1x1-trainer/logic.js');
const { profilDerSeite, heuteEinsetzen, frischerStart } = require('./helfer/start');

// Eigene Spiele-Seite für Space Invader und Lumo, Knobeln als Kachel (#37, Spec 5.2 und 5.6).

async function stand(page, over, klasse = 3) {
  await page.goto('/1x1-trainer/');
  await page.evaluate(({ over, profil }) => {
    const s = Object.assign(defaultState(), { name: 'Kim', changelogSeenVersion: '9.9', profil }, over);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { over: await heuteEinsetzen(page, over), profil: await profilDerSeite(page, klasse) });
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}

test('Startseite hat keine Spieleleiste mehr', async ({ page }) => {
  await stand(page, {});
  await expect(page.locator('#games-bar')).toHaveCount(0);
  await expect(page.locator('#screen-home .game-card[data-game="invader"]')).toHaveCount(0);
});

test('Kachel Spiele öffnet die Seite mit Invader und Lumo', async ({ page }) => {
  await stand(page, { streak: 5, stars: 2 });
  await expect(page.locator('#kachel-spiele')).toContainText('20 min');
  await page.locator('#kachel-spiele').click();
  await expect(page.locator('#screen-spiele')).toBeVisible();
  await expect(page.locator('#screen-spiele .game-card[data-game="invader"]')).toBeVisible();
  await expect(page.locator('#screen-spiele .game-card[data-game="jnr"]')).toBeVisible();
  await expect(page.locator('#screen-spiele .game-card[data-game="knobel"]')).toHaveCount(0);
  await expect(page.locator('#spiele-sternzeit')).toHaveText('20:00');
  await page.locator('#screen-spiele .zurueck-btn').click();
  await expect(page.locator('#screen-home')).toBeVisible();
});

test('Sperrgrund bei weniger als 3 Tagen Serie', async ({ page }) => {
  await stand(page, { streak: 1, stars: 1 }, 5);
  await expect(page.locator('#kachel-spiele')).toContainText('🔒 ab 3 Tagen Serie'); // Klasse 3 und 4: siehe zahlenjagd-einbettung.spec.js
  await page.locator('#kachel-spiele').click();
  await expect(page.locator('#screen-spiele .game-card[data-game="invader"] .game-card-sub')).toHaveText('Spiele gibt es ab 3 Tagen hintereinander. Noch 2 Tage!');
  await expect(page.locator('#screen-spiele .game-card[data-game="invader"] button')).toBeDisabled();
});

test('Knobeln-Kachel öffnet die Knobelwerkstatt, auch ohne Training', async ({ page }) => {
  await stand(page, {});
  await expect(page.locator('#kachel-knobeln .game-card-sub')).toHaveText('Rätsel gehen immer');
  await page.locator('#kachel-knobeln').click();
  await expect(page.locator('#game-overlay')).toHaveClass(/active/);
});

test('KOB10: ohne Serie und Stern-Zeit bleiben Space Invader und Lumo zu, die Zahlenjagd ist offen', async ({ page }) => {
  await stand(page, { streak: 0, stars: 0, gameSecondsLeft: 0 }, 3);
  await page.locator('#kachel-spiele').click();
  const karte = spiel => page.locator(`#spiele-karten .game-card[data-game="${spiel}"]`);
  for (const spiel of ['invader', 'jnr']) {
    await expect(karte(spiel)).toContainText('Spiele gibt es ab 3 Tagen hintereinander. Noch 3 Tage!');
    await expect(karte(spiel).locator('button')).toBeDisabled();
  }
  await expect(karte('jagd').locator('button')).toBeEnabled();
});

test('Knobelwerkstatt bekommt die Inhalte der Klasse', async ({ page }) => {
  await stand(page, {}, 1);
  await page.locator('#kachel-knobeln').click();
  const frame = page.frameLocator('#game-frame');
  await expect(frame.locator('.mode[data-modus="plus"] .lvl')).toHaveCount(2);
  await expect(frame.locator('.mode[data-modus="mauer"]')).toBeHidden();
  await expect(frame.locator('.mode[data-modus="kaefige"]')).toBeHidden();
});

test('Zurück aus dem Hintergrund: kein Skriptfehler, Kacheln werden neu berechnet', async ({ page }) => {
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  await frischerStart(page);
  await page.evaluate(() => {
    document.getElementById('kachel-spiele-sub').textContent = 'alt';
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(fehler).toEqual([]);
  await expect(page.locator('#kachel-spiele-sub')).not.toHaveText('alt');
});

// Review Klein 6: aus den Spielen zurück auf die Spiele-Seite, mit aktueller Stern-Zeit.
test('Space Invader verlassen führt zurück auf die Spiele-Seite', async ({ page }) => {
  await stand(page, { streak: 5, stars: 2 });
  await page.locator('#kachel-spiele').click();
  await page.locator('#spiele-karten .game-card[data-game="invader"] button').click();
  await expect(page.locator('#space-invader')).toHaveClass(/active/);
  // Das ✕ oben links, so wie das Kind das Spiel verlässt
  await page.locator('#invader-exit-btn').click();
  await expect(page.locator('#screen-spiele')).toBeVisible();
  await expect(page.locator('#spiele-sterne')).toHaveText('1'); // der Start hat einen Stern gekostet
});

test('Lumo schließen: die Spiele-Seite zeigt die neue Stern-Zeit', async ({ page }) => {
  await stand(page, { streak: 5, stars: 2, jnr: Object.assign(defaultState().jnr, { tutorialGesehen: true }) });
  await page.setViewportSize({ width: 844, height: 390 }); // Lumo spielt quer
  await page.locator('#kachel-spiele').click();
  await expect(page.locator('#spiele-sterne')).toHaveText('2');
  await expect(page.locator('#spiele-sternzeit')).toHaveText('20:00');
  // Lumo öffnen: sobald es geladen ist, kostet das einen Stern (10 Minuten Stern-Zeit)
  await page.locator('#spiele-karten .game-card[data-game="jnr"] button').click();
  await expect(page.frameLocator('#game-frame').locator('#menu')).toBeVisible();
  // Im Menü läuft die Stern-Zeit: abwarten, bis der Stern eingesetzt und die erste Sekunde verbucht ist,
  // damit sich die Anzeige sicher von den 20:00 vor dem Öffnen unterscheidet. Vor dem Einsetzen steht
  // gameSecondsLeft auf 0; „unter 600“ allein wäre dann schon vor dem Einsetzen erfüllt.
  await expect.poll(() => page.evaluate(() => ({ sterne: state.stars, offen: state.gameSecondsLeft > 0 && state.gameSecondsLeft < 600 })))
    .toEqual({ sterne: 1, offen: true });
  // ✕ der Trainer-Leiste: im Lumo-Menü schließt es sofort
  await page.locator('#game-overlay-close').click();
  await expect(page.locator('#game-overlay')).not.toHaveClass(/active/);
  await expect(page.locator('#screen-spiele')).toBeVisible();
  await expect(page.locator('#spiele-sterne')).toHaveText('1');
  // Ein Stern (10 Minuten) plus die Restzeit aus dem eingesetzten Stern. Ohne Neuzeichnen stünde hier
  // weiter 20:00, ohne Stern-Abzug mehr als 20 Minuten.
  const rest = await page.evaluate(() => state.gameSecondsLeft);
  expect(rest).toBeGreaterThan(540); // nur wenige Sekunden im Menü
  const gesamt = 600 + rest;
  await expect(page.locator('#spiele-sternzeit')).toHaveText(`${Math.floor(gesamt / 60)}:${String(gesamt % 60).padStart(2, '0')}`);
});

// Review Klein 7: das Klassen-Abzeichen ist per Tastatur erreichbar.
test('Klassen-Abzeichen ist ein Knopf und öffnet per Tastatur (Enter) die Einstellungen', async ({ page }) => {
  await stand(page, {});
  const badge = page.locator('#home-klasse');
  expect(await badge.evaluate((el) => el.tagName)).toBe('BUTTON');
  await badge.focus();
  await expect(badge).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#screen-settings')).toBeVisible();
});

for (const klasse of [1, 2, 3, 4, 5]) for (const tutorialGesehen of [true, false]) {
  test(`ZH51: Klasse ${klasse}, Tutorial ${tutorialGesehen ? 'gesehen' : 'neu'}: jedes Spiel steht genau einmal da, kein eigener Eintrag fürs Tutorial`, async ({ page }) => {
    await stand(page, { streak: 5, stars: 2, jnr: Object.assign(defaultState().jnr, { tutorialGesehen }) }, klasse);
    await page.locator('#kachel-spiele').click();
    const spiele = await page.locator('#screen-spiele .game-card').evaluateAll(l => l.map(k => k.dataset.game));
    expect(spiele).toEqual(expect.arrayContaining(['invader', 'jnr']));
    expect(new Set(spiele).size).toBe(spiele.length);
    await expect(page.locator('#screen-spiele')).not.toContainText(/Tutorial|zum ersten Mal/i);
  });
}
