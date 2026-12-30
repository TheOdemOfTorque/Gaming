// Freundes-Code: Eingabe, Texte und Lage des Kindes (reine Logik, ohne DOM).
// Spec: Vault dev/gaming/specs/Freundes-Code Design.md
// Tests: tests/unit/freunde-logic.test.js. Im Browser als FreundeLogic, in Jest per require.
(function (root) {
  'use strict';

  const CODE_LAENGE = 8, ELTERN_LAENGE = 16;
  const NICHT_GEKLAPPT = 'Das hat nicht geklappt. Versuch es später nochmal.';

  // ── Codes ──
  const zeichen = text => String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // art: teil, ganz, zeichen (0, 1, O oder I), zulang, eltern. Nur ein ganzer Code darf an den Server.
  // Ein Eltern-Code kommt gar nicht erst zurück, auch nicht mit einem Tippfehler.
  function liesCode(text) {
    const roh = zeichen(text);
    if (roh.length === ELTERN_LAENGE) return { art: 'eltern', code: '' };
    const gut = roh.replace(/[01OI]/g, ''), code = gut.slice(0, CODE_LAENGE);
    if (gut !== roh) return { art: 'zeichen', code };
    return { art: gut.length > CODE_LAENGE ? 'zulang' : code.length === CODE_LAENGE ? 'ganz' : 'teil', code };
  }
  const bloecke = code => zeichen(code).match(/.{1,4}/g) || [];
  const elternEingabe = text => bloecke(zeichen(text).slice(0, ELTERN_LAENGE)).join('-');

  // status 0: kein Netz oder keine Antwort
  function einloeseText(status, code) {
    if (!status) return 'Dafür brauchst du Internet.';
    if (status === 429) return 'Gerade wurden zu viele falsche Codes eingetippt. Warte 15 Minuten und versuch es dann noch einmal.';
    return {
      code_ungueltig: 'Dieser Code gilt nicht. Frag nach einem neuen.',
      eigener_code: 'Das ist dein eigener Code. Gib ihn einem Freund.',
      schon_befreundet: 'Ihr seid schon Freunde.',
      liste_voll: 'Mehr als 20 Freunde gehen nicht.',
    }[code] || NICHT_GEKLAPPT;
  }

  // Der Server kennt nur den Prüfwert, darum merkt sich das Gerät den eigenen Code. bis: Ende laut Server, null, wenn dort
  // keiner mehr gilt, undefined ohne Auskunft. Zeiten in Sekunden.
  function eigenerCode(gemerkt, bis, jetzt) {
    if (!gemerkt || gemerkt.gueltigBis <= jetzt) return null;
    return bis === undefined || bis === gemerkt.gueltigBis ? gemerkt : null;
  }

  // ── Zeiten ──
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const datum = sek => new Date(sek * 1000);
  const amSelbenTag = (a, b) => a.toDateString() === b.toDateString();
  function giltText(bis, jetzt) {
    const d = datum(bis), uhr = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    return `Gilt bis ${amSelbenTag(d, datum(jetzt)) ? 'heute' : 'morgen'}, ${uhr} Uhr, für einen Freund.`;
  }
  function seitText(seit, jetzt) {
    const d = datum(seit), h = datum(jetzt);
    if (amSelbenTag(d, h)) return 'Freunde seit heute';
    return `Freunde seit ${d.getDate()}. ${MONATE[d.getMonth()]}${d.getFullYear() === h.getFullYear() ? '' : ' ' + d.getFullYear()}`;
  }

  // ── Lage des Kindes ──
  // Ohne Gruppe ist groupCode leer. Freunde sind eingeschaltet, sobald es mp.freunde gibt.
  // abgemeldet: Nur der Eltern-Code hilft weiter. In einer Gruppe meldet sich das Kind dort neu an.
  // schonDabei: Auf einem anderen Gerät ist das Kind einer Gruppe beigetreten. Dann gilt der Eltern-Code nicht mehr.
  function lage(mp) {
    const da = !!(mp && mp.enabled && mp.nickname), gruppe = da && !!mp.groupCode, freunde = da && !!mp.freunde;
    const ohne = freunde && !gruppe, schonDabei = ohne && !!mp.inGruppe;
    return { gruppe, freunde, abgemeldet: ohne && !!mp.abgelaufen, schonDabei };
  }

  // Steuert nur die Rückfrage. Was ein Kind darf, prüft der Server. Vorn in der Anmeldung steht die Kennung.
  function istDasselbeKind(antwort, mp) {
    const bisher = mp.kind || String(mp.token || '').split(':')[0];
    return !!bisher && antwort.id === bisher;
  }
  const anderesKindText = n => n === 1 ? 'Hier wartet noch 1 Duell. Wenn ihr weitermacht, ist es weg.'
    : `Hier warten noch ${n} Duelle. Wenn ihr weitermacht, sind sie weg.`;

  const api = { CODE_LAENGE, liesCode, bloecke, elternEingabe, einloeseText, eigenerCode, giltText, seitText, lage, istDasselbeKind, anderesKindText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FreundeLogic = api;
})(typeof self !== 'undefined' ? self : this);
