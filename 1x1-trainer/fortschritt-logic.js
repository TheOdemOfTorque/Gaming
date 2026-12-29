// Seite „Mein Fortschritt“: Trophäen, ihre Reihenfolge und die Rekorde aller Bereiche (reine Logik, ohne DOM).
// Spec: Vault dev/gaming/specs/Schlanke Startseite Design.md
// Tests: tests/unit/fortschritt-logic.test.js
(function (root) {
  'use strict';
  var TROPHAEEN = [
    // ── Erste Schritte ──
    { id: 'first',       icon: '🌟', name: 'Erster Schritt',       desc: 'Erste richtige Antwort!' },
    { id: 'games10',     icon: '🎮', name: '10 Spiele',             desc: '10 Übungen gespielt' },
    { id: 'total100',    icon: '🎓', name: '100 Richtige',          desc: '100 richtige Antworten' },
    { id: 'total500',    icon: '📚', name: '500 Richtige',          desc: '500 richtige Antworten' },
    { id: 'total1000',   icon: '🏅', name: '1000 Richtige',         desc: '1000 richtige Antworten' },
    // ── Combos ──
    { id: 'combo5',      icon: '🔥', name: 'Heiße Reihe',          desc: '5 richtig in Folge' },
    { id: 'combo10',     icon: '⚡', name: 'Unaufhaltbar',          desc: '10 richtig in Folge' },
    { id: 'combo20',     icon: '💥', name: 'Nicht zu bremsen',      desc: '20 richtig in Folge' },
    // ── Modi ──
    { id: 'perfect',     icon: '💎', name: 'Perfekter Marathon',    desc: 'Die ersten 10 Aufgaben im Einmaleins-Marathon ohne Fehler' },
    { id: 'blitz30',     icon: '🚀', name: 'Blitzschnell',          desc: '30 oder mehr richtig im Einmaleins-Blitz' },
    { id: 'blitz50',     icon: '🌠', name: 'Blitz-Meister',         desc: '50 oder mehr richtig im Einmaleins-Blitz' },
    { id: 'typemaster',  icon: '⌨️', name: 'Tipp-Profi',           desc: 'Übung im Eintippen-Modus abgeschlossen' },
    // ── Ausdauer ──
    { id: 'streak3',     icon: '📅', name: 'Fleißig dabei',         desc: '3 Tage hintereinander' },
    { id: 'streak7',     icon: '💪', name: 'Eine Woche',            desc: '7 Tage hintereinander' },
    { id: 'streak14',    icon: '📆', name: 'Zwei Wochen',           desc: '14 Tage hintereinander' },
    { id: 'streak21',    icon: '🔥', name: 'Drei Wochen',           desc: '21 Tage hintereinander' },
    { id: 'streak30',    icon: '🌟', name: 'Ein Monat',             desc: '30 Tage hintereinander' },
    { id: 'streak60',    icon: '💎', name: 'Zwei Monate',           desc: '60 Tage hintereinander' },
    { id: 'streak100',   icon: '👑', name: '100 Tage',              desc: '100 Tage hintereinander' },
    { id: 'freezeused',  icon: '🧊', name: 'Serie gerettet',        desc: 'Diamant hat die Tage-Serie gerettet' },
    // ── Level ──
    { id: 'level5',      icon: '🎖️', name: 'Halbzeit',             desc: 'Stufe 5 erreicht' },
    { id: 'level10',     icon: '👑', name: 'Legende',               desc: 'Stufe 10 erreicht' },
    // ── Reihen gemeistert ──
    { id: 'allreihen',   icon: '📊', name: 'Alle Reihen trainiert', desc: 'Jede Aufgabe aller Reihen einmal geübt' },
    { id: 'kleines1x1',  icon: '🏅', name: 'Kleines 1×1 Experte',  desc: 'Alle Reihen 1–10 gemeistert' },
    { id: 'grosses1x1',  icon: '🏆', name: 'Großes 1×1 Meister',   desc: 'Alle Reihen 1–20 gemeistert' },
    // ── Einzel-Reihen (1–20) ──
    ...Array.from({length: 20}, (_, i) => {
      const n = i + 1;
      const icons = ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟',
                     '⭐','⭐','💫','💫','🌙','🌙','☀️','☀️','🌠','👑'];
      return { id: `reihe${n}`, icon: icons[i], name: `${n}er-Reihe gemeistert`, desc: `Jede Aufgabe der ${n}er-Reihe 6× in Folge richtig` };
    }),
  ];

  // Trophäen, die in der Klasse des Kindes noch nicht dran sind. einmaleins: aus ProfilLogic.inhalteFuer
  function istSpaeter(id, einmaleins) {
    var reihe = /^reihe(\d+)$/.exec(id);
    if (reihe && +reihe[1] <= 10) return einmaleins.reihen.indexOf(+reihe[1]) === -1;
    if (reihe || id === 'grosses1x1') return !einmaleins.grosses1x1;
    if (id === 'allreihen' || id === 'kleines1x1') return einmaleins.reihen.length < 10;
    // checkAchievements vergibt sie nur im Einmaleins
    return ['perfect', 'blitz30', 'blitz50'].indexOf(id) !== -1 && !einmaleins.sichtbar;
  }
  // Jede Trophäe der App genau einmal. Unbekannte Einträge aus alten Ständen fallen dabei heraus.
  function trophaeen(erreicht, einmaleins) {
    var g = { geschafft: [], offen: [], spaeter: [] };
    TROPHAEEN.forEach(function (t) {
      g[erreicht.indexOf(t.id) !== -1 ? 'geschafft' : istSpaeter(t.id, einmaleins) ? 'spaeter' : 'offen'].push(t);
    });
    return g;
  }

  // Bereiche mit mindestens einem Rekord, auch solche, die in der Klasse ausgeblendet sind.
  // bereiche: Reihenfolge der App (PAKET_BEREICHE); in alten Ständen steht pm in anderer Reihenfolge.
  function rekorde(stand, bereiche) {
    return [{ bereich: 'einmaleins', blitz: stand.highScores.blitzListe, marathon: stand.highScores.marathonListe }]
      .concat(bereiche.map(function (b) { return { bereich: b, blitz: stand.pm[b].blitzListe, marathon: stand.pm[b].marathonListe }; }))
      .filter(function (r) { return r.blitz.length || r.marathon.length; });
  }
  // Je Bereich höchstens einer für Blitz und einer für Marathon
  function rekordZahl(stand, bereiche) {
    return rekorde(stand, bereiche).reduce(function (n, r) { return n + (r.blitz.length ? 1 : 0) + (r.marathon.length ? 1 : 0); }, 0);
  }

  var api = { TROPHAEEN: TROPHAEEN, trophaeen: trophaeen, rekorde: rekorde, rekordZahl: rekordZahl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FortschrittLogic = api;
})(typeof self !== 'undefined' ? self : this);
