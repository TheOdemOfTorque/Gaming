// Kontrast und Deckkraft von Text, so wie er auf dem Bildschirm ankommt.
//
// Rechnet für ein Textelement die Schriftfarbe und die Farbe direkt dahinter aus, indem es
// die Hintergründe des Elements und aller Vorfahren übereinanderlegt. Dabei zählen:
// - die Deckkraft (opacity) des Elements und jedes Vorfahren, mit seinem Hintergrund,
// - der Alphawert der Schriftfarbe,
// - Farbverläufe (linear-/radial-gradient): jeder Farbstopp wird einzeln geprüft und der
//   ungünstigste zählt.
// Nicht messbar sind Hintergrundbilder (url(...)), Elemente, die ganz durchsichtig sind, und
// Text nur aus Emoji (seine Farbe stammt aus der Glyphe, nicht aus color), außerdem Text,
// an dem selbst oder an einem Vorfahren gerade eine Animation oder ein Übergang Deckkraft oder
// Farben ändert (z. B. pulse an #invader-timer.warning): der Messwert hinge sonst vom
// Zeitpunkt ab. Alle werden mit Grund als übersprungen gemeldet, nicht still ausgelassen.
// Grenzen: Geschwister, die per position darunter liegen (z. B. #hintergrund-bild), und
// Textschatten fließen nicht ein; für html und body zählt nur die Hintergrundfarbe.

// Läuft im Browser. Legt window.__bildKontrast an.
function kontrastWerkzeug() {
  if (window.__bildKontrast) return;

  const parse = (c) => {
    const m = String(c).match(/[\d.]+/g);
    if (!m || m.length < 3) return null;
    const z = m.map(Number);
    return z.length === 3 ? [z[0], z[1], z[2], 1] : z.slice(0, 4);
  };
  const farbenIn = (s) => (s.match(/rgba?\([^)]*\)/g) || []).map(parse);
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

  // Deckkraft des Textes: opacity aller Vorfahren mal Alpha der Schriftfarbe.
  function deckkraft(el) {
    let o = 1;
    for (let p = el; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
    const fg = parse(getComputedStyle(el).color);
    return o * (fg ? fg[3] : 1);
  }

  // Läuft an el oder einem Vorfahren eine Animation, die Deckkraft oder Farben ändert?
  const ANIMIERT = /^(opacity|color|backgroundColor|backgroundImage|background|filter)$/;
  function animiertAn(el) {
    if (typeof el.getAnimations !== 'function') return null;
    for (let p = el; p; p = p.parentElement) {
      for (const a of p.getAnimations()) {
        // Übergänge (transition) enden von selbst; auf sie wartet pruefeKontrast vor der Messung.
        if (typeof CSSTransition !== 'undefined' && a instanceof CSSTransition) continue;
        if (a.playState !== 'running' || !a.effect || typeof a.effect.getKeyframes !== 'function') continue;
        if (a.effect.getKeyframes().some((k) => Object.keys(k).some((x) => ANIMIERT.test(x)))) {
          return `${name(p)} (${a.animationName || 'Animation'})`;
        }
      }
    }
    return null;
  }

  // Ergebnis: { kontrast, deckkraft } oder { uebersprungen: Grund }.
  function messe(el) {
    const anim = animiertAn(el);
    if (anim) return { uebersprungen: `Animation von Deckkraft oder Farbe an ${anim}` };
    const fg = parse(getComputedStyle(el).color);
    if (!fg) return { uebersprungen: 'Schriftfarbe nicht lesbar: ' + getComputedStyle(el).color };
    const kette = [];
    for (let p = el; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      const farbe = parse(cs.backgroundColor) || [0, 0, 0, 0];
      let stopps = [null];
      if (cs.backgroundImage !== 'none' && !p.matches('html, body')) {
        if (/url\(/.test(cs.backgroundImage)) return { uebersprungen: `Hintergrundbild an ${name(p)}` };
        const f = farbenIn(cs.backgroundImage);
        if (!f.length || f.some((x) => !x)) return { uebersprungen: `Verlauf ohne lesbare Farben an ${name(p)}: ${cs.backgroundImage.slice(0, 60)}` };
        stopps = f;
      }
      kette.push({ farbe, stopps, opacity: Number(cs.opacity) });
    }
    const dk = deckkraft(el);
    if (dk === 0) return { uebersprungen: 'ganz durchsichtig (Deckkraft 0)' };
    // alle Kombinationen der Farbstopps durchgehen (in der Praxis wenige)
    let kombis = [[]];
    for (const k of kette) {
      kombis = kombis.flatMap((v) => k.stopps.map((s) => [...v, s]));
      if (kombis.length > 256) return { uebersprungen: 'zu viele Verlaufskombinationen' };
    }
    let schlechtester = Infinity;
    for (const wahl of kombis) {
      let text = fg.slice(), grund = [0, 0, 0, 0];
      kette.forEach((k, i) => {
        const fl = wahl[i] ? ueber(wahl[i], k.farbe) : k.farbe;
        text = ueber(text, fl);
        grund = ueber(grund, fl);
        text[3] *= k.opacity;
        grund[3] *= k.opacity;
      });
      const weiss = [255, 255, 255, 1]; // Leinwand des Browsers
      text = ueber(text, weiss);
      grund = ueber(grund, weiss);
      schlechtester = Math.min(schlechtester, verhaeltnis(text, grund));
    }
    return { kontrast: schlechtester, deckkraft: dk };
  }

  const EMOJI = /[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}|\uFE0F|\u200D|[\u{1F3FB}-\u{1F3FF}]|\s/gu;
  const nurEmoji = (el) => {
    const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
    return t.trim() !== '' && t.replace(EMOJI, '') === '';
  };

  // Alle sichtbaren Elemente mit eigenem Text unter wurzel prüfen.
  function pruefeBereich(wurzel, mindest) {
    const fehler = [], uebersprungen = [];
    let geprueft = 0;
    for (const el of document.querySelectorAll(`${wurzel} *`)) {
      if (!el.offsetParent || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      const text = el.textContent.trim().slice(0, 20);
      if (nurEmoji(el)) { uebersprungen.push(`${name(el)} „${text}“: nur Emoji`); continue; }
      const m = messe(el);
      if (m.uebersprungen) { uebersprungen.push(`${name(el)} „${text}“: ${m.uebersprungen}`); continue; }
      geprueft++;
      if (m.kontrast < mindest) fehler.push(`${name(el)} „${text}“ ${m.kontrast.toFixed(2)}`);
    }
    return { fehler, uebersprungen, geprueft };
  }

  window.__bildKontrast = { deckkraft, messe, pruefeBereich };
}

// Stellt das Werkzeug in der aktuellen Seite bereit (nach jedem goto/reload erneut aufrufen).
async function bildKontrastBereit(page) {
  await page.evaluate(kontrastWerkzeug);
}

// Wartet, bis laufende CSS-Übergänge (z. B. Hintergrundfarbe eines gerade gewählten Knopfs)
// fertig sind, und prüft dann alle Texte unter wurzel. Ergebnis wie pruefeBereich.
async function pruefeKontrast(page, wurzel, mindest) {
  await bildKontrastBereit(page);
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => typeof CSSTransition !== 'undefined' && a instanceof CSSTransition)
    .map((a) => a.finished.catch(() => {}))));
  return page.evaluate(({ wurzel, mindest }) => window.__bildKontrast.pruefeBereich(wurzel, mindest), { wurzel, mindest });
}

module.exports = { kontrastWerkzeug, bildKontrastBereit, pruefeKontrast };
