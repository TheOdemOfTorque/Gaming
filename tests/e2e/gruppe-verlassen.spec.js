// „Nur abmelden“ mit wartenden Ergebnissen (Spec „Gruppen schützen“, G-13 bis G-13d; Fälle GV1 bis GV23 aus 2.20).
// Der Server ist nachgestellt, die Uhr der Seite steht: Zeit vergeht nur mit page.clock.runFor.
const { test, expect } = require('./fixtures');
const { defaultState, migrateState } = require('../../1x1-trainer/logic.js');
const { uhrAnhalten } = require('./helfer/uhr-schritte');
const { pruefeKontrast } = require('./helfer/bild-kontrast');
const API = 'https://1x1-api.marco-moebus.workers.dev';
test.use({ serviceWorkers: 'block' });

const SENDET = 'Deine Ergebnisse werden noch geschickt …';
const EINS = ['1 Ergebnis ist noch nicht in der Gruppe angekommen.', 'Wenn du jetzt gehst, ist es dort weg. Dein Spielstand auf diesem Gerät bleibt.'];
const mehr = (n) => [`${n} Ergebnisse sind noch nicht in der Gruppe angekommen.`, 'Wenn du jetzt gehst, sind sie dort weg. Dein Spielstand auf diesem Gerät bleibt.'];

const eintrag = (n) => ({ type: 'blitz-runden', createdAt: n,
  payload: { bereich: 'plus', datum: '2026-12-2' + n, score: n * 100, correctCount: n, offlinePlayed: true } });
function tor() { let auf; const zu = new Promise((r) => { auf = r; }); return { zu, auf }; }

let gesendet, offen, meisteOffen, regel;
test.beforeEach(() => { gesendet = []; offen = 0; meisteOffen = 0; regel = null; });
const nr = () => gesendet.map((g) => g.n);

// regel(n, wievielte Anfrage) liefert den Status (Vorgabe 200) oder ein Promise davon.
async function start(page, anzahl, { thema } = {}) {
  await page.clock.install();
  await page.route(`${API}/**`, async (route) => {
    const r = route.request(), pfad = new URL(r.url()).pathname, h = { 'Access-Control-Allow-Origin': '*' };
    const antwort = (status, body = {}) => route.fulfill({ status, headers: h, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
    if (r.method() === 'POST' && pfad.endsWith('/players/join')) return antwort(200, { token: 'token-ben', playerId: 'b', groupName: 'Test' });
    if (r.method() !== 'POST' || !pfad.endsWith('/blitz-runden')) return antwort(200, { challenges: [] });
    const n = r.postDataJSON().correctCount;
    gesendet.push({ n, token: r.headers()['x-player-token'] });
    meisteOffen = Math.max(meisteOffen, ++offen);
    const status = (regel && await regel(n, gesendet.length)) || 200;
    offen--;
    await antwort(status);
  });
  const s = migrateState(defaultState());
  Object.assign(s, { name: 'Mia', changelogSeenVersion: '999.0', xp: 1234, stars: 7 });
  Object.assign(s.profil, { klasse: 4, schuljahr: 2026 });
  s.pm.plus.blitzRekord = 21;
  if (thema) s.settings.hintergrund = thema;
  Object.assign(s.mp, { enabled: true, groupCode: 'TEST-0001', nickname: 'Mia', pinHash: 'p', token: 'token-mia', pendingUploads: [] });
  await page.goto('/1x1-trainer/');
  await page.evaluate((st) => localStorage.setItem('henry_einmaleins', JSON.stringify(st)), s);
  await page.reload();
  await page.evaluate((r) => { state.mp.pendingUploads = r; saveState(); showScreen('mp-gruppe'); }, Array.from({ length: anzahl }, (_, i) => eintrag(i + 1)));
  await uhrAnhalten(page);
}
const knopf = (page) => page.getByRole('button', { name: 'Gruppe verlassen', exact: true });
const wahl = (page) => page.locator('#verlassen-dialog');
const nurAbmelden = (page) => page.locator('#verlassen-abmelden');
// Die Auswahl öffnen; ihre Knöpfe gelten erst nach einer halben Sekunde.
async function oeffneWahl(page) {
  await knopf(page).click();
  await page.clock.runFor(600);
}
async function verlasse(page) {
  await oeffneWahl(page);
  await nurAbmelden(page).click();
}
const text = (page) => page.locator('#verlassen-text');
const dialog = (page) => page.locator('#sicherung-dialog');
const bleiben = (page) => dialog(page).getByRole('button', { name: 'Noch bleiben' });
const trotzdem = (page) => dialog(page).getByRole('button', { name: 'Trotzdem verlassen' });
const warten = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads.map((u) => u.payload.correctCount));
const angemeldet = (page) => page.evaluate(() => [state.mp.enabled, JSON.parse(localStorage.getItem('henry_einmaleins')).mp.nickname]);
// Netzantworten laufen in echter Zeit: genug Runden, damit nachfolgende Anfragen sichtbar würden.
const ruhe = (page) => page.waitForTimeout(300);
const vorspulen = async (page, ms) => { await page.clock.runFor(ms); await ruhe(page); };
const netz = (page, an) => page.evaluate((a) => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => a }); }, an);
const sichtbar = (page) => page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });

async function abgemeldet(page) {
  await expect.poll(() => angemeldet(page)).toEqual([false, null]);
  await expect(knopf(page)).toBeHidden();
  await expect(page.locator('#mp-form-panel')).toBeVisible();
  await expect(page.locator('#mp-tab-join')).toBeFocused();
  await expect(dialog(page)).toBeHidden();
  expect(await warten(page)).toEqual([]);
}
async function fragt(page, [titel, zeile]) {
  await expect(dialog(page)).toBeVisible();
  await expect(page.locator('#sicherung-titel')).toHaveText(titel);
  await expect(page.locator('#sicherung-zeilen')).toHaveText(zeile);
  await expect(bleiben(page)).toBeFocused();
  await expect(dialog(page)).toHaveAccessibleDescription(zeile);
  expect(await angemeldet(page)).toEqual([true, 'Mia']);
}
async function inGruppe(page) {
  await expect(dialog(page)).toBeHidden();
  expect(await angemeldet(page)).toEqual([true, 'Mia']);
}

for (const an of [true, false]) test(`GV1 (V1) Nichts wartet, ${an ? 'mit' : 'ohne'} Netz: sofort abgemeldet`, async ({ page }) => {
  await start(page, 0);
  await netz(page, an);
  // Im selben Atemzug: ohne Text, ohne Rückfrage
  await oeffneWahl(page);
  expect(await page.evaluate(() => {
    document.getElementById('verlassen-abmelden').click();
    return [state.mp.enabled, document.getElementById('verlassen-dialog').classList.contains('active'), document.getElementById('sicherung-dialog').classList.contains('active')];
  })).toEqual([false, false, false]);
  await abgemeldet(page);
  expect(gesendet).toEqual([]);
});

test('GV2 (V2) Alles kommt an, das letzte nach 4,9 Sekunden: Text, gesperrter Knopf, dann abgemeldet', async ({ page }) => {
  await start(page, 4);
  const t = tor(); regel = (n) => (n === 4 ? t.zu : 200);
  await verlasse(page);
  await expect.poll(nr).toEqual([1, 2, 3, 4]);
  await vorspulen(page, 4900);
  await expect(text(page)).toHaveText(SENDET);
  await expect(text(page)).toBeInViewport({ ratio: 1 });
  await expect(nurAbmelden(page)).toBeDisabled();
  await expect(dialog(page)).toBeHidden();
  expect((await text(page).boundingBox()).y).toBeGreaterThan((await nurAbmelden(page).boundingBox()).y);
  t.auf(200);
  await abgemeldet(page);
  await vorspulen(page, 10000);
  await expect(dialog(page)).toBeHidden();
  expect(nr()).toEqual([1, 2, 3, 4]);
});

for (const status of [409, 400, 404]) test(`GV3 (V2) Antwort ${status} gilt als erledigt`, async ({ page }) => {
  await start(page, 1);
  regel = () => status;
  await verlasse(page);
  await abgemeldet(page);
  expect(nr()).toEqual([1]);
});

for (const [anzahl, scheitern, frage] of [[4, [2], EINS], [3, [1, 3], mehr(2)]]) {
  test(`GV4, GV5 (V3) ${scheitern.length} von ${anzahl} scheitern: Rückfrage gleich nach dem Lauf`, async ({ page }) => {
    await start(page, anzahl);
    regel = (n) => (scheitern.includes(n) ? 500 : 200);
    await verlasse(page);
    await fragt(page, frage); // die Uhr stand: keine 5 Sekunden
    await expect(trotzdem(page)).toBeVisible();
    expect(await warten(page)).toEqual(scheitern);
  });
}

test('GV6 (V3) Der Server antwortet nie: Rückfrage nach 5 Sekunden', async ({ page }) => {
  await start(page, 2);
  regel = () => new Promise(() => {});
  await verlasse(page);
  await vorspulen(page, 4900);
  await expect(dialog(page)).toBeHidden();
  await vorspulen(page, 200);
  await fragt(page, mehr(2));
});

test('GV7 (V3) Die Antwort kommt erst, während die Rückfrage offen ist', async ({ page }) => {
  await start(page, 2);
  const t = tor(); regel = (n) => (n === 2 ? t.zu : 200);
  await verlasse(page);
  await expect.poll(nr).toEqual([1, 2]);
  await vorspulen(page, 5000);
  await fragt(page, EINS);
  t.auf(200);
  await expect.poll(() => warten(page)).toEqual([]);
  await vorspulen(page, 1000);
  await fragt(page, EINS);
  await bleiben(page).click();
  await inGruppe(page);
});

test('GV8 (V3, V7) Ein Lauf ist schon unterwegs, ein Ergebnis kam danach dazu', async ({ page }) => {
  await start(page, 1);
  const t = tor(); regel = (n) => (n === 1 ? t.zu : 200);
  await sichtbar(page);
  await expect.poll(nr).toEqual([1]);
  await page.evaluate((e) => { state.mp.pendingUploads.push(e); saveState(); }, eintrag(2));
  await verlasse(page);
  await vorspulen(page, 2000);
  await expect(text(page)).toHaveText(SENDET);
  expect(nr()).toEqual([1]);
  t.auf(200);
  await abgemeldet(page);
  expect(nr()).toEqual([1, 2]);
  expect(meisteOffen).toBe(1);
});

test('GV9 (V3) Der laufende Lauf zählt in die 5 Sekunden hinein', async ({ page }) => {
  await start(page, 1);
  const t = tor(); regel = (n) => (n === 1 ? t.zu : new Promise(() => {}));
  await sichtbar(page);
  await expect.poll(nr).toEqual([1]);
  await page.evaluate((e) => { state.mp.pendingUploads.push(e); saveState(); }, eintrag(2));
  await verlasse(page);
  await vorspulen(page, 4000);
  t.auf(200);
  await expect.poll(nr).toEqual([1, 2]);
  await vorspulen(page, 900);
  await expect(dialog(page)).toBeHidden();
  await vorspulen(page, 200);
  await fragt(page, EINS);
});

test('GV10 (V7) Im laufenden Lauf gescheitert, im anschließenden angekommen', async ({ page }) => {
  await start(page, 1);
  const t = tor(); regel = (n, i) => (i === 1 ? t.zu : 200);
  await sichtbar(page);
  await expect.poll(nr).toEqual([1]);
  await verlasse(page);
  await ruhe(page);
  t.auf(500);
  await abgemeldet(page);
  expect(nr()).toEqual([1, 1]);
  expect(meisteOffen).toBe(1);
});

for (const [n, frage] of [[1, EINS], [2, mehr(2)]]) test(`GV11 (V4) Ohne Netz, ${n} wartend: Rückfrage sofort`, async ({ page }) => {
  await start(page, n);
  await netz(page, false);
  await verlasse(page);
  await fragt(page, frage);
  await expect(wahl(page)).toBeHidden();
  expect(gesendet).toEqual([]);
});

test('GV11a (V4) Ein Lauf hängt, dann fällt das Netz weg: Rückfrage sofort, nicht erst nach 5 Sekunden', async ({ page }) => {
  await start(page, 2);
  regel = () => new Promise(() => {});
  await sichtbar(page);
  await expect.poll(nr).toEqual([1]);
  await netz(page, false);
  await verlasse(page); // die Uhr steht, es vergeht keine Zeit
  await fragt(page, mehr(2));
  expect(await warten(page)).toEqual([1, 2]);
});

test('GV12 (V4) Der Server lehnt die Anmeldung ab: beide warten weiter', async ({ page }) => {
  await start(page, 2);
  regel = () => 401;
  await verlasse(page);
  await fragt(page, mehr(2));
  expect(await warten(page)).toEqual([1, 2]);
  // Wer bleibt, muss sich neu anmelden (G-16).
  await vorspulen(page, 600);
  await bleiben(page).click();
  await expect(page.locator('#screen-mp-join')).toBeVisible();
  await expect(page.locator('#mp-neu-anmelden')).toBeVisible();
  expect(await warten(page)).toEqual([1, 2]);
});

for (const wie of ['Finger', 'Eingabetaste', 'Escape', 'neben das Fenster']) test(`GV13 (V5) „Noch bleiben“ (${wie}) ändert nichts`, async ({ page }) => {
  await start(page, 2);
  // Vorher einmal sichern: Der Fokus darf danach nicht dorthin zurück.
  await page.evaluate(() => { showScreen('settings'); spielstandSichern(document.querySelector('#screen-settings [onclick*="spielstandSichern"]')); schliesseSicherungDialog(); showScreen('mp-gruppe'); });
  const vorher = await page.evaluate(() => JSON.stringify(state));
  regel = () => 500;
  await verlasse(page);
  await fragt(page, mehr(2));
  await vorspulen(page, 600);
  if (wie === 'Finger') await bleiben(page).click();
  if (wie === 'Eingabetaste') await page.keyboard.press('Enter');
  if (wie === 'Escape') await page.keyboard.press('Escape');
  if (wie === 'neben das Fenster') await page.mouse.click(5, 5);
  await inGruppe(page);
  expect(await page.evaluate(() => JSON.stringify(state))).toBe(vorher);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).mp.pendingUploads)).toEqual([eintrag(1), eintrag(2)]);
  await expect(wahl(page)).toBeHidden();
  await expect(knopf(page)).toBeEnabled();
  await expect(knopf(page)).toBeFocused();
});

for (const wie of ['Vordergrund', 'Neuladen']) test(`GV14 (V5) Nach „Noch bleiben“ gehen die Ergebnisse von selbst raus (${wie})`, async ({ page }) => {
  await start(page, 2);
  await netz(page, false);
  await verlasse(page);
  await vorspulen(page, 600);
  await bleiben(page).click();
  if (wie === 'Vordergrund') { await netz(page, true); await sichtbar(page); } else await page.reload();
  await expect.poll(() => warten(page)).toEqual([]);
  expect(nr()).toEqual([1, 2]);
  await page.evaluate(() => showScreen('mp-gruppe'));
  await verlasse(page);
  await abgemeldet(page);
  expect(nr()).toEqual([1, 2]);
});

async function alsBen(page) {
  await page.locator('#mp-eltern-ja').check();
  await page.locator('#mp-eltern-weiter').click();
  await page.locator('#mp-join-code').fill('TEST-0001');
  await page.locator('#mp-join-nick').fill('Ben');
  await page.locator('#mp-join-pin').fill('1234');
  await page.evaluate(() => mpJoin());
  await expect.poll(() => page.evaluate(() => state.mp.token)).toBe('token-ben');
}
test('GV15 (V6) „Trotzdem verlassen“: weg ist nur, was gewartet hat', async ({ page }) => {
  await start(page, 2);
  const lernstand = () => page.evaluate(() => { const { mp, ...rest } = JSON.parse(localStorage.getItem('henry_einmaleins')); return rest; });
  const vorher = await lernstand();
  await netz(page, false);
  await verlasse(page);
  await vorspulen(page, 600);
  await trotzdem(page).click();
  await abgemeldet(page);
  expect(await lernstand()).toEqual(vorher);
  await netz(page, true); await sichtbar(page); await ruhe(page);
  await page.reload(); await ruhe(page);
  await page.evaluate(() => showScreen('mp-join'));
  await page.locator('#mp-gruppe-karte').click();
  await alsBen(page);
  await page.evaluate(() => mpUploadBlitzRunde({ bereich: 'plus', correctCount: 9 }));
  await sichtbar(page); await ruhe(page);
  expect(gesendet).toEqual([{ n: 9, token: 'token-ben' }]);
});

for (const status of [200, 500]) test(`GV16 (V6) Die hängende Anfrage endet erst nach dem Verlassen (${status})`, async ({ page }) => {
  await start(page, 2);
  const t = tor(); regel = (n) => (n === 1 ? t.zu : 200);
  await verlasse(page);
  await vorspulen(page, 5000);
  await vorspulen(page, 600);
  await trotzdem(page).click();
  await abgemeldet(page);
  await alsBen(page);
  await page.evaluate((e) => { state.mp.pendingUploads = [e]; saveState(); }, eintrag(7));
  t.auf(status);
  await ruhe(page);
  expect(gesendet.filter((g) => g.token === 'token-mia').map((g) => g.n)).toEqual([1]);
  expect(gesendet.filter((g) => g.n !== 7 && g.token !== 'token-mia')).toEqual([]);
  expect(gesendet.filter((g) => g.n === 7).length).toBeLessThan(2);
  expect(await page.evaluate(() => state.mp.nickname)).toBe('Ben');
  if (!nr().includes(7)) expect(await warten(page)).toEqual([7]);
});

test('GV17 (V7) Dreimal schnell tippen: ein Lauf, eine Rückfrage', async ({ page }) => {
  await start(page, 2);
  regel = () => 500;
  await oeffneWahl(page);
  await wahl(page).evaluate((d) => Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)));
  const b = await nurAbmelden(page).boundingBox();
  for (let i = 0; i < 3; i++) await page.mouse.click(b.x + b.width / 2, b.y + 6);
  await fragt(page, mehr(2));
  await ruhe(page);
  expect(nr()).toEqual([1, 2]);
  await vorspulen(page, 600);
  await bleiben(page).click();
  await vorspulen(page, 6000);
  await inGruppe(page);
});

for (const [width, height] of [[320, 568], [390, 844]]) for (const ziel of ['Trotzdem verlassen', 'Noch bleiben', 'daneben']) {
  test(`GV18 (V7) Doppeltipp ohne Netz, zweiter Tipp auf „${ziel}“, ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 2);
    await netz(page, false);
    await verlasse(page);
    // Das Fenster gleitet von unten herein: erst messen, wenn es steht. Die Uhr der App steht dabei still.
    await dialog(page).evaluate((d) => Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished)));
    const b = ziel === 'daneben' ? { x: 0, y: 0, width: 10, height: 10 } : await dialog(page).getByRole('button', { name: ziel }).boundingBox();
    await page.clock.runFor(200);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await fragt(page, mehr(2));
    expect(await warten(page)).toEqual([1, 2]);
    // Nach der kurzen Pause gilt der Tipp.
    await page.clock.runFor(400);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(dialog(page)).toBeHidden();
    expect((await angemeldet(page))[0]).toBe(ziel !== 'Trotzdem verlassen');
  });
}

test('GV18 (V7) Doppelte Eingabetaste ohne Netz, auch nach schnellem Schließen und erneutem Öffnen', async ({ page }) => {
  await start(page, 2);
  await netz(page, false);
  await oeffneWahl(page);
  await nurAbmelden(page).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await fragt(page, mehr(2));
  await page.clock.runFor(350);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await page.clock.runFor(200); // Der Schutz vom ersten Öffnen wäre jetzt abgelaufen.
  await page.keyboard.press('Enter');
  await expect(wahl(page)).toBeVisible();
  await page.clock.runFor(400);
  await page.keyboard.press('Enter');
  await expect(wahl(page)).toBeHidden();
  await inGruppe(page);
});

for (const wohin of ['Abbrechen', 'andere Seite']) for (const status of [200, 500]) {
  test(`GV19 (V8) Während des Sendens weg (${wohin}, dann ${status}): bleibt in der Gruppe`, async ({ page }) => {
    await start(page, 2);
    const t = tor(); regel = (n) => (n === 1 ? t.zu : 200);
    await verlasse(page);
    await expect.poll(nr).toEqual([1]);
    if (wohin === 'Abbrechen') await wahl(page).getByRole('button', { name: 'Abbrechen' }).click();
    else await page.evaluate(() => showScreen('home'));
    await expect(wahl(page)).toBeHidden();
    t.auf(status);
    await expect.poll(nr).toEqual([1, 2]);
    await expect.poll(() => warten(page)).toEqual(status === 200 ? [] : [1]);
    await vorspulen(page, 6000);
    await inGruppe(page);
  });
}

test('GV20 (V8) Weg und innerhalb der 5 Sekunden zurück', async ({ page }) => {
  await start(page, 1);
  regel = () => new Promise(() => {});
  await verlasse(page);
  await vorspulen(page, 1000);
  await page.evaluate(() => { showScreen('home'); showScreen('mp-gruppe'); });
  await expect(wahl(page)).toBeHidden();
  await expect(knopf(page)).toBeEnabled();
  await vorspulen(page, 6000);
  await inGruppe(page);
});

for (const kommtAn of [true, false]) test(`GV21 (V8) App im Hintergrund, ${kommtAn ? 'alles kommt an' : 'der Server schweigt'}: Verlassen läuft weiter`, async ({ page }) => {
  await start(page, 1);
  const t = tor(); regel = () => t.zu;
  await verlasse(page);
  const versteckt = (h) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await versteckt(true);
  if (kommtAn) t.auf(200);
  await vorspulen(page, 10000);
  await versteckt(false);
  if (kommtAn) await abgemeldet(page); else await fragt(page, EINS);
  expect(nr()).toEqual([1]);
});

for (const thema of ['tag', 'nacht', 'dino', 'sterne']) for (const [width, height] of [[320, 568], [734, 343]]) {
  test(`GV23 Text und Rückfrage passen, ${thema} ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page, 2, { thema });
    expect(await page.evaluate(() => document.documentElement.dataset.thema)).toBe(thema);
    regel = () => new Promise(() => {});
    await verlasse(page);
    await expect(text(page)).toHaveText(SENDET);
    await text(page).scrollIntoViewIfNeeded();
    await expect(text(page)).toBeInViewport({ ratio: 1 });
    const kontrast = async (sel) => { const b = await pruefeKontrast(page, sel); expect(b.schlecht ?? b.fehler ?? b, sel).toEqual([]); };
    await kontrast('#verlassen-dialog');
    await vorspulen(page, 5000);
    await fragt(page, mehr(2));
    for (const b of [page.locator('#sicherung-titel'), bleiben(page), trotzdem(page)]) { await b.scrollIntoViewIfNeeded(); await expect(b).toBeInViewport({ ratio: 1 }); }
    await kontrast('#sicherung-dialog');
    // „Noch bleiben“ ist der hervorgehobene Knopf, sonst ist es der andere.
    await expect(bleiben(page)).toHaveClass(/btn-primary/);
    await expect(trotzdem(page)).toHaveClass(/btn-secondary/);
    expect(await page.evaluate(() => [document.documentElement, document.querySelector('#sicherung-dialog .modal-sheet')].map((e) => e.scrollWidth <= e.clientWidth))).toEqual([true, true]);
    await vorspulen(page, 600);
    await bleiben(page).click();
    await page.evaluate(() => spielstandSichern(null));
    await expect(page.locator('#sicherung-ja')).toHaveClass(/btn-primary/);
  });
}
