// Plus- und Minus-Trainer: Aufgabenpakete P1 bis P10, Ablenker, Gewichtung, Zwanzigerfeld.
// Spec: Vault dev/gaming/specs/Klassenstufen und Rechenbereiche Design.md (Abschnitte 3.1, 5.5, 6.5).
// Tests: tests/unit/plusminus-logic.test.js. Im Browser als PlusMinusLogic, in Jest per require.
(function (root) {
  'use strict';

  var ANTWORTEN = typeof require === 'function' ? require('./antworten-logic.js') : root.AntwortenLogic;

  var PAKETE = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];
  var PAKET_INFO = {
    P1:  { titel: 'Bis 10',                         zahlenraum: 10,   beispiel: { plus: '3 + 4', minus: '9 − 5' } },
    P2:  { titel: 'Ergänzen bis 10',                zahlenraum: 10,   beispiel: { plus: '6 + _ = 10', minus: '10 − _ = 4' } },
    P3:  { titel: 'Bis 20 ohne Zehnerübergang',     zahlenraum: 20,   beispiel: { plus: '13 + 4', minus: '17 − 5' } },
    P4:  { titel: 'Bis 20 mit Zehnerübergang',      zahlenraum: 20,   beispiel: { plus: '8 + 5', minus: '13 − 6' } },
    P5:  { titel: 'Verdoppeln und Halbieren',       zahlenraum: 20,   beispiel: { plus: '7 + 7', minus: '16 − 8' } },
    P6:  { titel: 'Glatte Zehner bis 100',          zahlenraum: 100,  beispiel: { plus: '30 + 40', minus: '90 − 30' } },
    P7:  { titel: 'Zweistellig und einstellig',     zahlenraum: 100,  beispiel: { plus: '38 + 7', minus: '52 − 7' } },
    P8:  { titel: 'Zweistellig und zweistellig',    zahlenraum: 100,  beispiel: { plus: '38 + 47', minus: '82 − 47' } },
    P9:  { titel: 'Hunderter und Zehner bis 1000',  zahlenraum: 1000, beispiel: { plus: '340 + 50', minus: '700 − 300' } },
    P10: { titel: 'Dreistellig und zweistellig',    zahlenraum: 1000, beispiel: { plus: '345 + 38', minus: '512 − 46' } },
  };

  function zahl(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function zehnerZahl(rng, min, max) { return zahl(rng, min / 10, max / 10) * 10; }
  function wiederhole(fn, ok) { for (var i = 0; i < 1000; i++) { var r = fn(); if (ok(r)) return r; } throw new Error('Keine Aufgabe gefunden'); }

  // Liefert [a, b] mit a op b; bei Lückenaufgaben [a, ziel].
  var PLUS = {
    P1: function (rng) { return wiederhole(function () { return [zahl(rng, 1, 9), zahl(rng, 1, 9)]; }, function (x) { return x[0] + x[1] <= 10; }); },
    P2: function (rng) { var ziel = zahl(rng, 5, 10); return [zahl(rng, 1, ziel - 1), ziel]; },
    P3: function (rng) { var a = zahl(rng, 10, 18); return [a, zahl(rng, 1, 9 - (a % 10))]; },
    P4: function (rng) { return wiederhole(function () { return [zahl(rng, 2, 9), zahl(rng, 2, 9)]; }, function (x) { return x[0] + x[1] > 10; }); },
    P5: function (rng) { var a = zahl(rng, 1, 10); return [a, a]; },
    P6: function (rng) { return wiederhole(function () { return [zehnerZahl(rng, 10, 90), zehnerZahl(rng, 10, 90)]; }, function (x) { return x[0] + x[1] <= 100; }); },
    P7: function (rng) { return wiederhole(function () { return [zahl(rng, 11, 98), zahl(rng, 1, 9)]; }, function (x) { return x[0] % 10 !== 0 && x[0] + x[1] <= 100; }); },
    P8: function (rng) { return wiederhole(function () { return [zahl(rng, 11, 89), zahl(rng, 11, 89)]; }, function (x) { return x[0] % 10 !== 0 && x[1] % 10 !== 0 && x[0] + x[1] <= 100; }); },
    P9: function (rng) {
      return wiederhole(function () {
        return rng() < 0.5 ? [zahl(rng, 1, 9) * 100, zahl(rng, 1, 9) * 100] : [zehnerZahl(rng, 110, 950), zehnerZahl(rng, 10, 90)];
      }, function (x) { return x[0] + x[1] <= 1000; });
    },
    P10: function (rng) { return wiederhole(function () { return [zahl(rng, 100, 989), zahl(rng, 11, 99)]; }, function (x) { return x[0] + x[1] <= 1000; }); },
  };
  var MINUS = {
    P1: function (rng) { var a = zahl(rng, 2, 10); return [a, zahl(rng, 1, a - 1)]; },
    P2: function (rng) { var start = zahl(rng, 5, 10); return [start, zahl(rng, 1, start - 1)]; },
    P3: function (rng) { return wiederhole(function () { var a = zahl(rng, 11, 19); return [a, zahl(rng, 1, Math.max(1, a % 10))]; }, function (x) { return x[1] <= x[0] % 10; }); },
    P4: function (rng) { return wiederhole(function () { var a = zahl(rng, 11, 18); return [a, zahl(rng, 2, 9)]; }, function (x) { return x[1] > x[0] % 10; }); },
    P5: function (rng) { var h = zahl(rng, 1, 10); return [2 * h, h]; },
    P6: function (rng) { return wiederhole(function () { return [zehnerZahl(rng, 20, 100), zehnerZahl(rng, 10, 90)]; }, function (x) { return x[1] < x[0]; }); },
    P7: function (rng) { return [zahl(rng, 11, 99), zahl(rng, 1, 9)]; },
    P8: function (rng) { return wiederhole(function () { return [zahl(rng, 22, 99), zahl(rng, 11, 89)]; }, function (x) { return x[1] % 10 !== 0 && x[1] < x[0]; }); },
    P9: function (rng) {
      return wiederhole(function () {
        return rng() < 0.5 ? [zahl(rng, 2, 10) * 100, zahl(rng, 1, 9) * 100] : [zehnerZahl(rng, 110, 990), zehnerZahl(rng, 10, 90)];
      }, function (x) { return x[1] < x[0]; });
    },
    P10: function (rng) { return wiederhole(function () { return [zahl(rng, 100, 999), zahl(rng, 11, 99)]; }, function (x) { return x[0] - x[1] >= 1; }); },
  };

  function erzeugeAufgabe(rechenart, paket, rng) {
    var tabelle = rechenart === 'plus' ? PLUS : rechenart === 'minus' ? MINUS : null;
    if (!tabelle) throw new Error('Unbekannte Rechenart: ' + rechenart);
    if (!tabelle[paket]) throw new Error('Unbekanntes Paket: ' + paket);
    var x = tabelle[paket](rng || Math.random);
    var plus = rechenart === 'plus';
    var zeichen = plus ? '+' : '−';
    if (paket === 'P2') {
      var a = x[0], ziel = x[1], ans = plus ? ziel - a : a - ziel;
      return { rechenart: rechenart, paket: paket, op: plus ? '+' : '-', a: a, b: ans, ans: ans, ziel: ziel, luecke: true,
               key: a + (plus ? '+' : '-') + '_=' + ziel, display: a + ' ' + zeichen + ' _ = ' + ziel };
    }
    var e = plus ? x[0] + x[1] : x[0] - x[1];
    return { rechenart: rechenart, paket: paket, op: plus ? '+' : '-', a: x[0], b: x[1], ans: e, luecke: false,
             key: x[0] + (plus ? '+' : '-') + x[1], display: x[0] + ' ' + zeichen + ' ' + x[1] + ' = ?' };
  }

  // Drei falsche Antworten, höchstens 12 daneben (unter 10 höchstens 3), nie negativ, nie die Lösung.
  // Der vergessene Zehner (genau 10 daneben) steht bei Zehnerübergang in mehr als jeder zweiten Aufgabe dabei.
  // Glatte Zehner und Hunderter (P6, P9): Alle Antworten sind glatt und höchstens drei Schritte daneben,
  // sonst verrät schon die letzte Ziffer die Lösung. Zuerst wird ausgelost, die wievielte Zahl die Lösung ist.
  function glatteAblenker(ans, schritt, folge) {
    var unten = [1, 2, 3].filter(function (d) { return ans - d * schritt >= 0; }), oben = [1, 2, 3], falsche = [];
    var kleinere = Math.floor(folge() * (unten.length + 1));
    function nimm(liste, vorzeichen, n) {
      // Eine einzelne Zahl liegt öfter nah, sonst wäre die Lösung zu oft die Mitte der vier.
      if (n === 1) { var z = folge(); falsche.push(ans + vorzeichen * schritt * liste[Math.floor(z * z * liste.length)]); return; }
      while (n--) falsche.push(ans + vorzeichen * schritt * liste.splice(Math.floor(folge() * liste.length), 1)[0]);
    }
    nimm(unten, -1, kleinere);
    nimm(oben, 1, 3 - kleinere);
    return falsche;
  }
  function ablenker(q, rng) {
    rng = rng || Math.random;
    var ans = q.ans, zehner = [ans + 10, ans - 10].filter(function (x) { return x >= 0; });
    var frueher = [ans + 1, ans - 1, ans + 2, ans - 2].filter(function (x) { return x >= 0; }).length + zehner.length;
    var folge = ANTWORTEN.folgeStattMischen(frueher, rng);
    if ((q.paket === 'P6' || q.paket === 'P9') && q.a % 10 === 0 && q.b % 10 === 0) {
      return glatteAblenker(ans, q.paket === 'P9' && q.a % 100 === 0 && q.b % 100 === 0 ? 100 : 10, folge);
    }
    var weite = ans < 10 ? [1, 2, 3] : [1, 2, 3, 8, 9, 10, 11, 12], kandidaten = [];
    weite.forEach(function (d) { kandidaten.push(ans + d); if (ans - d >= 0) kandidaten.push(ans - d); });
    // Was ein Blick auf die Aufgabe ausschließt (27 + 5 = 24), möglichst nicht anbieten. Bleiben zu wenige
    // Zahlen übrig, läge die Lösung fast immer am Rand. Dann dürfen die unmöglichen mit hinein.
    var plus = q.rechenart === 'plus', grenze = plus ? Math.max(q.a, q.b) : q.a;
    var denkbar = q.luecke ? [] : kandidaten.filter(function (x) { return plus ? x > grenze : x < grenze; });
    if (denkbar.length >= (plus ? 10 : 12)) kandidaten = denkbar;
    // vorgabe: Lösungen bis 3 sind oft die kleinste oder zweitkleinste Zahl. Zum Ausgleich liegen größere dort seltener.
    return ANTWORTEN.ziehe(ans, kandidaten, folge, { muss: ans >= 10 && folge() < 0.55 ? zehner : [], vorgabe: { kleinste: ans > 3 ? 12 : 0, zweitkleinste: ans > 3 ? 12 : 0 } });
  }

  // Gewicht wie beim 1×1: Fehler zählen mehr, sichere Aufgaben seltener.
  function gewicht(stats, key) {
    var s = stats && stats[key];
    if (!s) return 1;
    var w = 1 + 2 * (s.wrong || 0) - 0.3 * (s.consecutiveCorrect || 0);
    return Math.max(0.2, w);
  }

  function erzeugeSequenz(rechenart, pakete, stats, anzahl, rng) {
    rng = rng || Math.random;
    var liste = (pakete && pakete.length) ? pakete.filter(function (p) { return PAKET_INFO[p]; }) : ['P1'];
    if (!liste.length) liste = ['P1'];
    var seq = [];
    for (var i = 0; i < anzahl; i++) {
      // Aus 6 Kandidaten nach Gewicht ziehen, ohne direkte Wiederholung
      var kandidaten = [];
      for (var k = 0; k < 6; k++) {
        var q = erzeugeAufgabe(rechenart, liste[Math.floor(rng() * liste.length)], rng);
        if (seq.length && seq[seq.length - 1].key === q.key) continue;
        kandidaten.push(q);
      }
      // Bekannte Fehleraufgaben als zusätzliche Kandidaten einstreuen
      Object.keys(stats || {}).forEach(function (key) {
        if ((stats[key].wrong || 0) > 0 && (!seq.length || seq[seq.length - 1].key !== key)) {
          var aus = ausSchluessel(rechenart, key, liste);
          if (aus) kandidaten.push(aus);
        }
      });
      if (!kandidaten.length) kandidaten.push(erzeugeAufgabe(rechenart, liste[0], rng));
      var summe = 0;
      kandidaten.forEach(function (c) { summe += gewicht(stats, c.key); });
      var r = rng() * summe, gewaehlt = kandidaten[kandidaten.length - 1];
      for (var m = 0; m < kandidaten.length; m++) { r -= gewicht(stats, kandidaten[m].key); if (r <= 0) { gewaehlt = kandidaten[m]; break; } }
      seq.push(gewaehlt);
    }
    return seq;
  }

  // Aufgabe aus einem Statistik-Schlüssel zurückbauen, nur wenn sie zu einem gewählten Paket passt.
  // Schlüssel: 'a+b' bzw. 'a-b', bei Lückenaufgaben (P2) 'a+_=ziel' bzw. 'a-_=ziel'.
  function ausSchluessel(rechenart, key, pakete) {
    var plus = rechenart === 'plus';
    var zeichen = plus ? '+' : '−';
    var l = /^(\d+)([+-])_=(\d+)$/.exec(key);
    if (l) {
      if ((l[2] === '+') !== plus || pakete.indexOf('P2') === -1) return null;
      var start = +l[1], ziel = +l[3], luecke = plus ? ziel - start : start - ziel;
      if (!(plus ? start >= 1 && ziel >= 5 && ziel <= 10 && luecke >= 1 : start >= 5 && start <= 10 && ziel >= 1 && luecke >= 1)) return null;
      return { rechenart: rechenart, paket: 'P2', op: l[2], a: start, b: luecke, ans: luecke, ziel: ziel, luecke: true, key: key,
               display: start + ' ' + zeichen + ' _ = ' + ziel };
    }
    var m = /^(\d+)([+-])(\d+)$/.exec(key);
    if (!m) return null;
    var a = +m[1], b = +m[3];
    if ((m[2] === '+') !== plus) return null;
    var paket = null;
    for (var i = 0; i < pakete.length && !paket; i++) if (passt(rechenart, pakete[i], a, b)) paket = pakete[i];
    if (!paket) return null;
    var e = plus ? a + b : a - b;
    return { rechenart: rechenart, paket: paket, op: m[2], a: a, b: b, ans: e, luecke: false, key: key,
             display: a + ' ' + zeichen + ' ' + b + ' = ?' };
  }
  // Gleiche Grenzen wie die Erzeuger PLUS und MINUS oben.
  function passt(rechenart, paket, a, b) {
    var plus = rechenart === 'plus', e = plus ? a + b : a - b;
    var z = function (x) { return x % 10 === 0; };
    if (e < 1) return false;
    switch (paket) {
      case 'P1': return plus ? a >= 1 && b >= 1 && e <= 10 : a <= 10 && b >= 1;
      case 'P3': return plus ? a >= 10 && a <= 19 && b >= 1 && (a % 10) + b <= 9 : a >= 11 && a <= 19 && b >= 1 && b <= a % 10;
      case 'P4': return plus ? a < 10 && b < 10 && e > 10 : a > 10 && a <= 18 && b < 10 && b > a % 10;
      case 'P5': return plus ? a === b && a <= 10 : a === 2 * b && b <= 10;
      case 'P6': return z(a) && z(b) && b >= 10 && (plus ? a >= 10 && e <= 100 : a <= 100);
      case 'P7': return b >= 1 && b <= 9 && (plus ? a >= 11 && !z(a) && e <= 100 : a >= 11 && a <= 99);
      case 'P8': return b >= 11 && !z(b) && (plus ? a >= 11 && !z(a) && e <= 100 : a <= 99);
      case 'P9': return a % 100 === 0 && b % 100 === 0 && a > 0 && b > 0 && (plus ? e <= 1000 : a <= 1000)
        || z(a) && z(b) && a >= 110 && b >= 10 && b <= 90 && (plus ? e <= 1000 : a <= 990);
      case 'P10': return a >= 100 && b >= 11 && b <= 99 && (plus ? e <= 1000 : a <= 999);
      default: return false;
    }
  }

  // Zwanzigerfeld als Hilfe nach einer falschen Antwort (nur bis 20).
  function zwanzigerfeld(q) {
    var plus = q.op === '+';
    var erste = q.a, zweite = q.luecke ? q.ans : q.b;
    var groesste = plus ? (q.luecke ? q.ziel : q.a + q.b) : q.a;
    if (groesste > 20) return null;
    var weg = null;
    if (!q.luecke) {
      if (plus && q.a < 10 && q.a + q.b > 10) weg = q.a + ' + ' + (10 - q.a) + ' + ' + (q.b - (10 - q.a));
      if (!plus && q.a > 10 && q.b > q.a % 10 && q.a % 10 > 0) weg = q.a + ' − ' + (q.a % 10) + ' − ' + (q.b - q.a % 10);
    }
    return { erste: erste, zweite: zweite, weg: weg, minus: !plus };
  }

  // Auswahl beim Öffnen des Dialogs (Marco, 09.12.2026): Die gespeicherte Auswahl bleibt. Hat sich
  // die Klasse seit dem Speichern geändert (Schuljahreswechsel), kommen die Typen dazu, die die neue
  // Klasse voreinstellt. Typen, die es in der Klasse nicht gibt, fallen heraus.
  // inh: { voreingestellt, sichtbar } der aktuellen Klasse; gemerkteKlasse null = alter Spielstand.
  function auswahlBeimOeffnen(gespeichert, gemerkteKlasse, klasse, inh) {
    if (!Array.isArray(gespeichert)) return inh.voreingestellt.slice();
    var auswahl = gespeichert.filter(function (p) { return inh.sichtbar.indexOf(p) !== -1; });
    if (gemerkteKlasse != null && gemerkteKlasse !== klasse) {
      inh.voreingestellt.forEach(function (p) { if (auswahl.indexOf(p) === -1) auswahl.push(p); });
    }
    if (!auswahl.length) return inh.voreingestellt.slice();
    // Reihenfolge wie im Dialog (gilt auch für die Bereiche aus Klasse 5 und 6 mit eigenen Paketnamen).
    return auswahl.sort(function (x, y) { return inh.sichtbar.indexOf(x) - inh.sichtbar.indexOf(y); });
  }

  var api = { PAKETE: PAKETE, PAKET_INFO: PAKET_INFO, erzeugeAufgabe: erzeugeAufgabe, ablenker: ablenker,
              gewicht: gewicht, ausSchluessel: ausSchluessel, erzeugeSequenz: erzeugeSequenz, zwanzigerfeld: zwanzigerfeld,
              auswahlBeimOeffnen: auswahlBeimOeffnen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlusMinusLogic = api;
})(typeof self !== 'undefined' ? self : this);
