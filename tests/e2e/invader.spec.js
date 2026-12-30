// Space Invader im Trainer: Rundenende mit dem Namen aus den Einstellungen und die Spielregeln.
// Die Regel-Tests halten die Bildschleife an und rechnen einzelne Schritte selbst (invUpdate), damit
// kein Bild dazwischenkommt.
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { profilFuer, aktuellesSchuljahr, heuteDerSeite, zuSpiel } = require('./helfer/start');

async function starte(page, { stand = {}, listen = {}, einstellungen } = {}) {
  await page.goto('/1x1-trainer/');
  const heute = await heuteDerSeite(page);
  const seeded = Object.assign({}, migrateState(defaultState()), {
    name: 'Mia', profil: profilFuer(5, aktuellesSchuljahr(heute)), streak: 5, stars: 0, gameSecondsLeft: 600,
    lastRoundDate: heute.toDateString(), changelogSeenVersion: '9.9',
  }, stand);
  await page.evaluate(({ s, listen, einstellungen }) => {
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
    for (const [d, l] of Object.entries(listen)) localStorage.setItem('hiscores_' + d, JSON.stringify(l));
    if (einstellungen) localStorage.setItem('sb_settings', JSON.stringify(einstellungen));
  }, { s: seeded, listen, einstellungen });
  await page.reload();
  await zuSpiel(page, 'invader');
  await expect(page.locator('#space-invader')).toHaveClass(/active/);
}

// Hält die Bildschleife an; ab hier rechnet nur noch der Test. Alle Gegner stehen in der Formation.
const einzelschritte = (page) => page.evaluate(() => {
  const echt = invUpdate;
  window.schritt = echt;
  invUpdate = () => {};
  enemies.forEach((e) => { e.entering = false; e.x = e.hx; e.y = e.hy; });
  diveCD = fireCD = 1e9;
});
const liste = (page, d) => page.evaluate((d) => JSON.parse(localStorage.getItem('hiscores_' + d) || '[]'), d);
// Die Einblendung „GAME OVER“ dauert 2 s Spielzeit und je Bild höchstens 50 ms. WebKit auf GitHub zeichnet so
// langsam, dass daraus über 5 s werden, darum kürzt der Test sie ab. Ihre volle Länge läuft in spiele-integration.
const stirb = (page, punkte) => page.evaluate((p) => { score = p; lives = 1; player.inv = 0; puShield = 0; onHit(); goDelay = 0; }, punkte);

test.describe('Rundenende', () => {
  test('Nach dem letzten Leben kommt gleich die Bestenliste, mit dem Namen aus den Einstellungen', async ({ page }) => {
    await starte(page, { listen: { 1: [{ name: 'BEN', score: 900 }, { name: 'MIA', score: 200 }] } });
    await stirb(page, 500);
    await expect(page.locator('#hsOv')).toBeVisible();
    await expect(page.locator('#space-invader input')).toHaveCount(0);
    await expect(page.locator('#hsScore')).toHaveText('SCORE: 500');
    await expect(page.locator('#hsTbody .hs-name')).toHaveText(['BEN', 'MIA', 'MIA']);
    await expect(page.locator('#hsTbody tr.new')).toHaveText(/MIA\s*500/);
    await expect(page.locator('#hsRecord')).toBeHidden();
    expect(await liste(page, 1)).toEqual([{ name: 'BEN', score: 900 }, { name: 'MIA', score: 500 }, { name: 'MIA', score: 200 }]);
  });

  test('Bei gleichem Namen und gleichen Punkten leuchtet nur der neue Eintrag, ein Gleichstand ist kein Rekord', async ({ page }) => {
    await starte(page, { listen: { 1: [{ name: 'MIA', score: 500 }] } });
    await stirb(page, 500);
    await expect(page.locator('#hsOv')).toBeVisible();
    await expect(page.locator('#hsTbody tr')).toHaveCount(2);
    await expect(page.locator('#hsTbody tr.new')).toHaveCount(1);
    await expect(page.locator('#hsRecord')).toBeHidden();
  });

  test('Ein neuer Rekord wird gemeldet, eine Runde ohne Punkte kommt nicht in die Liste', async ({ page }) => {
    await starte(page);
    await stirb(page, 0);
    await expect(page.locator('#hsOv')).toBeVisible();
    expect(await liste(page, 1)).toEqual([]);
    await expect(page.locator('#hsRecord')).toBeHidden();
    await page.locator('#playAgain').click();
    await stirb(page, 700);
    await expect(page.locator('#hsRecord')).toBeVisible();
  });

  test('Wer die Runde abbricht, behält seine Punkte, und zwar nur einmal', async ({ page }) => {
    await starte(page);
    await page.evaluate(() => { score = 300; });
    await page.locator('#bPause').click();
    await page.locator('#pauseRestart').click(); // „Zum Menü“
    expect(await liste(page, 1)).toEqual([{ name: 'MIA', score: 300 }]);
    await page.locator('#invader-exit-btn').click();
    expect(await liste(page, 1)).toEqual([{ name: 'MIA', score: 300 }]);
  });

  test('Wird die Schwierigkeit in der Pause geändert, zählt die leichteste Stufe der Runde', async ({ page }) => {
    await starte(page, { einstellungen: { puChance: 0.05, diff: 0 } });
    await page.locator('#bPause').click();
    await page.locator('#pauseSettings').click();
    await page.locator('#diffRow button', { hasText: 'Brutal' }).click();
    await page.locator('#settBack').click();
    await page.locator('#pauseResume').click();
    expect(await page.evaluate(() => gameDiff)).toBe(4); // wirkt weiter sofort
    await stirb(page, 400);
    await expect(page.locator('#hsOv')).toBeVisible();
    await expect(page.locator('#hsDiffLabel')).toHaveText('Schwierigkeit: Sehr leicht');
    expect(await liste(page, 0)).toEqual([{ name: 'MIA', score: 400 }]);
    expect(await liste(page, 4)).toEqual([]);
  });

  test('Nur antippen zählt nicht: Wer mit der alten Schwierigkeit weiterspielt, wird mit ihr gewertet', async ({ page }) => {
    await starte(page, { einstellungen: { puChance: 0.05, diff: 4 } });
    await page.locator('#bPause').click();
    await page.locator('#pauseSettings').click();
    await page.locator('#diffRow button', { hasText: 'Sehr leicht' }).click();
    await page.locator('#diffRow button', { hasText: 'Brutal' }).click();
    await page.locator('#settBack').click();
    await page.locator('#pauseResume').click();
    await stirb(page, 400);
    expect(await liste(page, 4)).toEqual([{ name: 'MIA', score: 400 }]);
    expect(await liste(page, 0)).toEqual([]);
  });

  test('Punkte und Rekord stehen nur bei der Liste, zu der die Runde gehört', async ({ page }) => {
    await starte(page);
    await stirb(page, 500);
    await expect(page.locator('#hsRecord')).toBeVisible();
    const stufe = async (name) => {
      await page.locator('#hsSettings').click();
      await page.locator('#diffRow button', { hasText: name }).click();
      await page.locator('#settBack').click();
      await expect(page.locator('#hsOv')).toBeVisible();
    };
    await stufe('Brutal');
    await expect(page.locator('#hsRecord')).toBeHidden();
    await expect(page.locator('#hsScore')).toBeHidden();
    await stufe(/^Leicht$/);
    await expect(page.locator('#hsRecord')).toBeVisible();
    await expect(page.locator('#hsTbody tr.new')).toHaveCount(1);
  });

  test('Ein voller Speicher hält das Spiel nicht an', async ({ page }) => {
    await starte(page);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('voll', 'QuotaExceededError'); }; });
    await page.evaluate(() => { score = 100; lives = 1; player.inv = 0; player.x = 180; eBullets.push({ x: 180, y: player.y }); });
    await expect.poll(() => page.evaluate(() => invState)).not.toBe('playing');
    await page.evaluate(() => { goDelay = 0; });
    await expect(page.locator('#hsOv')).toBeVisible();
  });

  test('Unlesbare Bestenliste und Einstellungen werden ersetzt', async ({ page }) => {
    await starte(page, { listen: { 1: [null, { name: 'BEN' }] }, einstellungen: { puChance: 'x', diff: 9 } });
    expect(await page.evaluate(() => [SETTINGS.diff, SETTINGS.puChance])).toEqual([1, 0.05]);
    await stirb(page, 100);
    await expect(page.locator('#hsTbody .hs-name')).toHaveText(['MIA']);
  });

  test('Auf dem kleinsten Bildschirm berührt die Überschrift der vollen Bestenliste die Uhr nicht', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await starte(page, { listen: { 1: Array.from({ length: 10 }, (_, i) => ({ name: 'BEN', score: 900 - i })) } });
    await stirb(page, 5000);
    await expect(page.locator('#hsOv')).toBeVisible();
    const [titel, uhr] = await page.evaluate(() => {
      const text = document.createRange();
      text.selectNodeContents(document.querySelector('#hsOv .ov-title'));
      return [text, document.getElementById('invader-timer')].map((x) => { const r = x.getBoundingClientRect(); return { oben: r.top, unten: r.bottom, links: r.left, rechts: r.right }; });
    });
    expect(titel.oben >= uhr.unten || titel.rechts <= uhr.links, JSON.stringify({ titel, uhr })).toBe(true);
  });

  test('Im Querformat ist die volle Bestenliste von oben bis unten erreichbar', async ({ page }) => {
    await page.setViewportSize({ width: 734, height: 343 });
    await starte(page, { listen: { 1: Array.from({ length: 10 }, (_, i) => ({ name: 'BEN', score: 900 - i })) } });
    await stirb(page, 5000);
    await expect(page.locator('#hsOv')).toBeVisible();
    const oben = await page.evaluate(() => {
      const ov = document.getElementById('hsOv'); ov.scrollTop = 0;
      return ov.querySelector('.ov-title').getBoundingClientRect().top;
    });
    expect(oben).toBeGreaterThanOrEqual(0);
    await page.locator('#hsSettings').scrollIntoViewIfNeeded();
    await expect(page.locator('#hsSettings')).toBeInViewport({ ratio: 1 });
  });
});

test.describe('Ablauf und Eingabe', () => {
  test('Ist die Zeit ohne Stern um und das Kind schon weg, holt nichts es zurück', async ({ page }) => {
    await page.clock.install();
    await starte(page);
    await page.evaluate(() => { state.gameSecondsLeft = 1; starTimerSammelMs = 990; });
    // Im selben Zug verlassen: Auf einem langsamen Rechner wären die 1,5 s bis zum Klick sonst schon um
    await page.waitForFunction(() => {
      if (state.gameSecondsLeft > 0 || starTimerInterval) return false;
      exitInvaderScreen(); showScreen('home'); return true;
    });
    await page.clock.runFor(2000);
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
  });

  // iOS gibt Ton nur frei, wenn die App ihn während einer Berührung anfordert. Geprüft wird das Anfordern im
  // Klick, nicht der Zustand 'running': Firefox auf GitHub bleibt bei 'suspended'.
  test('Der Ton wird schon beim Antippen der Spielkarte angefordert', async ({ page }) => {
    await page.addInitScript(() => {
      window.__tonBei = [];
      const Echt = window.AudioContext;
      window.AudioContext = class extends Echt {
        constructor(...a) { super(...a); window.__tonBei.push(window.event && window.event.type); }
      };
    });
    await starte(page);
    expect(await page.evaluate(() => window.__tonBei)).toEqual(['click']);
  });

  test('In der Pause schweigt die Musik', async ({ page }) => {
    await starte(page);
    await einzelschritte(page);
    const toene = (s) => page.evaluate((s) => { invState = s; musTick = 0; const v = musStep; tickMusic(0.01); return musStep - v; }, s);
    expect(await toene('playing')).toBe(1);
    expect(await toene('paused')).toBe(0);
  });

  test('Feuerknopf mit der Maus: Loslassen neben dem Knopf beendet das Feuer', async ({ page, isMobile }) => {
    test.skip(isMobile, 'reine Mausbedienung');
    await starte(page);
    await page.locator('#bFire').hover();
    await page.mouse.down();
    expect(await page.evaluate(() => isFire())).toBe(true);
    await page.mouse.move(150, 200);
    await page.mouse.up();
    expect(await page.evaluate(() => isFire())).toBe(false);
  });

  test('Enter auf „Zum Menü“ führt ins Menü und startet keine neue Runde', async ({ page, isMobile }) => {
    test.skip(isMobile, 'reine Tastaturbedienung');
    await starte(page);
    await page.locator('#bPause').click();
    await page.locator('#pauseRestart').focus();
    await page.keyboard.down('Enter');
    await expect(page.locator('#menuBtns')).toBeVisible();
    await page.waitForTimeout(200); // einige Bilder mit gehaltener Taste
    expect(await page.evaluate(() => invState)).toBe('menu');
    await page.keyboard.up('Enter');
  });

  test('Verliert das Fenster den Fokus, bleibt keine Taste hängen', async ({ page }) => {
    await starte(page);
    await page.keyboard.down('ArrowRight');
    expect(await page.evaluate(() => !!isRight())).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    expect(await page.evaluate(() => !!isRight())).toBe(false);
  });

  test('Geht die App in den Hintergrund, wartet das Spiel in der Pause', async ({ page }) => {
    await starte(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.locator('#pauseOv')).toBeVisible();
    expect(await page.evaluate(() => invState)).toBe('paused');
  });
});

test.describe('Spielregeln', () => {
  test.beforeEach(async ({ page }) => { await starte(page); await einzelschritte(page); });

  test('Schuss und Landung im selben Bild kosten nur ein Leben', async ({ page }) => {
    expect(await page.evaluate(() => {
      fDrop = 390;
      eBullets.push({ x: player.x, y: player.y });
      schritt(0.001);
      return lives;
    })).toBe(2);
  });

  test('Die Formation landet erst auf Höhe des Schiffs, ein Sturzflug zählt nicht als Landung', async ({ page }) => {
    const nach = (drop) => page.evaluate((drop) => {
      lives = 3; player.inv = 0; fDrop = drop; player.x = 20;
      const unten = Math.max(...enemies.map((e) => e.hy));
      enemies.forEach((e) => { e.hx = 180; });
      schritt(0.001);
      return { lives, y: unten + drop - player.y };
    }, drop);
    expect(await nach(220)).toMatchObject({ lives: 3 }); // rund 170 Punkte über dem Schiff
    expect(await nach(390)).toMatchObject({ lives: 2 }); // auf Höhe des Schiffs
    expect(await page.evaluate(() => {
      lives = 3; player.inv = 0; fDrop = 100; player.x = 20;
      const e = enemies[0]; e.diving = true; diver = e; e.dp = Math.PI; e.hx = 340;
      player.x = 340; schritt(0.001); player.x = 20;
      return lives;
    })).toBe(3);
  });

  test('Ein Sturzflug beginnt dort, wo der Gegner gerade steht', async ({ page }) => {
    const sprung = await page.evaluate(() => {
      fX = 20; schritt(0.001);
      const e = enemies[0], vorher = e.x;
      e.diving = true; diver = e; e.dp = 0; schritt(0.001);
      return Math.abs(e.x - vorher);
    });
    expect(sprung).toBeLessThan(2);
  });

  test('Der letzte Gegner bleibt auch im Sturzflug auf dem Bildschirm', async ({ page }) => {
    const [links, rechts] = await page.evaluate(() => {
      gameDiff = 4; level = 6; spawnWave(); lives = 99; puShield = 1e9;
      enemies.splice(1); Object.assign(enemies[0], { entering: false, hp: 1e9 });
      let min = W, max = 0;
      for (let i = 0; i < 1800; i++) { schritt(1 / 60); min = Math.min(min, enemies[0].x); max = Math.max(max, enemies[0].x); if (fDrop > 200) fDrop = 0; }
      return [min, max];
    });
    expect(links).toBeGreaterThan(0);
    expect(rechts).toBeLessThan(360);
  });

  test('Zwischen zwei Wellen läuft die Zeit der Power-ups nicht ab', async ({ page }) => {
    expect(await page.evaluate(() => {
      puShield = 5; enemies.length = 0; schritt(0.01);
      const vorher = puShield; for (let i = 0; i < 20; i++) schritt(0.05);
      return [clearTimer > 0, vorher - puShield];
    })).toEqual([true, 0]);
  });

  test('Am Rand rückt die Formation genau einmal vor, auch wenn das nächste Bild kürzer ist', async ({ page }) => {
    expect(await page.evaluate(() => {
      fDir = 1; fDrop = 0; fX = 338 - Math.max(...enemies.map((e) => e.hx)) - 0.1;
      schritt(0.05); schritt(0.005); schritt(0.005);
      return fDrop;
    })).toBe(13);
  });

  test('In der Pause zwischen zwei Wellen fährt das Schiff, und ein fallendes Power-up lässt sich fangen', async ({ page }) => {
    const r = await page.evaluate(() => {
      enemies.length = 0; schritt(0.01);
      eBullets.push({ x: player.x, y: player.y });
      const x0 = player.x;
      T.right = true; for (let i = 0; i < 5; i++) schritt(0.02); T.right = false;
      const gefahren = player.x > x0;
      powerups.push({ x: player.x, y: player.y - 60, type: 'shield', vy: 80 });
      for (let i = 0; i < 50; i++) schritt(0.02);
      const schild = puShield > 0;
      powerups.push({ x: 20, y: 0, type: 'rapid', vy: 80 });
      for (let i = 0; i < 100 && level === 1; i++) schritt(0.02);
      return { gefahren, schild, level, lives, unterwegs: powerups.length };
    });
    expect(r).toEqual({ gefahren: true, schild: true, level: 2, lives: 3, unterwegs: 1 });
  });

  test('Der Boss fliegt nach dem Sturzflug zurück und springt nicht', async ({ page }) => {
    const r = await page.evaluate(() => {
      level = 5; spawnWave(); lives = 99; puShield = 1e9;
      for (let i = 0; i < 200 && boss.entering; i++) schritt(0.02);
      boss.diveCD = 0;
      let groessterSprung = 0, tiefste = 0;
      for (let i = 0; i < 300; i++) {
        const y = boss.y; schritt(0.02);
        groessterSprung = Math.max(groessterSprung, Math.abs(boss.y - y)); tiefste = Math.max(tiefste, boss.y);
      }
      return { groessterSprung, tiefste };
    });
    expect(r.tiefste).toBeGreaterThan(350);
    expect(r.groessterSprung).toBeLessThan(15);
  });

  test('Leben, Power-up-Anzeige, Gegner und Boss verdecken sich nicht und liegen unter der Uhr', async ({ page }) => {
    const r = await page.evaluate(() => {
      const hoehen = {}, echt = ctx.fillText;
      ctx.fillText = (txt, x, y) => { hoehen[txt] = y; };
      puShield = 5; drawPuHUD(); drawHUD(); ctx.fillText = echt;
      const reihe = Math.min(...enemies.map((e) => e.hy));
      level = 5; spawnWave();
      const uhr = document.getElementById('invader-timer').getBoundingClientRect(), c = C.getBoundingClientRect();
      return { schild: hoehen[PU_ICON.shield], uhrUnten: (uhr.bottom - c.top) * H / c.height, reihe, boss: boss.targetY };
    });
    expect(r.schild - 7).toBeGreaterThan(r.uhrUnten);
    expect(r.reihe - 22).toBeGreaterThan(92 - 3); // Lebenspunkte des Gegners unter den kleinen Schiffen (Mitte 82, Größe 10)
    expect(r.boss - 36).toBeGreaterThan(92);
  });

  test('Funken verglühen bei 120 Bildern je Sekunde so schnell wie bei 60', async ({ page }) => {
    const rest = (n, dt) => page.evaluate(([n, dt]) => {
      parts.length = 0; parts.push({ x: 0, y: 0, vx: 100, vy: 0, life: 1, decay: 0.02, size: 2, color: '#fff' });
      for (let i = 0; i < n; i++) tickParts(dt);
      return [parts[0].life, parts[0].vx];
    }, [n, dt]);
    const a = await rest(20, 1 / 60), b = await rest(40, 1 / 120);
    expect(b[0]).toBeCloseTo(a[0], 5);
    expect(b[1]).toBeCloseTo(a[1], 5);
  });
});

// Das Startbild ist gemalt, darum schreibt der Test mit, welche Texte auf die Leinwand kommen.
test.describe('Startbild', () => {
  const zurueck = (page) => page.locator('#invader-exit-btn').click();
  const wege = {
    '„← Zurück“ in der Pause': async (page) => { await zurueck(page); await expect(page.locator('#pauseOv')).toBeVisible(); await zurueck(page); },
    '„Zum Menü“ in der Pause': async (page) => { await zurueck(page); await page.locator('#pauseRestart').click(); },
    '„← Zurück“ in der Bestenliste': async (page) => { await stirb(page, 500); await expect(page.locator('#hsOv')).toBeVisible(); await zurueck(page); },
  };
  for (const [weg, gehe] of Object.entries(wege)) test(`Über ${weg} heißt das Spiel Space Invader und nennt kein Kind`, async ({ page }) => {
    await starte(page);
    await gehe(page);
    await expect(page.locator('#menuBtns')).toBeVisible();
    const texte = await page.evaluate(() => {
      const echt = ctx.fillText, texte = [];
      ctx.fillText = (t) => { texte.push(t); };
      try { drawMenu(); } finally { ctx.fillText = echt; }
      return texte;
    });
    expect(texte).toEqual(['SPACE', 'INVADER', 'HI-SCORE: ' + (weg.includes('Bestenliste') ? 500 : 0), 'Schwierigkeit: Leicht']);
  });
});

test('Der alte Ordner des Spiels leitet auf den Trainer um', async ({ page }) => {
  await page.goto('/space-invader-revibed/');
  await expect(page).toHaveURL(/\/1x1-trainer\/$/);
});
