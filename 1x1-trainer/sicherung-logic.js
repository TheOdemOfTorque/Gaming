// Spielstand sichern und wiederherstellen: Datei bauen, prüfen und Speicherplätze ersetzen (reine Logik, ohne DOM).
// Spec: Vault dev/gaming/specs/Spielstand sichern und wiederherstellen Design.md
// Tests: tests/unit/sicherung-logic.test.js
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  // Im Browser sind die Funktionen aus logic.js global.
  var T = node ? require('./logic.js') : {
    STATE_VERSION: STATE_VERSION, defaultState: defaultState, ladeSpielstand: ladeSpielstand,
    marathonWiederherstellen: marathonWiederherstellen, marathonSchluessel: marathonSchluessel, MARATHON_BEREICHE: MARATHON_BEREICHE,
  };
  var ART = 'rechenheld-sicherung', VERSION = 1, MAX_BYTES = 2 * 1024 * 1024, NAME_MAX = 20;
  var KNOBEL = 'henry_knobel', JAGD = 'henry_zahlenjagd', INVADER = [0, 1, 2, 3, 4];

  function istObjekt(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function lesbar(text) { try { return JSON.parse(text); } catch (e) { return null; } }
  function ganzeZahl(x, ab) { return Number.isInteger(x) && x >= ab; }

  // Listen und Teile, die fehlen, und Felder der falschen Art bekommen den Wert eines neuen Spielstands. Sonst
  // könnte eine beschädigte Datei angenommen werden, mit der die App nicht mehr startet.
  function ergaenze(wert, vorgabe) {
    if (vorgabe === null || (wert === undefined && typeof vorgabe !== 'object')) return wert;
    if (Array.isArray(vorgabe)) return Array.isArray(wert) ? wert : vorgabe;
    if (typeof vorgabe !== 'object') return typeof wert === typeof vorgabe ? wert : vorgabe;
    if (!istObjekt(wert)) return vorgabe;
    Object.keys(vorgabe).forEach(function (k) {
      var v = ergaenze(wert[k], vorgabe[k]);
      if (v !== undefined) wert[k] = v;
    });
    return wert;
  }

  // Dieselben Regeln beim Sichern und beim Holen: Ein unbrauchbarer Teil fällt weg, sein Platz ist danach leer.
  function spielTeil(x) { return istObjekt(x) && Object.keys(x).length ? x : null; }
  function bestenliste(x) {
    return Array.isArray(x) && x.every(function (e) { return istObjekt(e) && typeof e.name === 'string' && Number.isFinite(e.score); }) ? x : null;
  }
  function marathonFuer(bereich, x) {
    var g = T.marathonWiederherstellen(x);
    return g && g.bereich === bereich ? x : null;
  }
  // Baut { schluessel: teil } und lässt leere Teile weg
  function sammle(schluessel, hole) {
    var o = {};
    schluessel.forEach(function (k) { var t = hole(k); if (t) o[k] = t; });
    return o;
  }

  // stand: Spielstand der App; lies(platz) liefert den gespeicherten Text oder null
  function baueSicherung(stand, lies, opt) {
    var spielstand = Object.assign({}, stand);
    delete spielstand.mp; // Zugang zur Gruppe nie in die Datei
    spielstand.xp = Number.isFinite(stand.xp) ? Math.max(0, Math.floor(stand.xp)) : 0;
    var teil = function (platz) { return lesbar(lies(platz)); };
    var s = {
      art: ART, version: VERSION, appVersion: opt.appVersion, erstellt: opt.jetzt.toISOString(),
      inGruppe: istAngemeldet(stand), spielstand: spielstand,
      marathons: sammle(T.MARATHON_BEREICHE, function (b) { return marathonFuer(b, teil(T.marathonSchluessel(b))); }),
    };
    var knobel = spielTeil(teil(KNOBEL)), jagd = spielTeil(teil(JAGD));
    if (knobel) s.knobel = knobel;
    if (jagd) s.zahlenjagd = jagd;
    s.invader = sammle(INVADER, function (i) { return bestenliste(teil('hiscores_' + i)); });
    return s;
  }
  function istAngemeldet(stand) { return !!(stand.mp && stand.mp.enabled && stand.mp.nickname); }

  function dateiname(name, jetzt) {
    var zwei = function (n) { return (n < 10 ? '0' : '') + n; };
    var sauber = String(name || '').normalize('NFC').replace(/[^\p{L}\p{N}-]/gu, '');
    if (!/[\p{L}\p{N}]/u.test(sauber)) sauber = '';
    return 'Rechenheld-' + (sauber ? sauber + '-' : '') +
      jetzt.getFullYear() + '-' + zwei(jetzt.getMonth() + 1) + '-' + zwei(jetzt.getDate()) + '.txt';
  }

  // Text → { spielstand (umgewandelt, mit leerem mp), erstellt, inGruppe, marathons, … }
  // oder { fehler: 'keine' | 'neuer' }
  function pruefeSicherung(text) {
    var KEINE = { fehler: 'keine' };
    try {
      var s = JSON.parse(text, function (k, v) { return k === '__proto__' || k === 'constructor' ? undefined : v; });
      if (!istObjekt(s) || s.art !== ART || !ganzeZahl(s.version, 1) || !istObjekt(s.spielstand)) return KEINE;
      var roh = s.spielstand;
      // Vor dem Umwandeln prüfen: migrateState setzt eine neuere _version sonst einfach herunter.
      if (s.version > VERSION || (ganzeZahl(roh._version, 1) && roh._version > T.STATE_VERSION)) return { fehler: 'neuer' };
      var erstellt = typeof s.erstellt === 'string' ? new Date(s.erstellt) : new Date(NaN);
      if (isNaN(erstellt) || typeof roh.name !== 'string' || !roh.name.trim() || !ganzeZahl(roh.xp, 0) || !ganzeZahl(roh._version, 1)) return KEINE;
      var geladen = T.ladeSpielstand(JSON.stringify(Object.assign({}, roh, { mp: T.defaultState().mp })));
      if (geladen.defekt) return KEINE;
      var neu = T.defaultState();
      var spielstand = ergaenze(geladen.state, neu);
      spielstand.settings = Object.assign({}, neu.settings, spielstand.settings);
      // Einträge ohne Ergebnis brächten die Rekordanzeige zum Absturz.
      ['blitzListe', 'marathonListe'].forEach(function (l) {
        spielstand.highScores[l] = spielstand.highScores[l].filter(function (e) { return istObjekt(e) && Number.isFinite(e.score); });
      });
      // Ein halbes Zeichen am Ende (Emoji über der Grenze) fällt mit weg.
      spielstand.name = roh.name.trim().slice(0, NAME_MAX).replace(/[\uD800-\uDBFF]$/, '').trim();
      return { spielstand: spielstand, erstellt: erstellt, inGruppe: s.inGruppe === true,
               marathons: s.marathons, knobel: s.knobel, zahlenjagd: s.zahlenjagd, invader: s.invader };
    } catch (e) { return KEINE; }
  }

  // Geprüfte Sicherung → { platz: Text oder null (leeren) } für alle Plätze außer dem Spielstand selbst
  function plaetze(p) {
    var ziel = {};
    var text = function (teil) { return teil ? JSON.stringify(teil) : null; };
    T.MARATHON_BEREICHE.forEach(function (b) {
      var m = istObjekt(p.marathons) ? marathonFuer(b, p.marathons[b]) : null;
      // spaeter: Er wartet als Karte, die App öffnet ihn beim nächsten Start nicht von selbst.
      ziel[T.marathonSchluessel(b)] = text(m && Object.assign({}, m, { spaeter: true }));
    });
    ziel[KNOBEL] = text(spielTeil(p.knobel));
    ziel[JAGD] = text(spielTeil(p.zahlenjagd));
    INVADER.forEach(function (i) { ziel['hiscores_' + i] = text(istObjekt(p.invader) ? bestenliste(p.invader[i]) : null); });
    return ziel;
  }

  // Anmeldung in der Gruppe nach dem Holen: Sie bleibt nur, wenn dasselbe Kind auf dem Gerät spielt.
  // Sonst landeten seine Runden unter dem Namen des anderen in der Rangliste.
  function gruppeNachHolen(p, jetzigerStand) {
    var angemeldet = istAngemeldet(jetzigerStand);
    if (angemeldet && jetzigerStand.name === p.spielstand.name) return { mp: jetzigerStand.mp, neuAnmelden: false };
    return { mp: T.defaultState().mp, neuAnmelden: angemeldet || p.inGruppe };
  }

  // Schreibt alle Plätze oder keinen. Scheitert einer (Speicher voll), kommen die schon geänderten zurück:
  // erst alle leeren, damit der alte Inhalt sicher wieder hineinpasst.
  function schreibeAlles(speicher, ziel) {
    var geaendert = [];
    try {
      Object.keys(ziel).forEach(function (k) {
        var alt = speicher.getItem(k);
        if (alt === ziel[k]) return;
        if (ziel[k] === null) speicher.removeItem(k); else speicher.setItem(k, ziel[k]);
        geaendert.push([k, alt]);
      });
      return true;
    } catch (e) {
      geaendert.forEach(function (g) { speicher.removeItem(g[0]); });
      geaendert.forEach(function (g) { if (g[1] !== null) speicher.setItem(g[0], g[1]); });
      return false;
    }
  }

  var api = { MAX_BYTES: MAX_BYTES, istAngemeldet: istAngemeldet, baueSicherung: baueSicherung, dateiname: dateiname,
              pruefeSicherung: pruefeSicherung, plaetze: plaetze, gruppeNachHolen: gruppeNachHolen, schreibeAlles: schreibeAlles };
  if (node) module.exports = api;
  else root.SicherungLogic = api;
})(typeof self !== 'undefined' ? self : this);
