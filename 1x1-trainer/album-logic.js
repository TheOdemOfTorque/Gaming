// Dino-Sammelalbum: Eier, Punkte, Umrechnen des Lernstands und Anzeige-Regeln, ohne Oberfläche.
// Spec: Vault dev/gaming/specs/Dino-Sammelalbum Design.md. Tests: tests/unit/album-logic.test.js.
// Im Browser als AlbumLogic, in Jest per require. Zeichnungen und Steckbriefe stehen in dinos.js.
(function (root) {
  'use strict';

  var PM = typeof require === 'function' ? require('./plusminus-logic.js') : root.PlusMinusLogic;
  var US = typeof require === 'function' ? require('./unterstufe-logic.js') : root.UnterstufeLogic;

  var VOLL = 10, JE_TAG = 4;

  // zeichnung und nr: Platz des Dinos in DINOS.L
  var EIER = [];
  function eierFuer(bereich, pakete, zeichnung) {
    pakete.forEach(function (p, i) { EIER.push({ id: bereich + ':' + p, bereich: bereich, paket: p, zeichnung: zeichnung || bereich, nr: i }); });
  }
  eierFuer('plus', PM.PAKETE);
  eierFuer('minus', PM.PAKETE);
  eierFuer('reihe', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'einmaleins');
  US.BEREICHE.forEach(function (b) { eierFuer(b, US.PAKETE_JE_BEREICH[b]); });
  var EI = {};
  EIER.forEach(function (e) { EI[e.id] = e; });
  function gibtEs(id) { return Object.prototype.hasOwnProperty.call(EI, id); }

  function leeresAlbum() { return { eingefuehrt: false, faecher: {} }; }
  function neuesFach() { return { punkte: [], tag: null, heute: 0, da: null }; }
  function fachVon(album, id) { return gibtEs(id) && album.faecher[id] || neuesFach(); }
  function punkteVon(album, id) { return fachVon(album, id).punkte.length; }
  function istVoll(album, id) { return punkteVon(album, id) >= VOLL; }
  function istDa(album, id) { return !!fachVon(album, id).da; }
  function risse(punkte) { return punkte >= VOLL ? 4 : punkte >= 7 ? 3 : punkte >= 4 ? 2 : punkte >= 1 ? 1 : 0; }

  // Eier, deren Aufgaben die Klasse anbietet, dazu alle vollen und geschlüpften.
  // inhalte: ProfilLogic.inhalteFuer. Die Reihenfolge entscheidet auch bei Gleichstand.
  var ERST_KLEIN = ['plus', 'minus', 'reihe'], ERST_GROSS = ['quadrat', 'komma', 'brueche', 'bruchrechnen', 'dezimalbrueche'];
  function sichtbareEier(inhalte, album) {
    var gross = inhalte.klasse === 5 || inhalte.klasse === null;
    var ids = [];
    (gross ? ERST_GROSS.concat('reihe', 'plus', 'minus') : ERST_KLEIN.concat(ERST_GROSS)).forEach(function (b) {
      var offen = b === 'reihe' ? inhalte.einmaleins.reihen : inhalte[b].sichtbar;
      EIER.forEach(function (e) {
        if (e.bereich === b && (offen.indexOf(e.paket) !== -1 || istVoll(album, e.id) || istDa(album, e.id))) ids.push(e.id);
      });
    });
    return ids;
  }

  // Was in einer Runde passiert. falsch: Aufgaben, die in dieser Runde keinen Punkt mehr geben.
  // vorher: Punkte der veränderten Eier vor der Runde. satt: Eier, bei denen nur das Tagesmaß im Weg war.
  function neueRunde(falsch) {
    return { falsch: Array.isArray(falsch) ? falsch.filter(function (k) { return typeof k === 'string'; }) : [], vorher: {}, satt: {} };
  }

  // q: { bereich, paket, key } oder { bereich: 'einmaleins', a, b }, dazu ok, modus und tag (JJJJ-MM-TT)
  function antwort(album, runde, q) {
    if (q.modus !== 'training' && q.modus !== 'turnier') return;
    var reihe = q.bereich === 'einmaleins';
    var id = reihe ? 'reihe:' + q.a : q.bereich + ':' + q.paket;
    if (!gibtEs(id) || (reihe && !(q.b >= 1 && q.b <= 10))) return;
    var aufgabe = reihe ? id + 'x' + q.b : q.bereich + ':' + q.key;
    var punkt = reihe ? String(q.b) : q.key;
    if (!q.ok) { if (runde.falsch.indexOf(aufgabe) === -1) runde.falsch.push(aufgabe); return; }
    var fach = fachVon(album, id), heute = fach.tag === q.tag ? fach.heute : 0;
    if (runde.falsch.indexOf(aufgabe) !== -1 || fach.punkte.length >= VOLL || fach.da || fach.punkte.indexOf(punkt) !== -1) return;
    if (heute >= JE_TAG) { runde.satt[id] = true; return; }
    if (!(id in runde.vorher)) runde.vorher[id] = fach.punkte.length;
    fach.punkte.push(punkt);
    fach.tag = q.tag;
    fach.heute = heute + 1;
    album.faecher[id] = fach;
  }

  // Einmal beim ersten Start mit dem Album: ein Punkt je Aufgabe, deren letzte Antwort richtig war.
  function umrechnen(state) {
    var album = leeresAlbum();
    function gib(id, punkt) {
      var fach = album.faecher[id] || (album.faecher[id] = neuesFach());
      if (fach.punkte.length < VOLL && fach.punkte.indexOf(punkt) === -1) fach.punkte.push(punkt);
    }
    function richtig(s) { return !!s && s.consecutiveCorrect > 0; }
    var pm = state.pm || {}, reihen = state.questionStats || {}, trophaeen = state.achievements || [];
    ['plus', 'minus'].concat(US.BEREICHE).forEach(function (b) {
      var logik = US.PAKETE_JE_BEREICH[b] ? US : PM, stats = pm[b] && pm[b].stats || {};
      // Verdoppeln und Halbieren überschneidet sich mit anderen Paketen und bliebe sonst fast leer.
      var gruppen = logik === US ? [US.PAKETE_JE_BEREICH[b]] : [PM.PAKETE.filter(function (p) { return p !== 'P5'; }), ['P5']];
      Object.keys(stats).forEach(function (key) {
        if (!richtig(stats[key])) return;
        gruppen.forEach(function (pakete) {
          var q = logik.ausSchluessel(b, key, pakete);
          if (q) gib(b + ':' + q.paket, key);
        });
      });
    });
    for (var r = 1; r <= 10; r++) {
      for (var f = 1; f <= 10; f++) {
        if (trophaeen.indexOf('reihe' + r) !== -1 || richtig(reihen[r] && reihen[r][f])) gib('reihe:' + r, String(f));
      }
    }
    return album;
  }

  function istObjekt(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function gueltigerTag(t) {
    if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
    var d = new Date(t + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === t ? t : null;
  }
  // Gespeichertes Album prüfen. null: nicht lesbar, dann rechnet die App den Lernstand um.
  function ladeAlbum(wert) {
    if (!istObjekt(wert) || !istObjekt(wert.faecher)) return null;
    var album = leeresAlbum();
    album.eingefuehrt = !!wert.eingefuehrt;
    Object.keys(wert.faecher).forEach(function (id) {
      var alt = wert.faecher[id];
      if (!gibtEs(id) || !istObjekt(alt)) return;
      var fach = neuesFach();
      if (Array.isArray(alt.punkte)) {
        fach.punkte = alt.punkte.filter(function (p, i, l) { return typeof p === 'string' && l.indexOf(p) === i; }).slice(0, VOLL);
      }
      fach.tag = gueltigerTag(alt.tag);
      if (fach.tag && Number.isInteger(alt.heute) && alt.heute > 0) fach.heute = Math.min(alt.heute, JE_TAG);
      fach.da = gueltigerTag(alt.da);
      album.faecher[id] = fach;
    });
    return album;
  }

  function schluepfen(album, id, tag) {
    if (!istVoll(album, id) || istDa(album, id)) return false;
    album.faecher[id].da = tag;
    return true;
  }

  // Aus ids das Ei mit den meisten Punkten, bei Gleichstand das erste
  function vorderstes(album, ids) {
    return ids.reduce(function (bestes, id) { return bestes === null || punkteVon(album, id) > punkteVon(album, bestes) ? id : bestes; }, null);
  }
  function naechstesEi(album, ids) {
    return vorderstes(album, ids.filter(function (id) { return !istDa(album, id); }));
  }

  // Karte nach der Runde. ids: sichtbare Eier. null: Die Runde hat nichts verändert.
  function karte(album, runde, ids) {
    var veraendert = ids.filter(function (id) { return id in runde.vorher; });
    var ei = vorderstes(album, veraendert);
    if (ei === null) {
      ei = vorderstes(album, ids.filter(function (id) { return runde.satt[id]; }));
      return ei === null ? null : { ei: ei, art: 'satt', weitere: 0, satt: true };
    }
    var voll = istVoll(album, ei);
    return { ei: ei, art: voll ? 'voll' : risse(punkteVon(album, ei)) > risse(runde.vorher[ei]) ? 'riss' : 'waermer',
             weitere: veraendert.length - 1, satt: !voll && album.faecher[ei].heute >= JE_TAG };
  }

  var api = { EIER: EIER, EI: EI, VOLL: VOLL, leeresAlbum: leeresAlbum, neueRunde: neueRunde, antwort: antwort, umrechnen: umrechnen,
              ladeAlbum: ladeAlbum, sichtbareEier: sichtbareEier, risse: risse, punkteVon: punkteVon, istVoll: istVoll, istDa: istDa,
              fachVon: fachVon, schluepfen: schluepfen, naechstesEi: naechstesEi, karte: karte };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AlbumLogic = api;
})(typeof self !== 'undefined' ? self : this);
