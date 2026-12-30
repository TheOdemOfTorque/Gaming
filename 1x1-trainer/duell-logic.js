// Duelle: Uhr der Runde, Warten und Nachsenden, Texte und Listen (reine Logik, ohne DOM).
// Spec: Vault dev/gaming/specs/Klare Duelle Design.md
// Tests: tests/unit/duell-logic.test.js. Im Browser als DuellLogic, in Jest per require.
//
// Richtung „neu“: Dieses Kind fordert heraus. Richtung „antwort“: Es wurde herausgefordert.
(function (root) {
  'use strict';

  const RUNDE_MS = 60000;
  const NICHT_GEKLAPPT = 'Das hat nicht geklappt. Versuch es später nochmal.';

  // ── Uhr nach echter Zeit ──
  // Schläft das Gerät, bleibt performance.now stehen. Stellt jemand die Geräteuhr zurück, springt Date.
  // Deshalb zählt in jedem Takt die Uhr, die weiter gelaufen ist.
  const uhrStart = (date, perf, restMs = RUNDE_MS) => ({ restMs, date, perf });
  function uhrSchritt(u, date, perf) {
    return { restMs: Math.max(0, u.restMs - Math.max(date - u.date, perf - u.perf, 0)), date, perf };
  }
  const uhrSekunden = u => Math.ceil(u.restMs / 1000);

  // ── Kennung ──
  // Der Server nimmt nur Kleinbuchstaben an. randomUUID fehlt in älteren Browsern und ohne HTTPS.
  function neueKennung(krypto) {
    if (typeof krypto.randomUUID === 'function') return krypto.randomUUID().toLowerCase();
    const b = krypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    return Array.from(b, x => x.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
  }

  // ── Wartende Einträge ──
  // Sie liegen bei den wartenden Blitz-Runden in state.mp.pendingUploads. type ist der Pfad am Server.
  // Unter Freunden steht dabei die Kennung der Freundschaft, sonst ist das Duell aus der Gruppe.
  const mitFreundschaft = f => (f ? { freundschaft: f } : {});
  function wartendesNeu({ id, name, richtig, punkte, payload, jetzt, freundschaft }) {
    return { type: 'challenges', payload: Object.assign({}, payload, { id }), createdAt: jetzt,
      duell: { richtung: 'neu', id, name, richtig, punkte, ...mitFreundschaft(freundschaft) } };
  }
  function wartendeAntwort({ id, name, richtig, punkte, jetzt, freundschaft }) {
    return { type: `challenges/${id}/respond`, payload: { score: punkte, correctCount: richtig }, createdAt: jetzt,
      duell: { richtung: 'antwort', id, name, richtig, punkte, ...mitFreundschaft(freundschaft) } };
  }
  const sendeFolge = liste => liste.filter(u => u.duell).concat(liste.filter(u => !u.duell));

  // Vorn in der Anmeldung steht die Kennung des Kindes, sie bleibt beim Verlängern gleich.
  const kindVon = token => String(token || '').split(':')[0];
  // Beim Start der App: Eine Runde, die beim Schließen lief, zählt für das herausgeforderte Kind mit dem Stand
  // nach der letzten Antwort. Eine eigene Herausforderung oder die Runde eines anderen Kindes entfällt.
  function ausAngefangen(text, token, wartende, jetzt) {
    let r = null;
    try { r = JSON.parse(text); } catch { return null; }
    const zahl = n => Number.isInteger(n) && n >= 0;
    if (!r || r.richtung !== 'antwort' || !token || kindVon(r.token) !== kindVon(token) || typeof r.id !== 'string' || !zahl(r.richtig) || !zahl(r.punkte)) return null;
    if (wartende.some(u => u.duell && u.duell.id === r.id)) return null;
    return wartendeAntwort({ id: r.id, name: String(r.name), richtig: r.richtig, punkte: r.punkte, jetzt, freundschaft: r.freundschaft });
  }

  // ── Antworten des Servers ──
  // 'ok', 'endgueltig' (melden und verwerfen) oder 'warten'. Verworfen wird nur, was sicher nie mehr klappt.
  function ordneEin(richtung, status, code) {
    if (status >= 200 && status < 300) return 'ok';
    if (status === 400 || status === 409) return 'endgueltig';
    if (status === 404 && (richtung === 'neu' ? ['kind_fehlt', 'freundschaft_fehlt'] : ['duell_beendet']).includes(code)) return 'endgueltig';
    return 'warten';
  }
  function endText(richtung, status, name, code) {
    if (richtung === 'antwort') return status === 400 ? NICHT_GEKLAPPT : 'Dieses Duell ist schon beendet.';
    return 'Nicht abgeschickt: ' + endSatz(status, name, code);
  }
  // Warum eine neue Herausforderung nicht ankam; auf der Seite „Duell“ steht der Satz unter „Nicht abgeschickt“.
  function endSatz(status, name, code) {
    return status === 409 ? `Warte, bis ${name} gespielt hat.`
      : status === 404 ? `${name} ist nicht mehr in ${code === 'freundschaft_fehlt' ? 'deiner Freundesliste' : 'der Gruppe'}.`
      : `Die Herausforderung an ${name} hat nicht geklappt.`;
  }

  // Gegen wen: { name, freundschaft }. Zwei Freunde können gleich heißen. Wer Freund und in der Gruppe ist, zählt über
  // beide Wege zusammen, dann bleibt nur der Name zum Vergleichen.
  const gleichesKind = (a, b) => (a.freundschaft && b.freundschaft ? a.freundschaft === b.freundschaft : a.name === b.name);

  // ── Listen und Texte ──
  function startText(einladungen, neue) {
    const e = einladungen.length, n = neue.length;
    const text = e === 1 ? `${einladungen[0].name} fordert dich heraus!` : e ? `${e} Herausforderungen an dich`
      : n === 1 ? `Dein Duell mit ${neue[0].name} ist fertig` : n ? `${n} neue Ergebnisse` : 'Fordere jemanden heraus';
    return { text, zahl: e + n };
  }

  // Beendete Duelle beider Richtungen aus GET /api/challenges/stand, neue zuerst, danach nach Zeit.
  // neueGespielte: Was dieses Gerät nachgesendet hat und das Kind noch nicht kennt. Der Server weiß das nicht.
  function ergebnisse(eigene, gespielte, neueGespielte) {
    return (eigene || []).map(e => Object.assign({}, e, { richtung: 'neu', name: e.challenged_nickname, neu: !!e.neu }))
      .concat((gespielte || []).map(e => Object.assign({ status: 'completed' }, e, { richtung: 'antwort', name: e.challenger_nickname, neu: neueGespielte.has(e.id) })))
      .sort((a, b) => b.neu - a.neu || b.responded_at - a.responded_at);
  }

  // Bei gleich vielen richtigen erklärt dieser Satz den Ausgang.
  function punkteSatz(e) {
    if (e.myCorrect !== e.theirCorrect) return '';
    return e.myScore === e.theirScore ? 'Gleich viele richtig, gleich viele Punkte.'
      : `Gleich viele richtig, darum zählen die Punkte: Du ${e.myScore}, ${e.name} ${e.theirScore}.`;
  }

  function umfangText(cfg, reihenText) {
    const c = cfg || { alleReihen: true, rechenart: 'mult' };
    const art = { div: 'Geteilt', gemischt: 'Mal und geteilt', both: 'Mal und geteilt' }[c.rechenart] || 'Einmaleins';
    return `${art}, ${reihenText(c)}`;
  }

  const api = { RUNDE_MS, NICHT_GEKLAPPT, kindVon, uhrStart, uhrSchritt, uhrSekunden, neueKennung, wartendesNeu, wartendeAntwort, sendeFolge,
    ausAngefangen, ordneEin, endText, endSatz, gleichesKind, startText, ergebnisse, punkteSatz, umfangText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DuellLogic = api;
})(typeof self !== 'undefined' ? self : this);
