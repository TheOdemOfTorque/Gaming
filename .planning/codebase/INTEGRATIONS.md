# External Integrations

**Analysis Date:** 2026-05-10

## APIs & External Services

**Game Engine CDN:**
- Phaser 3 — JavaScript game framework for `prime-empire/`
  - SDK/Client: `<script src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js">` in `prime-empire/index.html` line 16
  - Auth: None
  - Note: Runtime dependency loaded from jsDelivr CDN; game requires network connectivity to load

**Google Fonts CDN:**
- Google Fonts — Web font loading for `vibe-coding-demo-4-timm/`
  - Import: `@import url('https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@700&display=swap')` in `vibe-coding-demo-4-timm/index.html` line 8
  - Fonts used: `Fredoka One`, `Nunito` (weight 700)
  - Note: Fallback to system fonts if offline; all other games use system font stack only

## Data Storage

**Databases:**
- None — no backend database

**Browser Storage (localStorage):**
- `1x1-trainer/`: key `henry_einmaleins` — stores all game state (name, XP, achievements, Leitner boxes, highscores, stats); `STATE_VERSION = 4` with migration chain for schema updates
- `1x1-trainer/`: key `sb_settings` — stores Space Blaster settings (a sub-game embedded in `1x1-trainer/index.html`)
- `space-invader-revibed/`: key `sb_settings` — stores settings (same pattern as above)
- High score lists stored per-difficulty via `localStorage.setItem(hsKey(d), ...)` in both `1x1-trainer/index.html` and `space-invader-revibed/index.html`

**File Storage:**
- Local filesystem only (`1x1-trainer/icon-192.png`, `1x1-trainer/icon-512.png` exported from `scripts/app-icon.svg`)

**Caching:**
- Service Worker Cache API (`1x1-trainer/sw.js`) — cache name `1x1-trainer-v18`; caches all PWA assets for offline play
- No other caching layer

## Authentication & Identity

**Auth Provider:**
- None — no authentication exists in any game

**Identity:**
- Player name entered in `1x1-trainer/` at first launch; stored in `localStorage` under `henry_einmaleins`
- No accounts, no login, no server-side user management

## Browser APIs Used

**Web Audio API:**
- `1x1-trainer/index.html` lines 1072+ — `AudioContext`/`webkitAudioContext`; synthesizes all sounds (correct answers, combos) using oscillators and gain nodes; no audio files
- `space-invader-revibed/index.html` lines 270, 276, 313 — same pattern: `AudioContext`/`webkitAudioContext`, `createOscillator()`, `createGain()`; synthesized sound effects only

**Canvas 2D API:**
- `1x1-trainer/index.html` — `#bg-canvas` for twinkling star background animation (line 1093), `#c` canvas for embedded Space Invader sub-game
- `space-invader-revibed/index.html` — `<canvas id="c">` for full game rendering
- `vibe-coding-demo-4-timm/index.html` — `<canvas id="game">` for full game rendering
- `prime-empire/index.html` — Phaser 3 manages canvas internally via `<div id="game">`

**Service Worker API:**
- `1x1-trainer/` only — `navigator.serviceWorker.register('./sw.js')` in `1x1-trainer/index.html` line 3303-3305; cache-first strategy for offline PWA support

**requestAnimationFrame:**
- `1x1-trainer/index.html` — star background loop (line 1112), Space Invader game loop (lines 3200-3202)
- `space-invader-revibed/index.html` — main game loop
- `vibe-coding-demo-4-timm/index.html` — main game loop
- `prime-empire/index.html` — managed by Phaser 3

## Monitoring & Observability

**Error Tracking:**
- None — no error tracking service integrated

**Logs:**
- `console.log` / `console.error` used informally; no structured logging

## CI/CD & Deployment

**Hosting:**
- Not detected — no deployment configuration files present in repo

**CI Pipeline:**
- GitHub repository exists (`https://github.com/TheOdemOfTorque/Gaming`) but no CI configuration files (`.github/workflows/`) detected

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- None

## Network Requests at Runtime

**Summary of all outbound requests when games load:**

| Game | URL | Purpose |
|------|-----|---------|
| `prime-empire/` | `https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js` | Phaser 3 game engine |
| `vibe-coding-demo-4-timm/` | `https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@700` | Google Fonts CSS |
| `vibe-coding-demo-4-timm/` | `https://fonts.gstatic.com/...` | Actual font files (loaded by Google Fonts CSS) |
| `1x1-trainer/`, `space-invader-revibed/` | None at runtime | Fully self-contained |

**Planned (not yet implemented):**
- Cloudflare Workers + D1 multiplayer backend (async Blitz comparison, group leaderboard, admin dashboard) — design approved 2026-04-19; no code present yet

---

*Integration audit: 2026-05-10*
