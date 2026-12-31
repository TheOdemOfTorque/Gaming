// Kontrast von Text, so wie er auf dem Bildschirm ankommt, gemessen nach WCAG 2.2,
// Erfolgskriterium 1.4.3 (Kontrast, Minimum).
//
// Schwelle je Element aus der berechneten Schrift: 4,5:1 für normalen Text, 3:1 für großen
// Text (ab 24 px, oder ab 18,66 px und fett, also font-weight ab 700).
//
// Rechnet für ein Textelement die Schriftfarbe und die Farbe direkt dahinter aus, indem es
// die Hintergründe des Elements und aller Vorfahren übereinanderlegt. Dabei zählen:
// - die Deckkraft (opacity) des Elements und jedes Vorfahren, mit seinem Hintergrund,
// - der Alphawert der Schriftfarbe,
// - Farbverläufe (linear-/radial-gradient): jeder Farbstopp wird einzeln geprüft und der
//   ungünstigste zählt,
// - das Hintergrundmotiv #hintergrund-bild (festes SVG unter allen Bildschirmen): jede Farbe
//   einer Motivform, deren Rechteck eine Textzeile des Elements überdecken kann, ist ein
//   möglicher Grund; der ungünstigste zählt. Weil das Motiv fest steht und die Seite rollt,
//   zählt jede Form, die eine Textzeile beim Rollen erreichen kann (Elemente mit
//   position:fixed nur an ihrer Stelle). Die Rechtecke der Formen sind größer als die Formen
//   selbst; die Messung ist dort also eher zu streng. Formen, deren schmalste Seite (samt
//   Strich, ohne Drehung) kleiner als die halbe Schriftgröße ist, zählen nicht.
// - laufende CSS-Animationen der Deckkraft (z. B. pulse an .game-timer.zeit-rot): jeder
//   Wert aus den Keyframes wird geprüft, der ungünstigste zählt.
//
// Inaktive Bedienelemente (:disabled, aria-disabled="true", auch an einem Vorfahren) nimmt
// WCAG 1.4.3 vom Kontrast aus. Marco (18.12.2026): „Hinweistexte ja, Knöpfe nein.“ Text, den
// das Kind lesen soll, muss auch im inaktiven Element lesbar sein; die Beschriftung eines
// ausgegrauten Knopfs darf blass sein. Unterschieden wird am DOM des inaktiven Elements, also
// des nächsten Vorfahren (oder des Elements selbst) mit :disabled bzw. aria-disabled="true":
// - Knopfbeschriftung: das inaktive Element enthält genau ein sichtbares Element mit eigenem
//   Text (Emoji allein zählt nicht mit). Dieser eine Text benennt die Aktion des Knopfs, egal ob
//   er direkt im Knopf steht oder in einer einzelnen Hülle (span). Liste „ausgenommen“.
//   Ausnahme: die Knöpfe aus HINWEIS_KNOEPFE (siehe unten) sind immer Hinweistext.
// - Hinweistext: das inaktive Element enthält zwei oder mehr sichtbare Elemente mit eigenem
//   Text, also eine eigene Gliederung wie Titel und Untertitel einer Kachel. Dann ist es eine
//   Kachel oder Karte, die etwas mitteilt, und jeder ihrer Texte wird wie aktiver Text gemessen,
//   mit denselben Schwellen.
// Beleg an 1x1-trainer/index.html:
// - Eine gesperrte Kachel (button.hub-kachel) mit Titel und Grund, wie „Knobeln“ bis 2.19:
//   zwei Texte, also Hinweistexte. Seit 2.20 ist auf der Startseite keine Kachel mehr gesperrt.
// - button.spielen-btn „Spielen“ (renderSpieleSeite, disabled ohne Serie oder Sterne) und
//   button#diamond-buy-btn „💎 Diamant kaufen (… XP)“ (populateSettings, disabled ohne genug XP)
//   haben je nur ihren eigenen Text: Knopfbeschriftungen. Die zugehörigen Hinweise stehen
//   außerhalb der Knöpfe (.game-card-sub der Spielkarte, #diamond-shop-hint) und sind aktiv.
// Einzeltext-Knöpfe mit Hinweis (Marco, 18.12.2026): die Zählregel stuft einen inaktiven Knopf
// mit nur einem Text als Beschriftung ein. Für die folgenden Knöpfe gilt die Rolle Hinweistext
// trotzdem; sie stehen zentral in HINWEIS_KNOEPFE (unten), als ID bzw. Klasse, nie als Text:
// - #start-training-btn (updateTrainingStartBtn): ohne gewählte Reihe disabled, Deckkraft 0,5,
//   Text „▶ Reihe wählen!“. Der Text sagt dem Kind, was es tun soll, er ist der Hinweis.
// - .choice-btn: die Antwortknöpfe #choice-0 bis #choice-3 (selectAnswer, auch nach Ablauf der
//   Zeit) und die Antworten im Erklär-Dialog werden erst nach dem Antworten disabled. Gemessen
//   werden alle vier: die grüne Zahl ist die richtige Lösung, die rote die eigene falsche
//   Antwort, und die beiden übrigen bleiben Teil der Aufgabe, mit denen das Kind die Lösung
//   vergleicht. Jede dieser Zahlen soll das Kind lesen können.
//
// Gesondert gemeldet, nicht gemessen:
// - Knopfbeschriftungen inaktiver Bedienelemente (siehe oben). Liste „ausgenommen“.
// - Text nur aus Emoji (seine Farbe stammt aus der Glyphe, nicht aus color),
//   Hintergrundbilder per url(...), ganz durchsichtige Elemente und Animationen von Farben:
//   Liste „uebersprungen“ mit Grund.
// Unbekannte Farbschreibweisen (oklch, color(), currentcolor …) führen zu einem Fehler.
// Grenzen: Textschatten und die Sterne auf #bg-canvas (Nacht, Sterne) fließen nicht ein;
// für html und body zählt nur die Hintergrundfarbe.

// Inaktive Knöpfe, deren einziger Text ein Hinweis ist (Begründung im Kopfkommentar).
const HINWEIS_KNOEPFE = ['#start-training-btn', '.choice-btn'];

// Läuft im Browser. Legt window.__bildKontrast an. hinweisKnoepfe: CSS-Selektoren der inaktiven
// Knöpfe, die immer als Hinweistext gelten (Standard HINWEIS_KNOEPFE, der Selbsttest ändert sie).
function kontrastWerkzeug(hinweisKnoepfe) {
  if (window.__bildKontrast) return;

  // Berechnete Farben kommen als rgb()/rgba() oder transparent. Alles andere ist hier
  // nicht umgerechnet und darf nicht still als „keine Farbe“ durchgehen.
  const parse = (c) => {
    const s = String(c).trim();
    if (/^transparent$/i.test(s)) return [0, 0, 0, 0];
    const m = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/i);
    if (!m) throw new Error(`Unbekannte Farbschreibweise: ${s}`);
    const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
    return [Number(m[1]), Number(m[2]), Number(m[3]), a];
  };
  const FARBE = /rgba?\([^()]*\)|\btransparent\b/gi;
  const farbenIn = (s) => {
    const rest = s.replace(FARBE, ' ').replace(/(repeating-)?(linear|radial|conic)-gradient\(/g, '(');
    if (/[a-z-]+\(/i.test(rest) || /currentcolor/i.test(rest)) throw new Error(`Unbekannte Farbschreibweise im Verlauf: ${s}`);
    return (s.match(FARBE) || []).map(parse);
  };
  // a über b, beide nicht vormultipliziert
  const ueber = (a, b) => {
    const al = a[3] + b[3] * (1 - a[3]);
    if (al === 0) return [0, 0, 0, 0];
    const k = (i) => (a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / al;
    return [k(0), k(1), k(2), al];
  };
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const verhaeltnis = (x, y) => { const [a, b] = [lum(x), lum(y)].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05); };
  const name = (el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].join('.') : ''}`;

  // WCAG 2.2, 1.4.3: großer Text ab 18 pt (24 px) oder ab 14 pt (18,66 px) und fett.
  function grenze(el) {
    const cs = getComputedStyle(el);
    const px = parseFloat(cs.fontSize);
    const fett = Number(cs.fontWeight) >= 700;
    return px >= 24 || (px >= 18.66 && fett) ? 3 : 4.5;
  }

  // Mögliche Deckkräfte eines Elements: der berechnete Wert, bei laufender Animation der
  // Deckkraft alle Werte ihrer Keyframes. Animation von Farben: Grund zum Überspringen.
  const FARB_ANIM = /^(color|backgroundColor|backgroundImage|background|filter)$/;
  function deckkraefte(p) {
    const werte = [Number(getComputedStyle(p).opacity)];
    if (typeof p.getAnimations !== 'function') return { werte };
    for (const a of p.getAnimations()) {
      // Übergänge (transition) enden von selbst; auf sie wartet pruefeKontrast vor der Messung.
      if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) continue;
      if (a.playState !== 'running' || !a.effect || typeof a.effect.getKeyframes !== 'function') continue;
      const kf = a.effect.getKeyframes();
      if (kf.some((k) => Object.keys(k).some((x) => FARB_ANIM.test(x)))) {
        return { farbAnimation: `${name(p)} (${a.animationName || 'Animation'})` };
      }
      for (const k of kf) if (k.opacity !== undefined && k.opacity !== '') werte.push(Number(k.opacity));
    }
    return { werte: [...new Set(werte)] };
  }

  // Deckkraft des Textes im ungünstigsten Moment: opacity aller Vorfahren mal Alpha der Schriftfarbe.
  function deckkraft(el) {
    let o = 1;
    for (let p = el; p; p = p.parentElement) {
      const d = deckkraefte(p);
      o *= d.werte ? Math.min(...d.werte) : Number(getComputedStyle(p).opacity);
    }
    return o * parse(getComputedStyle(el).color)[3];
  }

  // Farben der Motivformen in #hintergrund-bild, die den Text von el überdecken (können).
  // Gemessen wird an den Rechtecken der Textzeilen (Range.getClientRects je eigenem
  // Textknoten), nicht am Kasten des Elements: ein Titel über die ganze Breite mit kurzem
  // Wort liegt nur dort über dem Motiv, wo seine Buchstaben stehen.
  function motivFarben(el) {
    const bild = document.getElementById('hintergrund-bild');
    if (!bild || bild.getClientRects().length === 0 || getComputedStyle(bild).visibility === 'hidden') return [];
    const schrift = parseFloat(getComputedStyle(el).fontSize);
    let fest = false;
    for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).position === 'fixed') { fest = true; break; }
    // Beim Rollen wandert el über das feste Motiv: von ganz oben bis ganz unten gerollt.
    const max = fest ? 0 : Math.max(0, document.documentElement.scrollHeight - innerHeight);
    const hoch = fest ? 0 : scrollY;
    const zeilen = [];
    for (const n of el.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const z of range.getClientRects()) {
        if (z.width > 0 && z.height > 0) zeilen.push({ left: z.left, right: z.right, oben: z.top + hoch - max, unten: z.bottom + hoch });
      }
    }
    const farben = new Map();
    const dazu = (c, alpha) => { if (alpha > 0) { const f = [c[0], c[1], c[2], c[3] * alpha]; farben.set(f.join(','), f); } };
    for (const f of bild.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, line')) {
      const cs = getComputedStyle(f);
      // Rechteck aus der Geometrie der Form (getBBox) und ihrer Lage auf dem Bildschirm
      // (getScreenCTM); getBoundingClientRect rechnet den Strich je Browser verschieden ein.
      const bb = f.getBBox(), m = f.getScreenCTM();
      const massstab = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
      const sw = cs.stroke !== 'none' ? (parseFloat(cs.strokeWidth) || 0) * massstab : 0;
      // Details schmaler als eine halbe Schrifthöhe (z. B. Augen der Sonne bei großer Schrift)
      // verdecken keinen Buchstaben. Gemessen an der ungedrehten Form, also unabhängig von
      // ihrer Drehung.
      if (Math.min(bb.width, bb.height) * massstab + sw < schrift / 2) continue;
      const ecken = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
        .map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
      const xs = ecken.map((e) => e[0]), ys = ecken.map((e) => e[1]);
      // Der Strich ragt um die halbe Breite über die Geometrie hinaus.
      // Das svg schneidet ab, was außerhalb liegt (Teile des Bildes auf kleinen Handys).
      const r = f.ownerSVGElement.getBoundingClientRect();
      const b = { left: Math.max(r.left, Math.min(...xs) - sw / 2), right: Math.min(r.right, Math.max(...xs) + sw / 2), top: Math.max(r.top, Math.min(...ys) - sw / 2), bottom: Math.min(r.bottom, Math.max(...ys) + sw / 2) };
      if (b.left >= b.right || b.top >= b.bottom) continue;
      if (!zeilen.some((z) => b.right >= z.left && b.left <= z.right && b.bottom >= z.oben && b.top <= z.unten)) continue;
      let deck = 1;
      for (let p = f; p && p !== bild; p = p.parentElement) deck *= Number(getComputedStyle(p).opacity);
      if (cs.fill !== 'none' && bb.width > 0 && bb.height > 0) dazu(parse(cs.fill), deck * Number(cs.fillOpacity));
      if (sw > 0) dazu(parse(cs.stroke), deck * Number(cs.strokeOpacity));
    }
    return [...farben.values()];
  }

  // Ergebnis: { kontrast, grenze, deckkraft, motiv } oder { uebersprungen: Grund }.
  // motiv: true, wenn der ungünstigste Fall eine Farbe des Hintergrundmotivs enthält.
  function messe(el) {
    const fg = parse(getComputedStyle(el).color);
    // Je Ebene (Element, Vorfahren, Motiv, body, html) die möglichen Varianten aus
    // Farbstopp und Deckkraft; geprüft wird jede Kombination.
    const kette = [];
    for (let p = el; p; p = p.parentElement) {
      if (p === document.body) {
        const mf = motivFarben(el);
        if (mf.length) kette.push([{ farbe: [0, 0, 0, 0], stopp: null, opacity: 1 }, ...mf.map((m) => ({ farbe: [0, 0, 0, 0], stopp: m, opacity: 1, motiv: true }))]);
      }
      const cs = getComputedStyle(p);
      const farbe = parse(cs.backgroundColor);
      let stopps = [null];
      if (cs.backgroundImage !== 'none' && !p.matches('html, body')) {
        if (/url\(/.test(cs.backgroundImage)) return { uebersprungen: `Hintergrundbild an ${name(p)}` };
        const f = farbenIn(cs.backgroundImage);
        if (!f.length) throw new Error(`Verlauf ohne Farben an ${name(p)}: ${cs.backgroundImage}`);
        stopps = f;
      }
      const d = deckkraefte(p);
      if (d.farbAnimation) return { uebersprungen: `Animation von Farbe an ${d.farbAnimation}` };
      kette.push(stopps.flatMap((stopp) => d.werte.map((opacity) => ({ farbe, stopp, opacity }))));
    }
    const dk = deckkraft(el);
    if (dk === 0) return { uebersprungen: 'ganz durchsichtig (Deckkraft 0)' };
    let kombis = [[]];
    for (const varianten of kette) {
      kombis = kombis.flatMap((v) => varianten.map((s) => [...v, s]));
      if (kombis.length > 4096) throw new Error(`zu viele Farbkombinationen an ${name(el)}`);
    }
    let schlechtester = Infinity, motiv = false;
    const weiss = [255, 255, 255, 1]; // Leinwand des Browsers
    for (const wahl of kombis) {
      let text = fg.slice(), grund = [0, 0, 0, 0];
      for (const k of wahl) {
        const fl = k.stopp ? ueber(k.stopp, k.farbe) : k.farbe;
        text = ueber(text, fl);
        grund = ueber(grund, fl);
        text[3] *= k.opacity;
        grund[3] *= k.opacity;
      }
      const v = verhaeltnis(ueber(text, weiss), ueber(grund, weiss));
      if (v < schlechtester) { schlechtester = v; motiv = wahl.some((k) => k.motiv); }
    }
    return { kontrast: schlechtester, grenze: grenze(el), deckkraft: dk, motiv };
  }

  const EMOJI = /[0-9#*]️?⃣|\p{Extended_Pictographic}|️|‍|[\u{1F3FB}-\u{1F3FF}]|\s/gu;
  const nurEmoji = (el) => {
    const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
    return t.trim() !== '' && t.replace(EMOJI, '') === '';
  };
  // Sichtbar: hat Boxen (auch mit position:fixed, anders als offsetParent) und ist nicht versteckt oder ganz
  // weggeschnitten (.nur-vorlesen).
  const sichtbar = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).clipPath !== 'inset(50%)';

  const eigenerText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  // Rolle eines Textelements in einem inaktiven Bedienelement (Regel im Kopfkommentar):
  // null (nicht inaktiv), 'knopf' (Knopfbeschriftung, ausgenommen) oder 'hinweis' (gemessen).
  function inaktivRolle(el) {
    const aus = el.closest(':disabled, [aria-disabled="true"]');
    if (!aus) return null;
    if (hinweisKnoepfe.some((sel) => aus.matches(sel))) return 'hinweis';
    const texte = [aus, ...aus.querySelectorAll('*')].filter((x) => eigenerText(x) && sichtbar(x) && !nurEmoji(x));
    return texte.length >= 2 ? 'hinweis' : 'knopf';
  }

  // Alle sichtbaren Elemente mit eigenem Text unter wurzel prüfen.
  // fehler: „element „Text“ gemessen < Schwelle“, bei Motiv mit Zusatz „(über Hintergrundbild)“.
  function pruefeBereich(wurzel) {
    const fehler = [], uebersprungen = [], ausgenommen = [];
    let geprueft = 0;
    for (const el of document.querySelectorAll(`${wurzel} *`)) {
      if (!eigenerText(el)) continue;
      if (!sichtbar(el)) continue;
      const text = el.textContent.trim().slice(0, 20);
      if (inaktivRolle(el) === 'knopf') { ausgenommen.push(`${name(el)} „${text}“: ausgenommen: inaktiv (WCAG 1.4.3)`); continue; }
      if (nurEmoji(el)) { uebersprungen.push(`${name(el)} „${text}“: nur Emoji`); continue; }
      const m = messe(el);
      if (m.uebersprungen) { uebersprungen.push(`${name(el)} „${text}“: ${m.uebersprungen}`); continue; }
      geprueft++;
      if (m.kontrast < m.grenze) fehler.push(`${name(el)} „${text}“ ${m.kontrast.toFixed(2)} < ${m.grenze}${m.motiv ? ' (über Hintergrundbild)' : ''}`);
    }
    return { fehler, uebersprungen, ausgenommen, geprueft };
  }

  window.__bildKontrast = { deckkraft, messe, grenze, pruefeBereich, parse, inaktivRolle };
}

// Stellt das Werkzeug in der aktuellen Seite bereit (nach jedem goto/reload erneut aufrufen).
async function bildKontrastBereit(page, hinweisKnoepfe = HINWEIS_KNOEPFE) {
  await page.evaluate(kontrastWerkzeug, hinweisKnoepfe);
}

// Wartet, bis laufende CSS-Übergänge (z. B. Hintergrundfarbe eines gerade gewählten Knopfs)
// fertig sind, und prüft dann alle Texte unter wurzel. Ergebnis wie pruefeBereich.
async function pruefeKontrast(page, wurzel) {
  await bildKontrastBereit(page);
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)
    .map((a) => a.finished.catch(() => {}))));
  return page.evaluate((wurzel) => window.__bildKontrast.pruefeBereich(wurzel), wurzel);
}

module.exports = { kontrastWerkzeug, bildKontrastBereit, pruefeKontrast, HINWEIS_KNOEPFE };
