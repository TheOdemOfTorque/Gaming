const { test, expect } = require('./fixtures');
const { heuteDerSeite, profilDerSeite } = require('./helfer/start');
const { pruefeKontrast } = require('./helfer/bild-kontrast');

// Hintergrund-Themen (Marco, 08.12.2026): Auto (7 bis 19 Uhr Tag, sonst Nacht), Tag, Nacht, Dino.
// Entwürfe: Claude Design „1x1-Trainer: Klassenstufen-Entwürfe“, Reihen Nacht, Tag und Dino.

// Diese Datei prüft die echte Umschaltung nach Uhrzeit, also ohne festes Test-Design.
test.use({ autoThema: null });

// Datum und Schuljahr kommen aus der fest gestellten Uhr der Seite, nicht aus der Uhr des Tests.
async function stand(page, uhr, settings = {}, klasse = 3) {
  await page.clock.setFixedTime(uhr);
  await page.goto('/1x1-trainer/');
  const heute = (await heuteDerSeite(page)).toDateString();
  const profil = await profilDerSeite(page, klasse);
  await page.evaluate(({ settings, heute, profil }) => {
    const s = migrateState(defaultState());
    Object.assign(s, { name: 'Henry', profil, lastPlayDate: heute, changelogSeenVersion: '9.9' });
    Object.assign(s.settings, settings);
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { settings, heute, profil });
  await page.reload();
}
const thema = (page) => page.evaluate(() => document.documentElement.dataset.thema);

test('ohne Einstellung gilt Auto: um 10 Uhr Tag', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  expect(await thema(page)).toBe('tag');
});

test('ohne Einstellung gilt Auto: um 21 Uhr Nacht', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 21, 0));
  expect(await thema(page)).toBe('nacht');
});

test('Tag-Thema: dunkle Schrift auf hellem Grund, Karten weiß', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  const farben = await page.evaluate(() => ({
    text: getComputedStyle(document.body).color,
    grund: getComputedStyle(document.body).backgroundColor,
    karte: getComputedStyle(document.querySelector('#screen-home .level-card')).backgroundColor,
  }));
  expect(farben).toEqual({ text: 'rgb(43, 43, 94)', grund: 'rgb(214, 237, 255)', karte: 'rgb(255, 255, 255)' });
});

test('Nacht-Thema: helleres Nachtblau, Sternenhimmel sichtbar', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 21, 0));
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(43, 43, 124)');
  await expect(page.locator('#bg-canvas')).toBeVisible();
  await expect(page.locator('#hintergrund-bild[data-motiv="nacht"]')).toBeAttached();
});

test('Einstellungen: Hintergrund wählen, Dino bleibt nach dem Neuladen', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  await page.evaluate(() => showScreen('settings'));
  const seg = page.locator('#hintergrund-seg .seg-btn');
  await expect(seg).toHaveText(['Auto', 'Sterne', 'Tag', 'Nacht', 'Dino']);
  await expect(page.locator('#hintergrund-seg .seg-btn.active')).toHaveText('Auto');
  await expect(page.locator('#hintergrund-hinweis')).toHaveText('Auto: 7 bis 19 Uhr Himmel, danach Nacht');
  await page.click('#hintergrund-seg .seg-btn[data-wahl="dino"]');
  expect(await thema(page)).toBe('dino');
  await expect(page.locator('#hintergrund-bild[data-motiv="dino"]')).toBeAttached();
  await expect(page.locator('#bg-canvas')).toBeHidden();
  await page.reload();
  expect(await thema(page)).toBe('dino');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')).settings.hintergrund)).toBe('dino');
});

test('Nacht fest gewählt: auch mittags Sterne', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), { hintergrund: 'nacht' });
  expect(await thema(page)).toBe('nacht');
});

test('Auto: kommt die App nach 19 Uhr aus dem Hintergrund zurück, zeigt sie die Nacht', async ({ page }) => {
  // Den Zeitpunkt des Wechsels bei offener App decken die Unit-Tests von naechsterWechsel ab.
  await stand(page, new Date(2027, 2, 15, 18, 50));
  expect(await thema(page)).toBe('tag');
  await page.clock.setFixedTime(new Date(2027, 2, 15, 19, 5));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(await thema(page)).toBe('nacht');
});

test('Hintergrundbild liegt hinter allem und fängt keine Klicks ab', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 10, 0));
  const s = await page.evaluate(() => {
    const el = document.getElementById('hintergrund-bild');
    const cs = getComputedStyle(el);
    return { pe: cs.pointerEvents, pos: cs.position };
  });
  expect(s).toEqual({ pe: 'none', pos: 'fixed' });
  await page.click('#kachel-plus');
  await expect(page.locator('#screen-pm')).toBeVisible();
});

// Review 08.12.2026: Nach der Umstellung auf Themen darf nirgends Schrift auf gleichfarbigem Grund stehen.
// Prüft jedes sichtbare Textelement nach WCAG 2.2, Kriterium 1.4.3: 4,5:1, großer Text
// (ab 24 px, oder ab 18,66 px und fett) 3:1. Messung in helfer/bild-kontrast.js: Deckkraft aller
// Vorfahren und Alpha der Schrift zählen mit, bei Farbverläufen der ungünstigste Farbstopp, beim
// Hintergrundmotiv die ungünstigste Motivfarbe unter dem Element (auch beim Rollen), bei
// pulsierender Deckkraft der ungünstigste Keyframe.
// Bildschirme in der Reihenfolge, in der der Test sie öffnet.
const STATISCH = ['name', 'klasse', 'home', 'einmaleins', 'pm', 'spiele', 'settings', 'stats', 'mp-join', 'mp-beitritt', 'schuljahr', 'defekt', 'album', 'dinos', 'space-invader'];

// Nicht gemessen, aber genau erwartet (je Bildschirm, in allen Themen gleich), zusammen
// 56 Emoji-Texte, davon 45 gesperrte Trophäen.
// Emoji-Glyphen bringen ihre eigenen Farben mit; color und damit der Kontrast nach WCAG sagen
// über ihre Lesbarkeit nichts aus. Die Symbole der gesperrten Trophäen kommen aus den
// Trophäen-Daten der Seite (ACHIEVEMENTS), damit die Liste nicht doppelt gepflegt wird.
const ERWARTET_UEBERSPRUNGEN = (gesperrteTrophaeen) => ({
  home: ['span#home-avatar.home-avatar „🚀“: nur Emoji'],
  'fortschritt (Trophäen)': ['span.fs-avatar „🚀“: nur Emoji', 'span.trophy-icon „🌟“: nur Emoji', ...gesperrteTrophaeen.slice(1).map((e) => `span.trophy-icon.trophy-locked „${e}“: nur Emoji`)],
  'fortschritt (Rekorde)': ['span.fs-avatar „🚀“: nur Emoji'],
  'mp-beitritt': ['span „💡“: nur Emoji'],
  'home (Spiele offen)': ['span#home-avatar.home-avatar „🚀“: nur Emoji'],
  'home (Duelle)': ['span#home-avatar.home-avatar „🚀“: nur Emoji'],
  results: ['span.ach-icon „🌟“: nur Emoji', 'span.ach-icon „📅“: nur Emoji'],
  'mp-leaderboard': ['span.rl-zeichen „⚡“: nur Emoji', 'td „🥇“: nur Emoji', 'td „🥈“: nur Emoji', 'span „📴“: nur Emoji', 'span.rl-zeichen „⚔️“: nur Emoji'],
});
// Inaktive Bedienelemente nimmt WCAG 1.4.3 aus. Marco (18.12.2026): „Hinweistexte ja, Knöpfe
// nein.“ Ausgenommen bleiben nur Knopfbeschriftungen (Regel in helfer/bild-kontrast.js): die
// gesperrten „Spielen“-Knöpfe, der Diamant-Kauf ohne genug XP und „Weiter“ ohne Zustimmung. Titel und Untertitel der
// gesperrten Knobel-Kachel sind Hinweistexte und werden auf home gemessen.
const ERWARTET_AUSGENOMMEN = {
  // „Weiter“ auf der Elternseite, solange die Häkchen fehlen
  'mp-beitritt': ['button#mp-eltern-weiter.btn.btn-primary „Weiter“: ausgenommen: inaktiv (WCAG 1.4.3)'],
  spiele: [
    'button.spielen-btn „Spielen“: ausgenommen: inaktiv (WCAG 1.4.3)',
    'button.spielen-btn „Spielen“: ausgenommen: inaktiv (WCAG 1.4.3)',
  ],
  settings: [
    'button#diamond-buy-btn.btn.btn-primary.btn-gesperrt „💎 Diamant kaufen (2“: ausgenommen: inaktiv (WCAG 1.4.3)',
  ],
};
// Zahl der gemessenen Texte je Bildschirm. Nur bei „Sterne“ steht in den Einstellungen ein
// Hinweis mehr („Sterne: der dunkle Sternenhimmel“). Die Zahl sichert, dass kein Text still aus
// der Messung fällt. Weicht sie ab, den Bildschirm ansehen und die Zahl bewusst anpassen.
const ERWARTET_GEPRUEFT = (wahl) => ({
  name: 4, klasse: 9, schuljahr: 9, defekt: 5, album: 81, dinos: 5, home: 22, einmaleins: 15, pm: 8, spiele: 15, settings: wahl === 'sterne' ? 62 : 61,
  stats: 28, 'fortschritt (Trophäen)': 106, 'fortschritt (Rekorde)': 116, 'mp-join': 7, 'mp-beitritt': 14, 'mp-join (abgelaufen)': 11, 'space-invader': 2,
  'home (Spiele offen)': 22, 'spiele (spielbar)': 17, 'game (Blitz, rote Restzeit)': 12, results: 18, 'mp-leaderboard': 25,
  'home (Duelle)': 24, 'mp-join (Duelle)': 30, 'mp-gruppe': 6, 'mp-challenge-send': 11, 'mp-vor': 13,
  'mp-duell (fertig)': 16, 'mp-duell (laedt)': 15, 'mp-duell (dran)': 16, 'mp-duell (null)': 15,
});

// Rangliste ohne Server: zwei Einträge, einer davon das Kind selbst (hervorgehobene Zeile),
// mit Umfang und Offline-Zeichen.
async function apiMock(page) {
  await page.route('**/api/**', (route) => {
    const u = new URL(route.request().url());
    const json = (obj) => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(obj) });
    if (u.pathname.startsWith('/api/leaderboard/')) {
      return json({ entries: [
        { nickname: 'Lina', score: 130, correct_count: 14, umfang: 'gross' },
        { nickname: 'Henry', score: 120, correct_count: 12, umfang: 'klein', offline_played: 1 },
      ] });
    }
    if (u.pathname === '/api/players') return json({ players: [{ nickname: 'Lina' }, { nickname: 'Ben' }, { nickname: 'Mia' }] });
    if (u.pathname === '/api/challenges/stand') {
      const vor = 7200, damals = Math.floor(new Date(2027, 2, 15, 12, 0) / 1000) - vor;
      const wartet = { challenged_nickname: 'Mia', created_at: damals };
      return json({ eingehend: [{ id: 'c1', challenger_nickname: 'Lina', seed: 1, seed_date: '2027-03-15', created_at: damals, reihen_config: { alleReihen: true, rechenart: 'mult' } }],
        ausgehend: [wartet, wartet, wartet], // drei offene: Mia ist gesperrt
        ergebnisse: [{ id: 'e1', challenged_nickname: 'Lina', status: 'completed', result: 'won', myCorrect: 12, theirCorrect: 9, myScore: 120, theirScore: 90, responded_at: damals, neu: true },
          { id: 'e2', challenged_nickname: 'Ben', status: 'declined', responded_at: damals, neu: true }] });
    }
    return json({ ok: true });
  });
}

// Auf kleinen Handys und in breiten Fenstern liegt das Bild anders hinter den Texten. „Sterne“ hat keins.
for (const [width, height] of [[390, 844], [320, 568], [734, 343], [1280, 720], [1366, 650]]) for (const wahl of ['tag', 'dino', 'nacht', ...(width === 390 ? ['sterne'] : [])]) {
  test.describe(`Kontrast im Thema ${wahl} bei ${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });

    test(`Kontrast im Thema ${wahl} bei ${width} × ${height}: alle Bildschirme nach WCAG 1.4.3 lesbar`, async ({ page }) => {
      test.setTimeout(90000);
      await apiMock(page);
      await stand(page, new Date(2027, 2, 15, 12, 0), { hintergrund: wahl });
      expect(await thema(page)).toBe(wahl);
      const fehler = {}, uebersprungen = {}, ausgenommen = {}, geprueft = {};
      const messe = async (s, wurzel) => {
        await expect(page.locator(wurzel)).toBeVisible();
        const r = await pruefeKontrast(page, wurzel);
        if (r.fehler.length) fehler[s] = r.fehler;
        if (r.uebersprungen.length) uebersprungen[s] = r.uebersprungen;
        if (r.ausgenommen.length) ausgenommen[s] = r.ausgenommen;
        geprueft[s] = r.geprueft;
      };

      for (const s of STATISCH) {
        // Space Invader ist ein eigener Bildschirm ohne „screen-“-Präfix.
        const wurzel = s === 'space-invader' ? '#space-invader' : `#screen-${s === 'mp-beitritt' ? 'mp-join' : s}`; // dieselbe Seite mit dem Formular
        await page.evaluate(({ s, wurzel }) => {
          if (s === 'space-invader') { document.querySelectorAll('.screen').forEach((x) => x.classList.remove('active')); document.querySelector(wurzel).classList.add('active'); }
          else if (s === 'schuljahr') zeigeWechselfrage({ von: 3, nach: 4 });
          else if (s === 'dinos') zeigeDinos();
          else { showScreen(s); if (s === 'settings') populateSettings(); }
        }, { s, wurzel });
        await messe(s, wurzel);
      }
      // Die Symbole in der Reihenfolge der Seite: erst „noch schaffen“, dann „Für später“.
      const gesperrteTrophaeen = await page.evaluate(() => Object.values(FortschrittLogic.trophaeen(state.achievements, inhalte().einmaleins)).flat().map((a) => a.icon));
      expect(gesperrteTrophaeen).toHaveLength(await page.evaluate(() => ACHIEVEMENTS.length));
      // „Mein Fortschritt“ mit offenen Klappen, einmal mit Trophäen, einmal mit Rekorden in allen Bereichen.
      // Eine Trophäe ist geschafft (goldene Karte), alle anderen Symbole sind gesperrt.
      await page.evaluate(() => {
        state.achievements = ['first'];
        [state.highScores, ...Object.values(state.pm)].forEach((p) => { p.blitzListe = [{ score: 9, datum: '05.12.2026' }, { score: 4, datum: null }]; });
        zeigeFortschritt('home');
      });
      await page.click('.fs-spaeter');
      await messe('fortschritt (Trophäen)', '#screen-fortschritt');
      await page.click('#fs-tab-rekorde');
      for (const k of await page.locator('.fs-mehr').all()) await k.click();
      await messe('fortschritt (Rekorde)', '#screen-fortschritt');
      await page.reload(); // der gespeicherte Stand kennt davon nichts

      // Spiele freigeschaltet: Karten .ready, Knobeln offen. Den Verlauf von .game-card.ready
      // überdeckt auf der Spiele-Seite „#spiele-karten .spiel-karte“ (Hintergrund --karte).
      await page.evaluate(() => {
        const st = JSON.parse(localStorage.getItem('henry_einmaleins'));
        Object.assign(st, { streak: 5, stars: 7, gameSecondsLeft: 90, lastRoundDate: new Date().toDateString() });
        localStorage.setItem('henry_einmaleins', JSON.stringify(st));
      });
      await page.reload();
      expect(await thema(page)).toBe(wahl);
      await messe('home (Spiele offen)', '#screen-home');
      await page.click('#kachel-spiele');
      await expect(page.locator('#spiele-karten .game-card.ready')).toHaveCount(3);
      await messe('spiele (spielbar)', '#screen-spiele');

      // Laufender Blitz in den letzten Sekunden: rote, pulsierende Restzeit.
      await page.evaluate(() => { state.settings.inputMode = 'tap'; state.blitzConfig.verdecken = 0; saveState(); showScreen('home'); });
      await page.click('#kachel-einmaleins');
      await page.click('#screen-einmaleins .mode-card.blitz');
      await page.click('#blitz-start-btn');
      await expect.poll(() => page.evaluate(() => !!(game.active && game.q))).toBe(true);
      const idx = await page.evaluate(() => game.q.choices.indexOf(game.q.ans));
      await page.click('#choice-' + idx);
      await expect.poll(() => page.evaluate(() => game.active && !game.answered)).toBe(true);
      await page.evaluate(() => { game.timeLeft = 9; zeigeRestzeit(); });
      await expect(page.locator('#game-timer.zeit-rot')).toBeVisible();
      await messe('game (Blitz, rote Restzeit)', '#screen-game');
      await page.evaluate(() => { game.timeLeft = 1; });
      await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 5000 });
      await messe('results', '#screen-results');

      // Wochen-Rangliste mit gemockten Daten.
      await page.evaluate(() => {
        state.mp = { ...(state.mp || {}), enabled: true, groupCode: 'MOCK-GROUP', nickname: 'Henry', token: 'mock', pendingUploads: [] };
        saveState();
        mpShowLeaderboard(null);
      });
      await expect(page.locator('#mp-leaderboard-body tr')).toHaveCount(2);
      await expect(page.locator('#mp-own-rank')).toHaveText('Du bist auf Platz #2');
      await messe('mp-leaderboard', '#screen-mp-leaderboard');

      // Duelle: Karte auf der Startseite mit Zahl, Seite „Gruppe“ mit allen Listen, Auswahl, davor und danach.
      await page.evaluate(() => showScreen('home'));
      await expect(page.locator('#mp-home-zahl')).toHaveText('3');
      await messe('home (Duelle)', '#screen-home');
      await page.click('#mp-home-card');
      await expect(page.locator('#duell-einladungen .dl')).toHaveCount(1);
      await messe('mp-join (Duelle)', '#screen-mp-join');
      await page.click('#mp-gruppe-karte');
      await messe('mp-gruppe', '#screen-mp-gruppe');
      await page.evaluate(() => showScreen('mp-challenge-send'));
      await expect(page.locator('#challenge-player-list button').nth(2)).toBeDisabled();
      await messe('mp-challenge-send', '#screen-mp-challenge-send');
      await page.locator('#challenge-player-list button').first().click();
      await messe('mp-vor', '#screen-mp-vor');
      for (const [art, e] of [['fertig', { result: 'won', myScore: 120, myCorrect: 9, theirScore: 90, theirCorrect: 9 }], ['laedt'], ['dran'], ['null']]) {
        await page.evaluate(([art, e]) => oeffneDuellSeite({ id: 'x', richtung: art === 'laedt' ? 'antwort' : 'neu', name: 'Ben', ich: 9, art, e },
          '<div class="du-lohn"><b>+90 XP</b><span>für deine Runde</span></div>'), [art, e]);
        await messe(`mp-duell (${art})`, '#screen-mp-duell');
      }
      // Anmeldung abgelaufen: Hinweis, Satz zur vergessenen PIN und „Gruppe verlassen“ gibt es nur hier.
      await page.evaluate(() => { state.mp.abgelaufen = true; showScreen('mp-join'); });
      await expect(page.locator('#mp-neu-anmelden')).toBeVisible();
      await messe('mp-join (abgelaufen)', '#screen-mp-join');

      const summe = Object.values(geprueft).reduce((a, b) => a + b, 0);
      test.info().annotations.push({ type: 'Kontrast', description: `${summe} Texte geprüft` });
      if (process.env.KONTRAST_LOG) console.log(`KONTRAST ${wahl} ${JSON.stringify({ geprueft, uebersprungen, ausgenommen, fehler })}`);
      expect.soft(geprueft, 'geprüfte Textelemente je Bildschirm').toEqual(ERWARTET_GEPRUEFT(wahl));
      expect.soft(uebersprungen, 'übersprungen (nur Emoji)').toEqual(ERWARTET_UEBERSPRUNGEN(gesperrteTrophaeen));
      expect.soft(ausgenommen, 'ausgenommen: inaktiv (WCAG 1.4.3)').toEqual(ERWARTET_AUSGENOMMEN);
      expect(fehler, 'Texte unter der Schwelle nach WCAG 1.4.3').toEqual({});
    });
  });
}

// Spielbildschirm direkt nach einer falschen Antwort (Marco, 18.12.2026): die vier Antwortknöpfe
// sind inaktiv, die eigene Antwort rot, die richtige grün. Ihre Zahlen sind Hinweistexte
// (HINWEIS_KNOEPFE in helfer/bild-kontrast.js) und werden gemessen. Die Uhr steht still, damit
// die Rückmeldung (4 s) während der Messung stehen bleibt; der Seed legt die Aufgabe fest.
const ERWARTET_NACH_FEHLER = { geprueft: 10, uebersprungen: [], ausgenommen: [] };
for (const wahl of ['tag', 'dino', 'nacht', 'sterne']) {
  test.describe(`Kontrast im Thema ${wahl}`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test(`Kontrast im Thema ${wahl}: Spielbildschirm nach falscher Antwort, Antwortknöpfe inaktiv, nach WCAG 1.4.3 lesbar`, async ({ page }) => {
      await page.clock.install({ time: new Date(2027, 2, 15, 12, 0) });
      await page.goto('/1x1-trainer/');
      const heute = (await heuteDerSeite(page)).toDateString();
      const profil = await profilDerSeite(page, 3);
      await page.evaluate(({ heute, profil, wahl }) => {
        const s = migrateState(defaultState());
        Object.assign(s, { name: 'Henry', profil, lastPlayDate: heute, changelogSeenVersion: '9.9' });
        Object.assign(s.settings, { hintergrund: wahl, inputMode: 'tap' });
        localStorage.setItem('henry_einmaleins', JSON.stringify(s));
      }, { heute, profil, wahl });
      await page.reload();
      expect(await thema(page)).toBe(wahl);
      await page.click('#kachel-einmaleins');
      await page.click('#screen-einmaleins .mode-card.training');
      await expect(page.locator('#start-training-btn')).toBeEnabled();
      await page.evaluate(() => initSeededRNG(4242));
      await page.click('#start-training-btn');
      await expect.poll(() => page.evaluate(() => !!(game.active && game.q && !game.answered))).toBe(true);
      const { falsch, richtig } = await page.evaluate(() => ({
        falsch: game.q.choices.findIndex((c) => c !== game.q.ans), richtig: game.q.choices.indexOf(game.q.ans),
      }));
      // Seed 4242 legt die Aufgabe fest (9 × 9, „81“ auf Knopf 3): fiele der Seed weg, würde das hier rot.
      expect({ falsch, richtig }).toEqual({ falsch: 0, richtig: 3 });
      await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 100);
      await page.click('#choice-' + falsch);
      await expect(page.locator('#choice-' + falsch)).toHaveClass(/\bwrong\b/);
      await expect(page.locator('#choice-' + richtig)).toHaveClass(/\bcorrect\b/);
      for (let i = 0; i < 4; i++) await expect(page.locator('#choice-' + i)).toBeDisabled();
      const r = await pruefeKontrast(page, '#screen-game');
      // Die Rückmeldung steht noch: die Messung lief im inaktiven Zustand.
      expect(await page.evaluate(() => game.answered)).toBe(true);
      for (let i = 0; i < 4; i++) await expect(page.locator('#choice-' + i)).toBeDisabled();
      if (process.env.KONTRAST_LOG) console.log(`KONTRAST-FEHLER ${wahl} ${JSON.stringify(r)}`);
      expect.soft({ geprueft: r.geprueft, uebersprungen: r.uebersprungen, ausgenommen: r.ausgenommen }, 'geprüft, übersprungen, ausgenommen').toEqual(ERWARTET_NACH_FEHLER);
      expect(r.fehler, 'Texte unter der Schwelle nach WCAG 1.4.3').toEqual([]);
    });
  });
}

// Sterne (Marco, 10.12.2026, Feedback Henry): ab Klasse 5 Standard, darunter Auto.
test('Klasse 5 ohne eigene Wahl: Sterne, auch mittags, dunkler Grund ohne Bild', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 5);
  expect(await thema(page)).toBe('sterne');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(13, 13, 43)');
  await expect(page.locator('#bg-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('#hintergrund-bild').textContent.trim() + document.querySelector('#hintergrund-bild svg')?.children.length)).toBe('0');
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  await expect(page.locator('#hintergrund-seg .seg-btn.active')).toHaveText('Sterne');
  await expect(page.locator('#hintergrund-hinweis')).toHaveText('Sterne: der dunkle Sternenhimmel');
});

test('Klasse 5: schon vor dem ersten Zeichnen Sterne (kein Aufblitzen)', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 5);
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { window.__ersteThema = document.documentElement.dataset.thema; }));
  await page.reload();
  expect(await page.evaluate(() => window.__ersteThema)).toBe('sterne');
});

test('Klasse 5 mit eigener Wahl Auto: mittags Tag', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), { hintergrund: 'auto' }, 5);
  expect(await thema(page)).toBe('tag');
});

test('Klasse 4 ohne eigene Wahl: Auto', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 4);
  expect(await thema(page)).toBe('tag');
});

test('Wechsel nach Klasse 5 ohne eigene Wahl: die Sterne kommen sofort', async ({ page }) => {
  await stand(page, new Date(2027, 2, 15, 12, 0), {}, 4);
  expect(await thema(page)).toBe('tag');
  await page.evaluate(() => { showScreen('settings'); populateSettings(); });
  await page.locator('.klasse-seg[data-klasse="5"]').click();
  expect(await thema(page)).toBe('sterne');
});
