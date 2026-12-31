// Was die Vorlesehilfe (VoiceOver, TalkBack) in einer Runde sagt: Aufgabe, Lösung und Rückmeldung.
// Rechenzeichen stehen als Wort im Text, weil Vorlesehilfen sie oft auslassen. Spec: „Befunde der
// UI-Prüfung beheben Design“, UB14 bis UB15. Tests: tests/unit/ansage-logic.test.js
(function (root) {
  'use strict';

  var node = typeof module !== 'undefined' && module.exports;
  var unterstufe = node ? require('./unterstufe-logic.js') : root.UnterstufeLogic;
  var loesungsText = node ? require('./logic.js').loesungsText : root.loesungsText;

  // Derselbe Wortlaut wie beim Knopf „Aufgabe vorlesen“; das Einmaleins hat andere Zeichen.
  function aufgabe(display) {
    return unterstufe.vorlesText(String(display).replace(/×/g, '·').replace(/÷/g, ':'));
  }
  // Die ganze Aufgabe mit Ergebnis oder gefüllter Lücke.
  function loesung(q) { return aufgabe(loesungsText(q)); }

  // kurz: Blitz und Duell, dort genügt die gesuchte Zahl.
  function rueckmeldung(q, wie) {
    if (wie.ok) return 'Richtig.';
    if (!wie.kurz) return 'Leider nicht. ' + loesung(q) + '.';
    return (wie.langsam ? 'Zu langsam, ' : 'Nein, ') + unterstufe.vorlesText(unterstufe.formatZahl(q.ans)) + '.';
  }

  var api = { aufgabe: aufgabe, loesung: loesung, rueckmeldung: rueckmeldung };
  if (node) module.exports = api;
  else root.AnsageLogic = api;
})(typeof self !== 'undefined' ? self : this);
