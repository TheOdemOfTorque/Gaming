// Klassenstufen-Profil (#37): reine Funktionen für Schuljahr, Wechselfrage und Inhalte je Klasse.
// Spec: Vault dev/gaming/specs/Klassenstufen und Rechenbereiche Design.md (Abschnitte 1, 3, 6.3),
// Begründung: ADR-0003. Tests: tests/unit/profil-logic.test.js
// Wird im Browser als klassisches Script geladen (globale Namen mit Präfix-freien Funktionen im
// Objekt ProfilLogic) und in Jest per require.
(function (root) {
  'use strict';

  var KLASSEN = [1, 2, 3, 4, 5];          // 5 = „5 und älter“
  var STICHTAG_MONAT = 7;                 // 0-basiert: August
  var ZWEITE_FRAGE_NACH_TAGEN = 28;
  var MAX_ABLEHNUNGEN = 2;
  var PAKETE = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'];

  function alsDatum(datum) { return datum instanceof Date ? datum : new Date(datum); }
  function ymd(datum) {
    var d = alsDatum(datum);
    var m = d.getMonth() + 1, t = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (t < 10 ? '0' : '') + t;
  }
  function tageZwischen(vonYmd, bisDatum) {
    var a = new Date(vonYmd + 'T00:00:00');
    var b = new Date(ymd(bisDatum) + 'T00:00:00');
    return Math.round((b - a) / 86400000);
  }

  // Startjahr des Schuljahres: vor dem 1. August zählt das Vorjahr.
  function schuljahrVon(datum) {
    var d = alsDatum(datum);
    return d.getMonth() >= STICHTAG_MONAT ? d.getFullYear() : d.getFullYear() - 1;
  }
  // Im Juli (Sommerferien) zählt eine Klassenwahl schon fürs kommende Schuljahr (Marco, 08.12.2026).
  function nachDenFerien(datum) { return alsDatum(datum).getMonth() === STICHTAG_MONAT - 1; }
  // 1. Halbjahr: August bis Januar, 2. Halbjahr: Februar bis Juli.
  function halbjahrVon(datum) {
    var m = alsDatum(datum).getMonth();
    return (m >= 1 && m < STICHTAG_MONAT) ? 2 : 1;
  }

  function neuesProfil() {
    return { klasse: null, schuljahr: null, gefragtSchuljahr: null, abgelehnt: 0, abgelehntAm: null, zusatz: [] };
  }
  function istKlasse(k) { return KLASSEN.indexOf(k) !== -1; }
  function kopie(p) {
    var basis = neuesProfil();
    var q = Object.assign(basis, p || {});
    q.zusatz = Array.isArray(q.zusatz) ? q.zusatz.slice() : [];
    return q;
  }

  // Klasse von Hand setzen (Klassenfrage, Einstellungen). Gilt für das laufende Schuljahr,
  // im Juli schon für das kommende; die Wechselfrage kommt erst im Schuljahr danach.
  function klasseSetzen(profil, klasse, datum) {
    if (!istKlasse(klasse)) throw new Error('Ungültige Klasse: ' + klasse);
    var p = kopie(profil);
    var sj = schuljahrVon(datum) + (nachDenFerien(datum) ? 1 : 0);
    p.klasse = klasse; p.schuljahr = sj; p.gefragtSchuljahr = sj; p.abgelehnt = 0; p.abgelehntAm = null;
    return p;
  }

  // null oder { von, nach }. nach = Klasse + vergangene Schuljahre, höchstens 5.
  function wechselFrage(profil, datum) {
    if (!profil || !istKlasse(profil.klasse) || profil.klasse === 5) return null;
    if (typeof profil.schuljahr !== 'number') return null;
    var sj = schuljahrVon(datum);
    if (sj <= profil.schuljahr) return null;
    if (profil.gefragtSchuljahr === sj && profil.abgelehnt > 0) {
      if (profil.abgelehnt >= MAX_ABLEHNUNGEN) return null;
      if (!profil.abgelehntAm || tageZwischen(profil.abgelehntAm, datum) < ZWEITE_FRAGE_NACH_TAGEN) return null;
    }
    return { von: profil.klasse, nach: Math.min(5, profil.klasse + (sj - profil.schuljahr)) };
  }

  function wechselAnnehmen(profil, datum) {
    var f = wechselFrage(profil, datum);
    if (!f) return profil;
    var p = kopie(profil);
    var sj = schuljahrVon(datum);
    p.klasse = f.nach; p.schuljahr = sj; p.gefragtSchuljahr = sj; p.abgelehnt = 0; p.abgelehntAm = null;
    return p;
  }

  // „Noch nicht“: Klasse bleibt. Nach der zweiten Ablehnung gilt die Klasse für dieses Schuljahr
  // (z. B. Klasse wiederholt), damit das nächste Schuljahr nur eine Klasse weiter fragt.
  function wechselAblehnen(profil, datum) {
    var p = kopie(profil);
    var sj = schuljahrVon(datum);
    p.abgelehnt = (p.gefragtSchuljahr === sj ? p.abgelehnt : 0) + 1;
    p.gefragtSchuljahr = sj;
    p.abgelehntAm = ymd(datum);
    if (p.abgelehnt >= MAX_ABLEHNUNGEN) p.schuljahr = sj;
    return p;
  }

  // ── Inhalte je Klasse (Spec Abschnitt 3) ──
  var PM = {
    1: { voreingestellt: ['P1', 'P2', 'P3', 'P4'], sichtbar: ['P1', 'P2', 'P3', 'P4', 'P5'] },
    2: { voreingestellt: ['P5', 'P6', 'P7', 'P8'], sichtbar: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'] },
    3: { voreingestellt: ['P8', 'P9', 'P10'], sichtbar: PAKETE },
    4: { voreingestellt: ['P9', 'P10'], sichtbar: PAKETE },
    5: { voreingestellt: ['P9', 'P10'], sichtbar: PAKETE },
  };
  var KERNREIHEN = [1, 2, 5, 10];
  var ALLE_REIHEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  var KNOBEL = {
    1: { plusStufen: [1, 2], mal: false, kaefige: [] },
    2: { plusStufen: [1, 2, 3, 4], mal: false, kaefige: [] },
    3: { plusStufen: [1, 2, 3, 4, 5], mal: false, kaefige: [1, 2, 3] },
    4: { plusStufen: [1, 2, 3, 4, 5], mal: false, kaefige: [1, 2, 3, 4, 5] },
    5: { plusStufen: [1, 2, 3, 4, 5], mal: true, kaefige: [1, 2, 3, 4, 5] },
  };
  // Schalter unter „Meine Klasse → Mehr freischalten“, die für die Klasse noch zu sind.
  var SCHALTER = {
    1: ['einmaleins', 'kaefige', 'malPyramiden'],
    2: ['kaefige', 'malPyramiden'],
    3: ['malPyramiden', 'grosses1x1', 'unterstufe'],
    4: ['malPyramiden', 'unterstufe'],
    5: [],
  };

  // Klasse 5 und 6 (Spec „Klasse 5 und 6 … Design“, 4.5): ab 5+, in Klasse 3 und 4 per Schalter.
  var UNTERSTUFE = {
    quadrat: { voreingestellt: ['Q1', 'Q2'], sichtbar: ['Q1', 'Q2', 'Q3', 'Q4'] },
    komma:   { voreingestellt: ['D1', 'D2'], sichtbar: ['D1', 'D2', 'D3', 'D4', 'D5'] },
    brueche: { voreingestellt: ['B1', 'B2'], sichtbar: ['B1', 'B2', 'B3', 'B4'] },
    bruchrechnen: { voreingestellt: ['R1', 'R2', 'R4'], sichtbar: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'] },
    dezimalbrueche: { voreingestellt: ['U1', 'U2'], sichtbar: ['U1', 'U2', 'U3', 'U4'] },
  };
  function unterstufeOffen(k, zusatz) {
    return k === 5 || ((k === 3 || k === 4) && zusatz.indexOf('unterstufe') !== -1);
  }
  function unterstufeFuer(bereich, k, zusatz) {
    if (!unterstufeOffen(k, zusatz)) return { voreingestellt: [], sichtbar: [] };
    return { voreingestellt: UNTERSTUFE[bereich].voreingestellt.slice(), sichtbar: UNTERSTUFE[bereich].sichtbar.slice() };
  }

  function schalterFuer(klasse) { return (SCHALTER[klasse] || []).slice(); }

  function einmaleinsFuer(k, zusatz, datum) {
    if (k === 1) {
      if (zusatz.indexOf('einmaleins') === -1) return { sichtbar: false, reihen: [], rechenart: 'mult', grosses1x1: false };
      return { sichtbar: true, reihen: KERNREIHEN.slice(), rechenart: 'mult', grosses1x1: false };
    }
    if (k === 2) {
      return { sichtbar: true, reihen: halbjahrVon(datum) === 1 ? KERNREIHEN.slice() : ALLE_REIHEN.slice(), rechenart: 'mult', grosses1x1: false };
    }
    return { sichtbar: true, reihen: ALLE_REIHEN.slice(), rechenart: 'both', grosses1x1: k >= 4 || zusatz.indexOf('grosses1x1') !== -1 };
  }

  function inhalteFuer(profil, datum) {
    var echt = profil && istKlasse(profil.klasse);
    var k = echt ? profil.klasse : 5;
    var zusatz = (profil && Array.isArray(profil.zusatz)) ? profil.zusatz : [];
    var kn = KNOBEL[k];
    var knobel = { plusStufen: kn.plusStufen.slice(), mal: kn.mal || zusatz.indexOf('malPyramiden') !== -1, kaefige: kn.kaefige.slice() };
    knobel.ziel = unterstufeOffen(k, zusatz) ? [1, 2, 3, 4, 5] : [];
    knobel.zielTagesraetsel = k === 5; // in Klasse 3 und 4 bleibt das Tagesrätsel, wie es war
    if (knobel.kaefige.length === 0 && zusatz.indexOf('kaefige') !== -1) knobel.kaefige = [1, 2, 3];
    var pm = { voreingestellt: PM[k].voreingestellt.slice(), sichtbar: PM[k].sichtbar.slice() };
    var ergebnis = {
      klasse: echt ? k : null,
      einmaleins: einmaleinsFuer(k, zusatz, datum || new Date()),
      plus: pm,
      minus: { voreingestellt: pm.voreingestellt.slice(), sichtbar: pm.sichtbar.slice() },
      knobel: knobel,
      // Zahlenjagd: nur in Klasse 3 und 4
      jagd: { stufen: k === 3 || k === 4 ? [1, 2, 3] : [] },
    };
    Object.keys(UNTERSTUFE).forEach(function (b) { ergebnis[b] = unterstufeFuer(b, k, zusatz); });
    return ergebnis;
  }

  var api = {
    KLASSEN: KLASSEN, PAKETE: PAKETE,
    schuljahrVon: schuljahrVon, halbjahrVon: halbjahrVon, nachDenFerien: nachDenFerien, ymd: ymd,
    neuesProfil: neuesProfil, klasseSetzen: klasseSetzen,
    wechselFrage: wechselFrage, wechselAnnehmen: wechselAnnehmen, wechselAblehnen: wechselAblehnen,
    inhalteFuer: inhalteFuer, schalterFuer: schalterFuer,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ProfilLogic = api;
})(typeof self !== 'undefined' ? self : this);
