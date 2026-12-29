// Klare Duelle: Startseite, Seite „Gruppe“, Seiten vor und nach dem Duell (KG1 bis KG16).
// Spec: Vault dev/gaming/specs/Klare Duelle Design.md. Runde und Nachsenden: klare-duelle.spec.js.
const { test, expect } = require('./fixtures');
const { STAND, NICHT, TAG, gruppe, oeffne, neuLaden, zeige, standDa, einblendung, dialog, knopf, aktiv, laufe, laufeBis, halte, antwort,
  einladung, seiteDuell, zumSpielen, waehle, los, nimmAn, fordereHeraus, antworte, tippe, bisEnde, beenden, ruhig } = require('./helfer/duell');

test.use({ serviceWorkers: 'block' });
const RESPOND = '/respond';
const start = page => page.locator('#mp-home-desc');
const zahlStart = page => page.locator('#mp-home-zahl');
const ergebnisse = page => page.locator('#duell-ergebnisse .dl');
const ausgang = page => page.locator('#duell-ausgang');
const fertigDa = (page, text) => laufeBis(page, async () => (await ausgang(page).innerText()).includes(text));

// ── KG1: Startseite ──
const STARTSEITE = [
  ['nichts', async () => {}, 'Fordere jemanden heraus', ''],
  ['eine Einladung', w => w.fordere('Mia', 'Tom'), 'Mia fordert dich heraus!', '1'],
  ['zwei Einladungen', async w => { await w.fordere('Mia', 'Tom'); await w.fordere('Ben', 'Tom'); }, '2 Herausforderungen an dich', '2'],
  ['ein neues Ergebnis', w => w.ergebnis(), 'Dein Duell mit Mia ist fertig', '1'],
  ['zwei neue Ergebnisse', async w => { await w.ergebnis(); await w.ergebnis(); }, '2 neue Ergebnisse', '2'],
  ['Einladung und Ergebnis', async w => { await w.ergebnis(); await w.fordere('Ben', 'Tom'); }, 'Ben fordert dich heraus!', '2'],
  ['nur ein wartendes', w => w.fordere('Tom', 'Mia'), 'Fordere jemanden heraus', ''],
  ['nur ein gesehenes', async w => { const id = await w.ergebnis(); await w.ruf('Tom', 'POST', '/api/challenges/gesehen', { ids: [id] }); }, 'Fordere jemanden heraus', ''],
];
for (const [name, vorher, text, n] of STARTSEITE) {
  test(`KG1: Startseite: ${name}`, async ({ page }) => {
    const w = await gruppe();
    await vorher(w);
    await oeffne(page, w, 'Tom');
    await expect(start(page)).toHaveText(text);
    if (n) await expect(zahlStart(page)).toHaveText(n); else await expect(zahlStart(page)).toBeHidden();
  });
}

// ── KG2: Seite „Gruppe“ ──
test('KG2: alles leer', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-join');
  await expect(page.locator('#duell-einladungen')).toHaveText('Gerade keine. Fordere doch selbst jemanden heraus!');
  await expect(page.locator('#mp-gruppe-an h2:visible')).toHaveText(['Herausforderungen an dich', 'Eure Gruppe']);
  await expect(page.locator('#mp-herausfordern')).toHaveClass(/btn-primary/);
  await expect(page.locator('#mp-karte-gruppe')).toHaveText('TEST-0001');
  await expect(page.locator('#mp-karte-name')).toHaveText('Du heißt hier Tom');
  await expect(knopf(page.locator('.screen.active'), 'Gruppe verlassen')).toHaveCount(0);
  await page.locator('#mp-gruppe-karte').click();
  await expect(page.locator('#screen-mp-gruppe')).toBeVisible();
  await expect(knopf(page.locator('.screen.active'), 'Gruppe verlassen')).toBeVisible();
  await knopf(page.locator('.screen.active'), '← Zurück').click();
  await expect(page.locator('#screen-mp-join')).toBeVisible();
});
test('KG2: alles voll', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Mia', 'Tom'); await w.ergebnis(); await w.fordere('Tom', 'Ben', 7);
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-join');
  await expect(page.locator('#mp-gruppe-an h2:visible')).toHaveText(['Herausforderungen an dich', 'Ergebnisse', 'Wartet auf Antwort', 'Eure Gruppe']);
  await expect(page.locator('#mp-herausfordern')).toHaveClass(/btn-secondary/);
  await expect(page.locator('#duell-wartend .dl')).toHaveText(/Ben hat noch nicht gespielt\s*Du 7 richtig · gerade eben/);
});
test('KG2: Stand nicht erreichbar, ohne und mit früherem Stand', async ({ page }) => {
  const w = await gruppe();
  w.stoerung = p => (p === STAND ? antwort(500, { error: 'x' }) : undefined);
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-join');
  await expect(page.locator('#duell-einladungen')).toHaveText(NICHT);
  w.stoerung = null;
  await w.fordere('Mia', 'Tom');
  await zeige(page, 'home'); await zeige(page, 'mp-join');
  await expect(einladung(page, 'Mia')).toBeVisible();
  w.stoerung = () => 'netz';
  await zeige(page, 'home'); await zeige(page, 'mp-join');
  await ruhig(page);
  await expect(einladung(page, 'Mia')).toBeVisible();
});

// ── KG3: Mia erfährt Toms Zahlen nicht vor ihrer Runde ──
const UMFANG = [
  [{ alleReihen: true, rechenart: 'mult', grosses1x1: false }, 'Einmaleins, alle Reihen, kleines 1×1'],
  [{ alleReihen: false, reihen: [3, 7], rechenart: 'div', grosses1x1: false }, 'Geteilt, Reihen: 3, 7'],
  [{ alleReihen: true, reihen: [], rechenart: 'gemischt', grosses1x1: true, reiheMax: Array(20).fill(20) }, 'Mal und geteilt, alle Reihen, großes 1×1'],
];
for (const [cfg, text] of UMFANG) {
  test(`KG3: Toms Zahlen stehen nirgends: ${text}`, async ({ page }) => {
    const w = await gruppe();
    await w.ruf('Tom', 'POST', '/api/challenges', { challengedNickname: 'Mia', seed: 1, seedDate: '2026-12-27', score: 1234, correctCount: 37, reihenConfig: cfg });
    await oeffne(page, w, 'Mia');
    // Sichtbarer Text, Zugänglichkeitsbaum und Attribute (ohne Zeichnungen und Skripte, dort stehen eigene Zahlen)
    const sauber = async () => {
      const seite = page.locator('.screen.active');
      const gesehen = await seite.evaluate(el => el.innerText + ' ' + [...el.querySelectorAll('*')].filter(x => !x.closest('svg'))
        .flatMap(x => [...x.attributes].filter(a => a.name !== 'style').map(a => a.value)).join(' '));
      // Die zufällige Kennung des Duells (data-id) kann selbst eine 37 zwischen Buchstaben enthalten.
      const ohneKennung = gesehen.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '');
      for (const t of [ohneKennung, await seite.ariaSnapshot()]) expect(t).not.toMatch(/(^|\D)(37|1234)(\D|$)/);
    };
    await expect(start(page)).toHaveText('Tom fordert dich heraus!');
    await sauber();
    await zeige(page, 'mp-join');
    await expect(einladung(page, 'Tom').locator('small')).toHaveText(`${text} · gerade eben`);
    await sauber();
    await zumSpielen(page, 'Tom');
    await sauber();
    await los(page);
    expect(await page.locator('#screen-game').innerText()).not.toMatch(/1234/);
    await expect(page.locator('#spiel-kopf')).toHaveText('Duell gegen Tom');
  });
}

// ── KG4: Ergebnisse ──
test('KG4: höchstens drei, neue zuerst, das nächste rückt nach', async ({ page }) => {
  const w = await gruppe();
  const ids = [];
  for (let i = 1; i <= 4; i++) { const id = await w.ergebnis(i); w.vor(id, i * 3600); ids.push(id); }
  const absage = await w.fordere('Tom', 'Ben'); await w.lehneAb('Ben', absage); w.vor(absage, 60);
  await oeffne(page, w, 'Tom');
  await expect(start(page)).toHaveText('5 neue Ergebnisse');
  await zeige(page, 'mp-join');
  await standDa(page);
  await expect(ergebnisse(page)).toHaveCount(3);
  const ab = ergebnisse(page).filter({ hasText: 'Ben möchte gerade nicht spielen.' });
  await expect(ab.locator('.du-neu')).toHaveText('neu');
  await expect(ab).toHaveJSProperty('tagName', 'DIV'); // nicht antippbar
  for (let i = 1; i <= 4; i++) {
    await zeige(page, 'home'); await zeige(page, 'mp-join');
    const neu = page.locator('#duell-ergebnisse button.dl', { has: page.locator('.du-neu') });
    await expect(neu.first()).toContainText(`Mia ${i} richtig`);
    await neu.first().click();
    await expect(seiteDuell(page)).toBeVisible();
  }
  await zeige(page, 'home');
  await expect(start(page)).toHaveText('Fordere jemanden heraus');
  await ruhig(page);
  await neuLaden(page);
  await zeige(page, 'mp-join');
  await expect(ergebnisse(page)).toHaveCount(3);
  await expect(page.locator('.du-neu')).toHaveCount(0);
  await w.ergebnis(9);
  await zeige(page, 'home'); await zeige(page, 'mp-join');
  await expect(ergebnisse(page).first()).toContainText('Mia 9 richtig');
  await expect(ergebnisse(page).first().locator('.du-neu')).toBeVisible();
  // Die Absage steht nur bei Tom
  const { body } = await w.ruf('Ben', 'GET', STAND);
  expect(body.gespielt).toEqual([]);
});

// ── KG5: beide Sichten, mehrere Geräte ──
test('KG5: Ausgang aus eigener Sicht, „neu“ auf zwei Geräten', async ({ page, browser }) => {
  const w = await gruppe();
  await w.ergebnis(9, 130); // Tom 12, Mia 9
  const seiteFuer = async wer => { const p = await (await browser.newContext({ serviceWorkers: 'block' })).newPage(); await oeffne(p, w, wer); return p; };
  const [zweites, mia] = [await seiteFuer('Tom'), await seiteFuer('Mia')];
  await oeffne(page, w, 'Tom');
  await zeige(mia, 'mp-join');
  await expect(ergebnisse(mia)).toContainText('💪 Tom war diesmal besser.');
  await expect(ergebnisse(mia)).toContainText('Du 9 richtig · Tom 12 richtig');
  await expect(mia.locator('.du-neu')).toHaveCount(0);
  await zeige(page, 'mp-join');
  await expect(ergebnisse(page)).toContainText('🏆 Gewonnen gegen Mia!');
  await ergebnisse(page).click();
  await expect(ausgang(page)).toHaveText('🏆 Gewonnen gegen Mia!');
  await expect(page.locator('#duell-zahlen .du-z')).toHaveText(['12', '9']);
  await ruhig(page);
  await expect(zahlStart(zweites)).toHaveText('1');
  await neuLaden(zweites);
  await expect(zahlStart(zweites)).toBeHidden();
  await zweites.context().close(); await mia.context().close();
});

test('KG6: nach zehn Duellen zählt niemand Siege', async ({ page }) => {
  const w = await gruppe();
  for (let i = 0; i < 10; i++) await w.ergebnis(i % 2 ? 20 : 3);
  await oeffne(page, w, 'Tom');
  for (const s of ['home', 'mp-join', 'mp-challenge-send', 'mp-gruppe']) {
    await zeige(page, s);
    await ruhig(page);
    expect(await page.locator('.screen.active').innerText()).not.toMatch(/\d+\s*(x|mal|:)?\s*(gewonnen|verloren|Sieg|Niederlage)|\b\d+ : \d+\b/i);
  }
});

// ── KG7: vor dem Duell ──
for (const wer of ['Mia', 'Tom']) {
  test(`KG7: ${wer}: vor „Los!“ läuft nichts, ein Doppeltipp startet eine Runde`, async ({ page }) => {
    const w = await gruppe();
    if (wer === 'Mia') await w.fordere('Tom', 'Mia');
    await oeffne(page, w, wer);
    const hin = () => (wer === 'Mia' ? zumSpielen(page, 'Tom') : waehle(page, 'Mia'));
    await zeige(page, wer === 'Mia' ? 'mp-join' : 'mp-challenge-send');
    // jede Bildschirmseite, die zwischendurch zu sehen war
    await page.evaluate(() => {
      window.__seiten = [];
      const merke = () => { const a = document.querySelector('.screen.active'); if (a && window.__seiten.at(-1) !== a.id) window.__seiten.push(a.id); requestAnimationFrame(merke); };
      merke();
    });
    await hin();
    await standDa(page);
    await expect(page.locator('.du-regel li')).toHaveText(['60 Sekunden, du tippst die Antwort an', 'Ihr bekommt beide dieselben Aufgaben',
      'Mehr richtige gewinnt', 'Lieber überlegen als raten: Nach einem Fehler wartest du 3 Sekunden.']);
    await expect(page.locator('#duell-vor-satz')).toHaveText(wer === 'Mia' ? 'Tom hat schon gespielt. Du hast einen Versuch.' : 'Du fängst an. Danach ist Mia dran.');
    const vorher = w.anfragen.length;
    await laufe(page, 30000, 1000);
    expect(w.anfragen.length).toBe(vorher);
    expect(await page.evaluate(() => [!!game.active, localStorage.getItem('henry_einmaleins_duell')])).toEqual([false, null]);
    await knopf(page.locator('.screen.active'), '← Zurück').click();
    expect(await aktiv(page)).toBe(wer === 'Mia' ? 'screen-mp-join' : 'screen-mp-challenge-send');
    if (wer === 'Mia') await expect(einladung(page, 'Tom')).toBeVisible();
    await hin();
    await page.clock.runFor(600);
    const runden = await page.evaluate(() => { let n = 0; const alt = _doStartGame; _doStartGame = (...a) => { n++; return alt(...a); }; window.__runden = () => n; return n; });
    expect(runden).toBe(0);
    await page.locator('#duell-los').dblclick();
    expect(await page.evaluate(() => [__runden(), game.correct + game.wrong, game.answered])).toEqual([1, 0, false]);
    expect(await page.evaluate(() => __seiten)).not.toContain('screen-home');
  });
}

test('KG8: inzwischen auf einem anderen Gerät gespielt', async ({ page }) => {
  const w = await gruppe();
  const id = await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await zumSpielen(page, 'Tom');
  await w.spiele('Mia', id, 5, 60);
  await los(page);
  await antworte(page, 1);
  await bisEnde(page);
  await fertigDa(page, 'Dieses Duell ist schon beendet.');
  expect(w.db.prepare('SELECT challenged_correct AS c FROM direct_challenges WHERE id = ?').get(id).c).toBe(5);
});

// ── KG9: Grenze je Kind ──
test('KG9: drei offene sperren, das älteste mit 7 Tagen gibt frei', async ({ page }) => {
  const w = await gruppe();
  await w.ergebnis();
  const ids = []; for (let i = 0; i < 3; i++) ids.push(await w.fordere('Tom', 'Mia'));
  await oeffne(page, w, 'Tom');
  await zeige(page, 'mp-challenge-send');
  const mia = page.locator('#challenge-player-list button', { hasText: 'Mia' });
  await expect(mia).toBeDisabled();
  await expect(mia).toContainText('Warte, bis Mia gespielt hat');
  await zeige(page, 'mp-join');
  await ergebnisse(page).first().click();
  await expect(seiteDuell(page)).toBeVisible();
  await expect(page.locator('#duell-weiter')).toBeHidden();
  w.vor(ids[0], 7 * TAG, 'created_at');
  await zeige(page, 'mp-challenge-send');
  await expect(mia).toBeEnabled();
  await expect(mia).toContainText('hat noch nicht gespielt');
});
test('KG9: zwei offene und eine wartende sperren', async ({ page }) => {
  const w = await gruppe();
  await w.fordere('Tom', 'Mia'); await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Tom');
  w.stoerung = (p, m) => (p === '/api/challenges' && m === 'POST' ? 'netz' : undefined);
  await fordereHeraus(page, 'Mia');
  await antworte(page, 1);
  await bisEnde(page);
  await fertigDa(page, 'Gerade gibt es kein Internet.');
  await zeige(page, 'mp-challenge-send');
  await expect(page.locator('#challenge-player-list button', { hasText: 'Mia' })).toBeDisabled();
});

// ── KG10: nach der Runde ──
const ENDEN = {
  'Mia spielt durch': async (p) => { await nimmAn(p, 'Tom'); await antworte(p, 1); await bisEnde(p); },
  'Mia beendet': async (p) => { await nimmAn(p, 'Tom'); await antworte(p, 1); await beenden(p); },
  'Tom spielt durch': async (p) => { await fordereHeraus(p, 'Mia'); await antworte(p, 1); await bisEnde(p); },
  'Tom ohne richtige': async (p) => { await fordereHeraus(p, 'Mia'); await bisEnde(p); },
};
for (const [name, spiele] of Object.entries(ENDEN)) {
  test(`KG10: ${name}: Seite „Duell“ und sonst nichts`, async ({ page }) => {
    const w = await gruppe();
    const mia = name.startsWith('Mia');
    if (mia) await w.fordere('Tom', 'Mia');
    await oeffne(page, w, mia ? 'Mia' : 'Tom');
    await page.evaluate(() => {
      window.__seiten = [];
      new MutationObserver(() => { const a = document.querySelector('.screen.active'); if (a && __seiten.at(-1) !== a.id) __seiten.push(a.id); })
        .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    });
    await spiele(page);
    expect(await aktiv(page)).toBe('screen-mp-duell');
    await ruhig(page);
    await laufe(page, 10000, 500);
    expect(await aktiv(page)).toBe('screen-mp-duell');
    const seiten = await page.evaluate(() => __seiten);
    for (const s of ['screen-results', 'screen-mp-leaderboard', 'screen-home']) expect(seiten).not.toContain(s);
    expect(w.zahl('/api/leaderboard')).toBe(0);
    await expect(seiteDuell(page).getByRole('button', { name: /^(Nochmal|Fertig|Nochmal ⚡)$/ })).toHaveCount(0);
    if (name === 'Mia spielt durch') {
      await expect(page.locator('#duell-lohn')).toContainText('Neuer Rekord: 1 richtig im Blitz!');
      await expect(page.locator('#duell-lohn')).toContainText(/\+\d+ XP\s*für deine Runde/);
      await expect(page.locator('#duell-lohn')).toContainText('Neue Trophäe:');
    }
    await knopf(seiteDuell(page), '← Zurück').click();
    expect(await aktiv(page)).toBe('screen-mp-join');
  });
}

// ── KG11: die Antwort kommt nach 5 Sekunden ──
for (const weg of ['bleibt', 'geht zur Gruppe', 'startet eine neue Runde', 'öffnet ein anderes Duell']) {
  test(`KG11: Mia ${weg}`, async ({ page }) => {
    const w = await gruppe();
    const alt = await w.fordere('Ben', 'Mia', 30, 400); await w.spiele('Mia', alt, 20, 250);
    await w.fordere('Tom', 'Mia', 1, 10);
    await oeffne(page, w, 'Mia');
    await nimmAn(page, 'Tom');
    await antworte(page, 2);
    const frei = halte(w, p => p.endsWith(RESPOND));
    await bisEnde(page);
    await expect(ausgang(page)).toHaveText(/Geschafft!\s*Gleich siehst du, wie es ausging\./);
    await expect(page.locator('#duell-zahlen')).toContainText('kommt gleich');
    if (weg === 'geht zur Gruppe') await zeige(page, 'mp-join');
    if (weg === 'startet eine neue Runde') await page.evaluate(() => { showScreen('einmaleins'); startBlitz(); });
    if (weg === 'öffnet ein anderes Duell') { await zeige(page, 'mp-join'); await ergebnisse(page).filter({ hasText: 'Ben' }).click(); }
    const seite = await aktiv(page);
    await laufe(page, 5000);
    frei();
    await ruhig(page);
    await laufe(page, 2000);
    expect(await aktiv(page)).toBe(seite);
    if (weg === 'bleibt') {
      await expect(ausgang(page)).toHaveText('🏆 Gewonnen gegen Tom!');
      await expect(page.locator('#duell-zahlen .du-z')).toHaveText(['2', '1']);
      await expect(ausgang(page)).toHaveAttribute('aria-live', 'polite');
    }
    if (weg === 'öffnet ein anderes Duell') await expect(page.locator('#duell-zahlen .du-z')).toHaveText(['20', '30']);
    await expect.poll(() => page.evaluate(() => neueErgebnisse().map(e => e.name))).toEqual(weg === 'bleibt' ? [] : ['Tom']);
  });
}

// ── KG12: Ausgänge aus beiden Sichten ──
// [Tom richtig, Punkte, Mia richtig, Punkte, Tom liest, Mia liest]
const AUSGAENGE = [
  [12, 180, 9, 130, '🏆 Gewonnen gegen Mia!', '💪 Tom war diesmal besser.'],
  [12, 180, 12, 180, '🤝 Unentschieden mit Mia!Gleich viele richtig, gleich viele Punkte.', '🤝 Unentschieden mit Tom!Gleich viele richtig, gleich viele Punkte.'],
  [12, 180, 12, 150, '🏆 Gewonnen gegen Mia!Gleich viele richtig, darum zählen die Punkte: Du 180, Mia 150.', '💪 Tom war diesmal besser.Gleich viele richtig, darum zählen die Punkte: Du 150, Tom 180.'],
  [1, 10, 0, 0, '🏆 Gewonnen gegen Mia!', '💪 Tom war diesmal besser.'],
  [0, 0, 0, 0, '🤝 Unentschieden mit Mia!Gleich viele richtig, gleich viele Punkte.', '🤝 Unentschieden mit Tom!Gleich viele richtig, gleich viele Punkte.'],
];
for (const [tr, tp, mr, mpk, tom, mia] of AUSGAENGE) {
  for (const [wer, text, zahlen] of [['Tom', tom, [tr, mr]], ['Mia', mia, [mr, tr]]]) {
    test(`KG12: ${tr}/${tp} gegen ${mr}/${mpk}, ${wer} liest`, async ({ page }) => {
      const w = await gruppe();
      const id = await w.fordere('Tom', 'Mia', tr || 1, tp);
      if (!tr) w.db.prepare('UPDATE direct_challenges SET challenger_correct = 0 WHERE id = ?').run(id);
      await w.spiele('Mia', id, mr, mpk);
      await oeffne(page, w, wer);
      await zeige(page, 'mp-join');
      await ergebnisse(page).click();
      await expect(ausgang(page)).toHaveText(text);
      await expect(page.locator('#duell-zahlen .du-z')).toHaveText(zahlen.map(String));
      await expect(page.locator('#duell-zahlen .du-k')).toContainText(['Du', wer === 'Tom' ? 'Mia' : 'Tom']);
      await expect(page.locator('#duell-weiter')).toHaveText(`Neues Duell gegen ${wer === 'Tom' ? 'Mia' : 'Tom'}`);
    });
  }
}

test('KG13: Tom ohne richtige Aufgabe versucht es noch einmal', async ({ page }) => {
  const w = await gruppe();
  await oeffne(page, w, 'Tom');
  await fordereHeraus(page, 'Mia');
  const seed = await page.evaluate(() => state.mp.lastSeed);
  await bisEnde(page);
  await expect(ausgang(page)).toHaveText(/Diesmal hat es nicht geklappt\.\s*Mit einer richtigen Aufgabe geht die Herausforderung an Mia raus\./);
  await ruhig(page);
  expect(w.anfragen.filter(a => a === 'POST /api/challenges')).toEqual([]);
  await page.clock.runFor(400);
  await knopf(seiteDuell(page), 'Nochmal versuchen').click();
  await expect(page.locator('#screen-mp-vor')).toBeVisible();
  await expect(page.locator('#duell-vor-zwei')).toContainText('Mia');
  await page.clock.runFor(400);
  await page.locator('#duell-los').click();
  expect(await page.evaluate(() => state.mp.lastSeed)).not.toBe(seed);
});

// ── KG14: Namen sind nur Text ──
for (const boese of ['<img src=x>Mia', 'W'.repeat(20)]) {
  test(`KG14: Name „${boese}“ überall als Text`, async ({ page }) => {
    const w = await gruppe();
    await page.setViewportSize({ width: 320, height: 640 });
    w.db.prepare("UPDATE players SET nickname = ? WHERE nickname = 'Mia'").run(boese);
    await w.fordere('Mia', 'Tom');
    const erg = await w.ruf('Tom', 'POST', '/api/challenges', { challengedNickname: boese, seed: 1, seedDate: '2026-12-27', score: 10, correctCount: 1, reihenConfig: { alleReihen: true, rechenart: 'mult' } });
    await w.spiele('Mia', erg.body.id, 1, 5);
    await w.ruf('Tom', 'POST', '/api/challenges', { challengedNickname: boese, seed: 1, seedDate: '2026-12-27', score: 10, correctCount: 1, reihenConfig: { alleReihen: true, rechenart: 'mult' } });
    await oeffne(page, w, 'Tom');
    await page.evaluate(n => { state.mp.groupCode = n; saveState(); }, boese);
    const heil = async () => {
      expect(await page.evaluate(() => document.querySelectorAll('.screen.active img, #sicherung-dialog img').length)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      expect(await page.evaluate(() => [...document.querySelectorAll('.screen.active *, #sicherung-dialog.active *')]
        .filter(e => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.id || e.className))).toEqual([]);
    };
    await expect(start(page)).toHaveText(`${boese} fordert dich heraus!`); await heil();
    await zeige(page, 'mp-join'); await expect(page.locator('#duell-einladungen .dl')).toContainText(boese);
    await expect(page.locator('#mp-karte-gruppe')).toHaveText(boese); await heil();
    await knopf(page.locator('#duell-einladungen'), 'Ablehnen').click(); await expect(dialog(page)).toContainText(boese); await heil();
    await knopf(dialog(page), 'Zurück').click();
    await ergebnisse(page).click(); await expect(ausgang(page)).toContainText(boese); await heil();
    await zeige(page, 'mp-gruppe'); await heil();
    await waehle(page, boese); await heil();
    await los(page); await expect(page.locator('#spiel-kopf')).toHaveText(`Duell gegen ${boese}`); await heil();
    await page.locator('#runde-beenden-btn').click(); await expect(dialog(page)).toContainText(`bekommt ${boese} keine Herausforderung.`); await heil();
    await page.evaluate(() => { schliesseSicherungDialog(); });
    await antworte(page, 1); await bisEnde(page); await fertigDa(page, `Jetzt ist ${boese} dran.`); await heil();
  });
}

// ── KG15: jede Seite in vier Größen ──
const GROESSEN = [[320, 568], [390, 760], [734, 343], [1100, 800]]; // KD41
for (const [width, height] of GROESSEN) {
  test(`KG15: ${width} × ${height}: alles erreichbar, nur mit Tastatur`, async ({ page }) => {
    const w = await gruppe();
    await page.setViewportSize({ width, height });
    await w.fordere('Mia', 'Tom'); await w.ergebnis(); await w.fordere('Tom', 'Ben');
    await oeffne(page, w, 'Tom');
    const pruefe = async () => {
      const m = await page.evaluate(() => {
        const ks = [...document.querySelectorAll('.screen.active button')].filter(b => b.getClientRects().length && !b.disabled);
        return { breit: document.documentElement.scrollWidth - innerWidth, klein: ks.filter(b => b.getBoundingClientRect().height < 44).map(b => b.textContent), n: ks.length };
      });
      expect(m.breit).toBeLessThanOrEqual(0);
      expect(m.klein).toEqual([]);
      expect(m.n).toBeGreaterThan(0);
      // jeder Knopf ist mit Tab zu erreichen und zeigt den Fokus
      // Der Fokus steht noch auf der Seite davor. Liegt sie im Dokument weiter hinten, führt Tab erst über das
      // Ende hinaus und fängt dann vorn an. Deshalb ein paar Schritte mehr als Knöpfe.
      const besucht = new Set(), weg = [];
      for (let i = 0; i < m.n + 12 && besucht.size < m.n; i++) {
        await page.keyboard.press('Tab');
        const f = await page.evaluate(() => { const a = document.activeElement; return a.closest('.screen.active') ? [a.textContent, getComputedStyle(a).outlineStyle] : a.id || a.tagName; });
        weg.push(f);
        if (Array.isArray(f)) { besucht.add(f[0]); expect(f[1], f[0]).not.toBe('none'); }
      }
      expect(besucht.size, JSON.stringify(weg)).toBeGreaterThanOrEqual(m.n - 1); // zwei gleich lautende Knöpfe zählen einmal
    };
    await zeige(page, 'mp-join'); await expect(ergebnisse(page)).toBeVisible(); await standDa(page); await pruefe();
    await zeige(page, 'mp-gruppe'); await pruefe();
    await zeige(page, 'mp-challenge-send'); await expect(page.locator('#challenge-player-list button')).toHaveCount(2); await pruefe();
    // Weiter mit Enter statt mit einem Klick: Nach einem Klick auf einen Knopf, der dann verschwindet, kommt
    // Playwrights WebKit mit Tab nicht mehr in die Seite zurück.
    await page.locator('#challenge-player-list button', { hasText: 'Mia' }).focus(); await page.keyboard.press('Enter');
    await expect(page.locator('#screen-mp-vor')).toBeVisible(); await pruefe();
    await zeige(page, 'mp-join'); await ergebnisse(page).focus(); await page.keyboard.press('Enter');
    await expect(seiteDuell(page)).toBeVisible(); await pruefe();
  });
}

test('KG16: Bewegung reduzieren: gleiche Inhalte, nichts blinkt', async ({ page }) => {
  const w = await gruppe();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await w.fordere('Tom', 'Mia');
  await oeffne(page, w, 'Mia');
  await nimmAn(page, 'Tom');
  const frei = halte(w, p => p.endsWith(RESPOND));
  await bisEnde(page);
  await expect(page.locator('#duell-zahlen .du-warte')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('#duell-zahlen')).toContainText('kommt gleich');
  frei();
  await fertigDa(page, 'Tom war diesmal besser.');
  // Angesagt wird nur der Ausgang, die Zahlen stehen außerhalb des Bereichs.
  expect(await page.locator('[aria-live] #duell-zahlen').count()).toBe(0);
  await expect(einblendung(page)).toBeEmpty();
});

// ── KG17: kleine und quere Fenster (Durchsicht des Designs, 29.12.2026) ──
for (const [width, height] of [[320, 568], [390, 760], [734, 343], [568, 320]]) {
  test(`KG17: ${width} × ${height}: „Los!“ und Restzeit zu sehen, „Runde beenden“ bleibt am Platz`, async ({ page }) => {
    const w = await gruppe();
    await page.setViewportSize({ width, height });
    await oeffne(page, w, 'Tom');
    const kasten = async wahl => { const b = await page.locator(wahl).boundingBox(); return { oben: b.y, unten: b.y + b.height, rechts: b.x + b.width, hoch: b.height }; };
    await page.evaluate(() => oeffneVorDuell({ richtung: 'antwort', id: 'x', name: 'Mia' })); // der längere Satz
    expect((await kasten('#duell-los')).unten).toBeLessThanOrEqual(height);
    await zeige(page, 'mp-challenge-send');
    await expect(page.locator('#challenge-player-list button')).toHaveCount(2);
    const titel = await page.evaluate(() => {
      const r = document.createRange(); r.selectNodeContents(document.querySelector('#screen-mp-challenge-send h1'));
      return [r.getBoundingClientRect().right, document.querySelector('#challenge-player-list button').getBoundingClientRect().right];
    });
    expect(titel[0]).toBeLessThanOrEqual(titel[1]);
    await waehle(page, 'Mia');
    await los(page);
    const vorher = await kasten('#runde-beenden-btn');
    expect(vorher.hoch).toBeGreaterThanOrEqual(44);
    expect(vorher.unten).toBeLessThanOrEqual(height);
    await tippe(page, false);
    await expect(page.locator('.du-pause')).toBeVisible();
    expect(Math.abs((await kasten('#runde-beenden-btn')).oben - vorher.oben)).toBeLessThanOrEqual(1);
    await page.locator('#runde-beenden-btn').click();
    await expect(dialog(page)).toBeVisible();
    await page.clock.runFor(600);
    const uhr = page.locator('#sicherung-uhr');
    // Hochkant liegt die Uhr der Runde unter der Abdunkelung und ist kaum zu lesen, deshalb steht sie überall auch hier.
    const zeiten = () => page.evaluate(() => ['game-timer', 'sicherung-uhr'].map(id => document.getElementById(id)).map(e => [parseInt(e.textContent, 10), getComputedStyle(e).color]));
    await expect(uhr).toBeVisible();
    await expect(uhr).toBeInViewport({ ratio: 1 });
    await expect(uhr).toHaveAttribute('aria-hidden', 'true');
    const [a, b] = await zeiten();
    expect(b).toEqual(a);
    await page.clock.runFor(3000);
    const [c, d] = await zeiten();
    expect(d).toEqual(c);
    expect(d[0]).toBeLessThan(b[0]);
    await page.evaluate(() => { quitGame(true); showScreen('settings'); oeffneSicherungDialog({ titel: 'x', zeilen: ['y'], knopf: 'z', ja: () => {} }); });
    await expect(uhr).toBeHidden(); // andere Rückfragen haben keine Uhr
  });
}
