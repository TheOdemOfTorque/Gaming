// Klasse 5 und 6 (Gymnasium): Quadratzahlen, Dezimalzahlen, Brüche, Dezimalbrüche.
// Gleiche Schnittstelle wie PlusMinusLogic, damit der Trainer je Bereich umschaltet.
// Spec: Vault dev/gaming/specs/Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design.md
// Tests: tests/unit/unterstufe-logic.test.js. Im Browser als UnterstufeLogic, in Jest per require.
(function (root) {
  'use strict';

  var PAKETE_JE_BEREICH = {
    quadrat: ['Q1', 'Q2', 'Q3', 'Q4'],
    komma: ['D1', 'D2', 'D3', 'D4', 'D5'],
  };
  var BEREICHE = Object.keys(PAKETE_JE_BEREICH);
  var PAKET_INFO = {
    Q1: { titel: 'Bis 10²',           beispiel: { quadrat: '7² = 49' } },
    Q2: { titel: '11² bis 20²',       beispiel: { quadrat: '14² = 196' } },
    Q3: { titel: 'Rückwärts',         beispiel: { quadrat: '□² = 144' } },
    Q4: { titel: 'Zehner und Fünfer', beispiel: { quadrat: '30² = 900' } },
    D1: { titel: 'Zehntel plus und minus',      beispiel: { komma: '0,3 + 0,5' } },
    D2: { titel: 'Mal und geteilt durch 10, 100, 1000', beispiel: { komma: '3,7 · 10' } },
    D3: { titel: 'Zehntel und Hundertstel',     beispiel: { komma: '0,3 + 0,25' } },
    D4: { titel: 'Ergänzen bis 1',              beispiel: { komma: '0,35 + □ = 1' } },
    D5: { titel: 'Komma mal Zahl',              beispiel: { komma: '0,4 · 3' } },
  };

  function zahl(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function mischen(liste, rng) {
    for (var i = liste.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = liste[i]; liste[i] = liste[j]; liste[j] = t; }
    return liste;
  }

  // Kommazahl mit höchstens drei Nachkommastellen, deutsch mit Komma, ohne Nullen am Ende.
  function runde3(x) { return Math.round(x * 1000) / 1000; }
  function formatZahl(x) {
    var t = String(runde3(x));
    return t.replace('.', ',');
  }
  // Eingabe des Kindes: Komma oder Punkt, nur Ziffern; sonst NaN.
  function parseZahl(text) {
    var t = String(text == null ? '' : text).trim();
    if (!/^\d+([.,]\d+)?$/.test(t)) return NaN;
    return Number(t.replace(',', '.'));
  }
  function zahlGleich(a, b) { return Math.abs(a - b) < 1e-9; }
  // Auto-Absenden mit Kommazahlen (Spec 5.5): vollständige Zahl mit mindestens so vielen Zeichen
  // wie die Lösung mit Komma. Eine Eingabe, die auf ein Komma endet, geht nie ab.
  function sollAutoAbsendenKomma(eingabe, ergebnis) {
    if (typeof eingabe !== 'string' || !/^\d+([.,]\d+)?$/.test(eingabe)) return false;
    if (!Number.isFinite(ergebnis) || ergebnis < 0) return false;
    return eingabe.length >= formatZahl(ergebnis).length;
  }
  // Nachkommastellen einer Zahl mit höchstens drei Stellen.
  function stellen(x) {
    var t = Math.round(x * 1000);
    return t % 1000 === 0 ? 0 : t % 100 === 0 ? 1 : t % 10 === 0 ? 2 : 3;
  }
  function hatHoechstensDrei(x) { return Math.abs(runde3(x) - x) < 1e-9; }

  // ── Quadratzahlen ──
  function quadrat(n) {
    return { bereich: 'quadrat', a: n, b: 2, ans: n * n, luecke: false, key: 'q:' + n, display: n + '² = ?' };
  }
  function wurzel(n) {
    return { bereich: 'quadrat', a: n, b: 2, ans: n, luecke: true, key: 'w:' + n, display: '_² = ' + (n * n) };
  }
  var Q4_ZAHLEN = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95];
  var ERZEUGER = {
    Q1: function (rng) { return quadrat(zahl(rng, 1, 10)); },
    Q2: function (rng) { return quadrat(zahl(rng, 11, 20)); },
    Q3: function (rng) { return wurzel(zahl(rng, 2, 20)); },
    Q4: function (rng) { return quadrat(Q4_ZAHLEN[zahl(rng, 0, Q4_ZAHLEN.length - 1)]); },
  };
  // Passt die Zahl n zum Paket? Gleiche Grenzen wie ERZEUGER.
  var PASST = {
    Q1: function (n, w) { return !w && n >= 1 && n <= 10; },
    Q2: function (n, w) { return !w && n >= 11 && n <= 20; },
    Q3: function (n, w) { return w && n >= 2 && n <= 20; },
    Q4: function (n, w) { return !w && Q4_ZAHLEN.indexOf(n) !== -1; },
  };

  // ── Dezimalzahlen ──
  // Rechnen über ganze Tausendstel, damit 0,1 + 0,2 genau 0,3 ergibt.
  var OP_ZEICHEN = { '+': '+', '-': '−', '*': '·', '/': ':' };
  function kommaAufgabe(op, x, y) {
    var X = Math.round(x * 1000), Y = Math.round(y * 1000), e;
    if (op === '+') e = (X + Y) / 1000;
    else if (op === '-') e = (X - Y) / 1000;
    else if (op === '*') e = X * y / 1000;
    else e = X / y / 1000;
    return { bereich: 'komma', op: op, a: runde3(x), b: runde3(y), ans: runde3(e), luecke: false,
             key: 'k:' + runde3(x) + op + runde3(y), display: formatZahl(x) + ' ' + OP_ZEICHEN[op] + ' ' + formatZahl(y) + ' = ?' };
  }
  function ergaenzeAufgabe(x) {
    return { bereich: 'komma', op: '+', a: runde3(x), b: 1, ans: runde3((100 - Math.round(x * 100)) / 100), luecke: true,
             key: 'k:' + runde3(x) + '+_=1', display: formatZahl(x) + ' + _ = 1' };
  }
  function ohneNull(rng, min, max) { var m; do { m = zahl(rng, min, max); } while (m % 10 === 0); return m; }
  var ERZEUGER_KOMMA = {
    D1: function (rng) {
      if (rng() < 0.5) return kommaAufgabe('+', zahl(rng, 1, 50) / 10, zahl(rng, 1, 50) / 10);
      var a = zahl(rng, 2, 100);
      return kommaAufgabe('-', a / 10, zahl(rng, 1, a - 1) / 10);
    },
    D2: function (rng) {
      if (rng() < 0.5) {
        var d = zahl(rng, 1, 3), zehnerpotenz = Math.pow(10, d);
        return kommaAufgabe('*', ohneNull(rng, 1, 999 * Math.pow(10, d - 1)) / zehnerpotenz, Math.pow(10, zahl(rng, 1, 3)));
      }
      if (rng() < 0.5) return kommaAufgabe('/', zahl(rng, 1, 999), Math.pow(10, zahl(rng, 1, 3)));
      return kommaAufgabe('/', ohneNull(rng, 11, 9999) / 10, Math.pow(10, zahl(rng, 1, 2)));
    },
    D3: function (rng) {
      var t = ohneNull(rng, 1, 99) / 10, h = ohneNull(rng, 1, 999) / 100;
      var x = rng() < 0.5 ? t : h, y = x === t ? h : t;
      if (rng() < 0.5) return kommaAufgabe('+', x, y);
      return kommaAufgabe('-', Math.max(t, h), Math.min(t, h));
    },
    D4: function (rng) { return ergaenzeAufgabe(zahl(rng, 1, 99) / 100); },
    D5: function (rng) { return kommaAufgabe('*', ohneNull(rng, 1, 30) / 10, zahl(rng, 2, 9)); },
  };
  var ZEHNERPOTENZEN = [10, 100, 1000];
  var PASST_KOMMA = {
    D1: function (op, x, y) {
      if (stellen(x) > 1 || stellen(y) > 1) return false;
      if (op === '+') return x >= 0.1 && x <= 5 && y >= 0.1 && y <= 5;
      return op === '-' && x >= 0.2 && x <= 10 && y >= 0.1 && y < x;
    },
    D2: function (op, x, y) {
      if (ZEHNERPOTENZEN.indexOf(y) === -1) return false;
      if (op === '*') return stellen(x) >= 1 && x > 0 && x <= 99.9;
      if (op !== '/') return false;
      return (stellen(x) === 0 && x >= 1 && x <= 999) || (stellen(x) === 1 && y <= 100 && x >= 1.1 && x <= 999.9);
    },
    D3: function (op, x, y) {
      var s = [stellen(x), stellen(y)].sort().join();
      if (s !== '1,2' || x <= 0 || y <= 0 || x >= 10 || y >= 10) return false;
      return op === '+' || (op === '-' && x > y);
    },
    D5: function (op, x, y) { return op === '*' && stellen(x) === 1 && x >= 0.1 && x <= 3 && y >= 2 && y <= 9 && y % 1 === 0; },
  };
  function ausSchluesselKomma(key, pakete) {
    var l = /^k:(\d+(?:\.\d+)?)\+_=1$/.exec(key);
    if (l) {
      var x = +l[1];
      if (pakete.indexOf('D4') === -1 || stellen(x) > 2 || x < 0.01 || x > 0.99) return null;
      var q4 = ergaenzeAufgabe(x); q4.paket = 'D4'; return q4;
    }
    var m = /^k:(\d+(?:\.\d+)?)([-+*\/])(\d+(?:\.\d+)?)$/.exec(key);
    if (!m) return null;
    for (var i = 0; i < pakete.length; i++) {
      var p = pakete[i];
      if (PASST_KOMMA[p] && PASST_KOMMA[p](m[2], +m[1], +m[3])) { var q = kommaAufgabe(m[2], +m[1], +m[3]); q.paket = p; return q; }
    }
    return null;
  }
  // „Komma trennt zwei Zahlen“: 0,3 + 0,25 → 0,28 (Stellen hinter dem Komma als eigene Zahl gerechnet).
  function kommaTrennt(q) {
    var teile = function (x) { var t = String(x).split('.'); return { g: +t[0], n: t[1] ? +t[1] : 0, l: t[1] ? t[1].length : 0 }; };
    var a = teile(q.a), b = teile(q.b), l = Math.max(a.l, b.l);
    var n = q.op === '+' ? a.n + b.n : a.n - b.n, g = q.op === '+' ? a.g + b.g : a.g - b.g;
    if (n < 0 || g < 0 || String(n).length > l) return null;
    return runde3(g + n / Math.pow(10, l));
  }
  // Ergänzen ziffernweise zu 10: 0,35 → 0,75 statt 0,65.
  function ziffernweiseZehn(x) {
    var h = Math.round(x * 100), z = Math.floor(h / 10), e = h % 10;
    if (z === 0 || e === 0) return null;
    return ((10 - z) * 10 + (10 - e)) / 100;
  }

  function bereichVon(paket) {
    for (var i = 0; i < BEREICHE.length; i++) if (PAKETE_JE_BEREICH[BEREICHE[i]].indexOf(paket) !== -1) return BEREICHE[i];
    return null;
  }

  function erzeugeAufgabe(bereich, paket, rng) {
    if (!PAKETE_JE_BEREICH[bereich]) throw new Error('Unbekannter Bereich: ' + bereich);
    if (bereichVon(paket) !== bereich) throw new Error('Unbekanntes Paket: ' + paket);
    var q = BEREICH_LOGIK[bereich].erzeuger[paket](rng || Math.random);
    q.paket = paket;
    return q;
  }

  // Drei falsche Antworten: typische Fehler zuerst, dann Nachbarn. Nie negativ, nie gleich aussehend.
  function ablenker(q, rng) {
    rng = rng || Math.random;
    var ans = q.ans, f = BEREICH_LOGIK[q.bereich].fehler(q);
    var fest = f.fest || [], kandidaten = f.kandidaten || [];
    var gesehen = [formatZahl(ans)], w = [];
    function nimm(x) {
      if (w.length >= 3 || x == null || !Number.isFinite(x) || x < 0 || !hatHoechstensDrei(x)) return;
      var t = formatZahl(x);
      if (gesehen.indexOf(t) !== -1) return;
      gesehen.push(t); w.push(runde3(x));
    }
    fest.forEach(nimm);
    mischen(kandidaten.slice(), rng).forEach(nimm);
    for (var k = 2; w.length < 3; k++) nimm(ans + k);
    return w;
  }

  // Gewicht wie beim 1×1 und bei Plus/Minus: Fehler zählen mehr, sichere Aufgaben seltener.
  function gewicht(stats, key) {
    var s = stats && stats[key];
    if (!s) return 1;
    return Math.max(0.2, 1 + 2 * (s.wrong || 0) - 0.3 * (s.consecutiveCorrect || 0));
  }

  // Aufgabe aus einem Statistik-Schlüssel zurückbauen, nur wenn sie zu einem gewählten Paket passt.
  function ausSchluessel(bereich, key, pakete) {
    var l = BEREICH_LOGIK[bereich];
    return l ? l.ausSchluessel(String(key), pakete) : null;
  }
  function ausSchluesselQuadrat(key, pakete) {
    var m = /^([qw]):(\d+)$/.exec(key);
    if (!m) return null;
    var n = +m[2], w = m[1] === 'w';
    for (var i = 0; i < pakete.length; i++) {
      var p = pakete[i];
      if (PASST[p] && PASST[p](n, w)) { var q = w ? wurzel(n) : quadrat(n); q.paket = p; return q; }
    }
    return null;
  }

  function erzeugeSequenz(bereich, pakete, stats, anzahl, rng) {
    rng = rng || Math.random;
    var eigene = PAKETE_JE_BEREICH[bereich] || [];
    var liste = (pakete || []).filter(function (p) { return eigene.indexOf(p) !== -1; });
    if (!liste.length) liste = eigene.slice(0, 1);
    var seq = [];
    for (var i = 0; i < anzahl; i++) {
      var vorige = seq.length ? seq[seq.length - 1].key : null;
      var kandidaten = [];
      for (var k = 0; k < 6; k++) {
        var q = erzeugeAufgabe(bereich, liste[Math.floor(rng() * liste.length)], rng);
        if (q.key !== vorige) kandidaten.push(q);
      }
      Object.keys(stats || {}).forEach(function (key) {
        if ((stats[key].wrong || 0) > 0 && key !== vorige) {
          var aus = ausSchluessel(bereich, key, liste);
          if (aus) kandidaten.push(aus);
        }
      });
      if (!kandidaten.length) {
        for (var v = 0; v < 50 && !kandidaten.length; v++) {
          var r = erzeugeAufgabe(bereich, liste[Math.floor(rng() * liste.length)], rng);
          if (r.key !== vorige) kandidaten.push(r);
        }
        // Paket mit nur einer möglichen Aufgabe: dann eben dieselbe noch einmal
        if (!kandidaten.length) kandidaten.push(erzeugeAufgabe(bereich, liste[0], rng));
      }
      var summe = 0;
      kandidaten.forEach(function (c) { summe += gewicht(stats, c.key); });
      var z = rng() * summe, gewaehlt = kandidaten[kandidaten.length - 1];
      for (var m = 0; m < kandidaten.length; m++) { z -= gewicht(stats, kandidaten[m].key); if (z <= 0) { gewaehlt = kandidaten[m]; break; } }
      seq.push(gewaehlt);
    }
    return seq;
  }

  // Je Bereich: Erzeuger, typische Fehler für die Ablenker, Rückbau aus dem Statistik-Schlüssel.
  var BEREICH_LOGIK = {
    quadrat: {
      erzeuger: ERZEUGER,
      ausSchluessel: ausSchluesselQuadrat,
      fehler: function (q) {
        var n = q.a, ans = q.ans;
        if (q.luecke) return { kandidaten: [n - 1, n + 1, n - 2, n + 2, 2 * n] };
        return { fest: [2 * n], kandidaten: [(n - 1) * (n - 1), (n + 1) * (n + 1), ans + 10, ans - 10, ans + 1, ans - 1] };
      },
    },
    komma: {
      erzeuger: ERZEUGER_KOMMA,
      ausSchluessel: ausSchluesselKomma,
      fehler: function (q) {
        var ans = q.ans, fest = [];
        if (q.luecke) fest = [ziffernweiseZehn(q.a)];
        else if (q.paket === 'D3' || q.paket === 'D1') fest = [kommaTrennt(q)];
        else if (q.op === '*' && ZEHNERPOTENZEN.indexOf(q.b) !== -1) fest = [q.a / q.b, ans * 10];
        else if (q.op === '/') fest = [q.a * q.b, ans * 10];
        return { fest: fest, kandidaten: [ans * 10, ans / 10, ans + 0.1, ans - 0.1, ans + 0.01, ans - 0.01, ans + 1, ans - 1] };
      },
    },
  };

  // Vorlesen (Spec 5.6): „7 hoch 2“, „0 Komma 7 5“ (Ziffern nach dem Komma einzeln), „mal“, „geteilt durch“.
  function vorlesText(display) {
    return String(display)
      .replace(/(\d+),(\d+)/g, function (_, g, n) { return g + ' Komma ' + n.split('').join(' '); })
      .replace(/²/g, ' hoch 2')
      .replace(/·/g, ' mal ').replace(/ : /g, ' geteilt durch ')
      .replace(/\+/g, ' plus ').replace(/−/g, ' minus ')
      .replace(/[□_]/g, ' wie viel ').replace(/= \?/, '').replace(/=/g, ' gleich ')
      .replace(/%/g, ' Prozent').replace(/\s+/g, ' ').trim();
  }

  // Erklärung zum Mitmachen (Spec 5.3): ein Satz und eine Beispielaufgabe.
  var ERKLAERUNG = {
    quadrat: {
      satz: 'Eine Quadratzahl ist eine Zahl mal sich selbst: 7² = 7 · 7 = 49.',
      beispiel: { display: '6² = ?', ans: 36, choices: [12, 36, 30, 49], weg: '6² = 6 · 6 = 36' },
    },
    komma: {
      satz: 'Beim Rechnen mit Kommazahlen stehen Zehntel unter Zehnteln und Hundertstel unter Hundertsteln: 0,3 ist dasselbe wie 0,30. Zum Eintippen gibt es eine Komma-Taste.',
      beispiel: { display: '0,3 + 0,25 = ?', ans: 0.55, choices: [0.28, 0.55, 0.325, 5.5], weg: '0,30 + 0,25 = 0,55' },
    },
  };

  var api = {
    BEREICHE: BEREICHE, PAKETE_JE_BEREICH: PAKETE_JE_BEREICH, PAKET_INFO: PAKET_INFO, ERKLAERUNG: ERKLAERUNG,
    erzeugeAufgabe: erzeugeAufgabe, ablenker: ablenker, gewicht: gewicht, ausSchluessel: ausSchluessel,
    erzeugeSequenz: erzeugeSequenz, formatZahl: formatZahl, parseZahl: parseZahl, zahlGleich: zahlGleich,
    sollAutoAbsendenKomma: sollAutoAbsendenKomma, vorlesText: vorlesText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.UnterstufeLogic = api;
})(typeof self !== 'undefined' ? self : this);
