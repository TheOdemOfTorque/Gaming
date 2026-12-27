const { test, expect } = require('./fixtures');
const { klasseWaehlen, zuModus, zuKarte, zuEinmaleins } = require('./helfer/start');

// Diese Datei prüft die App samt Service Worker. Die globale Einstellung serviceWorkers: 'block'
// (nötig für page.route() in den gemockten Multiplayer-Tests) lässt navigator.serviceWorker.register()
// mit undefined auflösen: index.html ruft dann reg.update() auf undefined auf, und der „Service Worker
// registriert“-Test kann nie grün werden. Hier läuft der echte Service Worker (nur localhost).
// Achtung: Unter 'allow' greift page.route() nicht für Requests, die der Service Worker selbst stellt.
// Tests mit Netz-Mocks gehören deshalb nicht in diese Datei.
test.use({ serviceWorkers: 'allow' });
// Playwright-Firefox: Steuert ein Service Worker die Seite, bleibt page.evaluate gelegentlich
// hängen, obwohl die Seite weiterläuft (gemessen 05.11.: 1 bis 3 von 10 Läufen, Lebenszeichen
// per console.log liefen weiter). Echtes Firefox prüft die Geräte-Checkliste vor dem Release.
test.skip(({ browserName }) => browserName === 'firefox', 'Playwright-Firefox hängt mit aktivem Service Worker');

// Top-level: no beforeEach — listeners are attached before any navigation.
test('App lädt ohne Console-Errors', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/1x1-trainer/');
  await page.waitForLoadState('networkidle');
  // Clear state and reload to also capture errors during a second boot cycle.
  await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

test('Neuladen während der SW-Registrierung wirft keinen unbehandelten Fehler', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/1x1-trainer/');
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(errors).toEqual([]);
});

test.describe('with clean state', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.evaluate(() => localStorage.removeItem('henry_einmaleins'));
    await page.reload();
    const nameInput = page.locator('#name-input');
    if (await nameInput.isVisible({ timeout: 1000 }).catch(() => false)) {
      await nameInput.fill('Test');
      await page.click('button:has-text("Los geht")');
      await klasseWaehlen(page);
    }
  });

  test('Home-Screen zeigt Trainingskarten', async ({ page }) => {
    await zuEinmaleins(page);
    await expect(page.locator('.mode-card.training')).toBeVisible();
    await expect(page.locator('.mode-card.blitz')).toBeVisible();
  });

  test('Training-Flow: Reihe 3 öffnen, Frage erscheint', async ({ page }) => {
    await zuModus(page, 'training');
    await page.click('#reihe-grid button:has-text("3er-Reihe")');
    // Rechenart fest auf ×, sonst wählt Klasse 5 „gemischt“ und die Aufgabe kann eine Division sein
    await page.click('#training-rechenart-toggle .rechenart-btn[data-r="mult"]');
    await page.click('#start-training-btn');
    // Default inputMode='both' shows an intermediate picker — choose tap to proceed
    const inputModal = page.locator('#input-type-modal');
    if (await inputModal.isVisible({ timeout: 1000 }).catch(() => false)) {
      await inputModal.locator('button:has-text("Antippen")').click();
    }
    await expect(page.locator('#question-text')).toBeVisible();
    // Aufgabe der 3er-Reihe: „3 × b = ?“, seit #48 auch „0 × 3 = ?“
    await expect(page.locator('#question-text')).toHaveText(/^(3 × \d+|0 × 3) = \?$/);
    expect(await page.evaluate(() => game.q.a)).toBe(3);
  });

  test('Migration: v1-State wird beim Boot auf aktuelle STATE_VERSION migriert', async ({ page }) => {
    // Inject v1-shaped state mit altem turnier-Highscore (sollte resettet werden bei v4→v5)
    await page.evaluate(() => {
      localStorage.setItem('henry_einmaleins', JSON.stringify({
        _version: 1, name: 'TestKind', xp: 100,
        settings: { grosses1x1: false, inputMode: 'tap', reiheMax: { 1: 20, 2: 20, 3: 20 } },
        highScores: { turnier: 247, blitz: 30 }, // alter turnier-Wert wird resettet
        reiheStats: {}, questionStats: {}, // Pflichtteile seit Version 1, sonst gilt der Stand als defekt
      }));
    });
    await page.reload();
    await page.waitForLoadState('networkidle');
    // state is the in-memory app state global, declared as `let state = ...` in the
    // inline <script> of index.html. The refactoring should preserve this global.
    const migrated = await page.evaluate(() => ({
      version: state._version,
      stateVersion: STATE_VERSION,
      inputMode: state.settings.inputMode,
      hasBlitzConfig: !!state.blitzConfig,
      hasTrainingConfig: !!state.trainingConfig,
      blitzRechenart: state.blitzConfig?.rechenart,
      turnierHighscore: state.highScores.turnier,
      blitzHighscore: state.highScores.blitz,
    }));
    expect(migrated.version).toBe(migrated.stateVersion);
    expect(migrated.inputMode).toBe('both'); // v1->v2 migrates inputMode 'tap' -> 'both'
    expect(migrated.hasBlitzConfig).toBe(true);
    expect(migrated.hasTrainingConfig).toBe(true);
    expect(migrated.blitzRechenart).toBe('mult');
    // v4→v5: turnier-Highscore wurde auf 0 resettet
    expect(migrated.turnierHighscore).toBe(0);
    // blitz-Highscore unangetastet
    expect(migrated.blitzHighscore).toBe(30);
  });

  test('Service Worker registriert', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg;
    });
    expect(swReady).toBe(true);
  });

  test('logic.js geladen — pickBlitzReihe / resolveRechenart / addBlitzListeEntry global', async ({ page }) => {
    await page.goto('/1x1-trainer/');
    await page.waitForLoadState('networkidle');
    const fns = await page.evaluate(() => ({
      pickBlitzReihe: typeof pickBlitzReihe,
      resolveRechenart: typeof resolveRechenart,
      addBlitzListeEntry: typeof addBlitzListeEntry,
    }));
    expect(fns.pickBlitzReihe).toBe('function');
    expect(fns.resolveRechenart).toBe('function');
    expect(fns.addBlitzListeEntry).toBe('function');
  });
});
