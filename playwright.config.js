const { defineConfig, devices } = require('@playwright/test');
const PORT = process.env.PW_PORT || 8080;
// Standardlauf: nur localhost. multiplayer.spec.js schreibt in die echte
// Produktions-Datenbank und läuft nur bewusst mit PW_PROD=1.
const PROD = !!process.env.PW_PROD;
// GitHub-Rechner haben keine Grafikkarte: WebKit zeichnet dort jedes Bild mit dem Prozessor, auch
// mit nur einem Worker (gemessen am 27.12.2026). Tests, die die Uhr der Seite Bild für Bild laufen
// lassen, brauchen dort knapp 30 s, die übliche Grenze je Test. Lokal bleibt sie bei 30 s.
const WEBKIT_TIMEOUT = process.env.CI ? 60000 : 30000;
module.exports = defineConfig({
  testDir: './tests/e2e',
  testIgnore: PROD ? [] : ['**/multiplayer.spec.js'],
  // Obergrenze über alle Projekte: Die Projektgrenzen unten gelten je Projekt, ohne diese Zeile
  // laufen webkit und iphone (beide WebKit) nebeneinander mit zusammen bis zu fünf WebKit-Workern
  // (Air: 10 Kerne, Standard 5 Worker). Fünf WebKit-Worker brauchen rund 2 GB und haben das Air am
  // 08.12.2026 in die volle Auslagerung gebracht (siehe webkit unten). Drei Worker insgesamt.
  workers: 3,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    // Service Worker blockieren — sonst gehen Fetches durch den SW-Context und
    // bypassen page.route(). Wichtig für mocked E2E (Issue #28 Strategie B).
    serviceWorkers: 'block',
    // Alles außer localhost geht an einen geschlossenen Port und scheitert.
    // page.route() greift vorher, Mocks funktionieren also weiter.
    ...(PROD ? {} : { proxy: { server: 'http://127.0.0.1:9', bypass: 'localhost,127.0.0.1' } }),
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Playwright-Firefox hängt gelegentlich 30 s in evaluate/click, unter Last häufiger
    // (05.11.: 6 von 219 im Lauf mit drei Engines, einzeln 1 von 78). Wiederholte Tests
    // meldet Playwright als „flaky“.
    // Headless unter Linux (GitHub Actions) meldet Firefox keinen Zeiger: (pointer: fine) und
    // (hover: hover) sind dort falsch, auf dem Mac richtig (microsoft/playwright#38835). Die
    // Einstellung legt die Maus fest: 6 = feiner Zeiger (2) + Hover (4).
    { name: 'firefox', retries: 2, use: {
      ...devices['Desktop Firefox'],
      launchOptions: { firefoxUserPrefs: { 'ui.primaryPointerCapabilities': 6 } },
    } },
    // WebKit braucht je Worker viel Speicher (5 Worker rund 2 GB). Auf dem MacBook Air mit
    // fast voller Auslagerung hingen dann alle WebKit-Worker zugleich 30 s in goto, während
    // der Testserver weiter antwortete (08.12.2026). Drei Worker halten den Lauf stabil.
    { name: 'webkit', workers: 3, timeout: WEBKIT_TIMEOUT, use: { ...devices['Desktop Safari'] } },
    // Die Kinder spielen fast nur auf iPhone und iPad. „iPhone 15“ ist die neueste
    // iPhone-Definition in Playwright 1.59: WebKit, sichtbare Fläche 393×659 (Bildschirm
    // 393×852 abzüglich Safari-Leisten), isMobile, hasTouch, deviceScaleFactor 3,
    // iOS-User-Agent. Alle Specs laufen hier zusätzlich zu den drei Desktop-Projekten; Blöcke
    // mit eigenem Gerät per test.use überspringen das Projekt (Doppelung zu webkit).
    // Zwei Worker, weil iphone und webkit zusammen unter der globalen Grenze von drei laufen.
    // test.use mit viewport oder Gerät in einer Spec setzt das iPhone-Gerät dort außer Kraft.
    { name: 'iphone', workers: 2, timeout: WEBKIT_TIMEOUT, use: { ...devices['iPhone 15'] } },
  ],
  webServer: {
    command: `python3 -m http.server ${PORT} --directory .`,
    cwd: __dirname,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
