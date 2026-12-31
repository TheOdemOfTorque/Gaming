// Klasse 5 und 6 (Gymnasium): Quadratzahlen, Dezimalzahlen, Brüche, Bruchrechnen, Dezimalbrüche.
// Gleiche Schnittstelle wie PlusMinusLogic, damit der Trainer je Bereich umschaltet.
// Spec: Vault dev/gaming/specs/Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design.md
// Tests: tests/unit/unterstufe-logic.test.js. Im Browser als UnterstufeLogic, in Jest per require.
(function (root) {
  'use strict';

  var ANTWORTEN = typeof require === 'function' ? require('./antworten-logic.js') : root.AntwortenLogic;

  var PAKETE_JE_BEREICH = {
    quadrat: ['Q1', 'Q2', 'Q3', 'Q4'],
    komma: ['D1', 'D2', 'D3', 'D4', 'D5'],
    brueche: ['B1', 'B2', 'B3', 'B4'],
    bruchrechnen: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'], // gleiche Reihenfolge wie in dinos.js
    dezimalbrueche: ['U1', 'U2', 'U3', 'U4'],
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
    B1: { titel: 'Erweitern',       beispiel: { brueche: '2/3 = □/12' } },
    B2: { titel: 'Kürzen',          beispiel: { brueche: '12/18 = □/3' } },
    B3: { titel: 'Nenner gesucht',  beispiel: { brueche: '3/4 = 15/□' } },
    B4: { titel: 'Ganz kürzen',     beispiel: { brueche: '12/18 ganz kürzen mit □' } },
    R1: { titel: 'Gleicher Nenner',          beispiel: { bruchrechnen: '2/7 + 3/7 = □/7' } },
    R2: { titel: 'Ein Nenner passt schon',   beispiel: { bruchrechnen: '1/2 + 1/4 = □/4' } },
    R3: { titel: 'Verschiedene Nenner',      beispiel: { bruchrechnen: '1/2 + 1/3 = □/6' } },
    R4: { titel: 'Bruch von einer Zahl',     beispiel: { bruchrechnen: '3/4 von 20' } },
    R5: { titel: 'Bruch mal Bruch',          beispiel: { bruchrechnen: '2/3 · 4/5 = □/15' } },
    R6: { titel: 'Bruch durch Bruch',        beispiel: { bruchrechnen: '3/4 : 2/5 = □/8' } },
    U1: { titel: 'Zehntel und Hundertstel', beispiel: { dezimalbrueche: '7/10 = 0,7' } },
    U2: { titel: 'Wichtige Brüche',         beispiel: { dezimalbrueche: '3/4 = 0,75' } },
    U3: { titel: 'Kommazahl als Bruch',     beispiel: { dezimalbrueche: '0,75 = □/4' } },
    U4: { titel: 'Prozent',                 beispiel: { dezimalbrueche: '1/4 = 25 %' } },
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
    // Auch „,5“ (= 0,5) und „7,“ (= 7) zählen; ein Kind lässt die Null oder die Nachkommastellen gern weg.
    if (!/^(\d+[.,]?\d*|[.,]\d+)$/.test(t)) return NaN;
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

  // ── Brüche ──
  // Eine Aufgabe ist (art, z/n, f): z/n ist der gekürzte Grundbruch, f der Faktor.
  // e: z/n = _/(n·f)   k: (z·f)/(n·f) = _/n   ne: z/n = (z·f)/_   nk: (z·f)/(n·f) = z/_   g: (z·f)/(n·f) ganz kürzen mit _
  function ggT(a, b) { return b ? ggT(b, a % b) : a; }
  var BRUCH_ARTEN = {
    e:  function (z, n, f) { return { display: z + '/' + n + ' = _/' + (n * f), ans: z * f }; },
    k:  function (z, n, f) { return { display: (z * f) + '/' + (n * f) + ' = _/' + n, ans: z }; },
    ne: function (z, n, f) { return { display: z + '/' + n + ' = ' + (z * f) + '/_', ans: n * f }; },
    nk: function (z, n, f) { return { display: (z * f) + '/' + (n * f) + ' = ' + z + '/_', ans: n }; },
    g:  function (z, n, f) { return { display: (z * f) + '/' + (n * f) + ' ganz kürzen mit _', ans: f }; },
  };
  var BRUCH_PAKET = { e: 'B1', k: 'B2', ne: 'B3', nk: 'B3', g: 'B4' };
  function bruchPasst(art, z, n, f) {
    if (!BRUCH_ARTEN[art] || n < 2 || n > 12 || z < 1 || z >= n || ggT(z, n) !== 1) return false;
    return f >= 2 && f <= (art === 'g' ? 9 : 6) && n * f <= 100;
  }
  function bruchAufgabe(art, z, n, f) {
    var a = BRUCH_ARTEN[art](z, n, f);
    return { bereich: 'brueche', art: art, z: z, n: n, f: f, a: z, b: n, ans: a.ans, luecke: true,
             key: 'b:' + art + ':' + z + '/' + n + ':' + f, display: a.display };
  }
  function zufallsBruch(art, rng) {
    var z, n, f;
    // Zähler 1 ist immer teilerfremd und käme sonst in über einem Drittel der Aufgaben vor
    // (bei „Kürzen“ wäre die Lösung dann fast immer 1): nur jeden fünften solchen Bruch behalten.
    do { n = zahl(rng, 2, 12); z = zahl(rng, 1, n - 1); f = zahl(rng, 2, art === 'g' ? 9 : 6); }
    while (!bruchPasst(art, z, n, f) || (z === 1 && art !== 'g' && rng() < 0.8));
    return bruchAufgabe(art, z, n, f);
  }
  var ERZEUGER_BRUCH = {
    B1: function (rng) { return zufallsBruch('e', rng); },
    B2: function (rng) { return zufallsBruch('k', rng); },
    B3: function (rng) { return zufallsBruch(rng() < 0.5 ? 'ne' : 'nk', rng); },
    B4: function (rng) { return zufallsBruch('g', rng); },
  };
  function ausSchluesselBruch(key, pakete) {
    var m = /^b:(e|k|ne|nk|g):(\d+)\/(\d+):(\d+)$/.exec(key);
    if (!m) return null;
    var art = m[1], z = +m[2], n = +m[3], f = +m[4];
    if (!bruchPasst(art, z, n, f) || pakete.indexOf(BRUCH_PAKET[art]) === -1) return null;
    var q = bruchAufgabe(art, z, n, f); q.paket = BRUCH_PAKET[art]; return q;
  }
  // Typische Fehler (Padberg/Wartha): addieren statt malnehmen, ± 1, doppelt und halb; bei B4 kleinere Teiler.
  function bruchFehler(q) {
    var z = q.z, n = q.n, f = q.f, ans = q.ans, fest = [];
    if (q.art === 'e') fest = [z + n * f - n];
    else if (q.art === 'k') fest = [z * f - (n * f - n)];
    else if (q.art === 'ne') fest = [n + z * f - z];
    else if (q.art === 'nk') fest = [n * f - (z * f - z)];
    else for (var t = 2; t < f; t++) if (f % t === 0) fest.push(t);
    var kandidaten = [ans + 1, ans - 1, ans * 2, ans / 2, ans + 2, ans - 2].filter(function (x) { return x > 0 && x % 1 === 0; });
    return { fest: fest.filter(function (x) { return x > 0; }), kandidaten: kandidaten };
  }

  // ── Bruchrechnen ──
  // Schlüssel br:<art>:…  z: gleicher Nenner, Zähler gesucht   n: gleicher Nenner, Nenner gesucht
  // e: ein Nenner ist ein Vielfaches des anderen, Zähler gesucht   v: Bruch von einer Zahl (br:v:3/4:20)
  // k: verschiedene Nenner, Zähler gesucht   mz, mn: mal, Zähler oder Nenner gesucht (br:mz:2/3*4/5)   d: geteilt (br:d:3/4:2/5)
  var RECHEN_PAKET = { z: 'R1', n: 'R1', e: 'R2', k: 'R3', v: 'R4', mz: 'R5', mn: 'R5', d: 'R6' };
  function echterBruch(z, n, max) { return n >= 2 && n <= max && z >= 1 && z < n; }
  function rechenPasst(art, z1, n1, op, z2, n2) {
    if (!echterBruch(z1, n1, 12) || !echterBruch(z2, n2, 12)) return false;
    if (art === 'e') {
      var k = Math.min(n1, n2), g = Math.max(n1, n2);
      if (k === g || g % k !== 0 || ggT(z1, n1) !== 1 || ggT(z2, n2) !== 1) return false;
    } else if (n1 !== n2 || n1 < 3) return false;
    // Summe höchstens 1, Differenz über 0
    return op === '+' ? z1 * n2 + z2 * n1 <= n1 * n2 : z1 * n2 > z2 * n1;
  }
  function rechenAufgabe(art, z1, n1, op, z2, n2) {
    var g = Math.max(n1, n2), x = z1 * g / n1, y = z2 * g / n2, e = op === '+' ? x + y : x - y;
    return { bereich: 'bruchrechnen', art: art, op: op, z1: z1, n1: n1, z2: z2, n2: n2, a: z1, b: z2,
             ans: art === 'n' ? g : e, luecke: true, key: 'br:' + art + ':' + z1 + '/' + n1 + op + z2 + '/' + n2,
             display: z1 + '/' + n1 + ' ' + OP_ZEICHEN[op] + ' ' + z2 + '/' + n2 + ' = ' + (art === 'n' ? e + '/_' : '_/' + g) };
  }
  function kleinstesVielfaches(a, b) { return a * b / ggT(a, b); }
  // R3, R5 und R6: zwei echte, gekürzte Brüche. Das Ergebnis bleibt ungekürzt.
  function zweiPasst(art, z1, n1, op, z2, n2) {
    var max = art === 'k' ? 8 : 10;
    if (!echterBruch(z1, n1, max) || !echterBruch(z2, n2, max) || ggT(z1, n1) !== 1 || ggT(z2, n2) !== 1) return false;
    if (art === 'd') return op === ':' && (z1 !== z2 || n1 !== n2);
    if (art !== 'k') return op === '*' && (art === 'mn' || z1 * z2 > 1);
    if (n1 % n2 === 0 || n2 % n1 === 0 || kleinstesVielfaches(n1, n2) > 24) return false;
    return op === '+' ? z1 * n2 + z2 * n1 <= n1 * n2 : op === '-' && z1 * n2 > z2 * n1;
  }
  function zweiAufgabe(art, z1, n1, op, z2, n2) {
    var z, n;
    if (art === 'k') { n = kleinstesVielfaches(n1, n2); var x = z1 * n / n1, y = z2 * n / n2; z = op === '+' ? x + y : x - y; }
    else { z = z1 * (art === 'd' ? n2 : z2); n = n1 * (art === 'd' ? z2 : n2); }
    return { bereich: 'bruchrechnen', art: art, op: op, z1: z1, n1: n1, z2: z2, n2: n2, a: z1, b: z2, ez: z, en: n,
             ans: art === 'mn' ? n : z, luecke: true, key: 'br:' + art + ':' + z1 + '/' + n1 + op + z2 + '/' + n2,
             display: z1 + '/' + n1 + ' ' + (op === ':' ? ':' : OP_ZEICHEN[op]) + ' ' + z2 + '/' + n2 + ' = ' + (art === 'mn' ? z + '/_' : '_/' + n) };
  }
  function vonPasst(z, n, x) { return echterBruch(z, n, 12) && ggT(z, n) === 1 && x % n === 0 && x >= 2 * n && x <= 10 * n && x <= 100; }
  function vonAufgabe(z, n, x) {
    return { bereich: 'bruchrechnen', art: 'v', op: 'von', z1: z, n1: n, zahl: x, a: z, b: x, ans: x / n * z, luecke: false,
             key: 'br:v:' + z + '/' + n + ':' + x, display: z + '/' + n + ' von ' + x + ' = ?' };
  }
  // Alle möglichen R2- und R4-Aufgaben, damit die Anteile stimmen und nichts ausgewürfelt werden muss.
  // Plus steht je Bruchpaar einmal in der Liste (kleiner Nenner vorn), getauscht wird beim Erzeugen.
  var R2_PLUS = [], R2_MINUS = [], R4_STAMM = [], R4_REST = [];
  var R3_PLUS = [], R3_MINUS = [], R5_EINS = [], R5_REST = [], R5_NENNER = [], R6 = []; // hier steht jede Reihenfolge einzeln
  (function () {
    for (var n1 = 2; n1 <= 12; n1++) for (var z1 = 1; z1 < n1; z1++) {
      for (var n2 = 2; n2 <= 12; n2++) for (var z2 = 1; z2 < n2; z2++) {
        if (n1 < n2 && rechenPasst('e', z1, n1, '+', z2, n2)) R2_PLUS.push([z1, n1, z2, n2]);
        if (rechenPasst('e', z1, n1, '-', z2, n2)) R2_MINUS.push([z1, n1, z2, n2]);
        if (zweiPasst('k', z1, n1, '+', z2, n2)) R3_PLUS.push([z1, n1, z2, n2]);
        if (zweiPasst('k', z1, n1, '-', z2, n2)) R3_MINUS.push([z1, n1, z2, n2]);
        if (zweiPasst('mz', z1, n1, '*', z2, n2)) (z1 === 1 || z2 === 1 ? R5_EINS : R5_REST).push([z1, n1, z2, n2]);
        if (zweiPasst('mn', z1, n1, '*', z2, n2)) R5_NENNER.push([z1, n1, z2, n2]);
        if (zweiPasst('d', z1, n1, ':', z2, n2)) R6.push([z1, n1, z2, n2]);
      }
      for (var f = 2; f <= 10; f++) if (vonPasst(z1, n1, n1 * f)) (z1 === 1 ? R4_STAMM : R4_REST).push([z1, n1, n1 * f]);
    }
  })();
  function zweiAus(art, op, liste, rng) { var p = waehle(liste, rng); return zweiAufgabe(art, p[0], p[1], op, p[2], p[3]); }
  var ERZEUGER_RECHNEN = {
    R1: function (rng) {
      var n = zahl(rng, 3, 12), art = rng() < 0.5 ? 'z' : 'n', a, b;
      if (rng() < 0.5) {
        do { a = zahl(rng, 1, n - 1); b = zahl(rng, 1, n - 1); } while (a + b > n);
        return rechenAufgabe(art, a, n, '+', b, n);
      }
      do { a = zahl(rng, 2, n - 1); b = zahl(rng, 1, n - 1); } while (b >= a);
      return rechenAufgabe(art, a, n, '-', b, n);
    },
    R2: function (rng) {
      var p;
      if (rng() < 0.5) {
        p = waehle(R2_PLUS, rng);
        return rng() < 0.5 ? rechenAufgabe('e', p[0], p[1], '+', p[2], p[3]) : rechenAufgabe('e', p[2], p[3], '+', p[0], p[1]);
      }
      p = waehle(R2_MINUS, rng);
      return rechenAufgabe('e', p[0], p[1], '-', p[2], p[3]);
    },
    // Zähler 1 verlangt nur einen Schritt: jede fünfte Aufgabe.
    R4: function (rng) { var p = waehle(rng() < 0.2 ? R4_STAMM : R4_REST, rng); return vonAufgabe(p[0], p[1], p[2]); },
    R3: function (rng) { return rng() < 0.5 ? zweiAus('k', '+', R3_PLUS, rng) : zweiAus('k', '-', R3_MINUS, rng); },
    // Mit einem Zähler 1 genügt es, den anderen abzuschreiben: jede vierte Aufgabe mit Lücke im Zähler.
    R5: function (rng) {
      if (rng() < 0.5) return zweiAus('mn', '*', R5_NENNER, rng);
      return zweiAus('mz', '*', rng() < 0.25 ? R5_EINS : R5_REST, rng);
    },
    R6: function (rng) { return zweiAus('d', ':', R6, rng); },
  };
  function ausSchluesselRechnen(key, pakete) {
    var m = /^br:([zne]):(\d+)\/(\d+)([-+])(\d+)\/(\d+)$/.exec(key), v = /^br:v:(\d+)\/(\d+):(\d+)$/.exec(key), q = null;
    var w = /^br:(k|mz|mn|d):(\d+)\/(\d+)([-+*:])(\d+)\/(\d+)$/.exec(key);
    if (m && rechenPasst(m[1], +m[2], +m[3], m[4], +m[5], +m[6])) q = rechenAufgabe(m[1], +m[2], +m[3], m[4], +m[5], +m[6]);
    else if (v && vonPasst(+v[1], +v[2], +v[3])) q = vonAufgabe(+v[1], +v[2], +v[3]);
    else if (w && zweiPasst(w[1], +w[2], +w[3], w[4], +w[5], +w[6])) q = zweiAufgabe(w[1], +w[2], +w[3], w[4], +w[5], +w[6]);
    // Andere Schreibweisen derselben Aufgabe (führende Null) zählen nicht.
    if (!q || q.key !== key || pakete.indexOf(RECHEN_PAKET[q.art]) === -1) return null;
    q.paket = RECHEN_PAKET[q.art];
    return q;
  }
  // Typische Fehler: Nenner addieren, falsche Rechenart, ohne Erweitern rechnen, nur einen der zwei Schritte bei „von“,
  // bei mal addieren, bei geteilt nicht umdrehen. Bei mal und geteilt dazu die Nachbarn im Einmaleins.
  function rechenFehler(q) {
    var ans = q.ans, fest, nah = [ans + 1, ans - 1, ans + 2, ans - 2];
    if (q.art === 'v') {
      var teil = q.zahl / q.n1;
      fest = q.z1 > 1 ? teil : q.zahl - ans;
      nah.push(ans + teil, ans - teil);
    } else if (q.art === 'n') fest = q.n1 + q.n2;
    else if (q.op === '*' || q.op === ':') {
      var f = q.art === 'mz' ? [q.z1, q.z2] : q.art === 'mn' ? [q.n1, q.n2] : [q.z1, q.n2];
      fest = q.art === 'd' ? q.z1 * q.z2 : f[0] + f[1];
      nah.push(ans + f[0], ans - f[0], ans + f[1], ans - f[1]);
    } else {
      var plus = q.art === 'z' ? q.op === '-' : q.op === '+';
      fest = plus ? q.z1 + q.z2 : Math.abs(q.z1 - q.z2);
    }
    return { fest: [fest], kandidaten: nah };
  }
  // Der Weg zur Lösung als Text, nach einem Fehler gezeigt. Nur das Bruchrechnen hat einen, sonst null.
  function rechenweg(q) {
    if (!q || q.bereich !== 'bruchrechnen') return null;
    if (q.art === 'v') {
      var teil = q.zahl / q.n1;
      return q.zahl + ' : ' + q.n1 + ' = ' + teil + (q.z1 > 1 ? ', dann ' + teil + ' · ' + q.z1 + ' = ' + q.ans : '');
    }
    if (q.op === '*') return q.z1 + ' · ' + q.z2 + ' = ' + q.ez + ' und ' + q.n1 + ' · ' + q.n2 + ' = ' + q.en + ', also ' + q.ez + '/' + q.en;
    if (q.op === ':') return 'Umdrehen und malnehmen: ' + q.z1 + '/' + q.n1 + ' · ' + q.n2 + '/' + q.z2 + ' = ' + q.ez + '/' + q.en;
    var g = q.art === 'k' ? q.en : Math.max(q.n1, q.n2), x = q.z1 * g / q.n1, y = q.z2 * g / q.n2, op = ' ' + OP_ZEICHEN[q.op] + ' ';
    var e = q.op === '+' ? x + y : x - y;
    if (q.art === 'k') return q.z1 + '/' + q.n1 + ' = ' + x + '/' + g + ' und ' + q.z2 + '/' + q.n2 + ' = ' + y + '/' + g + ', also ' + x + '/' + g + op + y + '/' + g + ' = ' + e + '/' + g;
    if (q.art !== 'e') return x + op + y + ' = ' + e + ', der Nenner ' + g + ' bleibt gleich';
    var erweitert = q.n1 < g ? q.z1 + '/' + q.n1 + ' = ' + x + '/' + g : q.z2 + '/' + q.n2 + ' = ' + y + '/' + g;
    return erweitert + ', also ' + x + '/' + g + op + y + '/' + g + ' = ' + e + '/' + g;
  }

  // Brüche gestapelt anzeigen (Spec 5.4). Alles andere wird maskiert; gespeichert wird nur der Text.
  function maskiere(t) { return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function bruchHtml(text) {
    return maskiere(String(text)).replace(/(\d+|□)\/(\d+|□)/g, function (_, z, n) {
      return '<span class="bruch"><span class="z">' + z + '</span><span class="n">' + n + '</span></span>';
    });
  }
  // Nenner als Wort: 3 → Drittel, 18 → Achtzehntel, 36 → Sechsunddreißigstel; sonst null („durch“).
  var EINER = ['', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'];
  var ZEHNER = { 2: 'zwanzig', 3: 'dreißig', 4: 'vierzig', 5: 'fünfzig', 6: 'sechzig', 7: 'siebzig', 8: 'achtzig', 9: 'neunzig' };
  var NENNER_FEST = { 2: 'Halbe', 3: 'Drittel', 4: 'Viertel', 5: 'Fünftel', 6: 'Sechstel', 7: 'Siebtel', 8: 'Achtel',
    9: 'Neuntel', 10: 'Zehntel', 11: 'Elftel', 12: 'Zwölftel', 16: 'Sechzehntel', 17: 'Siebzehntel', 100: 'Hundertstel', 1000: 'Tausendstel' };
  function nennerWort(n) {
    if (NENNER_FEST[n]) return NENNER_FEST[n];
    var w = null;
    if (n >= 13 && n <= 19) w = EINER[n - 10] + 'zehntel';
    else if (n >= 20 && n <= 99) w = (n % 10 ? EINER[n % 10] + 'und' : '') + ZEHNER[Math.floor(n / 10)] + 'stel';
    return w && w.charAt(0).toUpperCase() + w.slice(1);
  }

  // ── Dezimalbrüche ──
  // Schlüssel u:<art>:<z>/<n> bzw. u:kp:<hundertstel>.
  // k: z/n = ?   z: Komma = _/n   n: Komma = 1/_   p: z/n = _ %   kp: 0,35 = _ %
  var WICHTIGE_BRUECHE = [[1, 2], [1, 4], [3, 4], [1, 5], [2, 5], [3, 5], [4, 5], [1, 8], [3, 8], [5, 8], [7, 8], [1, 20], [1, 25], [1, 50]];
  var PROZENT_BRUECHE = WICHTIGE_BRUECHE.filter(function (b) { return 100 % b[1] === 0; })
    .concat([[1, 10], [3, 10], [7, 10], [9, 10]]);
  function istIn(liste, z, n) { return liste.some(function (b) { return b[0] === z && b[1] === n; }); }
  function dbAufgabe(art, z, n) {
    var w = runde3(z / n), d;
    if (art === 'k') d = { display: z + '/' + n + ' = ?', ans: w };
    else if (art === 'z') d = { display: formatZahl(w) + ' = _/' + n, ans: z };
    else if (art === 'n') d = { display: formatZahl(w) + ' = 1/_', ans: n };
    else if (art === 'p') d = { display: z + '/' + n + ' = _ %', ans: Math.round(100 * z / n) };
    else d = { display: formatZahl(z / 100) + ' = _ %', ans: z };
    return { bereich: 'dezimalbrueche', art: art, z: z, n: n, a: z, b: n, ans: d.ans, luecke: art !== 'k',
             key: art === 'kp' ? 'u:kp:' + z : 'u:' + art + ':' + z + '/' + n, display: d.display };
  }
  function waehle(liste, rng) { return liste[zahl(rng, 0, liste.length - 1)]; }
  var ERZEUGER_DB = {
    U1: function (rng) {
      if (rng() < 0.5) return dbAufgabe('k', zahl(rng, 1, 9), 10);
      return dbAufgabe('k', ohneNull(rng, 1, 99), 100);
    },
    U2: function (rng) { var b = waehle(WICHTIGE_BRUECHE, rng); return dbAufgabe('k', b[0], b[1]); },
    U3: function (rng) {
      if (rng() < 0.35) { var e = waehle(WICHTIGE_BRUECHE.filter(function (b) { return b[0] === 1; }), rng); return dbAufgabe('n', 1, e[1]); }
      // Zähler gesucht nur bei Brüchen mit Zähler über 1, sonst wäre die Lösung zu oft 1.
      var b = waehle(WICHTIGE_BRUECHE.filter(function (x) { return x[0] > 1; }), rng); return dbAufgabe('z', b[0], b[1]);
    },
    U4: function (rng) {
      if (rng() < 0.5) { var b = waehle(PROZENT_BRUECHE, rng); return dbAufgabe('p', b[0], b[1]); }
      return dbAufgabe('kp', zahl(rng, 1, 99), 100);
    },
  };
  var DB_PASST = {
    U1: function (art, z, n) { return art === 'k' && ((n === 10 && z >= 1 && z <= 9) || (n === 100 && z >= 1 && z <= 99 && z % 10 !== 0)); },
    U2: function (art, z, n) { return art === 'k' && istIn(WICHTIGE_BRUECHE, z, n); },
    U3: function (art, z, n) { return (art === 'z' && z > 1 && istIn(WICHTIGE_BRUECHE, z, n)) || (art === 'n' && z === 1 && istIn(WICHTIGE_BRUECHE, z, n)); },
    U4: function (art, z, n) { return (art === 'p' && istIn(PROZENT_BRUECHE, z, n)) || (art === 'kp' && n === 100 && z >= 1 && z <= 99); },
  };
  function ausSchluesselDB(key, pakete) {
    var m = /^u:(k|z|n|p):(\d+)\/(\d+)$/.exec(key) || /^u:(kp):(\d+)()$/.exec(key);
    if (!m) return null;
    var art = m[1], z = +m[2], n = art === 'kp' ? 100 : +m[3];
    for (var i = 0; i < pakete.length; i++) {
      var p = pakete[i];
      if (DB_PASST[p] && DB_PASST[p](art, z, n)) { var q = dbAufgabe(art, z, n); q.paket = p; return q; }
    }
    return null;
  }
  // Typische Fehler: Nenner als Nachkommastelle (1/4 = 0,4), Zähler und Nenner hintereinander (0,34),
  // Kommazahl als ganze Zahl gelesen (0,125 = 1/125), Prozent um eine Stelle verschoben.
  function dbFehler(q) {
    var z = q.z, n = q.n, ans = q.ans, ziffern = function (s) { return Number('0.' + s); };
    if (q.art === 'k') {
      // Immer ein Kommafehler (mal oder geteilt durch 10), dazu der typische Fehler des Pakets:
      // U1 fehlende oder zusätzliche Null (7/100 → 0,7; 7/10 → 0,07), U2 Nenner als Nachkommastelle (1/4 → 0,4).
      var kommaFehler = hatHoechstensDrei(ans / 10) ? ans / 10 : ans * 10, typisch = null;
      if (n === 10) typisch = z / 100;
      else if (n === 100) typisch = z < 10 ? z / 10 : null;
      else typisch = ziffern(n);
      return { fest: [typisch, kommaFehler],
        kandidaten: [ans + 0.1, ans - 0.1, ans + 0.05, ans - 0.05, ans + 0.01, ans - 0.01, ans * 10, ans / 10] };
    }
    var ganz = function (xs) { return xs.filter(function (x) { return x > 0 && x % 1 === 0 && (q.art.charAt(0) !== 'p' && q.art !== 'kp' || x < 100); }); };
    if (q.art === 'z' || q.art === 'n') {
      var stellenText = String(runde3(z / n)).split('.')[1] || '';
      return { fest: ganz([+stellenText, n - z]), kandidaten: ganz([ans + 1, ans - 1, ans * 2, ans / 2, ans + 2, 10, 100]) };
    }
    if (q.art === 'p') return { fest: ganz([+('' + z + n), n]), kandidaten: ganz([ans + 5, ans - 5, ans + 10, ans - 10, ans + 1, ans - 1]) };
    return { fest: ganz([ans % 10 === 0 ? ans / 10 : ans * 10]), kandidaten: ganz([ans + 1, ans - 1, ans + 10, ans - 10, ans + 5, ans - 5]) };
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

  function typischeFehler(q) { return BEREICH_LOGIK[q.bereich].fehler(q); }

  // Drei falsche Antworten: mindestens ein typischer Fehler, dazu weitere und Zahlen in der Nähe der Lösung.
  // Nie negativ, nie gleich aussehend. „In der Nähe“: halb bis doppelt so groß, bei kleinen Zahlen auch etwas weiter.
  function ablenker(q, rng) {
    rng = rng || Math.random;
    var ans = q.ans, f = typischeFehler(q), prozent = q.paket === 'U4';
    function geht(x) { return x != null && Number.isFinite(x) && x > 0 && !zahlGleich(x, ans) && hatHoechstensDrei(x) && !(prozent && x >= 100); }
    function nah(x) { return geht(x) && (x >= ans / 2 && x <= ans * 2 || Math.abs(x - ans) <= (ans < 1 ? 1 : ans < 10 ? 3 : 0)); }
    var folge = ANTWORTEN.folgeStattMischen((f.kandidaten || []).length, rng);
    var fest = (f.fest || []).filter(geht).map(runde3), alle = fest.concat((f.kandidaten || []).filter(geht).map(runde3));
    // Mal und geteilt durch 10, 100, 1000: oft ein zweiter Kommafehler, sonst verraten die Ziffern die Lösung
    var d2 = q.paket === 'D2', komma = d2 ? fest.concat([ans * 10, ans / 10, ans * 100, ans / 100].filter(geht).map(runde3)) : [];
    alle = alle.concat(komma);
    // Bei Lösungen bis 3 bleiben fast nur die vorderen Plätze. Zum Ausgleich liegen größere dort seltener.
    var gross = ans > 3 && ans % 1 === 0 && q.bereich !== 'quadrat';
    var schritt = Math.pow(10, -stellen(ans));
    [1, 2, 3, 5, 10, 20].forEach(function (d) { alle = alle.concat([ans + d * schritt, ans - d * schritt].map(runde3).filter(nah)); });
    var vorgabe = { kleinste: gross ? 12 : 0, zweitkleinste: gross ? 8 : 0 };
    // Für D2 ausgemessen: kein Trick über 35 %, unter den Zahlen mit gleichen Ziffern keine Stelle über 45 % (AV1, AV11)
    if (d2) vorgabe = { kleinste: gross ? 12 : 0, zweitkleinste: gross ? 24 : 0, nachbar: 36, kleinsteMitZiffern: 12, mittlereMitZiffern: -18 };
    return ANTWORTEN.ziehe(ans, alle, folge, { muss: fest, gern: komma, oft: 0.6, komma: d2, vorgabe: vorgabe });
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
    dezimalbrueche: {
      erzeuger: ERZEUGER_DB,
      ausSchluessel: ausSchluesselDB,
      fehler: dbFehler,
    },
    brueche: {
      erzeuger: ERZEUGER_BRUCH,
      ausSchluessel: ausSchluesselBruch,
      fehler: bruchFehler,
    },
    bruchrechnen: {
      erzeuger: ERZEUGER_RECHNEN,
      ausSchluessel: ausSchluesselRechnen,
      fehler: rechenFehler,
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
      .replace(/(\d+|□|_)\/(\d+|□|_)/g, function (_, z, n) {
        var zt = /\d/.test(z) ? z : 'wie viel';
        if (z === '1' && n === '2') return 'ein Halb';
        if (/\d/.test(n) && nennerWort(+n)) return (z === '1' ? 'ein' : zt) + ' ' + nennerWort(+n);
        return zt + ' durch ' + (/\d/.test(n) ? n : 'wie viel');
      })
      .replace(/(\d+),(\d+)/g, function (_, g, n) { return g + ' Komma ' + n.split('').join(' '); })
      .replace(/²/g, ' hoch 2')
      .replace(/·/g, ' mal ').replace(/ : /g, ' geteilt durch ')
      .replace(/\+/g, ' plus ').replace(/−/g, ' minus ')
      .replace(/[□_]/g, ' wie viel ').replace(/= \?/, '').replace(/=/g, ' gleich ')
      .replace(/%/g, ' Prozent').replace(/\s+/g, ' ').trim();
  }

  // Eigene Erklärung vor der ersten Runde mit einem Paket, das später dazukam (Spec „Bruchrechnen zweiter Schnitt“, 4).
  var ERKLAERUNG_PAKET = {
    R3: {
      satz: 'Haben zwei Brüche verschiedene Nenner, erweitere beide auf denselben Nenner. Dann rechnest du nur mit den Zählern.',
      beispiel: { display: '1/2 + 1/3 = □/6', ans: 5, choices: [5, 2, 4, 6], weg: '1/2 = 3/6 und 1/3 = 2/6, also 3/6 + 2/6 = 5/6' },
    },
    R5: {
      satz: 'Bruch mal Bruch: Zähler mal Zähler und Nenner mal Nenner.',
      beispiel: { display: '2/3 · 4/5 = □/15', ans: 8, choices: [8, 6, 7, 10], weg: '2 · 4 = 8 und 3 · 5 = 15, also 8/15' },
    },
    R6: {
      satz: 'Durch einen Bruch teilst du, indem du ihn umdrehst und malnimmst. Umgedreht wird nur der zweite Bruch.',
      beispiel: { display: '3/4 : 2/5 = □/8', ans: 15, choices: [15, 6, 14, 12], weg: 'Umdrehen und malnehmen: 3/4 · 5/2 = 15/8' },
    },
  };

  // Erklärung zum Mitmachen (Spec 5.3): ein Satz und eine Beispielaufgabe.
  var ERKLAERUNG = {
    dezimalbrueche: {
      satz: 'Brüche mit Nenner 10, 100 oder 1000 schreibst du direkt mit Komma: 3/10 = 0,3 und 25/100 = 0,25. Andere Brüche erst erweitern: 1/4 = 25/100 = 0,25 und 1/8 = 125/1000 = 0,125. Rückwärts genauso: 0,75 = 75/100 = 3/4. Prozent heißt Hundertstel: 25/100 = 25 %. Die wichtigen Brüche lohnt es sich auswendig zu lernen. Zum Eintippen gibt es eine Komma-Taste.',
      beispiel: { display: '1/4 = ?', ans: 0.25, choices: [0.25, 0.4, 0.14, 0.5], weg: '1/4 = 25/100 = 0,25' },
    },
    brueche: {
      satz: 'Beim Erweitern nimmst du Zähler und Nenner mit derselben Zahl mal, beim Kürzen teilst du beide durch dieselbe Zahl. Der Bruch bleibt gleich viel wert. Ganz kürzen heißt: mit der größten Zahl kürzen, durch die beide teilbar sind.',
      beispiel: { display: '1/2 = □/4', ans: 2, choices: [2, 3, 4, 1], weg: 'Der Nenner wird mal 2 genommen (2 · 2 = 4), also auch der Zähler: 1 · 2 = 2.' },
    },
    bruchrechnen: {
      satz: 'Bei gleichem Nenner rechnest du nur mit den Zählern, der Nenner bleibt: 2/7 + 3/7 = 5/7. Passt ein Nenner noch nicht, erweitere erst: 1/2 + 1/4 = 2/4 + 1/4 = 3/4. Ein Bruch von einer Zahl: erst durch den Nenner teilen, dann mal den Zähler nehmen. 3/4 von 20 sind 15, denn 20 : 4 = 5 und 5 · 3 = 15.',
      beispiel: { display: '1/2 + 1/4 = □/4', ans: 3, choices: [3, 2, 1, 4], weg: '1/2 = 2/4, also 2/4 + 1/4 = 3/4' },
    },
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
    erzeugeAufgabe: erzeugeAufgabe, ablenker: ablenker, typischeFehler: typischeFehler, gewicht: gewicht, ausSchluessel: ausSchluessel,
    erzeugeSequenz: erzeugeSequenz, formatZahl: formatZahl, parseZahl: parseZahl, zahlGleich: zahlGleich,
    sollAutoAbsendenKomma: sollAutoAbsendenKomma, vorlesText: vorlesText, bruchHtml: bruchHtml,
    rechenweg: rechenweg,
    ERKLAERUNG_PAKET: ERKLAERUNG_PAKET,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.UnterstufeLogic = api;
})(typeof self !== 'undefined' ? self : this);
