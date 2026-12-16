// Hintergrund-Themen des Trainers (Marco, 08.12.2026): Auto, Tag, Nacht, Dino; dazu Sterne
// (10.12.2026, Feedback Henry): der dunkle Sternenhimmel von früher, Standard ab Klasse 5.
// Auto zeigt von 7 bis 19 Uhr den Tageshimmel, sonst die Sterne; fest statt Sonnenuntergang,
// damit die App keinen Standort braucht. Tests: tests/unit/thema-logic.test.js
(function (root) {
  'use strict';

  var WAHLEN = ['auto', 'sterne', 'tag', 'nacht', 'dino'];
  var TAG_AB = 7, NACHT_AB = 19;

  function wahlOderAuto(wahl) { return WAHLEN.indexOf(wahl) !== -1 ? wahl : 'auto'; }

  function themaFuer(wahl, datum) {
    var w = wahlOderAuto(wahl);
    if (w !== 'auto') return w;
    var h = datum.getHours();
    return (h >= TAG_AB && h < NACHT_AB) ? 'tag' : 'nacht';
  }

  // Zeitpunkt, an dem Auto das nächste Mal umschaltet; null bei fester Wahl.
  function naechsterWechsel(wahl, datum) {
    if (wahlOderAuto(wahl) !== 'auto') return null;
    var h = datum.getHours();
    var d = new Date(datum.getFullYear(), datum.getMonth(), datum.getDate(), 0, 0, 0);
    if (h < TAG_AB) d.setHours(TAG_AB);
    else if (h < NACHT_AB) d.setHours(NACHT_AB);
    else { d.setDate(d.getDate() + 1); d.setHours(TAG_AB); }
    return d;
  }

  // Ohne eigene Wahl: ab Klasse 5 Sterne (die Bilder wirken dort zu kindlich), darunter Auto.
  function standardWahl(klasse) { return klasse === 5 ? 'sterne' : 'auto'; }
  // Eine eigene Wahl gilt in jeder Klasse; fehlt sie (oder ist unbekannt), gilt der Standard der Klasse.
  function wahlFuer(gespeichert, klasse) {
    return WAHLEN.indexOf(gespeichert) !== -1 ? gespeichert : standardWahl(klasse);
  }

  var api = { WAHLEN: WAHLEN.slice(), themaFuer: themaFuer, naechsterWechsel: naechsterWechsel,
              standardWahl: standardWahl, wahlFuer: wahlFuer };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ThemaLogic = api;
})(this);
