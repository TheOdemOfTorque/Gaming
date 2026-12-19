const { test, expect } = require('./fixtures');
const { heuteDerSeite, profilDerSeite } = require('./helfer/start');
const { bildKontrastBereit, HINWEIS_KNOEPFE } = require('./helfer/bild-kontrast');

// Gegenproben für das Messwerkzeug helfer/bild-kontrast.js: je Regel ein guter Fall (kein
// Fehler) und ein schlechter Fall (Fehler). Die Proben liegen in #probe auf der echten
// Startseite im Thema Nacht, also über dem echten Hintergrundmotiv.
test.use({ viewport: { width: 390, height: 844 }, autoThema: null });

async function startseiteNacht(page) {
  await page.clock.setFixedTime(new Date(2027, 2, 15, 12, 0));
  await page.goto('/1x1-trainer/');
  const heute = (await heuteDerSeite(page)).toDateString();
  const profil = await profilDerSeite(page, 3);
  await page.evaluate(({ heute, profil }) => {
    const s = migrateState(defaultState());
    Object.assign(s, { name: 'Henry', profil, lastPlayDate: heute, changelogSeenVersion: '9.9' });
    s.settings.hintergrund = 'nacht';
    localStorage.setItem('henry_einmaleins', JSON.stringify(s));
  }, { heute, profil });
  await page.reload();
  await bildKontrastBereit(page);
}

// Legt html in #probe auf der Startseite an und misst alles darin.
async function probe(page, html) {
  return page.evaluate((html) => {
    document.getElementById('probe')?.remove();
    const d = document.createElement('div');
    d.id = 'probe';
    d.innerHTML = html;
    document.getElementById('screen-home').appendChild(d);
    return window.__bildKontrast.pruefeBereich('#probe');
  }, html);
}

const WEISS = 'background:#ffffff;';
// #777777 auf Weiß: 4,48:1, also knapp unter 4,5 und über 3.
const GRAU = 'color:#777777;';

test.beforeEach(async ({ page }) => { await startseiteNacht(page); });

test('Schwelle: normaler Text braucht 4,5:1, großer 3:1', async ({ page }) => {
  const r = await probe(page, `
    <div style="${WEISS}${GRAU}font-size:16px;font-weight:400" id="klein">klein</div>
    <div style="${WEISS}${GRAU}font-size:19px;font-weight:400" id="mittel">mittel</div>
    <div style="${WEISS}${GRAU}font-size:19px;font-weight:700" id="fett">fett</div>
    <div style="${WEISS}${GRAU}font-size:24px;font-weight:400" id="gross">gross</div>`);
  expect(r.fehler).toEqual(['div#klein „klein“ 4.48 < 4.5', 'div#mittel „mittel“ 4.48 < 4.5']);
  expect(r.geprueft).toBe(4);
});

test('inaktive Bedienelemente: Hinweistexte in Kacheln gemessen, Knopfbeschriftungen ausgenommen, aktive gemessen', async ({ page }) => {
  // Regel aus helfer/bild-kontrast.js (Marco, 18.12.2026: „Hinweistexte ja, Knöpfe nein.“):
  // zwei oder mehr Texte im inaktiven Element sind Hinweistexte, ein einzelner ist die
  // Beschriftung des Knopfs. #dddddd auf Weiß: 1,36:1.
  const blass = `${WEISS}color:#dddddd`;
  const r = await probe(page, `
    <button disabled style="${blass}" id="kachel"><span id="titel">Knobeln</span><span id="hinweis">Erst ein Training</span></button>
    <div aria-disabled="true" style="${blass}" id="karte"><div id="k-titel">Lumo</div><div id="k-hinweis">Noch 3 Tage</div></div>
    <button disabled style="${blass}" id="spielen">Spielen</button>
    <div aria-disabled="true" style="${blass}"><span id="aria">aria</span></div>
    <button disabled style="${blass}" id="kaufen"><span id="schloss">🔒</span>Kaufen</button>
    <button style="${blass}" id="an">an</button>`);
  expect(r.fehler).toEqual([
    'span#titel „Knobeln“ 1.36 < 4.5',
    'span#hinweis „Erst ein Training“ 1.36 < 4.5',
    'div#k-titel „Lumo“ 1.36 < 4.5',
    'div#k-hinweis „Noch 3 Tage“ 1.36 < 4.5',
    'button#an „an“ 1.36 < 4.5',
  ]);
  // Emoji allein zählt nicht als zweiter Text: „Kaufen“ bleibt Knopfbeschriftung.
  expect(r.ausgenommen).toEqual([
    'button#spielen „Spielen“: ausgenommen: inaktiv (WCAG 1.4.3)',
    'span#aria „aria“: ausgenommen: inaktiv (WCAG 1.4.3)',
    'button#kaufen „🔒Kaufen“: ausgenommen: inaktiv (WCAG 1.4.3)',
    'span#schloss „🔒“: ausgenommen: inaktiv (WCAG 1.4.3)',
  ]);
  expect(r.geprueft).toBe(5);
  expect(await page.evaluate(() => ['titel', 'spielen', 'an'].map((id) => window.__bildKontrast.inaktivRolle(document.getElementById(id)))))
    .toEqual(['hinweis', 'knopf', null]);
});

test('inaktive Einzeltext-Knöpfe aus HINWEIS_KNOEPFE: gemessen; derselbe Knopf ohne Listeneintrag: ausgenommen', async ({ page }) => {
  const blass = `${WEISS}color:#dddddd`;
  const html = `
    <button disabled style="${blass}" id="start-training-btn">Reihe wählen</button>
    <button disabled class="choice-btn" style="${blass}" id="antwort">7</button>
    <button disabled style="${blass}" id="anders">7</button>`;
  // Mit der Liste des Helfers: Start-Knopf und Antwortknopf sind Hinweistexte (die
  // Antwortknöpfe haben 1,8rem, also großer Text mit Schwelle 3), der dritte Knopf nicht.
  expect(HINWEIS_KNOEPFE).toEqual(['#start-training-btn', '.choice-btn']);
  const mit = await probe(page, html);
  expect(mit.fehler).toEqual([
    'button#start-training-btn „Reihe wählen“ 1.36 < 4.5',
    'button#antwort.choice-btn „7“ 1.36 < 3',
  ]);
  expect(mit.ausgenommen).toEqual(['button#anders „7“: ausgenommen: inaktiv (WCAG 1.4.3)']);
  // Dieselben Knöpfe mit leerer Liste: alle drei sind Knopfbeschriftungen.
  await page.evaluate(() => { delete window.__bildKontrast; });
  await bildKontrastBereit(page, []);
  const ohne = await probe(page, html);
  expect(ohne.fehler).toEqual([]);
  expect(ohne.ausgenommen).toEqual([
    'button#start-training-btn „Reihe wählen“: ausgenommen: inaktiv (WCAG 1.4.3)',
    'button#antwort.choice-btn „7“: ausgenommen: inaktiv (WCAG 1.4.3)',
    'button#anders „7“: ausgenommen: inaktiv (WCAG 1.4.3)',
  ]);
});

test('Hintergrundmotiv: Text ohne deckenden Grund über dem Mond fällt auf, mit Grund oder oben nicht', async ({ page }) => {
  // Mond im Motiv Nacht: Kreis um (312, 705), Radius 44, im Viewport 390 × 844 an derselben Stelle.
  const fest = 'position:fixed;left:280px;width:60px;font-size:16px;color:#dcdcfa;z-index:5';
  const r = await probe(page, `
    <div style="${fest};top:690px" id="ueber">Mond</div>
    <div style="${fest};top:690px;background:#2b2b7c" id="gedeckt">Mond</div>
    <div style="${fest};top:20px" id="oben">oben</div>`);
  expect(r.fehler).toHaveLength(1);
  expect(r.fehler[0]).toMatch(/^div#ueber „Mond“ 1\.\d\d < 4\.5 \(über Hintergrundbild\)$/);
  expect(r.geprueft).toBe(3);
});

test('Animation der Deckkraft: der ungünstigste Keyframe zählt', async ({ page }) => {
  // #e53935 auf Weiß: 4,2:1 bei voller Deckkraft (großer Text, Schwelle 3), bei 0,5 deutlich darunter.
  const gross = `${WEISS}color:#e53935;font-size:30px;`;
  const r = await probe(page, `
    <div style="${gross}" id="ruhig">9</div>
    <div style="${WEISS}"><div style="${gross}animation:pulse 0.5s infinite alternate" id="pulsiert">9</div></div>`);
  expect(r.fehler).toHaveLength(1);
  expect(r.fehler[0]).toMatch(/^div#pulsiert „9“ [12]\.\d\d < 3$/);
  expect(r.uebersprungen).toEqual([]);
});

test('Animation von Farben: gemeldet, nicht still gemessen', async ({ page }) => {
  await page.addStyleTag({ content: '@keyframes probeFarbe { from { color: #000; } to { color: #fff; } }' });
  const r = await probe(page, `<div style="${WEISS}animation:probeFarbe 1s infinite" id="bunt">bunt</div>`);
  expect(r.uebersprungen).toEqual(['div#bunt „bunt“: Animation von Farbe an div#bunt (probeFarbe)']);
});

test('position:fixed: sichtbare Texte werden gemessen (offsetParent wäre null)', async ({ page }) => {
  const r = await probe(page, `<div style="position:fixed;top:0;left:0;${WEISS}color:#dddddd" id="fest">fest</div>`);
  expect(await page.evaluate(() => document.getElementById('fest').offsetParent)).toBeNull();
  expect(r.fehler).toEqual(['div#fest „fest“ 1.36 < 4.5']);
});

test('Farbschreibweisen: transparent wird gelesen, unbekannte führen zu einem Fehler', async ({ page }) => {
  // Schwarze Schrift auf Verlauf von transparent (über Weiß) nach Weiß: richtig gelesen 21:1.
  // Läse das Werkzeug transparent als Schwarz, stünde Schwarz auf Schwarz (1:1).
  const gut = await probe(page, `
    <div style="${WEISS}"><div style="background-image:linear-gradient(transparent, rgb(255, 255, 255));color:#000000" id="verlauf">Verlauf</div></div>`);
  expect(gut.fehler).toEqual([]);
  expect(gut.geprueft).toBe(1);
  expect(await page.evaluate(() => window.__bildKontrast.parse('transparent'))).toEqual([0, 0, 0, 0]);
  for (const farbe of ['oklch(0.5 0.1 200)', 'color(srgb 1 0 0)']) {
    const unterstuetzt = await page.evaluate((f) => CSS.supports('color', f), farbe);
    // Kennt der Browser die Schreibweise nicht, kann er sie nicht berechnen: diese eine Probe entfällt
    // (als Vermerk im Bericht), die übrigen laufen weiter. Ein test.skip hier bräche alle folgenden ab.
    if (!unterstuetzt) { test.info().annotations.push({ type: 'nicht geprüft', description: `Browser kennt ${farbe} nicht` }); continue; }
    await expect(probe(page, `<div style="background:${farbe};color:#000" id="neu">neu</div>`)).rejects.toThrow(/Unbekannte Farbschreibweise/);
  }
});

test('Verlauf: der ungünstigste Farbstopp zählt, nicht der erste und nicht der Mittelwert', async ({ page }) => {
  // #444 auf #fff: 9,7:1, auf #888: 2,7:1, auf dem Mittelwert (etwa #c4c4c4): 5,5:1.
  const r = await probe(page, `
    <div style="${WEISS}">
      <div style="background-image:linear-gradient(#ffffff, #888888);color:#444444" id="dunkel">dunkel</div>
      <div style="background-image:linear-gradient(#ffffff, #eeeeee);color:#444444" id="hell">hell</div>
    </div>`);
  expect(r.fehler).toHaveLength(1);
  expect(r.fehler[0]).toMatch(/^div#dunkel „dunkel“ 2\.\d\d < 4\.5$/);
  expect(r.geprueft).toBe(2);
});

test('Hintergrundmotiv: zählt nur unter den Buchstaben, nicht im leeren Rest der Zeile', async ({ page }) => {
  // Zeile über die ganze Breite auf Höhe des Mondes (x 268 bis 356, y 661 bis 749); links
  // liegt in dieser Höhe keine Motivform. Kurzes Wort links: grün, rechts über dem Mond: rot.
  const zeile = 'position:fixed;left:0;right:0;top:706px;font-size:16px;line-height:20px;color:#dcdcfa;z-index:5';
  const r = await probe(page, `
    <div style="${zeile};text-align:left" id="links">ab</div>
    <div style="${zeile};text-align:right;padding-right:40px" id="rechts">ab</div>`);
  expect(r.fehler).toHaveLength(1);
  expect(r.fehler[0]).toMatch(/^div#rechts „ab“ 1\.\d\d < 4\.5 \(über Hintergrundbild\)$/);
  expect(r.geprueft).toBe(2);
});

test('Hintergrundmotiv: Text unterhalb des Fensters rollt über den Mond, Text ohne Rollweg nicht', async ({ page }) => {
  // Alles außer der Probe ausblenden: ohne Probe ist die Seite so hoch wie das Fenster.
  await page.addStyleTag({ content: '#screen-home > *:not(#probe) { display: none !important; }' });
  const text = '<div style="margin-left:290px;width:40px;font-size:16px;color:#dcdcfa" id="wort">ab</div>';
  // Oben, ohne Rollweg: das Wort bleibt oberhalb des Mondes (y 661 bis 749) stehen.
  const still = await probe(page, text);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
  expect(still.fehler).toEqual([]);
  // 1200 px tiefer und 400 px Inhalt darunter: beim Rollen wandert das Wort von unten durch
  // die Höhe des Mondes bis weit darüber.
  const rollt = await probe(page, '<div style="height:1200px"></div>' + text + '<div style="height:400px"></div>');
  expect(await page.evaluate(() => document.getElementById('wort').getBoundingClientRect().top)).toBeGreaterThan(844);
  expect(rollt.fehler).toHaveLength(1);
  expect(rollt.fehler[0]).toMatch(/^div#wort „ab“ 1\.\d\d < 4\.5 \(über Hintergrundbild\)$/);
});

test('Hintergrundmotiv: Formen unter der halben Schriftgröße zählen nicht, knapp darüber schon', async ({ page }) => {
  // Eine helle Kreisform direkt unter den Buchstaben, oben im Bild, wo das Motiv Nacht keine
  // Form hat. Das SVG ist bei 390 × 844 genau so groß wie das Fenster (Maßstab 1).
  // Schrift 20 px, halbe Schriftgröße 10 px: Durchmesser 9,6 zählt nicht, 10,4 zählt.
  const text = '<div style="position:fixed;left:20px;top:100px;font-size:20px;line-height:24px;color:#dcdcfa;z-index:5" id="wort">ab</div>';
  const mitKreis = async (r) => {
    await page.evaluate((r) => {
      document.getElementById('probe-kreis')?.remove();
      const k = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      Object.entries({ id: 'probe-kreis', cx: 30, cy: 112, r, fill: '#e0e0ff' }).forEach(([a, v]) => k.setAttribute(a, v));
      document.querySelector('#hintergrund-bild svg').appendChild(k);
    }, r);
    return probe(page, text);
  };
  expect(await page.evaluate(() => document.getElementById('probe-kreis'))).toBeNull();
  const klein = await mitKreis(4.8);
  expect(klein.fehler).toEqual([]);
  expect(klein.geprueft).toBe(1);
  const gross = await mitKreis(5.2);
  expect(gross.fehler).toHaveLength(1);
  expect(gross.fehler[0]).toMatch(/^div#wort „ab“ 1\.\d\d < 4\.5 \(über Hintergrundbild\)$/);
});
