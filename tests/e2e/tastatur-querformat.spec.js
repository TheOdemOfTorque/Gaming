/**
 * Gerätecheck vom 02.12.2026 (iPhone): Bei offener Bildschirmtastatur rollte iOS die Seite so weit,
 * dass die Aufgabe oben abgeschnitten war; „Runde beenden“ stand weit unten; im Querformat war das
 * Training nicht spielbar.
 *
 * Playwright hat keine Bildschirmtastatur. Wie Safari wird sie über window.visualViewport
 * nachgestellt: eine Attrappe mit kleinerer Höhe (Platz über der Tastatur) und optional einem
 * Versatz (offsetTop), um den iOS den sichtbaren Ausschnitt verschiebt. Die App muss den
 * Spielbildschirm in genau diesen Ausschnitt legen.
 */
const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins, profilFuer } = require('./helfer/start');

const HOCH = { width: 390, height: 844 };
const QUER = { width: 844, height: 390 };

test.beforeEach(async ({ page }) => {
  // Attrappe für visualViewport vor dem Laden der App: Höhe/Versatz steuert der Test.
  await page.addInitScript(() => {
    const vv = new EventTarget();
    vv.height = window.innerHeight; vv.width = window.innerWidth; vv.offsetTop = 0; vv.offsetLeft = 0; vv.scale = 1;
    window.__setzeTastatur = (hoehe, versatz = 0) => {
      vv.height = hoehe; vv.offsetTop = versatz; vv.width = window.innerWidth;
      vv.dispatchEvent(new Event('resize')); vv.dispatchEvent(new Event('scroll'));
    };
    window.__tastaturZu = () => window.__setzeTastatur(window.innerHeight, 0);
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
  });
  await page.route('**/api/**', route => route.fulfill({
    status: 501, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' }, body: '{"error":"nicht gemockt"}',
  }));
});

async function vorbereiten(page, vp, inputMode) {
  await page.setViewportSize(vp);
  await page.goto('/1x1-trainer/');
  await page.evaluate(() => { localStorage.removeItem('henry_einmaleins'); localStorage.removeItem('henry_marathon'); });
  await page.reload();
  const nameInput = page.locator('#name-input');
  if (await nameInput.isVisible()) {
    await nameInput.fill('Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
  }
  await page.evaluate((m) => {
    state.settings.inputMode = m;
    state.trainingConfig.reihen = [7]; state.trainingConfig.alleReihen = false; state.trainingConfig.rechenart = 'mult';
    saveState();
  }, inputMode);
}

const START = {
  blitz: ['.mode-card.blitz', '#blitz-start-btn'],
  training: ['.mode-card.training', '#start-training-btn'],
  marathon: ['.mode-card.turnier', '#turnier-modal button:has-text("Los geht")'],
};
async function starte(page, modus) {
  await zuKarte(page, START[modus][0]);
  await page.click(START[modus][1]);
  await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
}

// Prüft, dass ein Element ganz im sichtbaren Ausschnitt [oben, oben+hoehe] liegt (Seitenkoordinaten
// wie visualViewport: getBoundingClientRect relativ zum Layout-Viewport).
async function imAusschnitt(page, sel, oben, hoehe) {
  const box = await page.locator(sel).evaluate(el => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, sichtbar: r.width > 0 && r.height > 0 };
  });
  expect(box.sichtbar, `${sel} sichtbar`).toBe(true);
  expect(box.top, `${sel} oben im Ausschnitt`).toBeGreaterThanOrEqual(oben - 1);
  expect(box.bottom, `${sel} unten im Ausschnitt`).toBeLessThanOrEqual(oben + hoehe + 1);
}

// iPhone hochkant mit Ziffernblock: rund 430 pt über der Tastatur (Gerätefoto).
for (const [modus, extra] of [['blitz', ['#game-timer']], ['training', []], ['marathon', ['#pause-btn']]]) {
  test(`Hochformat, Eintippen, ${modus}: mit Tastatur passt alles Wichtige über die Tastatur`, async ({ page }) => {
    await vorbereiten(page, HOCH, 'type');
    await starte(page, modus);
    await page.evaluate(() => window.__setzeTastatur(430));
    for (const sel of ['#question-text', '#type-answer-input', '#runde-beenden-btn', ...extra]) {
      await imAusschnitt(page, sel, 0, 430);
    }
  });
}

test('Hochformat, Eintippen: verschiebt iOS den Ausschnitt, folgt der Spielbildschirm', async ({ page }) => {
  await vorbereiten(page, HOCH, 'type');
  await starte(page, 'blitz');
  await page.evaluate(() => window.__setzeTastatur(430, 180));
  for (const sel of ['#question-text', '#game-timer', '#type-answer-input', '#runde-beenden-btn']) {
    await imAusschnitt(page, sel, 180, 430);
  }
});

test('Tastatur wieder zu: der Spielbildschirm nutzt wieder die volle Höhe', async ({ page }) => {
  await vorbereiten(page, HOCH, 'type');
  await starte(page, 'blitz');
  await page.evaluate(() => window.__setzeTastatur(430));
  await page.evaluate(() => window.__tastaturZu());
  await expect(page.locator('#screen-game')).not.toHaveClass(/tastatur-offen/);
  const h = await page.locator('#screen-game').evaluate(el => el.getBoundingClientRect().height);
  expect(h).toBeGreaterThanOrEqual(HOCH.height - 1);
});

test('Nach der Runde: Einmaleins-Seite ist wieder normal (kein festgelegter Spielbereich)', async ({ page }) => {
  await vorbereiten(page, HOCH, 'type');
  await starte(page, 'blitz');
  await page.evaluate(() => window.__setzeTastatur(430));
  await page.click('#runde-beenden-btn');
  await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
  await expect(page.locator('#screen-game')).not.toHaveClass(/tastatur-offen/);
});

test('„Runde beenden“ steht direkt unter der Antwort, nicht am unteren Rand', async ({ page }) => {
  await vorbereiten(page, HOCH, 'type');
  await starte(page, 'blitz');
  const abstand = await page.evaluate(() => {
    const knopf = document.querySelector('.btn-submit').getBoundingClientRect();
    const beenden = document.getElementById('runde-beenden-btn').getBoundingClientRect();
    return beenden.top - knopf.bottom;
  });
  expect(abstand).toBeLessThanOrEqual(80);
});

test('„Runde beenden“ auch beim Antippen direkt unter den Antworten', async ({ page }) => {
  await vorbereiten(page, HOCH, 'tap');
  await starte(page, 'training');
  const abstand = await page.evaluate(() => {
    const antworten = document.getElementById('choices-grid').getBoundingClientRect();
    const beenden = document.getElementById('runde-beenden-btn').getBoundingClientRect();
    return beenden.top - antworten.bottom;
  });
  expect(abstand).toBeLessThanOrEqual(80);
});

// Querformat ohne Tastatur (Antippen): alles ohne Scrollen bedienbar.
for (const modus of ['training', 'blitz', 'marathon']) {
  test(`Querformat, Antippen, ${modus}: Aufgabe, alle vier Antworten und „Runde beenden“ ohne Scrollen`, async ({ page }) => {
    await vorbereiten(page, QUER, 'tap');
    await starte(page, modus);
    for (const sel of ['#question-text', '#choice-0', '#choice-1', '#choice-2', '#choice-3', '#runde-beenden-btn']) {
      await imAusschnitt(page, sel, 0, QUER.height);
    }
  });
}

// Querformat mit Ziffernblock: auf dem iPhone bleiben rund 150 pt.
for (const [modus, extra] of [['training', []], ['blitz', ['#game-timer']]]) {
  test(`Querformat, Eintippen, ${modus}: Aufgabe und Antwortfeld passen über die Tastatur`, async ({ page }) => {
    await vorbereiten(page, QUER, 'type');
    await starte(page, modus);
    await page.evaluate(() => window.__setzeTastatur(150));
    for (const sel of ['#question-text', '#type-answer-input', ...extra]) {
      await imAusschnitt(page, sel, 0, 150);
    }
  });
}

test('Querformat, Eintippen: eine Antwort lässt sich geben und wird gewertet', async ({ page }) => {
  await vorbereiten(page, QUER, 'type');
  await starte(page, 'training');
  await page.evaluate(() => window.__setzeTastatur(150));
  const ans = await page.evaluate(() => game.q.ans);
  await page.keyboard.type(String(ans));
  await expect.poll(() => page.evaluate(() => game.correct)).toBe(1);
});

// ── Ergänzungen nach dem Review ──────────────────────────────────────────────

test('Querformat, Eintippen, Marathon: die Leben bleiben über der Tastatur sichtbar', async ({ page }) => {
  await vorbereiten(page, QUER, 'type');
  await starte(page, 'marathon');
  await page.evaluate(() => window.__setzeTastatur(150));
  for (const sel of ['#game-lives-wrap', '#question-text', '#type-answer-input']) {
    await imAusschnitt(page, sel, 0, 150);
  }
});

for (const modus of ['marathon', 'blitz']) {
  test(`iPhone SE hochkant, Eintippen, ${modus}: mit Tastatur (300 pt) bleibt alles bedienbar`, async ({ page }) => {
    await vorbereiten(page, { width: 375, height: 667 }, 'type');
    await starte(page, modus);
    await page.evaluate(() => window.__setzeTastatur(300));
    for (const sel of ['#question-text', '#type-answer-input', '.btn-submit', '#runde-beenden-btn']) {
      await imAusschnitt(page, sel, 0, 300);
    }
  });
}

test('iPhone SE quer: auch eine lange Aufgabe (400 ÷ 20 = ?) bleibt in ihrer Karte', async ({ page }) => {
  await vorbereiten(page, { width: 667, height: 375 }, 'tap');
  await starte(page, 'training');
  // Die längste Aufgabe des großen 1×1 kommt über denselben Weg wie jede neue Frage auf den
  // Bildschirm: Aufgabe aus der Logik (baueEinmaleinsFrage), Anzeige mit zeigeFrage, das die
  // Schrift über passeAufgabeEin an die Kartenbreite anpasst.
  await page.evaluate(() => { game.q = baueEinmaleinsFrage(20, 20, 'div'); zeigeFrage(game.q); });
  await expect(page.locator('#question-text')).toHaveText('400 ÷ 20 = ?');
  const lage = await page.locator('#question-text').evaluate(el => {
    const r = document.createRange(); r.selectNodeContents(el);
    const karte = el.closest('.question-card').getBoundingClientRect();
    const t = r.getBoundingClientRect();
    return { links: t.left - karte.left, rechts: karte.right - t.right };
  });
  expect(lage.links).toBeGreaterThanOrEqual(0);
  expect(lage.rechts).toBeGreaterThanOrEqual(0);
});

test('Zoomen mit zwei Fingern ist keine Tastatur: der Spielbildschirm bleibt normal', async ({ page }) => {
  await vorbereiten(page, HOCH, 'type');
  await starte(page, 'blitz');
  await page.evaluate(() => { window.visualViewport.scale = 2; window.__setzeTastatur(422); });
  await expect(page.locator('#screen-game')).not.toHaveClass(/tastatur-offen/);
});
