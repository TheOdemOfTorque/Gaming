// Karte auf der Startseite und Seite „Mein Fortschritt“ (Spec „Schlanke Startseite Design“, F1 bis F21;
// Fälle SSB1 bis SSB28). Ersetzt rekorde.spec.js und rekorde-startseite.spec.js.
// SSB2 und SSB26 brauchen die echten Dateien von 2.19 und liefen einmal vor dem Pull Request. SSB24 steht in
// spielstand-sichern.spec.js, der Kontrast zu SSB17 in themen.spec.js, was ein Duell sendet in duell-vertrag.spec.js.
const { test, expect } = require('./fixtures');
const { frischerStart, klasseWaehlen, zuModus } = require('./helfer/start');
const { laeuft } = require('./helfer/runde-starten');

const KARTE = '#level-karte', SEITE = '#screen-fortschritt', FUSS = '#level-fuss';
const TROPHAEEN = '#fs-tab-trophaeen', REKORDE = '#fs-tab-rekorde';
const ZEILE = '#einmaleins-fortschritt';
const BEREICHE = ['plus', 'minus', 'quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche'];
const e = (score, datum = '05.12.2026') => ({ score, datum });

// Baut den Stand in der Seite um, speichert ihn und lädt neu, damit die App ihn wie beim Start liest.
async function stand(page, aendere, arg) {
  await page.evaluate(([f, a]) => { new Function('s', 'a', `(${f})(s, a)`)(state, a); saveState(); }, [aendere.toString(), arg]);
  await page.reload();
  await expect(page.locator('#screen-home')).toBeVisible();
}
const oeffne = async page => { await page.click(KARTE); await expect(page.locator(SEITE)).toHaveClass(/active/); };
const kasten = (page, b) => page.locator(`#fs-rekorde .fs-rek[data-bereich="${b}"]`);
async function klappeAuf(page, b) { await kasten(page, b).locator('.fs-mehr').click(); }
const liste = (page, b, art) => kasten(page, b).locator(`.fs-liste [data-art="${art}"] li`);
const gespeichert = page => page.evaluate(() => JSON.parse(localStorage.getItem('henry_einmaleins')));
const heute = page => page.evaluate(() => new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }));

// Startet eine Runde wie das Kind. Danach zählt `richtig`, das Ende kommt über den regulären Weg endGame.
async function runde(page, bereich, modus, richtig, { rechenart } = {}) {
  await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); showScreen('home'); });
  if (bereich === 'einmaleins') {
    await zuModus(page, modus);
    if (rechenart) await page.evaluate(([m, r]) => { state[m === 'blitz' ? 'blitzConfig' : 'turnierConfig'].rechenart = r; }, [modus, rechenart]);
    await page.click(modus === 'blitz' ? '#blitz-start-btn' : '#turnier-modal button:has-text("Los geht")');
  } else {
    await page.click(`#kachel-${bereich}`);
    await page.click(`#screen-pm .mode-card.${modus === 'blitz' ? 'pm-blitz' : 'pm-marathon'}`);
    await page.click('#pm-start');
  }
  await laeuft(page);
  await page.evaluate(([n, m]) => { game.correct = n; game.qCount = n; if (m === 'turnier') game.lives = 0; endGame(m === 'turnier' ? 'no-lives' : 'timeout'); }, [richtig, modus]);
  await expect(page.locator('#screen-results')).toHaveClass(/active/);
}

// Die Erklärung beim ersten Besuch eines Bereichs gilt als gesehen, sonst liegt sie über den Knöpfen.
async function starte(page, opt) {
  await frischerStart(page, opt);
  await page.evaluate(() => { Object.values(state.pm).forEach(p => { p.erklaert = true; }); saveState(); });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', r => r.fulfill({ status: 501, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"error":"nicht gemockt"}' }));
  await starte(page);
});

test.describe('Startseite und Einmaleins-Seite', () => {
  test('SSB1: Die Karte öffnet mit Maus, Rand, Fußzeile, Eingabe- und Leertaste die Trophäen', async ({ page }) => {
    await expect(page.locator(KARTE)).toHaveJSProperty('tagName', 'BUTTON');
    const { width, height } = await page.locator(KARTE).boundingBox();
    const wege = [() => page.click(KARTE), () => page.click(KARTE, { position: { x: 4, y: height / 2 } }), () => page.click(KARTE, { position: { x: width - 30, y: height - 12 } }),
      () => page.press(KARTE, 'Enter'), () => page.press(KARTE, 'Space')];
    for (const weg of wege) {
      await weg();
      await expect(page.locator(SEITE)).toHaveClass(/active/);
      await expect(page.locator(TROPHAEEN)).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#fs-trophaeen')).toBeVisible();
      await page.click(REKORDE); // zuletzt „Rekorde“: beim nächsten Öffnen trotzdem Trophäen
      await page.click(`${SEITE} .zurueck-oben`);
    }
  });

  const FUSSZEILEN = [
    ['nichts', 0, 0, 'Hier sammelst du Rekorde und Trophäen'], ['1 Rekord', 1, 0, '1 Rekord'], ['1 Trophäe', 0, 1, '1 Trophäe'],
    ['je 1', 1, 1, '1 Rekord1 Trophäe'], ['viele', 15, 21, '15 Rekorde21 Trophäen'], ['nur Trophäen', 0, 21, '21 Trophäen'],
  ];
  for (const [name, rekorde, trophaeen, text] of FUSSZEILEN) {
    test(`SSB3: Fußzeile: ${name}`, async ({ page }) => {
      await stand(page, (s, [r, t]) => {
        s.achievements = ACHIEVEMENTS.slice(0, t).map(a => a.id);
        const plaetze = [[s.highScores, 'blitz', 'blitzListe'], [s.highScores, 'turnier', 'marathonListe'],
          ...Object.values(s.pm).flatMap(p => [[p, 'blitzRekord', 'blitzListe'], [p, 'marathonRekord', 'marathonListe']])];
        plaetze.slice(0, r).forEach(([p, wert, l]) => { p[wert] = 7; p[l] = [{ score: 7, datum: '05.12.2026' }]; });
      }, [rekorde, trophaeen]);
      await expect(page.locator(FUSS)).toHaveText(text);
    });
  }

  test('SSB4: Nach der ersten Blitz-Runde in Plus stimmt die Fußzeile ohne Neuladen', async ({ page }) => {
    await runde(page, 'plus', 'blitz', 5);
    const n = await page.evaluate(() => state.achievements.length);
    expect(n).toBeGreaterThan(0);
    await page.click('#screen-results .zurueck-oben');
    await page.click('#screen-pm .zurueck-oben');
    await expect(page.locator(FUSS)).toHaveText(`1 Rekord${n} ${n === 1 ? 'Trophäe' : 'Trophäen'}`);
  });

  test('SSB5, SSB6: Eine Zeile auf der Einmaleins-Seite, „Zurück“ führt dorthin, woher das Kind kam', async ({ page }) => {
    await expect(page.locator('#screen-home .fortschritt-zeile')).toHaveCount(0);
    const zurueck = () => page.click(`${SEITE} .zurueck-oben`);
    await oeffne(page); await zurueck();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
    await page.click('#kachel-einmaleins');
    await expect(page.locator('#screen-einmaleins .fortschritt-zeile .zeile-name')).toHaveText(['Reihen-Power', 'Rekorde und Trophäen']);
    await expect(page.locator(ZEILE)).toContainText('Alles, was du geschafft hast');
    await page.click(ZEILE);
    await expect(page.locator(TROPHAEEN)).toHaveAttribute('aria-selected', 'true');
    await zurueck();
    await expect(page.locator('#screen-einmaleins')).toHaveClass(/active/);
    await page.click('#screen-einmaleins .zurueck-oben');
    await oeffne(page); await zurueck();
    await expect(page.locator('#screen-home')).toHaveClass(/active/);
  });
});

test.describe('Mein Fortschritt', () => {
  test('SSB7: Level, Balken und Satz', async ({ page }) => {
    const faelle = [[0, 1, 'Noch 200 XP bis 🌟 Lehrling', '0%'], [199, 1, 'Noch 1 XP bis 🌟 Lehrling', '99.5%'], [200, 2, 'Noch 300 XP bis 📚 Schüler', '0%'],
      [3110, 7, 'Noch 690 XP bis 🗡️ Mathe-Krieger', '31%'], [6499, 9, 'Noch 1 XP bis 👑 Rechen-Legende', null],
      [6500, 10, 'Du hast das höchste Level erreicht!', '100%'], [9000, 10, 'Du hast das höchste Level erreicht!', '100%']];
    for (const [xp, level, satz, breite] of faelle) {
      await page.evaluate(x => { state.xp = x; state.streak = 1; state.diamonds = 2; showScreen('home'); }, xp);
      await oeffne(page);
      const kopf = page.locator('#fs-level');
      await expect(kopf.locator('.fs-stufe')).toHaveText(`Level ${level} von 10`);
      await expect(kopf.locator('.fs-weiter')).toHaveText(satz);
      if (breite) expect(await kopf.locator('.xp-fill').evaluate(el => el.style.width)).toBe(breite);
      await expect(kopf.locator('.fs-zwei')).toContainText('1 Tag');
      await expect(kopf.locator('.fs-zwei')).toContainText('💎 2');
    }
  });

  for (const [klasse, spaeter] of [[1, 26], [3, 11], [5, 0]]) {
    test(`SSB8: Trophäen in Klasse ${klasse}, ohne und mit einer erreichten`, async ({ page }) => {
      await starte(page, { klasse });
      const gruppen = page.locator('#fs-trophaeen h2');
      const karten = sel => page.locator(`#fs-trophaeen ${sel}`);
      const pruefe = async (geschafft) => {
        await expect(gruppen).toHaveText(geschafft ? ['Geschafft', 'Das kannst du noch schaffen'] : ['Diese Trophäen kannst du sammeln']);
        await expect(karten('.trophy-card.unlocked')).toHaveCount(geschafft);
        await expect(karten('.trophy-card')).toHaveCount(45);
        await expect(karten('.trophy-card:visible')).toHaveCount(45 - spaeter);
        await expect(karten('.fs-spaeter')).toHaveCount(spaeter ? 1 : 0);
        if (!spaeter) return;
        await expect(karten('.fs-spaeter')).toContainText(`Für später (${spaeter})`);
        await expect(karten('.fs-spaeter')).toHaveAttribute('aria-expanded', 'false');
        await karten('.fs-spaeter').click();
        await expect(karten('.fs-spaeter')).toHaveAttribute('aria-expanded', 'true');
        await expect(karten('.trophy-card:visible')).toHaveCount(45);
      };
      await oeffne(page); await pruefe(0);
      await page.evaluate(() => { state.achievements = ['first']; showScreen('home'); });
      await oeffne(page); await pruefe(1);
    });
  }

  test('SSB8, F9: Sind alle Trophäen geschafft, gibt es nur „Geschafft“', async ({ page }) => {
    await stand(page, s => { s.achievements = ACHIEVEMENTS.map(a => a.id); });
    await oeffne(page);
    await expect(page.locator('#fs-trophaeen h2')).toHaveText(['Geschafft']);
    await expect(page.locator('#fs-trophaeen .fs-spaeter')).toHaveCount(0);
  });

  test('SSB9: Schaltet ein Kind in Klasse 1 das Einmaleins frei, schrumpft „Für später“', async ({ page }) => {
    await starte(page, { klasse: 1 });
    await oeffne(page);
    await expect(page.locator('.fs-spaeter')).toContainText('(26)');
    await stand(page, s => { s.profil.zusatz = ['einmaleins']; });
    await oeffne(page);
    await expect(page.locator('.fs-spaeter')).toContainText('(19)');
  });

  test('SSB10: Die drei Einmaleins-Trophäen nennen das Einmaleins und passen bei 320 Pixeln', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await oeffne(page);
    for (const text of ['Die ersten 10 Aufgaben im Einmaleins-Marathon ohne Fehler', '30 oder mehr richtig im Einmaleins-Blitz', '50 oder mehr richtig im Einmaleins-Blitz']) {
      const d = page.locator('.trophy-desc', { hasText: text });
      await expect(d).toBeVisible();
      expect(await d.evaluate(el => el.scrollWidth <= el.clientWidth && el.closest('.trophy-card').scrollWidth <= el.closest('.trophy-card').clientWidth)).toBe(true);
    }
  });

  test('SSB11: Die Blitz-Trophäen gibt es nur im Einmaleins', async ({ page }) => {
    const hat = () => page.evaluate(() => ['blitz30', 'blitz50'].filter(id => state.achievements.includes(id)));
    await runde(page, 'plus', 'blitz', 50); expect(await hat()).toEqual([]);
    await runde(page, 'einmaleins', 'blitz', 29); expect(await hat()).toEqual([]);
    await runde(page, 'einmaleins', 'blitz', 30); expect(await hat()).toEqual(['blitz30']);
    await runde(page, 'einmaleins', 'blitz', 50); expect(await hat()).toEqual(['blitz30', 'blitz50']);
  });

  test('SSB12: Eine unbekannte Trophäe zählt nirgends', async ({ page }) => {
    await stand(page, s => { s.achievements = ['first', 'gibtesnicht', 'games10']; });
    await expect(page.locator(FUSS)).toHaveText('2 Trophäen');
    await oeffne(page);
    await expect(page.locator(TROPHAEEN)).toHaveText('Trophäen 2');
    await expect(page.locator('#fs-trophaeen .trophy-card.unlocked')).toHaveCount(2);
  });

  test('SSB13: Rekorde nach Bereichen, auch in der Klasse ausgeblendete', async ({ page }) => {
    await starte(page, { klasse: 1 });
    await stand(page, (s, l) => {
      Object.assign(s.highScores, { blitz: 9, turnier: 9, blitzListe: l, marathonListe: l });
      Object.assign(s.pm.brueche, { blitzRekord: 9, marathonRekord: 9, blitzListe: l, marathonListe: l });
      Object.assign(s.pm.minus, { blitzRekord: 9, blitzListe: l });
    }, [e(9), e(4)]);
    await oeffne(page);
    await expect(page.locator(REKORDE)).toHaveText('Rekorde 5');
    await page.click(REKORDE);
    await expect(page.locator('#fs-rekorde .fs-rek-name')).toHaveText(['Einmaleins', 'Minus', 'Brüche']);
    await expect(kasten(page, 'minus').locator('.fs-werte > *')).toHaveText(['9⚡ Blitz', 'noch offen🏃 Marathon']);
    await klappeAuf(page, 'minus');
    await expect(liste(page, 'minus', 'blitz')).toHaveText(['9 richtig05.12.2026', '4 richtig05.12.2026']);
    await expect(kasten(page, 'minus').locator('.fs-liste [data-art="marathon"]')).toHaveCount(0);
    await expect(kasten(page, 'einmaleins').locator('.fs-liste')).toBeHidden(); // nur der angetippte Kasten geht auf
  });

  test('SSB14: Ohne Rekord steht ein Hinweis', async ({ page }) => {
    await oeffne(page); await page.click(REKORDE);
    await expect(page.locator('#fs-rekorde')).toHaveText('Noch keine RekordeSpiel eine Runde Blitz oder Marathon. Dein bester Wert steht dann hier.');
  });

  test('SSB15, F20: „früher“ statt fehlendem oder unbrauchbarem Datum', async ({ page }) => {
    await stand(page, s => { Object.assign(s.pm.minus, { blitzRekord: 33, blitzListe: [{ score: 33, datum: null }, { score: 21, datum: '27.12.2026' }, { score: 20, datum: 5 }, { score: 12 }] }); });
    await oeffne(page); await page.click(REKORDE); await klappeAuf(page, 'minus');
    await expect(liste(page, 'minus', 'blitz')).toHaveText(['33 richtigfrüher', '21 richtig27.12.2026', '20 richtigfrüher', '12 richtigfrüher']);
    await expect(page.locator(SEITE)).not.toContainText(/null|undefined|NaN/);
  });

  test('SSB16: Mit der Tastatur bleibt der Fokus auf dem Knopf', async ({ page }) => {
    await starte(page, { klasse: 1 });
    await stand(page, (s, l) => { Object.assign(s.pm.plus, { blitzRekord: 9, blitzListe: l }); }, [e(9)]);
    await oeffne(page);
    const klappe = async (sel, taste) => {
      const k = page.locator(sel);
      await k.focus();
      for (const offen of ['true', 'false']) {
        await page.keyboard.press(taste);
        await expect(k).toHaveAttribute('aria-expanded', offen);
        await expect(k).toBeFocused();
      }
    };
    await klappe('#fs-trophaeen .fs-spaeter', 'Enter');
    await page.locator(REKORDE).focus();
    await page.keyboard.press('Space');
    await expect(page.locator(REKORDE)).toBeFocused();
    await expect(page.locator(REKORDE)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(TROPHAEEN)).toHaveAttribute('aria-selected', 'false');
    await expect(page.locator('#fs-trophaeen')).toBeHidden();
    await klappe('#fs-rekorde .fs-mehr', 'Space');
    await expect(page.locator('#fs-rekorde .fs-mehr')).toHaveAccessibleDescription('Plus');
    await page.locator(REKORDE).focus();
    for (const [taste, ziel] of [['ArrowLeft', TROPHAEEN], ['ArrowRight', REKORDE], ['ArrowRight', TROPHAEEN]]) {
      await page.keyboard.press(taste);
      await expect(page.locator(ziel)).toBeFocused();
      await expect(page.locator(ziel)).toHaveAttribute('aria-selected', 'true');
    }
  });

  for (const [width, height] of [[320, 568], [390, 760], [734, 343], [1100, 800]]) {
    test(`SSB17: ${width} × ${height}: nichts läuft seitlich über, „Zurück“ ist sofort zu sehen`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await starte(page, { klasse: 1 });
      await stand(page, (s, l) => {
        s.xp = 6499; s.streak = 365; s.diamonds = 12;
        Object.assign(s.highScores, { blitz: 1234, turnier: 1234, blitzListe: l, marathonListe: l });
        Object.values(s.pm).forEach(p => Object.assign(p, { blitzRekord: 1234, marathonRekord: 1234, blitzListe: l, marathonListe: l }));
        s.achievements = ACHIEVEMENTS.slice(0, 12).map(a => a.id);
      }, [1234, 1233, 1232, 1231, 1230].map(n => e(n)));
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.locator(KARTE).evaluate(el => el.click());
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator(`${SEITE} .zurueck-oben`)).toBeInViewport({ ratio: 1 });
      await page.locator('.fs-spaeter').click();
      const breit = () => page.evaluate(() => [...document.querySelectorAll('#screen-fortschritt *')].filter(el => el.offsetParent && el.getBoundingClientRect().right > innerWidth + 0.5).map(el => el.className || el.tagName));
      expect(await breit()).toEqual([]);
      await page.click(REKORDE);
      for (const k of await page.locator('.fs-mehr').all()) await k.click();
      expect(await breit()).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.click(`${SEITE} .zurueck-oben`);
      const karte = await page.locator(KARTE).boundingBox();
      expect(karte.x + karte.width).toBeLessThanOrEqual(width);
      const pfeil = await page.locator(`${FUSS} i`).boundingBox();
      expect(pfeil.x + pfeil.width).toBeLessThanOrEqual(karte.x + karte.width - 10);
    });
  }
});

test.describe('Runden und Spielstand', () => {
  for (const b of ['einmaleins', ...BEREICHE]) {
    test(`SSB18: ${b}: Blitz und Marathon stehen mit Datum in der Liste`, async ({ page }) => {
      await runde(page, b, 'blitz', 6);
      await runde(page, b, 'turnier', 4);
      const tag = await heute(page);
      await page.reload();
      await oeffne(page); await page.click(REKORDE); await klappeAuf(page, b);
      await expect(liste(page, b, 'blitz')).toHaveText([`6 richtig${tag}`]);
      await expect(liste(page, b, 'marathon')).toHaveText([`4 richtig${tag}`]);
      await expect(page.locator('#fs-rekorde .fs-rek')).toHaveCount(1);
    });
  }

  test('SSB18: Ein Marathon mit echten Antworten bis zum letzten Leben', async ({ page }) => {
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
    await zuModus(page, 'turnier');
    await page.click('#turnier-modal button:has-text("Los geht")');
    for (const richtig of [true, true, false, false, false]) {
      await laeuft(page);
      await page.click('#choice-' + await page.evaluate(r => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex(c => c !== game.q.ans)), richtig));
    }
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 10000 });
    expect((await gespeichert(page)).highScores.marathonListe.map(x => x.score)).toEqual([2]);
  });

  test('F13: Sechs Runden ergeben die besten fünf', async ({ page }) => {
    for (const n of [10, 12, 9, 15, 11, 8]) await runde(page, 'plus', 'blitz', n);
    await page.evaluate(() => showScreen('home'));
    await oeffne(page); await page.click(REKORDE); await klappeAuf(page, 'plus');
    await expect(liste(page, 'plus', 'blitz').locator('b')).toHaveText(['15 richtig', '12 richtig', '11 richtig', '10 richtig', '9 richtig']);
  });

  test('SSB19: Kein Eintrag bei 0 Richtigen, „Runde beenden“ und abgebrochenem Blitz', async ({ page }) => {
    await runde(page, 'plus', 'blitz', 0);
    await runde(page, 'plus', 'turnier', 0);
    for (const m of ['pm-marathon', 'pm-blitz']) {
      await page.evaluate(() => showScreen('home'));
      await page.click('#kachel-plus'); await page.click(`#screen-pm .mode-card.${m}`); await page.click('#pm-start');
      await laeuft(page);
      await page.evaluate(() => { game.correct = 6; });
      await page.click('#runde-beenden-btn');
    }
    const p = (await gespeichert(page)).pm.plus;
    expect([p.blitzListe, p.marathonListe, p.blitzRekord, p.marathonRekord]).toEqual([[], [], 0, 0]);
    // Das Einmaleins hat in endGame einen eigenen Zweig.
    for (const m of ['blitz', 'turnier']) {
      await page.evaluate((modus) => startGame(modus), m);
      await laeuft(page);
      await page.evaluate(() => { game.correct = 6; });
      await page.click('#runde-beenden-btn');
    }
    const h = (await gespeichert(page)).highScores;
    expect([h.blitzListe, h.marathonListe, h.blitz, h.turnier]).toEqual([[], [], 0, 0]);
  });

  test('SSB20: Ein unterbrochener Marathon ergibt einen Eintrag mit der Gesamtzahl', async ({ page }) => {
    await page.evaluate(() => { state.settings.inputMode = 'tap'; saveState(); });
    await page.click('#kachel-plus'); await page.click('#screen-pm .mode-card.pm-marathon'); await page.click('#pm-start');
    const antworte = async richtig => {
      await laeuft(page);
      await page.click('#choice-' + await page.evaluate(r => (r ? game.q.choices.indexOf(game.q.ans) : game.q.choices.findIndex(c => c !== game.q.ans)), richtig));
    };
    await antworte(true); await antworte(true); await laeuft(page);
    await page.click('#pause-btn'); await page.click('#spaeter-btn');
    await page.reload();
    await page.click('#marathon-weiter-btn');
    if (await page.locator('#weiter-btn').isVisible()) await page.click('#weiter-btn');
    await antworte(true);
    for (let i = 0; i < 3; i++) await antworte(false);
    await expect(page.locator('#screen-results')).toHaveClass(/active/, { timeout: 10000 });
    expect((await gespeichert(page)).pm.plus.marathonListe.map(x => x.score)).toEqual([3]);
  });

  test('SSB21: Stand aus 2.19 mit Bestwert 33, danach 20 und 40', async ({ page }) => {
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('henry_einmaleins'));
      s._version = 20; Object.values(s.pm).forEach(p => { delete p.blitzListe; delete p.marathonListe; }); s.pm.minus.blitzRekord = 33;
      localStorage.setItem('henry_einmaleins', JSON.stringify(s));
    });
    await page.reload();
    await expect(page.locator(FUSS)).toHaveText('1 Rekord');
    await runde(page, 'minus', 'blitz', 20);
    await runde(page, 'minus', 'blitz', 40);
    const tag = await heute(page);
    await page.evaluate(() => showScreen('home'));
    await oeffne(page); await page.click(REKORDE); await klappeAuf(page, 'minus');
    await expect(liste(page, 'minus', 'blitz')).toHaveText([`40 richtig${tag}`, '33 richtigfrüher', `20 richtig${tag}`]);
  });

  test('SSB22, SSB23: „Rekorde zurücksetzen“ und „Alle Daten zurücksetzen“', async ({ page }) => {
    await stand(page, (s, l) => {
      Object.assign(s.highScores, { blitz: 9, turnier: 9, blitzListe: l, marathonListe: l });
      Object.values(s.pm).forEach(p => Object.assign(p, { blitzRekord: 9, marathonRekord: 9, blitzListe: l, marathonListe: l }));
      s.xp = 700; s.achievements = ['first', 'games10'];
    }, [e(9), e(4)]);
    await expect(page.locator(FUSS)).toHaveText('16 Rekorde2 Trophäen');
    const vorher = await gespeichert(page);
    const zurueck = page.locator('#screen-settings button', { hasText: 'Rekorde zurücksetzen' });
    await page.click('#screen-home .home-zahnrad');
    page.once('dialog', d => d.dismiss());
    await zurueck.click();
    expect(await gespeichert(page)).toEqual(vorher);
    page.once('dialog', d => { expect(d.message()).toBe('Rekorde wirklich zurücksetzen?'); d.accept(); });
    await zurueck.click();
    await page.reload();
    await expect(page.locator(FUSS)).toHaveText('2 Trophäen');
    const s = await gespeichert(page);
    expect([s.highScores.blitzListe, s.highScores.marathonListe, s.highScores.blitz, s.highScores.turnier]).toEqual([[], [], 0, 0]);
    Object.values(s.pm).forEach(p => expect([p.blitzListe, p.marathonListe, p.blitzRekord, p.marathonRekord]).toEqual([[], [], 0, 0]));
    expect([s.xp, s.achievements]).toEqual([700, ['first', 'games10']]);
    page.once('dialog', d => d.accept());
    await page.evaluate(() => resetAll());
    await page.fill('#name-input', 'Test');
    await page.click('button:has-text("Los geht")');
    await klasseWaehlen(page);
    await expect(page.locator(FUSS)).toHaveText('Hier sammelst du Rekorde und Trophäen');
  });

  test('SSB25: Text aus dem Gerätespeicher wird nie zu HTML', async ({ page }) => {
    await stand(page, s => {
      const x = '<img src=x onerror="window.__xss=1">';
      const l = [{ score: 9, datum: x, rechenart: x, reihen: [x], inputType: x }];
      s.achievements = [x, 'first'];
      Object.assign(s.highScores, { blitz: 9, turnier: 9, blitzListe: l, marathonListe: l });
      Object.assign(s.pm.plus, { blitzRekord: 9, marathonRekord: 9, blitzListe: l, marathonListe: l });
    });
    await oeffne(page); await page.click(REKORDE);
    for (const k of await page.locator('.fs-mehr').all()) await k.click();
    await expect(liste(page, 'plus', 'blitz')).toHaveText(['9 richtig<img src=x onerror="window.__xss=1">']);
    expect(await page.evaluate(() => [window.__xss, document.querySelectorAll('img[src="x"]').length])).toEqual([undefined, 0]);
  });

  test('SSB27: „Neuer Rekord“ nur bei einem höheren Wert, Bereichsseite und Blitz-Dialog stimmen', async ({ page }) => {
    const neu = page.locator('#screen-results', { hasText: 'Neuer Rekord' });
    for (const [b, m, rechenart] of [['plus', 'blitz'], ['plus', 'turnier'], ['einmaleins', 'blitz', 'mult'], ['einmaleins', 'blitz', 'div'], ['einmaleins', 'blitz', 'gemischt']]) {
      await runde(page, b, m, 10, { rechenart });
      for (const [n, erwartet] of [[10, 0], [9, 0], [11, 1]]) {
        await runde(page, b, m, n, { rechenart });
        await expect(neu, `${b} ${m} ${rechenart || ''} ${n}`).toHaveCount(erwartet);
      }
    }
    // Im Einmaleins-Marathon zählt der gleiche Wert schon in 2.19 als neuer Rekord.
    for (const [n, erwartet] of [[10, 1], [10, 1], [9, 0], [11, 1]]) {
      await runde(page, 'einmaleins', 'turnier', n);
      await expect(neu, `Einmaleins-Marathon ${n}`).toHaveCount(erwartet);
    }
    await page.evaluate(() => { state.blitzConfig.rechenart = 'mult'; showScreen('home'); });
    await zuModus(page, 'blitz');
    await page.click('#blitz-modal .btn-secondary');
    await expect(page.locator('#blitz-rekord-label')).toHaveText('🏆 Rekord: 11 (×)');
    await page.evaluate(() => showScreen('home'));
    await page.click('#kachel-plus');
    await expect(page.locator('#pm-marathon-rekord')).toHaveText('🏆 Rekord: 11');
    expect(await page.evaluate(() => [state.highScores.blitz, state.highScores.blitzDiv, state.highScores.blitzGemischt, state.pm.plus.blitzRekord])).toEqual([11, 11, 11, 11]);
  });

  test('SSB28: Die Listen gehen nicht an den Server', async ({ page }) => {
    const koerper = [];
    page.on('request', r => { if (r.url().includes('/api/') && r.postData()) koerper.push(r.postData()); });
    await stand(page, s => { Object.assign(s.mp, { enabled: true, groupCode: 'MOCK', nickname: 'Test', token: 'mock', pendingUploads: [] }); });
    await runde(page, 'plus', 'blitz', 6);
    await expect.poll(() => koerper.length).toBeGreaterThan(0);
    expect(koerper.join()).not.toMatch(/blitzListe|marathonListe/);
  });
});
