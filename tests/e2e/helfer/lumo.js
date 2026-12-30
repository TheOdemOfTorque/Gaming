// Gemeinsame Helfer für Lumo: Spiel allein öffnen, im iframe mit Mitschnitt, Zustand lesen, Tutorial durchspielen.
const SPIEL = '/jumpnrun/index.html?jnrDebug=1';
const ORDER = ['1-2', '1-3', '2-1'];
const medaillen = (...m) => ({ levels: Object.fromEntries(m.map((n, i) => [ORDER[i], { medals: n, bestTimeMs: 1, bestFunken: 1 }])) });

// Zustand des Spiels, allein oder im iframe #f des Harness
const lumo = page => page.evaluate(() => (window.__jnr || document.getElementById('f').contentWindow.__jnr).state());

async function allein(page, stand, url = SPIEL) {
  await page.goto('/jumpnrun/sw.js'); // gleiche Herkunft, ohne dass das Spiel schon läuft
  await page.evaluate(s => localStorage.setItem('henry_jnr', JSON.stringify(s)), { tutorialGesehen: true, ...stand });
  await page.goto(url);
}

// Lumo im iframe wie im Trainer, window.__got sammelt alle Meldungen
async function harness(page, zusatz = '') {
  await page.route('**/jumpnrun-harness.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!DOCTYPE html><html><head><style>html,body{margin:0;height:100%;overflow:hidden}</style></head><body>' +
      '<script>window.__got=[];addEventListener("message",e=>window.__got.push(e.data));</script>' +
      `<iframe id="f" style="border:0;width:100vw;height:100vh;display:block" src="${SPIEL}${zusatz}"></iframe></body></html>`
  }));
  await page.goto('/jumpnrun-harness.html');
  await page.waitForFunction(() => window.__got.some(m => m && m.type === 'jnr:aktiv'));
}
const senden = async (page, m) => {
  const anzahl = () => page.evaluate(() => window.__got.filter(x => x && x.type === 'jnr:aktiv').length);
  const vorher = await anzahl();
  await page.evaluate(msg => document.getElementById('f').contentWindow.postMessage(msg, location.origin), m);
  if (m.type === 'jnr:init') await page.waitForFunction(n => window.__got.filter(x => x && x.type === 'jnr:aktiv').length > n, vorher);
};

module.exports = { SPIEL, medaillen, lumo, allein, harness, senden };

// ---------- Tutorial durchspielen ----------
// Taste oder Finger (Pointer-Ereignisse in den Zonen), k: 'rechts' | 'sprung'
async function druecken(page, geraet, k, an) {
  if (geraet === 'tasten') return page.keyboard[an ? 'down' : 'up'](k === 'rechts' ? 'ArrowRight' : 'Space');
  await page.evaluate(([knopf, art, id, zone]) => {
    const r = document.getElementById(knopf).getBoundingClientRect();
    document.getElementById(zone).dispatchEvent(new PointerEvent(art, { pointerId: id, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, pointerType: 'touch' }));
  }, [k === 'rechts' ? 'btn-right' : 'btn-jump', an ? 'pointerdown' : 'pointerup', k === 'rechts' ? 21 : 22, k === 'rechts' ? 'zone-left' : 'zone-right']);
}
const bis = (page, fn, timeout = 15000) => page.waitForFunction(fn, undefined, { timeout, polling: 'raf' });
async function springe(page, geraet) {
  await druecken(page, geraet, 'sprung', true);
  await bis(page, () => { const s = window.__jnr.state(); return !s.onGround && s.vy >= 0; }, 2000).catch(() => {});
  await druecken(page, geraet, 'sprung', false);
}
const ABSPRUNG = {
  springen: () => { const s = window.__jnr.state(); return s.onGround && s.x >= 250 && s.x < 268; },
  zahlen: () => { const s = window.__jnr.state(); return s.onGround && s.x >= 422 && s.x < 440; },
  wicht: () => {
    const s = window.__jnr.state(), e = window.__jnr.enemies()[0];
    if (!e || e.state !== 'da' || !s.onGround) return false;
    const luft = e.x - (s.x + 10);
    return e.dir < 0 ? luft <= 52 && luft >= 40 : luft <= 28 && luft >= 8;
  }
};
// Spielt bis „Geschafft!“. Fehlversuche kosten beim Üben nichts, das Tutorial setzt Lumo selbst zurück.
async function spieleTutorial(page, { geraet = 'tasten', einfach = false } = {}) {
  if (!einfach) await druecken(page, geraet, 'rechts', true);
  for (const schritt of ['laufen', 'springen', 'zahlen', 'wicht', 'ziel']) {
    for (let i = 0; i < 12; i++) {
      const jetzt = await page.evaluate(() => (window.__jnr.state().tutorial || {}).schritt);
      if (jetzt !== schritt) break;
      if (ABSPRUNG[schritt]) { await bis(page, ABSPRUNG[schritt]); await springe(page, geraet); }
      await page.waitForFunction(s => { const t = window.__jnr.state().tutorial; return !t || t.fertig || t.schritt !== s; }, schritt,
        { timeout: ABSPRUNG[schritt] ? 2500 : 12000, polling: 'raf' }).catch(() => {});
    }
  }
  if (!einfach) await druecken(page, geraet, 'rechts', false);
}
const zumLeuchtturm = page => page.evaluate(() => {
  const j = window.__jnr || document.getElementById('f').contentWindow.__jnr, g = j.goal(); j.teleport(g.tx, g.ty - 1);
});
Object.assign(module.exports, { druecken, spieleTutorial, zumLeuchtturm });
