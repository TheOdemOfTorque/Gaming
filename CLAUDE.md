# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. `AGENTS.md` is the identical file for other coding agents; keep both in sync.

## What this is

A mono-repo of HTML5 browser games built for a child named Henry (and a handful of other kids from first grade up to about 11). All UI copy is in German. Games run directly in the browser from static files. There is no build step and no bundler; `npm install` is only needed for the test suite.

## Running games

Open any `index.html` directly in a browser, or serve the repo root locally:

```bash
python3 -m http.server 8080
# http://localhost:8080/1x1-trainer/   http://localhost:8080/knobel/   http://localhost:8080/jumpnrun/
```

The trainer embeds Knobelwerkstatt and Lumo via iframe, so serve from the repo root, not from a subdirectory.

## Tests

```bash
npm install                                  # once; installs Jest and Playwright
npx playwright install chromium firefox webkit   # once; browsers for the E2E projects
npm run test:unit      # Jest, tests/unit/*.test.js (pure logic, no browser)
npm run test:e2e       # Playwright, localhost only (own http.server on port 8080)
```

- `npm run test:e2e` runs four projects: `chromium`, `firefox`, `webkit` and `iphone` (see Browser compatibility). At most three workers run at once over all projects (`workers: 3` in `playwright.config.js`; `webkit` 3, `iphone` 2), because WebKit workers need a lot of memory (five took about 2 GB and pushed the Air into full swap on 08.12.2026). The `iphone` project alone takes about 13 minutes with two workers on the Mini (December 2026); check memory before a full run on the Air.

- **How much to run (Marco, December 28, 2026):** per pull request only the unit tests, the specs it changes and the short core list (`npm run test:e2e:kern`); the full suite runs once at the end of a release. GitHub does the same: pull requests into a release branch and drafts run the small set in `chromium` and `iphone`, a pull request into `main` runs everything once it is no longer a draft. Keep the release pull request a draft until everything is in. `--only-changed` finds changed specs and specs that import a changed file, not specs that merely open a changed page: run the specs for the area you touched locally. Start a full run by hand with "Run workflow" when `playwright.config.js` or `package-lock.json` changes.
- Jest ignores `tests/e2e/` and `.worktrees/` via the `jest` block in `package.json`.
- The default E2E run reaches only localhost: `playwright.config.js` sends every other host to a closed proxy port, and `tests/e2e/netz-sperre.spec.js` checks that. `multiplayer.mocked.spec.js` uses `page.route` mocks.
- `tests/e2e/multiplayer.spec.js` writes to the real multiplayer backend and is skipped by default. Run it only on purpose and always with the file filter: `PW_PROD=1 npx playwright test multiplayer.spec` (without the filter the whole suite runs without the host lock).
- New features and bug fixes are developed test-first (red test, then the fix).
- E2E specs import `test` and `expect` from `./fixtures`, not from `@playwright/test`. The fixture makes the trainer's "Auto" background show the day theme in every run, because the kids mostly play by day and the nightly run on the Mini would otherwise test only the night theme. `PW_THEMA=nacht` or `PW_THEMA=dino` runs the suite in another theme; specs that test the real clock switch set `test.use({ autoThema: null })`.

## Browser compatibility

We test by engine, not by browser brand. Three engines cover practically all browsers the kids use:

| Engine | Browsers | Playwright project |
|---|---|---|
| Blink | Chrome, Edge, Opera, Brave, Samsung Internet | `chromium` |
| Gecko | Firefox on desktop and Android | `firefox` |
| WebKit | Safari and every browser on iPhone and iPad (Apple requires WebKit; as of 2026 no other engine has shipped, not even in the EU) | `webkit` |

The three engine projects use Playwright's desktop devices (1280×720, mouse, no touch), except where a spec sets its own device with `test.use`: `jumpnrun.spec.js` emulates an iPhone in landscape (844×390, `isMobile`, `hasTouch`) with a few laptop blocks, `knobel.spec.js` has iPhone 13 and iPad landscape blocks. Because the kids play almost only on iPhone and iPad, a fourth project `iphone` runs the suite again in WebKit with `devices['iPhone 15']` (visible Safari area 393×659, `isMobile`, `hasTouch`, `deviceScaleFactor` 3, iOS user agent, `pointer: coarse`). Run it alone with `--project=iphone`.

- `test.use` with `viewport` or a device in a spec overrides the iPhone device for that block (a `viewport` alone keeps `isMobile` and touch, only the size changes). Blocks that set their own device skip `iphone` ("Gerät im Spec festgelegt, Doppelung zu webkit"); tests that check sizes take the real iPhone 15 areas in `iphone`: 393×659 upright, 734×343 landscape (`devices['iPhone 15 landscape']`).
- Mobile WebKit has no mouse wheel (`mouse.wheel` throws) and Playwright can only `tap` there, not swipe or hold. What `iphone` checks instead: `wischScrollen` in `modal-querformat.spec.js` checks that the touch point lands on the scroll container, the container has `overflow-y` auto/scroll and no element from the touched one up to the container forbids vertical panning (`touch-action`), then scrolls it with `scrollBy`; it does not perform a real swipe. Helpers get `isMobile` passed from the test. `iphone-touch.spec.js` taps with `tap()`/`touchscreen.tap()` and, for holding and dragging (Space Invader fire button and joystick), dispatches `TouchEvent`s built with `document.createTouch` on the element and checks the visible result; before the `touchstart` it checks with `elementFromPoint` that the touch point hits the element itself (or something inside it), so a control covered by another element fails.
- Skip a test in `iphone` only if it is purely about desktop input (keyboard, mouse hover) or its block sets its own device, and name the reason. A test that fails in `iphone` because the app is cut off or unreachable on the phone is an app bug: leave it red.
- Every E2E spec runs in all three engine projects and in `iphone` unless a `test.skip` names a tool limit. Skip a test in one engine only for a tool limit, never for an app bug, and name the reason in `test.skip`. Known limits: Firefox cannot emulate `isMobile`; Playwright-Firefox sometimes hangs for 30 s in `evaluate` or `click`, more often under load and while a service worker controls the page (the Firefox project retries twice, so such tests show up as flaky; service worker specs skip Firefox); Chromium and Firefox latch the mouse wheel to the previous target for a moment, so scroll tests use several small wheel steps; CDP (`newCDPSession`) exists only in Chromium; Safari reaches buttons with Option+Tab instead of Tab. Open: `offline.spec.js` runs only in Chromium until the WebKit stall during the first service worker install under Playwright is understood; the device check covers offline on the iPhone meanwhile.
- Use only web features that are Baseline "widely available" (supported in all three engines for a while). Anything newer needs feature detection and a fallback, like `100dvh` with `100vh`.
- A bug that shows up in one browser first gets a failing test in that engine, then the fix.
- Flaky tests are findings, not noise: list every flaky test of a run in the night report or the release notes for Marco, and look into any test that is flaky twice in a row.

### Device check before a release

Emulation does not cover browser toolbars, the home-screen app or real offline use. Before each release, serve the release candidate on the home-network test server and check on real devices: iPhone in Safari and in one other browser (Chrome or Firefox), the installed home-screen app including offline start, and desktop Firefox and Chrome. Add an Android device when one is available.

- Trainer, Knobelwerkstatt and Lumo open; a training round, a Blitz and one Lumo level can be played.
- Portrait and landscape: no cut-off dialogs, the start buttons are reachable.
- Home-screen app: starts offline (flight mode) and shows the update banner after a cache bump.
- Star time counts down and stops in pause; results come back to the trainer.

## Projects

| Directory | What it is |
|---|---|
| `1x1-trainer/` | Rechenheld (the folder keeps its old name): arithmetic trainer for multiplication, division, addition and subtraction, with content by school grade (PWA, installable on iOS). Hosts the games page with Space Invader, Lumo and Zahlenjagd, and opens Knobelwerkstatt. |
| `knobel/` | Knobelwerkstatt: addition pyramids (Plus-Pyramide), number walls, calculation cages and target numbers (Zielzahl), 5 difficulty levels each, own PWA and service worker. |
| `jumpnrun/` | Lumo: platformer with number crystals and calculating enemies (Rechenwichte), logic split into `jumpnrun/core/*.js`, own service worker. |
| `zahlenjagd/` | Zahlenjagd: catch the floating numbers that belong to a times table (grades 3 and 4 only), logic in `jagd-logic.js`, own service worker. |
| `ios-app/` | Rechenheld as an iOS app: Capacitor shell that bundles the trainer and its games offline. `kopiere-web.js` copies the web files into `www/` before each build; build steps are in `ios-app/README.md`. |
| `cloudflare/` | Multiplayer backend (Cloudflare Worker + D1 schema) for the trainer's challenge mode. |
| `prime-empire/` | Pac-man style top-down city game using **Phaser 3** (loaded from CDN). |
| `space-invader-revibed/` | Only a redirect to the trainer for old links. The game itself lives in `1x1-trainer/index.html` (section SPACE INVADER). |
| `vibe-coding-demo-4-timm/` | Space Explorer canvas game. |
| `scripts/` | Helper scripts and the sources of the app icons: `app-icon.svg` (trainer) and `knobel-icon.svg` (Knobelwerkstatt). The PNG sizes 180, 192 and 512 live in the app folders. |

## Architecture

- `prime-empire/` and `vibe-coding-demo-4-timm/` are single `index.html` files with all CSS and JS inlined. Keep them that way.
- `1x1-trainer/` keeps the UI in `index.html` and the testable logic in plain-script modules that Jest also requires:
  - `logic.js`: Leitner scheduling, XP, state migrations, streak protection, marathon save slots, multiplayer payloads.
  - `duell-logic.js` (`DuellLogic`): duels: the round's clock by real time, waiting and resending results, which server answers are final, texts and lists.
  - `profil-logic.js` (`ProfilLogic`): grade profile, school year (starts 1 August; a choice in July counts for the coming year), the question about changing grade, content per grade.
  - `plusminus-logic.js` (`PlusMinusLogic`): addition and subtraction task packs P1 to P10, distractors, weighting.
  - `antworten-logic.js` (`AntwortenLogic`): picks the three wrong answers so that comparing the four numbers gives nothing away (no simple trick above 35 %). Integer maths only and a fixed number of draws from the shared random sequence, so duels between app versions keep the same tasks.
  - `thema-logic.js`: background themes Auto, Tag, Nacht, Dino (Auto shows day from 7 to 19 o'clock).
  - `sicherung-logic.js` (`SicherungLogic`): save file for backup and restore: build, check, replace all storage keys or none. A new storage key that belongs to a child's progress must be added here and to `resetAll`; nothing from `state.mp` may enter the file.
  - `album-logic.js` (`AlbumLogic`): rules of the dino album: which egg belongs to which task pack or times table, points per day, cracks, hatching, converting existing progress. `dinos.js` (`DINOS`) holds the drawings and facts. A new task pack needs its own dino.
  - `fortschritt-logic.js` (`FortschrittLogic`): trophies, their grouping by grade, and the records shown on „Mein Fortschritt“ (opened by tapping the level card).
  - Pure functions go into these modules so Jest can cover them. A new module must also be listed in `ASSETS` of `1x1-trainer/sw.js`.
- The admin pages are separate from the app and live in `_verwaltung/` (the underscore keeps GitHub Pages from serving them, so never add `.nojekyll`). `node _verwaltung/baue.js` builds two folders from `_verwaltung/quellen/`, each deployed as its own Cloudflare project with real headers (`_headers`): the group page for caregivers and the operator's pages (overview plus a copy of the group page). The address of the operator's pages must never appear in this public repo, in commits or in PR texts, and the group page must not hint at them; `tests/unit/admin-seiten.test.js` checks both. `1x1-trainer/admin.html` is only a notice with a link to the group page and does not belong in `ASSETS` of `sw.js` or in the iOS app. `tests/e2e/verwaltung.spec.js` runs the built folders against the real `cloudflare/worker.js` with an in-memory database.
- `knobel/` follows the same split (`index.html` + `knobel-logic.js`).
- The trainer's areas with task packages share one framework: Plus and Minus live in `plusminus-logic.js`; Klasse 5 und 6 (Quadratzahlen, Dezimalzahlen, Brüche, Bruchrechnen, Dezimalbrüche) in `unterstufe-logic.js`. `PAKET_BEREICHE` in `index.html` maps each area to its logic module; `tests/unit/unterstufe-konsistenz.test.js` keeps the area lists in `logic.js`, `profil-logic.js`, `index.html`, `_verwaltung/quellen/kern.js` and the server's `BLITZ_BEREICHE` (`cloudflare/worker.js`) in step. A new area must reach the server before the app; an older server rejects its Blitz rounds with 400 and they are lost.
- `jumpnrun/` splits its logic into modules under `core/` (physics, collision, level generation, solver, rewards, tutorial, ...) that are loaded as plain scripts and also required by Jest.
- The trainer opens Knobelwerkstatt and Lumo in an iframe overlay and talks to them via `postMessage`. `knobel:init` passes the modes and levels allowed for the child's grade (`inhalte`); Knobelwerkstatt reports nothing back. Lumo's result messages are merged into the trainer's state and grant no XP.
- `zahlenjagd/` follows the split of `knobel/` (`index.html` + `jagd-logic.js`). The trainer sends `jagd:init` with the levels for the child's grade and the visible theme; the game reports nothing back, grants no XP and keeps its records under its own key `henry_zahlenjagd`.
- `1x1-trainer/`, `knobel/`, `jumpnrun/` and `zahlenjagd/` each have their own `sw.js`; `1x1-trainer/` and `knobel/` also ship a `manifest.json`.

## Releases and cache bumps

Each service worker precaches its files under a versioned cache name (`const CACHE = '...-vNN'` on line 1 of each `sw.js`). Installed PWAs only pick up changes after that name changes, so:

- Any change under `1x1-trainer/` → bump `1x1-trainer/sw.js` and keep `APP_VERSION` in `1x1-trainer/index.html` in step for user-facing releases.
- Any change under `knobel/` → bump `knobel/sw.js`. Any change under `jumpnrun/` → bump `jumpnrun/sw.js`. Any change under `zahlenjagd/` → bump `zahlenjagd/sw.js`.
- Changes to `jumpnrun/core/rewards.js` are also precached by the trainer, so bump `1x1-trainer/sw.js` as well.
- Bump each cache once per release, not once per commit.
- Release notes live in the trainer's changelog modal; keep them child-friendly and short.

## 1x1-trainer internals

- **Name**: the app is called Rechenheld since 2.15 (title, home-screen name, manifest; `tests/unit/app-name.test.js` checks it). Folder, storage key and cache name keep the old `1x1`/`einmaleins` names on purpose, so existing saves and installed PWAs keep working.
- **State** is persisted to `localStorage` under the key `henry_einmaleins`. `STATE_VERSION` and `STATE_MIGRATIONS` in `logic.js` upgrade older saves at startup. Since v16 the state holds the grade profile (`profil`) and the addition and subtraction progress (`pm.plus`, `pm.minus`). Since v21 every area in `pm` keeps `blitzListe` and `marathonListe` with its best 5 rounds; `ordneRekorde` tidies them on every load.
- **Grades and areas**: on first start the app asks for the child's grade (1 to 4, 5 means "5 and older"); the grade decides which areas, task packs and Knobel modes appear. The start page is an overview of the areas Einmaleins, Plus and Minus; each area offers training, Blitz and Marathon with its own records and its own marathon save slot. Games have their own page.
- **Leitner system** drives question scheduling: questions move between boxes based on correct/wrong answers.
- **Audio** uses the Web Audio API (`AudioContext`) synthesized entirely in JS. There are no audio files.
- **Background** themes Auto, Tag, Nacht and Dino (setting `hintergrund`); the night theme draws twinkling stars on a `<canvas>`, separate from the UI layer.
- **Games page**: Space Invader and Lumo cost star time earned by training; Knobelwerkstatt (all grades) and Zahlenjagd (grades 3 and 4 only) are always free and grant no XP.

## prime-empire internals

- Uses **Phaser 3** (`phaser@3.90.0` from CDN), the only browser project with an external runtime dependency.
- Map is a `ROWS × COLS` tile grid generated by `generateMap()`. `T_WALL=0`, `T_ROAD=1`, `T_GOAL=2`.
- AI companions and enemies move on the tile grid; `ROADBLOCKS` (module-level `Set`) tracks temporary blockages.
- Game concept: Ninjago "Prime Empire" audiobook. The player navigates a city street network with cooperative AI teammates.

## Mobile / iOS considerations

All games are designed for both desktop and iOS:
- Use `env(safe-area-inset-*)` for padding on notched devices (`knobel/` and `jumpnrun/` set `viewport-fit=cover`).
- Use `touch-action: none` plus custom touch handlers on game surfaces; scrollable sheets need `touch-action: pan-y`.
- Use `100dvh` (dynamic viewport height) alongside a `100vh` fallback.
- Keep the existing viewport meta tags (`user-scalable=no` is already set correctly).
- Every new game or mode needs a skippable hands-on tutorial and a "?" button with the rules, understandable by a child without an adult.

## Working rules for agents

- Never commit credentials, PINs or tokens. The repository is public.
- Never push to `main` without Marco's approval. Feature and work branches may go to `origin` after a scan for secrets, private paths, hostnames and IPs. Merge only after Marco has validated and given the signal.
- Develop on feature branches in worktrees under `.worktrees/` (ignored by Jest).
- A branch is reviewed by a second agent before Marco merges it; the review result goes into the night report.
