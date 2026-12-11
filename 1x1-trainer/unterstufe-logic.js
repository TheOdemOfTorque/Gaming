// Klasse 5 und 6 (Gymnasium): Quadratzahlen, Dezimalzahlen, Brüche, Dezimalbrüche.
// Gleiche Schnittstelle wie PlusMinusLogic, damit der Trainer je Bereich umschaltet.
// Spec: Vault dev/gaming/specs/Klasse 5 und 6 Quadratzahlen, Dezimalzahlen und Brüche Design.md
// Tests: tests/unit/unterstufe-logic.test.js. Im Browser als UnterstufeLogic, in Jest per require.
(function (root) {
  'use strict';

  var PAKETE_JE_BEREICH = {
    quadrat: ['Q1', 'Q2', 'Q3', 'Q4'],
  };
  var BEREICHE = Object.keys(PAKETE_JE_BEREICH);
  var PAKET_INFO = {
    Q1: { titel: 'Bis 10²',           beispiel: { quadrat: '7² = 49' } },
    Q2: { titel: '11² bis 20²',       beispiel: { quadrat: '14² = 196' } },
    Q3: { titel: 'Rückwärts',         beispiel: { quadrat: '□² = 144' } },
    Q4: { titel: 'Zehner und Fünfer', beispiel: { quadrat: '30² = 900' } },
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

  function bereichVon(paket) {
    for (var i = 0; i < BEREICHE.length; i++) if (PAKETE_JE_BEREICH[BEREICHE[i]].indexOf(paket) !== -1) return BEREICHE[i];
    return null;
  }

  function erzeugeAufgabe(bereich, paket, rng) {
    if (!PAKETE_JE_BEREICH[bereich]) throw new Error('Unbekannter Bereich: ' + bereich);
    if (bereichVon(paket) !== bereich) throw new Error('Unbekanntes Paket: ' + paket);
    var q = ERZEUGER[paket](rng || Math.random);
    q.paket = paket;
    return q;
  }

  // Drei falsche Antworten: typische Fehler zuerst, dann Nachbarn. Nie negativ, nie gleich aussehend.
  function ablenker(q, rng) {
    rng = rng || Math.random;
    var ans = q.ans, fest = [], kandidaten = [];
    if (q.bereich === 'quadrat') {
      var n = q.a;
      if (q.luecke) kandidaten = [n - 1, n + 1, n - 2, n + 2, 2 * n];
      else { fest = [2 * n]; kandidaten = [(n - 1) * (n - 1), (n + 1) * (n + 1), ans + 10, ans - 10, ans + 1, ans - 1]; }
    }
    var gesehen = [formatZahl(ans)], w = [];
    function nimm(x) {
      if (w.length >= 3 || !Number.isFinite(x) || x < 0) return;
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
    if (bereich !== 'quadrat') return null;
    var m = /^([qw]):(\d+)$/.exec(String(key));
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
      }
      var summe = 0;
      kandidaten.forEach(function (c) { summe += gewicht(stats, c.key); });
      var z = rng() * summe, gewaehlt = kandidaten[kandidaten.length - 1];
      for (var m = 0; m < kandidaten.length; m++) { z -= gewicht(stats, kandidaten[m].key); if (z <= 0) { gewaehlt = kandidaten[m]; break; } }
      seq.push(gewaehlt);
    }
    return seq;
  }

  // Erklärung zum Mitmachen (Spec 5.3): ein Satz und eine Beispielaufgabe.
  var ERKLAERUNG = {
    quadrat: {
      satz: 'Eine Quadratzahl ist eine Zahl mal sich selbst: 7² = 7 · 7 = 49.',
      beispiel: { display: '6² = ?', ans: 36, choices: [12, 36, 30, 49], weg: '6² = 6 · 6 = 36' },
    },
  };

  var api = {
    BEREICHE: BEREICHE, PAKETE_JE_BEREICH: PAKETE_JE_BEREICH, PAKET_INFO: PAKET_INFO, ERKLAERUNG: ERKLAERUNG,
    erzeugeAufgabe: erzeugeAufgabe, ablenker: ablenker, gewicht: gewicht, ausSchluessel: ausSchluessel,
    erzeugeSequenz: erzeugeSequenz, formatZahl: formatZahl,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.UnterstufeLogic = api;
})(typeof self !== 'undefined' ? self : this);
