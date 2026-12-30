// Kurze Meldungen (showToast): ganz lesbar, lange genug, nie im Weg.
// Spec „Befunde der UI-Prüfung beheben Design“, UB1 bis UB5a, Testfälle MB1 bis MB13.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./fixtures');
const { uhrAnhalten } = require('./helfer/uhr-schritte');

test.use({ serviceWorkers: 'block' });

const GROESSEN = [[320, 568], [390, 664], [568, 320], [734, 343], [1280, 720]];
// Jeder Aufruf von showToast mit den größten Zahlen, die vorkommen können
const TEXTE = [
  '⏱ Zeit abgelaufen!',
  '📡 Das Spiel konnte nicht laden. Bist du online?', // zwei Aufrufe
  '💎 Diamant gekauft! Du hast jetzt 3.',
  '🎒 Willkommen in Klasse 5+!',
  '💎 3 Diamanten haben deine 365-Tage-Serie gerettet!', // ein Aufruf, zwei Fassungen
  '💎 Dein Diamant hat deine 365-Tage-Serie gerettet!',
  '+1234 XP fürs Durchhalten 🌟',
  '⭐ Neuer Stern! Du hast 10 Minuten Spielzeit verdient!',
  'Noch keine Neuigkeiten.',
];
const AUFRUFE = 9;
const STERN = '⭐ Neuer Stern! Du hast 10 Minuten Spielzeit verdient!';

async function app(page, stand = {}) {
  await page.route('**/api/**', route => route.fulfill({ status: 501, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{}' }));
  await page.clock.install();
  await page.goto('/1x1-trainer/');
  await page.evaluate(stand => {
    const s = defaultState();
    const heute = new Date();
    Object.assign(s, { name: 'Mia', profil: { klasse: 5, schuljahr: heute.getMonth() >= 7 ? heute.getFullYear() : heute.getFullYear() - 1 },
      lastPlayDate: heute.toDateString(), streak: 5, changelogSeenVersion: '999.0', state_version: STATE_VERSION }, stand);
    s.settings.inputMode = 'tap'; // sonst fragt jede Runde zuerst nach der Eingabe
    localStorage.clear();
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, stand);
  await page.reload();
  await expect(page.locator('#screen-home')).toHaveClass(/active/);
  await uhrAnhalten(page);
}
const zeige = (page, ...texte) => page.evaluate(t => t.forEach(x => showToast(x)), texte);

// Alle sichtbaren Meldungen mit Lage, Deckkraft und zerrissenen Wörtern
const meldungen = page => page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => {
  if (e.closest('.float-xp, #sicherung-meldung') || !e.textContent.trim() || getComputedStyle(e.parentElement).opacity === '0') return false;
  const s = getComputedStyle(e); // orange unterlegt, fest oder in einem festen Bereich
  return s.backgroundColor.startsWith('rgba(245, 158, 11, 0.95') && (s.position === 'fixed' || getComputedStyle(e.parentElement).position === 'fixed');
}).map(e => {
  const r = e.getBoundingClientRect(), b = document.createRange(), zerrissen = [];
  const lauf = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  let innen = { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 }, zeichen = [];
  for (let n; (n = lauf.nextNode());) for (let i = 0; i < n.length; i++) {
    b.setStart(n, i); b.setEnd(n, i + 1);
    const z = b.getBoundingClientRect();
    if (n.data[i] !== ' ' && z.width) innen = { left: Math.min(innen.left, z.left), right: Math.max(innen.right, z.right), top: Math.min(innen.top, z.top), bottom: Math.max(innen.bottom, z.bottom) };
    zeichen.push([n.data[i], z.width ? Math.round(z.top + z.height / 2) : null]);
  }
  let wort = '', zeilen = [];
  for (const [c, y] of [...zeichen, [' ', null]]) {
    if (c !== ' ') { wort += c; if (y !== null) zeilen.push(y); continue; }
    if (zeilen.length && Math.max(...zeilen) - Math.min(...zeilen) > 8) zerrissen.push(wort);
    wort = ''; zeilen = [];
  }
  const ragt = innen.left < r.left || innen.right > r.right || innen.top < r.top - 1 || innen.bottom > r.bottom + 1;
  return { text: e.textContent, left: r.left, right: r.right, top: r.top, bottom: r.bottom, deckkraft: +getComputedStyle(e).opacity, ragt, zerrissen };
}));
function maengel(m, [b, h]) {
  const f = [];
  if (m.left < 16 || m.right > b - 16) f.push(`Rand ${Math.round(m.left)} bis ${Math.round(m.right)}`);
  if (m.top < 0 || m.bottom > h) f.push(`Höhe ${Math.round(m.top)} bis ${Math.round(m.bottom)}`);
  if (Math.abs((m.left + m.right) / 2 - b / 2) > 1) f.push('nicht mittig');
  if (m.ragt) f.push('Text ragt heraus');
  if (m.zerrissen.length) f.push('zerrissen: ' + m.zerrissen);
  if (m.deckkraft < 1) f.push(`Deckkraft ${m.deckkraft}`);
  return f.map(x => `${m.text.slice(0, 20)}: ${x}`);
}
const schneiden = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('MB1: die Liste der Texte kennt jeden Aufruf von showToast', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../1x1-trainer/index.html'), 'utf8');
  expect((html.match(/(?<!function )\bshowToast\(/g) || []).length, 'neuer Aufruf? Text in TEXTE aufnehmen').toBe(AUFRUFE);
});

for (const [b, h] of GROESSEN) for (const schrift of ['', "'DejaVu Sans', Verdana"]) {
  test(`MB1, MB2: jeder Text ist bei ${b}×${h} ganz lesbar${schrift && ', auch mit breiter Ersatzschrift'}`, async ({ page }) => {
    await page.setViewportSize({ width: b, height: h });
    await app(page);
    if (schrift) await page.addStyleTag({ content: `* { font-family: ${schrift} !important; }` });
    for (const text of TEXTE) {
      await zeige(page, text);
      await page.clock.runFor(1000);
      const alle = await meldungen(page);
      expect(alle.map(m => m.text)).toEqual([text]);
      expect(maengel(alle[0], [b, h])).toEqual([]);
      await page.clock.runFor(4000);
    }
  });
}

for (const ruhig of [false, true]) test(`MB3, MB4: etwa 3 Sekunden voll zu sehen, dann weg${ruhig ? ', bei weniger Bewegung an fester Stelle' : ''}`, async ({ page }) => {
  if (ruhig) await page.emulateMedia({ reducedMotion: 'reduce' });
  await app(page);
  // CSS-Animationen folgen der angehaltenen Uhr nicht: Zeitpunkte an der Animation selbst einstellen
  const verlauf = await page.evaluate(text => {
    showToast(text);
    const el = [...document.querySelectorAll('body *')].filter(e => e.textContent === text).pop();
    const a = el.getAnimations()[0], punkte = [];
    a.pause();
    for (let t = 0; t <= 4000; t += 50) { a.currentTime = t; punkte.push([t, +getComputedStyle(el).opacity, el.getBoundingClientRect().top]); }
    a.currentTime = 0;
    return punkte;
  }, STERN);
  const voll = verlauf.filter(([, o]) => o > 0.99).map(([t]) => t);
  expect(voll[0]).toBeLessThanOrEqual(300);
  expect(voll.at(-1) - voll[0]).toBeGreaterThanOrEqual(2700);
  expect(voll.at(-1) - voll[0]).toBeLessThanOrEqual(3300);
  const weg = verlauf.find(([t, o]) => t > voll.at(-1) && o < 0.01);
  expect(weg[0] - voll.at(-1)).toBeLessThanOrEqual(500);
  if (ruhig) expect(new Set(verlauf.filter(([t]) => t < weg[0]).map(([, , y]) => y)).size).toBe(1);
  await page.clock.runFor(2700);
  expect(await meldungen(page)).toHaveLength(1);
  await page.clock.runFor(1200);
  expect(await meldungen(page)).toHaveLength(0);
});

for (const [b, h] of GROESSEN) test(`MB5: XP und Stern nach „Runde beenden“ sind bei ${b}×${h} beide lesbar`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await app(page, { uebungSek: 1800 });
  await page.evaluate(() => { startGame('turnier', null, 'einmaleins'); game.xpEarned = 24; });
  await page.locator('#runde-beenden-btn').click();
  await page.clock.runFor(1000);
  const alle = await meldungen(page);
  expect(alle.map(m => m.text).sort()).toEqual(['+12 XP fürs Durchhalten 🌟', STERN].sort());
  expect(alle.flatMap(m => maengel(m, [b, h]))).toEqual([]);
  expect(schneiden(alle[0], alle[1])).toBe(false);
});

test('MB6: drei Meldungen zugleich passen quer aufs Handy', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await app(page);
  await zeige(page, STERN, TEXTE[4], TEXTE[1]);
  await page.clock.runFor(500);
  const alle = await meldungen(page);
  expect(alle).toHaveLength(3);
  expect(alle.flatMap(m => maengel(m, [568, 320]))).toEqual([]);
  expect([[0, 1], [0, 2], [1, 2]].some(([i, j]) => schneiden(alle[i], alle[j]))).toBe(false);
});

test('MB7: ein Tipp geht durch die Meldung hindurch', async ({ page }) => {
  await app(page);
  await zeige(page, STERN);
  await page.evaluate(() => {
    const k = document.createElement('button');
    k.id = 'darunter'; k.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:2';
    k.onclick = () => { window.getippt = true; };
    document.body.appendChild(k);
  });
  const [m] = await meldungen(page);
  await page.mouse.click((m.left + m.right) / 2, (m.top + m.bottom) / 2);
  expect(await page.evaluate(() => window.getippt)).toBe(true);
});

const RUNDEN = {
  Training: () => startGame('training', [7], 'einmaleins'),
  Blitz: () => startGame('blitz', [7], 'einmaleins'),
  Marathon: () => startGame('turnier', null, 'einmaleins'),
  'Blitz in Plus': () => startGame('blitz', null, 'plus'),
  Duell: () => { state.mp.token = 't'; oeffneVorDuell({ richtung: 'neu', name: 'Tom' }); duellLos(); },
};
for (const [name, start] of Object.entries(RUNDEN)) test(`MB8: beginnt eine Runde (${name}), sind alle Meldungen weg`, async ({ page }) => {
  await app(page, { uebungSek: 1800 });
  await page.evaluate(() => { startGame('turnier', null, 'einmaleins'); game.xpEarned = 24; });
  await page.locator('#runde-beenden-btn').click();
  expect(await meldungen(page)).toHaveLength(2);
  expect(await page.evaluate(() => state.stars)).toBe(1);
  await page.evaluate(start);
  await expect(page.locator('#screen-game')).toHaveClass(/active/);
  expect(await meldungen(page)).toHaveLength(0);
  await page.clock.runFor(5000);
  expect(await meldungen(page)).toHaveLength(0);
  expect(await page.evaluate(() => state.stars)).toBe(1); // gutgeschrieben bleibt er
});

test('MB8: auch die Rückkehr in eine Runde räumt die Meldungen weg', async ({ page }) => {
  await app(page);
  await page.evaluate(() => startGame('turnier', null, 'einmaleins'));
  await page.clock.runFor(500);
  await page.evaluate(() => { showScreen('home'); showToast('Noch keine Neuigkeiten.'); });
  expect(await meldungen(page)).toHaveLength(1);
  await page.evaluate(() => showScreen('game'));
  expect(await meldungen(page)).toHaveLength(0);
});

for (const [b, h] of GROESSEN) test(`MB9: die Meldung verdeckt bei ${b}×${h} keinen Knopf eines offenen Dialogs`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  // Beim Start: gerettete Serie, während „Was ist neu?“ offen ist
  const vorgestern = await (async () => { await page.goto('/1x1-trainer/'); return page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 2); return d.toDateString(); }); })();
  await app(page, { changelogSeenVersion: '2.18', streak: 365, diamonds: 1, lastPlayDate: vorgestern });
  const pruefe = async dialog => {
    // Die Animation läuft in echter Zeit: anhalten, solange die Meldung voll zu sehen ist
    await page.evaluate(() => document.querySelectorAll('#meldungen > *').forEach(e => e.getAnimations().forEach(a => { a.pause(); a.currentTime = 1000; })));
    const alle = await meldungen(page);
    expect(alle.length, dialog).toBeGreaterThan(0);
    expect(alle.flatMap(m => maengel(m, [b, h]))).toEqual([]);
    const knoepfe = await page.locator(`${dialog} button:visible`).evaluateAll(l => l.map(e => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { text: e.textContent, left, right, top, bottom }; }));
    expect(knoepfe.length).toBeGreaterThan(0);
    expect(knoepfe.filter(k => alle.some(m => schneiden(k, m))).map(k => k.text), dialog).toEqual([]);
  };
  await expect(page.locator('#changelog-modal')).toHaveClass(/active/);
  await page.waitForTimeout(400); // das Blatt fährt in echter Zeit herein
  await pruefe('#changelog-modal');
  await page.evaluate(() => { dismissChangelog(); document.getElementById('sicherung-titel').textContent = 'Diamant kaufen?'; document.getElementById('sicherung-ja').textContent = 'Kaufen'; document.getElementById('sicherung-dialog').classList.add('active'); showToast('💎 Diamant gekauft! Du hast jetzt 1.'); });
  await page.waitForTimeout(400);
  await pruefe('#sicherung-dialog');
});

for (const [b, h] of GROESSEN) test(`MB9: bei ${b}×${h} verdeckt nichts die Knöpfe der Auswahlblätter`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await app(page);
  for (const blatt of ['training-modal', 'blitz-modal', 'turnier-modal', 'pm-modal', 'erklaer-modal', 'input-type-modal']) {
    await zeige(page, '+12 XP fürs Durchhalten 🌟', STERN);
    expect(await meldungen(page)).toHaveLength(2);
    await page.evaluate(id => document.getElementById(id).classList.add('active'), blatt);
    expect(await meldungen(page), blatt).toHaveLength(0);
    await page.evaluate(id => document.getElementById(id).classList.remove('active'), blatt);
    await page.clock.runFor(4000);
  }
});

test('Die Meldung zu Sicherung und Duellen und die kurzen Meldungen verdecken sich nicht', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await app(page);
  await page.evaluate(() => zeigeSicherungMeldung('Die Herausforderung von Mia konnte nicht verschickt werden. Versuch es später noch einmal.'));
  await zeige(page, STERN);
  const unten = await page.locator('#sicherung-meldung').evaluate(e => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { left, right, top, bottom }; });
  const [m] = await meldungen(page);
  expect(maengel(m, [320, 568])).toEqual([]);
  expect(schneiden(m, unten)).toBe(false);
});

test('MB10, MB11: die Vorlesehilfe bekommt jede Meldung einmal, der Fokus bleibt', async ({ page }) => {
  await app(page);
  const bereich = page.locator('#meldungen');
  await expect(bereich).toHaveAttribute('role', 'status');
  await expect(bereich).toHaveAttribute('aria-atomic', 'false'); // sonst liest sie bei der zweiten auch die erste noch einmal
  expect(await bereich.evaluate(e => !e.closest('[aria-hidden="true"], [hidden]') && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility)).toBe('visible');
  await page.evaluate(() => {
    window.dazu = [];
    new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => window.dazu.push(n.textContent)))).observe(document.getElementById('meldungen'), { childList: true, subtree: true, characterData: true });
  });
  await page.locator('#kachel-einmaleins').focus();
  await zeige(page, STERN);
  await zeige(page, 'Noch keine Neuigkeiten.');
  await zeige(page, STERN);
  await page.clock.runFor(5000);
  expect(await page.evaluate(() => window.dazu)).toEqual([STERN, 'Noch keine Neuigkeiten.', STERN]);
  expect(await page.evaluate(() => document.activeElement.id)).toBe('kachel-einmaleins');
  await page.evaluate(() => showScreen('settings'));
  const feld = page.locator('#screen-settings input[type="text"]').first();
  await feld.focus();
  await zeige(page, STERN);
  await page.clock.runFor(5000);
  await expect(feld).toBeFocused();
});

test('MB12: „+10 XP“ in der Runde steigt auf wie bisher', async ({ page }) => {
  await app(page);
  expect(await page.evaluate(() => {
    floatXP('+10 XP', 100, 200);
    const el = document.querySelector('.float-xp'), a = el.getAnimations()[0], s = getComputedStyle(el);
    a.pause();
    const bei = t => { a.currentTime = t; return [+(+s.opacity).toFixed(2), Math.round(el.getBoundingClientRect().top)]; };
    return { name: s.animationName, dauer: s.animationDuration, links: s.left, start: bei(0), ende: bei(999.99) };
  })).toEqual({ name: 'floatUp', dauer: '1s', links: '100px', start: [1, 200], ende: [0, 140] });
});

for (const [b, h] of GROESSEN) test(`MB13: „Zeit abgelaufen“ und der Ladefehler sind bei ${b}×${h} über dem Spiel lesbar`, async ({ page }) => {
  await page.setViewportSize({ width: b, height: h });
  await app(page, { stars: 0, gameSecondsLeft: 600 });
  const obenauf = () => page.evaluate(() => {
    const m = document.getElementById('meldungen');
    m.style.pointerEvents = 'auto';
    const ok = [...m.children].every(e => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)); });
    m.style.pointerEvents = '';
    return ok;
  });
  await page.evaluate(() => showScreen('spiele'));
  await page.locator('#spiele-karten .game-card[data-game="invader"] button').click();
  await expect(page.locator('#space-invader')).toBeVisible();
  await page.evaluate(() => { state.gameSecondsLeft = 1; starTimerSammelMs = 990; });
  while (await page.evaluate(() => state.gameSecondsLeft > 0)) await page.clock.runFor(100);
  await page.clock.runFor(300);
  let alle = await meldungen(page);
  expect(alle.flatMap(m => maengel(m, [b, h]))).toEqual([]);
  expect(await obenauf()).toBe(true);
  await page.clock.runFor(1600); // das Spiel hat geschlossen
  await expect(page.locator('#screen-spiele')).toHaveClass(/active/);
  expect((await meldungen(page)).map(m => m.text)).toEqual(['⏱ Zeit abgelaufen!']);
  await page.clock.runFor(2000);
  expect(await meldungen(page)).toHaveLength(0);
  // Ladefehler, während das Overlay der Spiele offen ist
  await page.evaluate(() => { document.getElementById('game-overlay').classList.add('active'); showToast(SPIEL_LADEFEHLER); });
  await page.clock.runFor(500);
  alle = await meldungen(page);
  expect(alle.flatMap(m => maengel(m, [b, h]))).toEqual([]);
  expect(await obenauf()).toBe(true);
});
