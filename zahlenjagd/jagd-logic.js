// Zahlenjagd: reine Spiellogik, im Browser als JagdLogic, in Jest per require.
// Eine Regel ist { art: 'reihe', zahl }. Zufall kommt immer als Funktion wie Math.random herein.
(function (root) {
  'use strict';

  var FAENGE_JE_WELLE = 6, WELLEN = 5, SPEICHER = 'henry_zahlenjagd';
  var STUFEN = {
    1: { art: 'reihe', zahlen: [2, 5, 10], text: '2er-, 5er- und 10er-Reihe' },
    2: { art: 'reihe', zahlen: [3, 4, 6], text: '3er-, 4er- und 6er-Reihe' },
    3: { art: 'reihe', zahlen: [7, 8, 9], text: '7er-, 8er- und 9er-Reihe' },
  };
  var THEMEN = ['tag', 'nacht', 'sterne', 'dino'];

  function istObjekt(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function waehle(liste, zufall) { return liste[Math.floor(zufall() * liste.length)]; }
  function mische(liste, zufall) {
    var l = liste.slice();
    for (var i = l.length - 1; i > 0; i--) {
      var j = Math.floor(zufall() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t;
    }
    return l;
  }
  function passt(regel, zahl) { return zahl % regel.zahl === 0; }

  // Fünf Regeln, jede der Stufe dabei, nie dieselbe zweimal hintereinander.
  function regelnFuerRunde(stufe, zufall) {
    var s = STUFEN[stufe], liste = s.zahlen.slice();
    // Mit drei Reihen kommen zwei verschiedene ein zweites Mal vor.
    if (liste.length < WELLEN) liste = liste.concat(mische(s.zahlen, zufall).slice(0, WELLEN - liste.length));
    do { liste = mische(liste, zufall); } while (liste.some(function (z, i) { return i > 0 && z === liste[i - 1]; }));
    return liste.map(function (z) { return { art: s.art, zahl: z }; });
  }

  // Zahlen, die sich leicht mit passenden verwechseln lassen, auch wenn sie weiter weg liegen.
  function istVerwechslung(regel, zahl) {
    return regel.zahl === 10 && zahl % 10 === 5;
  }
  function vorrat(regel) {
    var bis = 10 * regel.zahl, passend = [], falsch = [];
    function imSpiel(z) { return z >= 1 && z <= bis && passt(regel, z); }
    for (var z = 1; z <= bis; z++) {
      if (imSpiel(z)) passend.push(z);
      else if (istVerwechslung(regel, z) || [-2, -1, 1, 2].some(function (d) { return imSpiel(z + d); })) falsch.push(z);
    }
    return { passend: passend, falsch: falsch };
  }

  function neueWelle(regel) {
    return { regel: regel, vorrat: vorrat(regel), gefangen: [], gruppe: [] };
  }
  // Nächste Zahl; je Vierergruppe zwei passende und zwei falsche in zufälliger Folge. null heißt: Gerade ist
  // keine erlaubte frei (alle übrigen passenden sind zu sehen). Dann später noch einmal fragen.
  function naechsteZahl(welle, sichtbar, zufall) {
    if (!welle.gruppe.length) welle.gruppe = mische([true, true, false, false], zufall);
    var passend = welle.gruppe[0];
    var frei = (passend ? welle.vorrat.passend : welle.vorrat.falsch).filter(function (z) {
      return sichtbar.indexOf(z) < 0 && welle.gefangen.indexOf(z) < 0;
    });
    if (!frei.length) return null;
    welle.gruppe.shift();
    return waehle(frei, zufall);
  }
  function fange(welle, zahl) { welle.gefangen.push(zahl); }

  function medaillen(fehler) { return fehler <= 2 ? 3 : fehler <= 6 ? 2 : 1; }

  // ── Texte ──
  function regelTeile(regel) {
    return { oben: 'Fang die Zahlen aus der', kern: regel.zahl + 'er-Reihe' };
  }
  function regelText(regel) { var t = regelTeile(regel); return t.oben + ' ' + t.kern; }

  // Was das Bild der Erklärung zeigt. begruendung ist der Satz, der sichtbar darunter steht.
  function erklaerungTeile(regel, zahl) {
    var n = regel.zahl, f = Math.floor(zahl / n);
    return { unten: f ? f * n : null, oben: (f + 1) * n, faktorUnten: f || null, faktorOben: f + 1,
             begruendung: f ? null : 'Die ' + n + 'er-Reihe beginnt bei ' + n + '.' };
  }
  function erklaerung(regel, zahl) {
    var t = erklaerungTeile(regel, zahl), n = regel.zahl;
    var grund = t.begruendung || t.faktorUnten + ' × ' + n + ' = ' + t.unten + ', ' + t.faktorOben + ' × ' + n + ' = ' + t.oben;
    return zahl + ' passt nicht: ' + grund;
  }
  function kniffligText(regel, zahl) {
    return zahl + ' ist nicht in der ' + regel.zahl + 'er-Reihe';
  }
  // Die ersten drei verschiedenen Fehler; dieselbe Zahl bei einer anderen Regel zählt eigens.
  function knifflige(fehler) {
    return fehler.filter(function (f, i) {
      return fehler.findIndex(function (g) { return g.zahl === f.zahl && g.regel.zahl === f.regel.zahl; }) === i;
    }).slice(0, 3);
  }
  function endeTitel(anzahl) { return { 3: 'Super gejagt!', 2: 'Gut gejagt!', 1: 'Geschafft!' }[anzahl]; }
  function endeText(fehler) {
    return FAENGE_JE_WELLE * WELLEN + ' Zahlen gefangen, ' +
      (fehler === 0 ? 'alle richtig!' : fehler === 1 ? '1 passte nicht' : fehler + ' passten nicht');
  }

  // ── Speicher ──
  function ladeStand(text) {
    var roh = null;
    try { roh = JSON.parse(text); } catch (e) {}
    var stand = { v: 1, tutorialGesehen: false, rekorde: {} };
    if (!istObjekt(roh)) return stand;
    stand.tutorialGesehen = roh.tutorialGesehen === true;
    if (istObjekt(roh.rekorde)) Object.keys(STUFEN).forEach(function (s) {
      var r = roh.rekorde[s];
      if (istObjekt(r) && [1, 2, 3].indexOf(r.medaillen) >= 0 && Number.isInteger(r.fehler) && r.fehler >= 0) {
        stand.rekorde[s] = { medaillen: r.medaillen, fehler: r.fehler };
      }
    });
    return stand;
  }
  function mitErgebnis(stand, stufe, fehler) {
    var alt = stand.rekorde[stufe];
    if (alt && fehler >= alt.fehler) return { neuerRekord: false, stand: stand };
    var rekorde = Object.assign({}, stand.rekorde);
    rekorde[stufe] = { medaillen: medaillen(fehler), fehler: fehler };
    return { neuerRekord: true, stand: Object.assign({}, stand, { rekorde: rekorde }) };
  }

  // Nachricht des Trainers → { stufen, thema }; Unsinn ergibt null und ändert nichts.
  function leseInit(daten) {
    if (!istObjekt(daten) || daten.type !== 'jagd:init' || !Array.isArray(daten.stufen)) return null;
    var stufen = Object.keys(STUFEN).map(Number).filter(function (s) { return daten.stufen.indexOf(s) >= 0; });
    if (!stufen.length) return null;
    return { stufen: stufen, thema: THEMEN.indexOf(daten.thema) >= 0 ? daten.thema : 'nacht' };
  }

  var api = {
    FAENGE_JE_WELLE: FAENGE_JE_WELLE, WELLEN: WELLEN, SPEICHER: SPEICHER, STUFEN: STUFEN,
    passt: passt, regelnFuerRunde: regelnFuerRunde, neueWelle: neueWelle, naechsteZahl: naechsteZahl, fange: fange,
    medaillen: medaillen, regelTeile: regelTeile, regelText: regelText, erklaerungTeile: erklaerungTeile,
    erklaerung: erklaerung, kniffligText: kniffligText, knifflige: knifflige, endeTitel: endeTitel, endeText: endeText,
    ladeStand: ladeStand, mitErgebnis: mitErgebnis, leseInit: leseInit,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JagdLogic = api;
})(typeof self !== 'undefined' ? self : this);
