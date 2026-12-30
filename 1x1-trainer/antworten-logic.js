// Falsche Antworten so auswählen, dass Vergleichen der vier Zahlen nichts verrät.
// Spec: Vault dev/gaming/specs/Antworten verraten nichts Design.md
// Tests: tests/unit/antworten-verraten-nichts.test.js. Im Browser als AntwortenLogic, in Jest per require.
//
// Ein Kind, das nicht rechnet, kann nur einen Trick benutzen, etwa „nimm die zweitkleinste Zahl“.
// Deshalb stellt ziehe() für jede Aufgabe eine kleine Liste von Antwortsätzen zusammen, in der jeder
// Trick etwa gleich oft trifft, und lost einen davon aus. Gerechnet wird nur mit ganzen Zahlen,
// damit im Duell auf jedem Gerät dasselbe herauskommt.
(function (root) {
  'use strict';

  var floor = Math.floor, abs = Math.abs, min = Math.min, max = Math.max, round = Math.round, imul = Math.imul;
  var RUNDEN = 12;        // so viele Sätze stehen am Ende zur Auslosung
  var SAETZE = 40;        // so viele zufällige Sätze werden dafür verglichen
  var TRICKS = ['kleinste', 'zweitkleinste', 'zweitgroesste', 'groesste', 'mitte', 'nachbar', 'einzelgaenger',
    'haeufigeZiffer', 'selteneZiffer', 'nachkommastellen'];

  // Eigene Zufallsfolge (mulberry32 wie in logic.js), abgeleitet aus einem Zug der gemeinsamen Folge.
  function eigeneFolge(keim) {
    var a = keim >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = imul(t ^ (t >>> 15), t | 1);
      t ^= t + imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Verbraucht genau so viele Züge wie das frühere Mischen von n Kandidaten (n - 1). Sonst zeigen
  // im Duell eine alte und eine neue App nach dieser Aufgabe verschiedene Aufgaben.
  function folgeStattMischen(n, rng) {
    var keim = 0;
    for (var i = 1; i < n; i++) keim = (keim ^ floor(rng() * 4294967296)) >>> 0;
    return eigeneFolge(keim);
  }

  function nachkommastellen(m) { return m % 1000 === 0 ? 0 : m % 100 === 0 ? 1 : m % 10 === 0 ? 2 : 3; }
  function endziffer(m) { return (m % 1000 === 0 ? m / 1000 : m % 100 === 0 ? m / 100 : m % 10 === 0 ? m / 10 : m) % 10; }

  // Wie oft trifft jeder Trick bei diesen vier Zahlen die Lösung? In Zwölfteln: 12 = sicher,
  // 6 = einer von zweien. Zahlen in Tausendsteln, die Lösung steht vorn.
  function treffer(z) {
    var nah = [0, 0, 0, 0], ziffer = [0, 0, 0, 0], stellen = [0, 0, 0, 0], platz = 0, kleiner = -1, groesser = -1, i, j;
    var zi = z.map(endziffer), st = z.map(nachkommastellen);
    for (i = 0; i < 4; i++) {
      var d = 9e15;
      for (j = 0; j < 4; j++) {
        if (j !== i) d = min(d, abs(z[i] - z[j]));
        if (zi[i] === zi[j]) ziffer[i]++;
        if (st[i] === st[j]) stellen[i]++;
      }
      nah[i] = d;
      if (z[i] < z[0]) { platz++; kleiner = max(kleiner, z[i]); }
      if (z[i] > z[0]) groesser = groesser < 0 ? z[i] : min(groesser, z[i]);
    }
    // „Mitte der vier“: von den beiden mittleren Zahlen die, die näher am Durchschnitt liegt
    var mitte = 0;
    if (platz === 1 || platz === 2) {
      var summe = z[0] + z[1] + z[2] + z[3], andere = platz === 1 ? groesser : kleiner;
      var ich = abs(4 * z[0] - summe), sie = abs(4 * andere - summe);
      mitte = ich < sie ? 12 : ich === sie ? 6 : 0;
    }
    return [platz === 0 ? 12 : 0, platz === 1 ? 12 : 0, platz === 2 ? 12 : 0, platz === 3 ? 12 : 0, mitte,
      anteil(nah, -1), anteil(nah, 1), anteil(ziffer, 1), anteil(ziffer, -1), anteil(stellen, 1)];
  }
  // Der Trick nimmt den höchsten (richtung 1) oder niedrigsten (-1) Wert, bei Gleichstand einen davon.
  function anteil(werte, richtung) {
    var gleich = 0;
    for (var i = 0; i < 4; i++) {
      if ((werte[i] - werte[0]) * richtung > 0) return 0;
      if (werte[i] === werte[0]) gleich++;
    }
    return 12 / gleich;
  }

  // Zwei weitere Tricks für mal und geteilt durch 10, 100, 1000: Die Ziffern der Lösung sieht ein Kind schon an der Aufgabe,
  // es zählt nur noch das Komma. Es nimmt von den Zahlen mit diesen Ziffern die kleinste oder die mittlere (bei gerader
  // Anzahl eine der beiden mittleren).
  var ZIFFERN_TRICKS = ['kleinsteMitZiffern', 'mittlereMitZiffern'];
  function ohneNullen(m) { while (m && m % 10 === 0) m /= 10; return m; }
  function trefferMitZiffern(z) {
    var ziffern = ohneNullen(z[0]), kleiner = 0, groesser = 0;
    for (var i = 1; i < 4; i++) if (ohneNullen(z[i]) === ziffern) { if (z[i] < z[0]) kleiner++; else groesser++; }
    return [kleiner ? 0 : 12, [12, 6, 0, 0][Math.abs(kleiner - groesser)]];
  }

  // Drei falsche Antworten aus kandidaten.
  // muss: Liste, aus der mindestens eine Zahl zur Wahl steht (leer = egal).
  // gern, oft: Mit dem Anteil oft (0 bis 1) kommt eine weitere Antwort aus der Liste gern statt aus kandidaten.
  // komma: Es geht nur um die Stelle des Kommas, dann zählen auch die ZIFFERN_TRICKS.
  // vorgabe: { Trick: Zwölftel } gilt als schon getroffen, der Trick trifft bei dieser Aufgabe dann seltener (negativ: öfter).
  function ziehe(ans, kandidaten, rng, optionen) {
    var o = optionen || {}, a = round(ans * 1000), z = [], i, k;
    kandidaten.forEach(function (x) { var m = round(x * 1000); if (m !== a && z.indexOf(m) === -1) z.push(m); });
    function passend(liste) { return (liste || []).map(function (x) { return round(x * 1000); }).filter(function (m) { return z.indexOf(m) !== -1; }); }
    var pflicht = passend(o.muss), gern = passend(o.gern);
    function los(liste) { return liste[floor(rng() * liste.length)]; }
    // Reichen die Kandidaten nicht, nimmt eine Notlösung die nächsten ganzen Zahlen. In der App kommt das nicht vor.
    for (i = 1; z.length < 3; i++) if (z.indexOf(a + i * 1000) === -1) z.push(a + i * 1000);
    function neu(m) { return satz.indexOf(m) === -1; }
    var saetze = [], werte = [], satz;
    for (i = 0; i < SAETZE; i++) {
      satz = [pflicht.length ? los(pflicht) : los(z)];
      for (k = 0; satz.length < 3; k++) {
        // Nach 50 Fehlversuchen die nächste freie Zahl, damit die App nie hängen bleibt
        var m = k < 50 ? los(gern.length && rng() < o.oft ? gern : z) : z.filter(neu)[0];
        if (neu(m)) satz.push(m);
      }
      saetze.push(satz);
      var vier = [a, satz[0], satz[1], satz[2]];
      werte.push(o.komma ? treffer(vier).concat(trefferMitZiffern(vier)) : treffer(vier));
    }
    var stand = (o.komma ? TRICKS.concat(ZIFFERN_TRICKS) : TRICKS).map(function (name) { return (o.vorgabe && o.vorgabe[name]) || 0; }), liste = [];
    for (var runde = 0; runde < RUNDEN; runde++) {
      var bester = 0, bestWert = 9e15;
      for (i = 0; i < SAETZE; i++) {
        var wert = 0;
        // Hoch 4: der stärkste Trick zählt am meisten
        for (k = 0; k < stand.length; k++) { var h = stand[k] + werte[i][k]; h *= h; wert += h * h; }
        if (wert < bestWert) { bestWert = wert; bester = i; }
      }
      for (k = 0; k < stand.length; k++) stand[k] += werte[bester][k];
      liste.push(bester);
    }
    return saetze[los(liste)].map(function (m) { return m / 1000; });
  }

  var api = { ziehe: ziehe, folgeStattMischen: folgeStattMischen, treffer: treffer, TRICKS: TRICKS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AntwortenLogic = api;
})(typeof self !== 'undefined' ? self : this);
