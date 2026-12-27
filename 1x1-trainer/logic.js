// Pure functions — kein DOM, kein localStorage, keine Globals

// ── RNG ────────────────────────────────────────────────
// Standard ist Math.random. Für Multiplayer-Challenges kann ein Spieler:innen-Paar
// per initSeededRNG(seed) deterministisch synchronisiert werden — alle shuffle/rnd-
// Aufrufe in logic.js gehen dann über _rng() und liefern identische Sequenzen.
var _rng = function () { return Math.random(); };
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function initSeededRNG(seed) { _rng = mulberry32(seed); }
function resetRNG()           { _rng = function () { return Math.random(); }; }

var STATE_VERSION = 19;
// Sterne für echte Übungszeit (Marco, 18.12.2026): je 30 Minuten aktives Üben ein Stern, je Aufgabe
// zählen höchstens 30 s. Ab STERN_VORRAT_MAX ungenutzten Sternen ruht der Zähler.
var STERN_UEBUNG_SEK = 1800;
var STERN_VORRAT_MAX = 3;
var UEBUNG_MAX_JE_AUFGABE_SEK = 30;

// Diamanten als Streak-Schutz-Currency (#18). Fix-Preis 2000 XP, weiches Cap bei 3
// — verhindert, dass Henry einen Dauer-Polster anhäuft und Streaks an Bedeutung verlieren.
var DIAMOND_PRICE = 2000;
var DIAMOND_CAP   = 3;
var LEVELS = [
  { xp:    0, title: '⭐ Anfänger',           avatar: '🚀' },
  { xp:  200, title: '🌟 Lehrling',           avatar: '🌱' },
  { xp:  500, title: '📚 Schüler',            avatar: '📖' },
  { xp:  900, title: '🔢 Fleißiger Rechner',  avatar: '🧮' },
  { xp: 1400, title: '🎯 Mathe-Fan',          avatar: '🎯' },
  { xp: 2000, title: '🦸 Zahlen-Held',        avatar: '🦸' },
  { xp: 2800, title: '⚔️ Rechen-Ritter',      avatar: '⚔️' },
  { xp: 3800, title: '🗡️ Mathe-Krieger',      avatar: '🗡️' },
  { xp: 5000, title: '🏆 Zahlen-Meister',     avatar: '🏆' },
  { xp: 6500, title: '👑 Rechen-Legende'   , avatar: '👑' },
];

function defaultSettings() {
  const reiheMax = {};
  for (let i = 1; i <= 20; i++) reiheMax[i] = 20;
  return { grosses1x1: false, reiheMax, inputMode: 'both', rechenart: 'both' };
}

function defaultReiheStats() {
  const s = {};
  for (let i = 1; i <= 20; i++) s[i] = {
    sessions: 0, totalCorrect: 0, totalQuestions: 0, consecutivePerfect: 0,
    divConsecutivePerfect: 0, divCorrect: 0, divWrong: 0,
    lastAccuracy: null   // v9: Accuracy der letzten Trainings-Session dieser Reihe (0-100, null = noch nie geübt)
  };
  return s;
}

function defaultQS() { return { correct: 0, wrong: 0, consecutiveCorrect: 0 }; }

function defaultState() {
  return { _version: STATE_VERSION, name: '', xp: 0, achievements: [], totalCorrect: 0, totalGames: 0,
           streak: 0, lastPlayDate: null, lastRoundDate: null,
           highScores: { blitz: 0, turnier: 0, blitzListe: [], marathonListe: [],
                         blitzDiv: 0, blitzGemischt: 0,
                         turnierDiv: 0, turnierGemischt: 0 },
           blitzConfig: { reihen: [], alleReihen: true, rechenart: 'mult', verdecken: null, ueberspringen: null },
           trainingConfig: { rechenart: 'mult', reihen: [], alleReihen: false },
           turnierConfig: { rechenart: 'mult' },
           trainedReihen: [], settings: defaultSettings(), reiheStats: defaultReiheStats(),
           streakFreezeUsedDate: null, streakFreezeTotal: 0,
           questionStats: {},
           stars: 0, uebungSek: 0, gameSecondsLeft: 0, diamonds: 0,
           mp: { enabled: false, groupCode: null, nickname: null,
                 token: null, pendingUploads: [],
                 lastSeedDate: null, lastSeed: null, lastChallengeId: null },
           changelogSeenVersion: null,
           // v12: knobel/jnr müssen hier mit rein — defaultState() setzt _version
           // direkt auf STATE_VERSION, migrateState() würde die v11→v12-Migration
           // für einen Neuinstall also nie laufen lassen.
           knobel: { tagesXp: { datum: null, xp: 0 }, stufe: { mauer: 1, kaefige: 1 } },
           jnr: { v: 1, levels: {}, lastLevel: null, funkenTotal: 0, xpAwarded: {},
                  options: { steuerung: 'standard', mathe: 'ziel', farbhilfe: true, musik: true },
                  tutorialGesehen: false },
           // v16: Klassenstufen-Profil (#37, profil-logic.js) und Stand der Plus/Minus-Trainer
           profil: defaultProfil(), pm: defaultPM() };
}

function defaultProfil() {
  return { klasse: null, schuljahr: null, gefragtSchuljahr: null, abgelehnt: 0, abgelehntAm: null, zusatz: [] };
}
// Bereiche mit Aufgabenpaketen: Plus, Minus und die Bereiche für Klasse 5 und 6.
var PM_BEREICHE = ['plus', 'minus', 'quadrat', 'komma', 'brueche', 'dezimalbrueche'];
function defaultPMBereich() { return { stats: {}, pakete: null, klasse: null, blitzRekord: 0, marathonRekord: 0 }; }
function defaultPM() {
  const pm = {};
  PM_BEREICHE.forEach(b => { pm[b] = defaultPMBereich(); });
  return pm;
}

var STATE_MIGRATIONS = [
  // v0 → v1: settings, reiheStats, streakFreeze, stars, gameSecondsLeft, questionStats
  (s) => {
    if (!s.settings)                          s.settings           = defaultSettings();
    if (!s.settings.reiheMax)                 s.settings.reiheMax  = defaultSettings().reiheMax;
    if (!s.settings.inputMode)                s.settings.inputMode = 'both';
    if (s.streakFreezeUsedDate === undefined) s.streakFreezeUsedDate = null;
    if (s.streakFreezeTotal    === undefined) s.streakFreezeTotal    = 0;
    if (!s.questionStats)                     s.questionStats      = {};
    if (s.stars           === undefined)      s.stars              = 0;
    if (s.gameSecondsLeft === undefined)      s.gameSecondsLeft    = 0;
    if (!s.reiheStats)                        s.reiheStats         = defaultReiheStats();
    for (let i = 1; i <= 20; i++) {
      if (!s.reiheStats[i]) s.reiheStats[i] = { sessions:0, totalCorrect:0, totalQuestions:0, consecutivePerfect:0 };
    }
    for (let i = 1; i <= 20; i++) {
      if (!s.settings.reiheMax[i]) s.settings.reiheMax[i] = 20;
    }
    return s;
  },
  // v1 → v2: inputMode-Default von 'tap' auf 'both' migrieren
  (s) => {
    if (s.settings && s.settings.inputMode === 'tap') s.settings.inputMode = 'both';
    return s;
  },
  // v2 → v3: blitzConfig + blitzListe
  (s) => {
    if (!s.blitzConfig) s.blitzConfig = { reihen: [], alleReihen: true };
    if (!s.highScores) s.highScores = {};
    if (!s.highScores.blitzListe) s.highScores.blitzListe = [];
    return s;
  },
  // v3 → v4: Division-Rechenart + separate Highscores + reiheStats-Div-Felder
  (s) => {
    if (!s.trainingConfig) s.trainingConfig = { rechenart: 'mult' };
    if (!s.turnierConfig)  s.turnierConfig  = { rechenart: 'mult' };
    if (!s.blitzConfig.rechenart) s.blitzConfig.rechenart = 'mult';
    if (!s.highScores) s.highScores = {};
    if (s.highScores.blitzDiv      === undefined) s.highScores.blitzDiv      = 0;
    if (s.highScores.blitzGemischt === undefined) s.highScores.blitzGemischt = 0;
    if (s.highScores.turnierDiv      === undefined) s.highScores.turnierDiv      = 0;
    if (s.highScores.turnierGemischt === undefined) s.highScores.turnierGemischt = 0;
    if (!s.reiheStats) s.reiheStats = defaultReiheStats();
    for (let i = 1; i <= 20; i++) {
      if (!s.reiheStats[i]) s.reiheStats[i] = defaultReiheStats()[i];
      if (s.reiheStats[i].divConsecutivePerfect === undefined) s.reiheStats[i].divConsecutivePerfect = 0;
      if (s.reiheStats[i].divCorrect            === undefined) s.reiheStats[i].divCorrect            = 0;
      if (s.reiheStats[i].divWrong              === undefined) s.reiheStats[i].divWrong              = 0;
    }
    return s;
  },
  // v4 → v5: Marathon-Modus löst Turnier ab. Alte Turnier-Highscores (Punkte) sind nicht
  // mehr vergleichbar mit neuer Metrik (Anzahl Fragen). Reset auf 0, damit Henry sofort
  // einen neuen Rekord erspielen kann.
  (s) => {
    if (!s.highScores) s.highScores = {};
    s.highScores.turnier         = 0;
    s.highScores.turnierDiv      = 0;
    s.highScores.turnierGemischt = 0;
    return s;
  },
  // v5 → v6: Multiplayer-State (Gruppe, Token, Pending Uploads, letzter Seed).
  (s) => {
    if (!s.mp) s.mp = defaultState().mp;
    return s;
  },
  // v6 → v7: globale Rechenart-Einstellung in settings (löst per-Modus-Toggles in
  // Blitz/Marathon ab, wenn nicht 'both'). Default 'both' = unverändertes Verhalten.
  (s) => {
    if (!s.settings) s.settings = defaultSettings();
    if (!s.settings.rechenart) s.settings.rechenart = 'both';
    return s;
  },
  // v7 → v8: Multi-Reihen-Training. trainingConfig kriegt reihen[] + alleReihen,
  // analog zu blitzConfig. Default leer/false = User wählt beim ersten Picker-Aufruf.
  (s) => {
    if (!s.trainingConfig) s.trainingConfig = { rechenart: 'mult' };
    if (!Array.isArray(s.trainingConfig.reihen))    s.trainingConfig.reihen     = [];
    if (typeof s.trainingConfig.alleReihen !== 'boolean') s.trainingConfig.alleReihen = false;
    return s;
  },
  // v8 → v9: reiheStats kriegt lastAccuracy (Accuracy der letzten Session).
  // Ersetzt die "rolling lifetime accuracy" als Anzeige-Metrik — Lifetime wandert
  // nach langer Zeit nicht mehr und gibt kein Feedback zur jüngsten Performance.
  (s) => {
    if (!s.reiheStats) s.reiheStats = defaultReiheStats();
    for (let i = 1; i <= 20; i++) {
      if (!s.reiheStats[i]) s.reiheStats[i] = defaultReiheStats()[i];
      if (s.reiheStats[i].lastAccuracy === undefined) s.reiheStats[i].lastAccuracy = null;
    }
    return s;
  },
  // v9 → v10: changelogSeenVersion — verhindert rückwirkende Anzeige für
  // existierende User. Auf '2.9' setzen (= Stand bei v9→v10-Bump), neue
  // Einträge ab dann werden gezeigt. Neue User (defaultState) starten mit null,
  // bekommen auf erstem Start ihre aktuelle APP_VERSION zugewiesen.
  (s) => {
    if (s.changelogSeenVersion === undefined) s.changelogSeenVersion = '2.9';
    return s;
  },
  // v10 → v11: diamonds-Currency (#18). Existierende streakFreezeTotal als
  // Loyalty-Geschenk in Diamanten umrechnen (1:1), gedeckelt auf DIAMOND_CAP.
  // Wer früher 5× geschützt hat → 3 Start-Diamanten; wer 0× → 0.
  // streakFreezeTotal bleibt als historischer Counter erhalten (BC).
  (s) => {
    if (s.diamonds === undefined) {
      s.diamonds = Math.min(s.streakFreezeTotal || 0, DIAMOND_CAP);
    }
    return s;
  },
  // v11 → v12: state.knobel (Tagescap-Spiegel + empfohlene Stufen) und
  // state.jnr (Spiegel von JNR.rewards.defaultJnr() — literal statt Laufzeit-
  // Abhängigkeit, damit logic.js dependency-frei bleibt).
  (s) => {
    if (!s.knobel) s.knobel = { tagesXp: { datum: null, xp: 0 }, stufe: { mauer: 1, kaefige: 1 } };
    if (!s.jnr) {
      // tutorialGesehen: Lumos Mitmach-Tutorial (jnr:tutorial). Nur fuer neu angelegte jnr; ein bestehendes
      // jnr ohne das Feld (v12/v13-Staende) bleibt unangetastet. Den Default false liefert dann
      // JNR.rewards.sanitizeJnr beim Lesen von jnr:init im Spiel.
      s.jnr = { v: 1, levels: {}, lastLevel: null, funkenTotal: 0, xpAwarded: {},
                options: { steuerung: 'standard', mathe: 'ziel', farbhilfe: true, musik: true },
                tutorialGesehen: false };
    }
    return s;
  },
  // v12 → v13: lastRoundDate (nur endGame() bei gezählter Runde). Fehlt es,
  // bleibt die Knobelwerkstatt bis zur nächsten Runde gesperrt; lastPlayDate
  // wird bewusst nicht übernommen (Streak-Schutz setzt es ohne Runde).
  (s) => {
    if (s.lastRoundDate === undefined) s.lastRoundDate = null;
    return s;
  },
  // v13 → v14: Marathon-Rekordliste für die Rekorde-Seite. Bisherige Bestwerte je
  // Rechenart werden Einträge ohne Datum (angezeigt als „früher“), bester zuerst.
  (s) => {
    if (!s.highScores) s.highScores = {};
    if (!Array.isArray(s.highScores.marathonListe)) {
      const alt = [['turnier', 'mult'], ['turnierDiv', 'div'], ['turnierGemischt', 'gemischt']]
        .filter(([k]) => (s.highScores[k] || 0) > 0)
        .map(([k, r]) => ({ score: s.highScores[k], rechenart: r, inputType: null, datum: null }));
      alt.sort((a, b) => b.score - a.score);
      s.highScores.marathonListe = alt.slice(0, 5);
    }
    return s;
  },
  // v14 → v15: Blitz-Option „Aufgabe verdecken“ (#47), standardmäßig aus.
  (s) => {
    if (s.blitzConfig && s.blitzConfig.verdecken === undefined) s.blitzConfig.verdecken = 0;
    return s;
  },
  // v15 → v16: Klassenstufen-Profil (klasse null löst die Klassenfrage aus) und Plus/Minus-Stand.
  // Wer das große 1×1 schon eingeschaltet hatte, behält es als freigeschalteten Zusatz.
  (s) => {
    if (!s.profil) {
      s.profil = defaultProfil();
      if (s.settings && s.settings.grosses1x1) s.profil.zusatz = ['grosses1x1'];
    }
    if (!s.pm) s.pm = defaultPM();
    return s;
  },
  // v16 → v17: Blitz verdeckt die Aufgabe jetzt standardmäßig (Marco, 08.12.2026). Das alte „Aus“
  // war nur die Vorgabe aus v15 (2.14 kam nie in den Betrieb), also gilt nun der Standard der Klasse.
  (s) => {
    if (s.blitzConfig && (s.blitzConfig.verdecken === 0 || s.blitzConfig.verdecken === undefined)) s.blitzConfig.verdecken = null;
    return s;
  },
  // v17 → v18: Bereiche für Klasse 5 und 6 (Spec „Klasse 5 und 6 … Design“, 6.2). Vorhandenes bleibt.
  (s) => {
    if (!s.pm) s.pm = {};
    PM_BEREICHE.forEach(b => { if (!s.pm[b]) s.pm[b] = defaultPMBereich(); });
    return s;
  },
  // v18 → v19: Sterne für Übungszeit statt XP (Marco, 18.12.2026). Vorhandene Sterne bleiben, auch über 3.
  // Der bisherige Fortschritt (xp - sternBasis) zum Preis des nächsten Sterns wird anteilig zu
  // Übungssekunden, unter einem ganzen Stern. 2.16 kannte keine sternBasis (Sterne zogen XP ab), dort
  // ist der Fortschritt xp selbst. Die alten Preise stehen nur noch hier.
  (s) => {
    // Kaputte Werte (Bruch, Text, negativ) zählen als ganze Zahl bzw. 0.
    const zahl = (x) => typeof x === 'number' && isFinite(x) ? x : 0;
    s.stars = Math.max(0, Math.floor(zahl(s.stars)));
    if (typeof s.uebungSek !== 'number' || !isFinite(s.uebungSek)) {
      const altePreise = [2400, 4200, 6000, 8400];
      const preis = altePreise[Math.min(s.stars, altePreise.length - 1)];
      const anteil = (zahl(s.xp) - zahl(s.sternBasis)) / preis;
      s.uebungSek = Math.max(0, Math.min(STERN_UEBUNG_SEK - 1, Math.floor(anteil * STERN_UEBUNG_SEK)));
    }
    delete s.sternBasis;
    return s;
  },
];

function migrateState(s) {
  const fromVersion = s._version || 0;
  for (let v = fromVersion; v < STATE_VERSION; v++) {
    s = STATE_MIGRATIONS[v](s) || s;
  }
  s._version = STATE_VERSION;
  // achievements gab es schon vor STATE_MIGRATIONS[0] — ein kaputter/unvollständiger
  // Spielstand ohne dieses Feld lässt sonst updateHomeUI() crashen (state.achievements.length).
  if (!Array.isArray(s.achievements)) s.achievements = [];
  // Bis 2.17 stand hier der Prüfwert der PIN (G-17).
  if (s.mp && typeof s.mp === 'object') delete s.mp.pinHash;
  // Bereiche mit Aufgabenpaketen, die nach dem Speichern dazukamen (Klasse 5 und 6), auch ohne neue Version.
  if (!s.pm || typeof s.pm !== 'object') s.pm = {};
  PM_BEREICHE.forEach(b => { if (!s.pm[b]) s.pm[b] = defaultPMBereich(); });
  return s;
}

// Leert den Prüfwert der PIN im gespeicherten Text, auch in einem defekten: Jedes andere Zeichen bleibt.
function ohnePruefwert(text) {
  return typeof text !== 'string' ? text
    : text.replace(/(\\*"pinHash\\*"\s*:\s*\\*")[^"\\]*/g, '$1').replace(/\b[0-9a-f]{64}\b/g, '');
}

// Ohne diese Teile bricht der Start oder eine Runde ab; Ersatz wäre verlorener Lernstand.
var PFLICHT_TEILE = ['settings', 'highScores', 'reiheStats', 'questionStats', 'mp'];
// Hier fehlt dem Kind nur eine gemerkte Auswahl: Die Vorgabe genügt.
var AUSWAHL_TEILE = ['blitzConfig', 'trainingConfig', 'turnierConfig'];
function istObjekt(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

// Gespeicherter Text → { defekt, state }. Nichts gespeichert (null, '') ist ein neues Gerät. Einen Text,
// aus dem kein brauchbarer Spielstand wird, meldet die Funktion als defekt, damit die App ihn nicht überschreibt.
function ladeSpielstand(text) {
  if (!text) return { defekt: false, state: defaultState() };
  try {
    const roh = JSON.parse(text);
    if (istObjekt(roh)) {
      const s = migrateState(roh);
      if (PFLICHT_TEILE.every(k => istObjekt(s[k]))) {
        const vorgabe = defaultState();
        AUSWAHL_TEILE.forEach(k => { if (!istObjekt(s[k])) s[k] = vorgabe[k]; });
        return { defekt: false, state: s };
      }
    }
  } catch (e) {}
  return { defekt: true, state: null };
}

function getLevelInfo(xp) {
  let lvl = 0;
  for (let i = LEVELS.length - 1; i >= 0; i--) { if (xp >= LEVELS[i].xp) { lvl = i; break; } }
  const cur = LEVELS[lvl], nxt = LEVELS[lvl + 1] || null;
  const xpIn = xp - cur.xp;
  const xpNeed = nxt ? nxt.xp - cur.xp : 1;
  return { level: lvl + 1, title: cur.title, avatar: cur.avatar,
           xpIn, xpNeed, progress: nxt ? Math.min(xpIn / xpNeed, 1) : 1 };
}

function getMaxReihe(settings) { return settings.grosses1x1 ? 20 : 10; }
function getMaxFactor(settings, reihe) {
  if (!settings.grosses1x1) return 10;
  return settings.reiheMax[reihe] || 20;
}

function getQuestionWeight(questionStats, reihe, factor) {
  const qs = questionStats[reihe]?.[factor];
  if (!qs || (qs.correct === 0 && qs.wrong === 0)) return 5;
  if (qs.consecutiveCorrect >= 6) return 1;
  if (qs.consecutiveCorrect === 5) return 2;
  if (qs.consecutiveCorrect >= 3) return 3;
  if (qs.consecutiveCorrect >= 1) return 5;
  return Math.min(4 + qs.wrong * 2, 12);
}

// Faktoren 0 bis maxF: die 0 gehört seit #48 zu jeder Reihe (Marco, 16.12.2026).
function pickWeightedFactor(questionStats, reihe, maxF) {
  const weights = Array.from({length: maxF + 1}, (_, f) => getQuestionWeight(questionStats, reihe, f));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = _rng() * total;
  for (let f = 0; f <= maxF; f++) { r -= weights[f]; if (r <= 0) return f; }
  return maxF;
}

// #48: Blitz zieht Faktoren von 0 bis zur Obergrenze; der Marathon nimmt die 0 an die Stelle
// der (zu leichten) 1 und zieht sonst ab 2 wie bisher.
function blitzZahl(maxF) { return rnd(0, maxF); }
function marathonZahl(ober) { const f = rnd(1, ober); return f === 1 ? 0 : f; }

// Einmaleins-Aufgabe mit Anzeige und vier Antworten. Mit 0 (#48): „7 × 0“ oder „0 × 7“ zufällig,
// geteilt „0 ÷ 7“; die typische Falschantwort (die Reihe selbst) steht immer zur Auswahl.
// Ohne 0 gleiche Rechnung und gleiche Zufallszüge wie vorher. Achtung: blitzZahl zieht seit 2.17 ab 0,
// ein Duell zwischen 2.16 und 2.17 bekommt bei gleichem Seed also verschiedene Aufgaben (bis alle aktualisiert sind).
function baueEinmaleinsFrage(a, b, rechenart) {
  let ans, display, pool;
  if (rechenart === 'div') {
    ans = b;
    display = `${a * b} ÷ ${a} = ?`;
    pool = new Set();
    [-2, -1, 1, 2, 3, 4].forEach(d => { if (b + d > 0) pool.add(b + d); });
    [1, 2, 3].forEach(d => { pool.add(b + d); if (b - d > 0) pool.add(b - d); });
  } else {
    ans = a * b;
    display = b === 0 && _rng() < 0.5 ? `0 × ${a} = ?` : `${a} × ${b} = ?`;
    pool = new Set();
    [[a+1,b],[a-1,b],[a,b+1],[a,b-1],[a+1,b+1],[a-1,b-1],
     [a+2,b],[a,b+2]].forEach(([x,y])=>{ if(x>0&&y>0) pool.add(x*y); });
    [1,2,3,5,b,a].forEach(d=>{ if(ans+d>0) pool.add(ans+d); if(ans-d>0) pool.add(ans-d); });
  }
  pool.delete(ans);
  let wrongs;
  if (b === 0) {
    pool.delete(a);
    wrongs = [a, ...shuffle([...pool]).slice(0, 2)];
  } else {
    wrongs = shuffle([...pool]).slice(0, 3);
  }
  while (wrongs.length < 3) wrongs.push(ans + wrongs.length + 1);
  return { ans, display, choices: shuffle([ans, ...wrongs]) };
}

// Generiert die Frage-Sequenz für einen Training-Run.
//
// Input:
//   reihen: Array von Reihen-Nummern (z.B. [3] für Single-Row, [3,7,8] für Mix).
//           Wird zur Sicherheit toleriert: nicht-Array wird in [x] gewrappt.
// Output:
//   Array von {a, b}-Pairs, geshufflet. totalQ ist 20 (kleines 1×1) oder 30
//   (großes 1×1, wenn mindestens eine gewählte Reihe maxF >= 20 hat).
//
// Mix-Verteilung: gleichmäßig per row (Math.floor(totalQ / reihen.length)),
// Remainder auf die ersten Reihen verteilt. Pro Reihe: required-set
// (alle Faktoren, abgeschnitten auf share) + weighted extras via Leitner.
function generateTrainingSequence(questionStats, settings, reihen) {
  if (!Array.isArray(reihen)) reihen = [reihen];
  if (reihen.length === 0) return [];

  const maxF_overall = Math.max(...reihen.map(r => getMaxFactor(settings, r)));
  const totalQ = maxF_overall >= 20 ? 30 : 20;

  const baseShare = Math.floor(totalQ / reihen.length);
  const remainder = totalQ - baseShare * reihen.length;

  const pairs = [];
  reihen.forEach((r, idx) => {
    const share = baseShare + (idx < remainder ? 1 : 0);
    const maxF = getMaxFactor(settings, r);
    const requiredCount = Math.min(maxF + 1, share);
    const required = shuffle(Array.from({ length: maxF + 1 }, (_, f) => f)).slice(0, requiredCount); // 0 bis maxF (#48)
    // Kein Faktor öfter als ⌈share/2⌉-mal, sonst lässt er sich nicht ohne direkte Wiederholung anordnen
    const maxJeFaktor = Math.ceil(share / 2);
    const anzahl = {};
    required.forEach(b => { anzahl[b] = 1; });
    const extras = [];
    for (let i = 0; i < share - requiredCount; i++) {
      let b = pickWeightedFactor(questionStats, r, maxF);
      if ((anzahl[b] || 0) >= maxJeFaktor) b = required.find(f => anzahl[f] < maxJeFaktor) ?? b;
      anzahl[b] = (anzahl[b] || 0) + 1;
      extras.push(b);
    }
    [...required, ...extras].forEach(b => pairs.push({ a: r, b }));
  });

  return ordneOhneDirekteWiederholung(shuffle(pairs));
}

// Ordnet {a,b}-Paare so an, dass nie dasselbe Paar direkt hintereinander kommt (Marco, 26.10.2026).
// Jede Position wird zufällig gezogen, gewichtet nach Restanzahl (wie ein shuffle), aber nur unter
// Paaren, nach denen der Rest noch lösbar bleibt: Bei Rest m und zuletzt gesetztem Paar k darf kein
// Paar öfter als ⌈m/2⌉-mal übrig sein, k selbst höchstens ⌊m/2⌋-mal. Unlösbare Eingaben (ein Paar
// öfter als ⌈n/2⌉-mal) werden bestmöglich angeordnet. Tests: tests/unit/training-sequence.test.js
function ordneOhneDirekteWiederholung(pairs) {
  const gruppen = new Map();
  pairs.forEach(p => {
    const k = p.a + 'x' + p.b;
    if (!gruppen.has(k)) gruppen.set(k, []);
    gruppen.get(k).push(p);
  });
  const loesbar = (k, rest) => {
    for (const [j, g] of gruppen) {
      const n = g.length - (j === k ? 1 : 0);
      if (n > (j === k ? Math.floor(rest / 2) : Math.ceil(rest / 2))) return false;
    }
    return true;
  };
  const out = [];
  let letzte = null;
  while (out.length < pairs.length) {
    const rest = pairs.length - out.length - 1;
    const offen = [...gruppen.entries()].filter(([, g]) => g.length > 0);
    const erlaubt = offen.filter(([k]) => k !== letzte);
    const sicher = erlaubt.filter(([k]) => loesbar(k, rest));
    let kandidaten = sicher;
    if (!kandidaten.length) {
      // Unlösbar: das häufigste erlaubte Paar zuerst abbauen, notfalls eine Wiederholung
      const pool = erlaubt.length ? erlaubt : offen;
      const max = Math.max(...pool.map(([, g]) => g.length));
      kandidaten = pool.filter(([, g]) => g.length === max);
    }
    const summe = kandidaten.reduce((t, [, g]) => t + g.length, 0);
    let r = _rng() * summe, wahl = kandidaten[kandidaten.length - 1];
    for (const e of kandidaten) { r -= e[1].length; if (r < 0) { wahl = e; break; } }
    out.push(wahl[1].pop());
    letzte = wahl[0];
  }
  return out;
}

// Zieht eine Blitz- oder Marathon-Aufgabe neu, solange sie der letzten gleicht (gleiches a und b).
// Nach maxVersuche wird das zuletzt gezogene Paar genommen (nur bei einem Pool aus einem Paar
// denkbar). Tests: tests/unit/random-helpers.test.js
function zieheOhneWiederholung(ziehen, letzte, maxVersuche = 20) {
  let q = ziehen();
  if (!letzte) return q;
  for (let i = 1; i < maxVersuche && q.a === letzte.a && q.b === letzte.b; i++) q = ziehen();
  return q;
}

function pickBlitzReihe(blitzConfig, maxReihe) {
  if (blitzConfig.alleReihen || !blitzConfig.reihen.length)
    return null; // caller uses rnd(1, maxReihe)
  const reihen = blitzConfig.reihen;
  return reihen[Math.floor(_rng() * reihen.length)];
}

function addBlitzListeEntry(liste, entry) {
  const neu = [...liste, entry];
  neu.sort((a, b) => b.score - a.score);
  return neu.slice(0, 5);
}

// Löst 'gemischt' zufällig auf; gibt immer 'mult' oder 'div' zurück.
function resolveRechenart(cfg) {
  const r = (cfg && cfg.rechenart) || 'mult';
  if (r === 'gemischt') return _rng() < 0.5 ? 'mult' : 'div';
  return r;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(_rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function rnd(min, max) { return Math.floor(_rng() * (max - min + 1)) + min; }

// XP pro richtige Antwort: combo-basierte Tiers (Basis-XP) × modus-Multiplikator.
// Recalibrated 2026-05-16: training boostet Lernen, blitz dämpft Speed-Drill, turnier
// unverändert. Unbekannte Modi fallen auf 1.0 zurück.
var XP_MODE_MULTIPLIERS = { training: 1.5, blitz: 0.4, turnier: 1.3 };
function computeAnswerXP(combo, mode) {
  const baseXP = combo >= 10 ? 13 : combo >= 5 ? 9 : combo >= 3 ? 7 : 5;
  const m = XP_MODE_MULTIPLIERS[mode] != null ? XP_MODE_MULTIPLIERS[mode] : 1.0;
  return Math.round(baseXP * m);
}

// Sterne für Übungszeit (Marco, 18.12.2026). XP und Stufe bleiben davon unberührt.
// uebungZaehlen: die Zeit einer Aufgabe (Anzeige bis Antwort, Überspringen oder Rundenende, ohne Pausen)
// in Sekunden dazuzählen, höchstens UEBUNG_MAX_JE_AUFGABE_SEK, auf ganze Sekunden gerundet. Der Zähler
// wächst höchstens bis (STERN_VORRAT_MAX − Sterne) × STERN_UEBUNG_SEK: der Rest einer langen Runde bleibt
// für die nächsten Sterne, aber Sterne plus Zähler ergeben nie mehr als 3 (kein versteckter Vorrat).
// Ab STERN_VORRAT_MAX Sternen ruht er; nach dem nächsten eingesetzten Stern sammelt das Kind weiter.
// Tests: tests/unit/sterne-waehrung.test.js
function uebungZaehlen(state, sek) {
  const alt = typeof state.uebungSek === 'number' && isFinite(state.uebungSek) ? Math.max(0, state.uebungSek) : 0;
  if ((state.stars || 0) >= STERN_VORRAT_MAX) return Object.assign({}, state, { uebungSek: alt });
  const dazu = typeof sek === 'number' && isFinite(sek) && sek > 0 ? Math.round(Math.min(sek, UEBUNG_MAX_JE_AUFGABE_SEK)) : 0;
  const deckel = (STERN_VORRAT_MAX - (state.stars || 0)) * STERN_UEBUNG_SEK; // Sterne plus Zähler nie mehr als 3
  return Object.assign({}, state, { uebungSek: Math.max(alt, Math.min(deckel, alt + dazu)) });
}

// Am Rundenende: ab STERN_UEBUNG_SEK Übungssekunden ein Stern, der Zähler zieht sie ab. Höchstens ein
// Stern je Aufruf (je Runde), der Rest bleibt im Zähler; mit vollem Vorrat kein weiterer.
function sternVerdienen(state) {
  const sek = state.uebungSek || 0;
  const sterne = state.stars || 0;
  if (sterne >= STERN_VORRAT_MAX || sek < STERN_UEBUNG_SEK) return { state: Object.assign({}, state), neu: false };
  return { state: Object.assign({}, state, { stars: sterne + 1, uebungSek: sek - STERN_UEBUNG_SEK }), neu: true };
}

// Satz für die Spiele-Seite: wie lange noch üben bis zum nächsten Stern (aufgerundete Minuten).
function sternFortschrittText(state) {
  const sterne = state.stars || 0;
  if (sterne >= STERN_VORRAT_MAX) return `Du hast ${sterne} Sterne. Setz erst einen Stern beim Spielen ein, dann sammelst du weiter.`;
  const fehlt = STERN_UEBUNG_SEK - (state.uebungSek || 0);
  if (fehlt <= 0) return 'Nach deiner nächsten Runde gibt es einen Stern.';
  return `Noch ${Math.ceil(fehlt / 60)} min üben bis zum nächsten Stern.`;
}

// XP-Kosten für nächsten Diamant. Fix (DIAMOND_PRICE) bis zum weichen Cap;
// liefert null, wenn der User schon DIAMOND_CAP-viele Diamanten hat (Kauf
// nicht möglich). Caller verwendet das null für UI-Disable.
function nextDiamondCost(currentDiamonds) {
  if ((currentDiamonds || 0) >= DIAMOND_CAP) return null;
  return DIAMOND_PRICE;
}

// Kann der User einen Diamant kaufen? Checkt Cap UND XP-Budget.
function canBuyDiamond(state) {
  const cost = nextDiamondCost(state.diamonds || 0);
  if (cost === null) return false;
  return (state.xp || 0) >= cost;
}

// Wendet einen Diamant-Kauf an. Pure: input-state nie mutiert. Liefert
// neuen State + Erfolgs-Flag. UI-Schicht macht side effects (saveState,
// updateHomeUI, showToast). Tests: tests/unit/diamond-purchase.test.js
function applyDiamondPurchase(state) {
  if (!canBuyDiamond(state)) {
    return { state, success: false };
  }
  const next = Object.assign({}, state, {
    xp: (state.xp || 0) - DIAMOND_PRICE,
    diamonds: (state.diamonds || 0) + 1,
  });
  return { state: next, success: true };
}

// Berechnet Streak-Schutz nach Datum-Lücke. Pure: input-state nie mutiert.
//
// Liefert { state, saved, broken, eingesetzt }:
//   - state: neuer State (lastPlayDate, diamonds, streak ggf. angepasst)
//   - saved: true wenn Diamanten eingelöst wurden, eingesetzt = ihre Zahl
//   - broken: true wenn Streak gebrochen wurde (zu wenige Diamanten + Lücke)
//
// Logik:
//   - lastPlayDate ist heute oder gestern → keine Aktion (Streak heil)
//   - state.streak < 1 oder lastPlayDate fehlt → keine Aktion
//   - N verpasste Tage + diamonds >= N → N Diamanten verbrauchen, lastPlayDate=gestern,
//     streakFreezeUsedDate + streakFreezeTotal aktualisieren
//   - N verpasste Tage + diamonds < N → streak=0, Diamanten bleiben
//
// Tests: tests/unit/streak-protection.test.js
function computeStreakProtection(state, todayStr) {
  // Default no-op return
  const noop = { state, saved: false, broken: false };
  if (!state.lastPlayDate)  return noop;
  if ((state.streak || 0) < 1) return noop;
  if (state.lastPlayDate === todayStr) return noop;

  // Kalendertag statt "jetzt minus 24 h": an Zeitumstellungstagen (25 h) laege das sonst noch auf heute.
  const y = new Date(todayStr);
  y.setDate(y.getDate() - 1);
  const yesterdayStr = y.toDateString();
  if (state.lastPlayDate === yesterdayStr) return noop;

  // Lücke: ein Diamant je verpasstem Kalendertag (Marco, 16.12.2026). Reichen die Diamanten
  // nicht, bricht die Serie und die Diamanten bleiben. Gerettet wird bis gestern: heute zählt
  // erst mit einer gespielten Runde, das bloße Öffnen der App ist kein Spieltag.
  const verpasst = Math.round((new Date(todayStr) - new Date(state.lastPlayDate)) / 86400000) - 1;
  if (verpasst >= 1 && (state.diamonds || 0) >= verpasst) {
    const next = Object.assign({}, state, {
      diamonds: state.diamonds - verpasst,
      streakFreezeUsedDate: new Date().toISOString(),
      streakFreezeTotal: (state.streakFreezeTotal || 0) + verpasst,
      lastPlayDate: yesterdayStr,
    });
    return { state: next, saved: true, broken: false, eingesetzt: verpasst };
  }

  // Zu wenige Diamanten: die Serie bricht, die Diamanten bleiben.
  const next = Object.assign({}, state, { streak: 0 });
  return { state: next, saved: false, broken: true };
}

// ── SPIELE-ZUGANG ──────────────────────────────────────────────────────────
// Von Marco bestätigt am 30.10.2026 (siehe Vault-Plan Spiele-Integration):
// Space Invader und Lumo kosten Stern-Zeit und brauchen 3 Tage Streak (wie
// bisher nur Invader); die Knobelwerkstatt ist ein Lernspiel ohne Sterne und
// Streak-Mindestwert, im Trainer aber erst nach einer gezählten Runde am selben
// Kalendertag spielbar (nachRundeHeute). Die Adresse /knobel/ bleibt offen.
const GAME_RULES = {
  invader: { kostetSternZeit: true,  minStreak: 3 },
  jnr:      { kostetSternZeit: true,  minStreak: 3 },
  knobel:   { kostetSternZeit: false, minStreak: 0, nachRundeHeute: true },
  jagd:     { kostetSternZeit: false, minStreak: 0 },
};

// Tests: tests/unit/spiele-zugang.test.js
// heute: new Date().toDateString(); lastRoundDate setzt nur endGame() bei einer Runde. Kalendertag-Vergleich, keine 24-h-Rechnung.
function getGameAccess(state, gameId, heute) {
  const rule = GAME_RULES[gameId];
  if (!rule) return { spielbar: false, grund: 'unbekannt' };
  if (rule.nachRundeHeute && state.lastRoundDate !== (heute || new Date().toDateString())) {
    return { spielbar: false, grund: 'keine_runde' };
  }
  if ((state.streak || 0) < rule.minStreak) return { spielbar: false, grund: 'streak' };
  if (rule.kostetSternZeit && (state.stars || 0) === 0 && (state.gameSecondsLeft || 0) <= 0) {
    return { spielbar: false, grund: 'keine_sterne' };
  }
  return { spielbar: true, grund: null };
}

// Zählt die Runde für die Knobel-Freischaltung (state.lastRoundDate)? Nur ein durchgespieltes
// Training (endGame('complete')) mit mindestens einer beantworteten Aufgabe; Blitz und Marathon
// schalten nichts frei (Marco, 26.10.2026). Die Streak-Logik in endGame() ist davon unabhängig.
// Tests: tests/unit/spiele-zugang.test.js
function rundeSchaltetKnobelFrei(game, reason) {
  if (!game || game.mode !== 'training' || reason !== 'complete') return false;
  return (game.correct || 0) + (game.wrong || 0) > 0;
}

// ── SPIELZEIT (gleiche Regel für Space Invader und Lumo, Marco 30.10.2026) ──
// Die Stern-Zeit läuft, solange das Spiel offen und sichtbar ist, auch im Menü (Lumo: Levelauswahl
// und Reihenwahl). Sie steht in der Pause, im Hintergrund und in Dialogen, die das Spiel anhalten.
// Bei 0:00 mit Sternen: „Stern einsetzen & weiterspielen“, ohne Sterne: Hinweis, zurück zum Trainer.
// Tests: tests/unit/spielzeit.test.js, tests/unit/lumo-aktiv.test.js

// Lumo meldet per jnr:aktiv, ob ein Level läuft (aktiv) und ob die Stern-Zeit laufen soll (zeit),
// Vertrag jumpnrun/core/host.js. Zustand { meldet, aktiv, zeit }: meldet = Lumo kennt die Nachricht.
// Fallbacks: Ein Lumo ohne jnr:aktiv (alter Cache) lässt den Timer wie früher durchlaufen; ein Lumo
// ohne Feld zeit meldet aktiv nur im Level, dann gilt zeit = aktiv.
function lumoAktivNeu() { return { meldet: false, aktiv: false, zeit: false }; }
function applyJnrAktiv(z, data) {
  if (!data || typeof data.aktiv !== 'boolean') return z;
  if (typeof data.zeit === 'boolean') return { meldet: true, aktiv: data.aktiv, zeit: data.zeit };
  if ('zeit' in data) return { meldet: true, aktiv: data.aktiv, zeit: false };
  return { meldet: true, aktiv: data.aktiv, zeit: data.aktiv };
}
// sichtbar: !document.hidden; sternZeit: Stern-Zeit ist für dieses Öffnen eingelöst (Spiel geladen).
function lumoTimerSollLaufen(z, { sichtbar, sternZeit }) {
  return !!sternZeit && !!sichtbar && (!z.meldet || !!z.zeit);
}

// Space Invader: die Zeit läuft im Spiel und im Menü (auch in den Einstellungen aus dem Menü). Sie steht
// in der Pause, in Game Over, Namenseingabe und Bestenliste (Marco 31.10.2026, wie Lumos Dialoge), in
// den Einstellungen aus Pause oder Bestenliste, solange der Stern-Dialog offen ist und im Hintergrund.
const INVADER_ZEIT_STEHT = ['paused', 'dying', 'entering', 'scores'];
function invaderTimerSollLaufen({ invState, settFrom, sichtbar, sternDialog }) {
  if (!sichtbar || sternDialog) return false;
  if (INVADER_ZEIT_STEHT.includes(invState)) return false;
  if (invState === 'settings' && (settFrom === 'pause' || settFrom === 'scores')) return false;
  return true;
}

// Gemeinsamer Stern-Timer (index.html startStarTimer): verbrauchte Millisekunden werden über Pausen
// hinweg gesammelt, abgezogen wird je volle Sekunde (Review B3: viele kurze Pausen verschluckten sonst
// die angefangenen Sekunden). dtMs < 0 oder kaputt zählt nicht; mehr als 5 s je Schritt (z.B. nach
// einem eingefrorenen Tab) zählen höchstens 5 s. Tests: tests/unit/spielzeit.test.js
const SPIELZEIT_MAX_SCHRITT_MS = 5000;
function sammleSpielzeit(gesammeltMs, dtMs) {
  const g = typeof gesammeltMs === 'number' && isFinite(gesammeltMs) && gesammeltMs > 0 ? gesammeltMs : 0;
  const dt = typeof dtMs === 'number' && isFinite(dtMs) && dtMs > 0 ? Math.min(dtMs, SPIELZEIT_MAX_SCHRITT_MS) : 0;
  const summe = g + dt;
  const sekunden = Math.floor(summe / 1000);
  return { gesammeltMs: summe - sekunden * 1000, sekunden };
}

// Stern-Zeit bei 0:00, für beide Spiele gleich: mit Sternen 'stern_anbieten', sonst 'ende'.
// Der Stern selbst wird mit sternZeitEinloesen eingesetzt.
function zeitAbgelaufenAktion(state) {
  return (state.stars || 0) > 0 ? 'stern_anbieten' : 'ende';
}

// Zeitanzeige für Invader (#invader-timer) und Lumo (#game-overlay-timer): rot ab 2 Minuten.
const ZEIT_WARNUNG_AB_SEK = 120;
function zeitAnzeige(sekunden) {
  const sek = typeof sekunden === 'number' && isFinite(sekunden) && sekunden > 0 ? Math.floor(sekunden) : 0;
  const m = Math.floor(sek / 60);
  const ss = sek % 60;
  return { text: `⏱ ${m}:${String(ss).padStart(2, '0')}`, warnung: sek <= ZEIT_WARNUNG_AB_SEK };
}

// Lumo will verlassen werden (Knopf "Zurück zum Trainer" im Menü oder im Dialog "Deine Stern-Zeit
// ist vorbei", Vertrag jumpnrun/core/host.js, jnr:beenden): nur, wenn Lumo gerade im Overlay läuft.
// Nach jnr:timeup wartet der Trainer LUMO_BEENDEN_FALLBACK_MS auf jnr:zeitende (Bestätigung, siehe
// lumoZeitendeBestaetigt) oder jnr:beenden und schließt sonst selbst (altes Lumo aus dem Cache kennt
// beide Nachrichten nicht). Tests: tests/unit/lumo-beenden.test.js
const LUMO_BEENDEN_FALLBACK_MS = 5000;
function lumoBeendenGewuenscht(currentGame, data) {
  return currentGame === 'jnr' && !!data && typeof data === 'object' && data.type === 'jnr:beenden';
}

// Lumo bestätigt jnr:timeup mit jnr:zeitende: der Dialog „Deine Stern-Zeit ist vorbei“ steht, das Kind
// schließt ihn selbst. Der Trainer löscht dann den Fallback und wartet beliebig lange auf jnr:beenden.
function lumoZeitendeBestaetigt(currentGame, data) {
  return currentGame === 'jnr' && !!data && typeof data === 'object' && data.type === 'jnr:zeitende';
}

// Das ✕ der Trainer-Leiste bleibt Notausgang, löst aber im laufenden Level zuerst die Pause aus
// (Soll-Struktur im Review, B6): 'pausieren', wenn Lumo läuft und per jnr:aktiv aktiv meldet, sonst
// 'schliessen' (Pause, Menü, Dialoge, anderes Spiel, altes Lumo ohne jnr:aktiv).
function schliessKnopfAktion(currentGame, z) {
  return currentGame === 'jnr' && !!z && z.meldet && z.aktiv ? 'pausieren' : 'schliessen';
}

// Eine Sekunde geteilte Stern-Zeit verbrauchen. Pure — der setInterval-Loop
// und das Verzweigen bei Ablauf (Invader: Pause-Dialog/Toast, Lumo: jnr:timeup)
// bleiben in index.html. Tests: tests/unit/spiele-zugang.test.js
function tickStarTime(state) {
  if ((state.gameSecondsLeft || 0) <= 0) return { state, abgelaufen: false };
  const left = state.gameSecondsLeft - 1;
  return { state: Object.assign({}, state, { gameSecondsLeft: left }), abgelaufen: left === 0 };
}

// Stern-Zeit beim Spielstart: ohne laufenden Block wird ein Stern zu 10 Minuten.
// index.html ruft das erst auf, wenn das Spiel im iframe wirklich geladen ist
// (spielGeladen), damit ein offline kaputtes Spiel keinen Stern kostet.
// Tests: tests/unit/spiel-start.test.js
function sternZeitEinloesen(state, gameId) {
  const rule = GAME_RULES[gameId];
  if (!rule || !rule.kostetSternZeit) return { state, abgezogen: false };
  if ((state.gameSecondsLeft || 0) > 0 || (state.stars || 0) <= 0) return { state, abgezogen: false };
  return { state: Object.assign({}, state, { stars: state.stars - 1, gameSecondsLeft: 600 }), abgezogen: true };
}

// Hat das Spiel im (Same-Origin-)iframe seine Skripte geladen? win = frame.contentWindow
// nach dem load-Event. Eine Netz-Fehlerseite ist fremder Origin: der Zugriff wirft.
const SPIEL_MERKMAL = { jnr: (w) => !!(w.JNR && w.JNR.host), knobel: (w) => !!w.KnobelLogic, jagd: (w) => !!w.JagdLogic };
function spielGeladen(gameId, win) {
  const merkmal = SPIEL_MERKMAL[gameId];
  if (!merkmal || !win) return false;
  try { return merkmal(win); } catch (e) { return false; }
}

// Lokales Kalenderdatum 'YYYY-MM-DD' (Knobel rechnet seinen Tages-XP-Deckel genauso,
// knobel/index.html heute()). toISOString wäre UTC und kippt in DE um 0-2 Uhr falsch.
function lokalesDatum(d) {
  const t = d || new Date();
  const p = (x) => (x < 10 ? '0' : '') + x;
  return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
}

// ── SPIEL-ERGEBNISSE (Knobelwerkstatt + Lumo) ───────────────────────────────
// Beide Funktionen bekommen die Rechenfunktion des jeweiligen Spiels
// injiziert (computeKnobelXP aus knobel/knobel-logic.js bzw. mergeResult
// aus jumpnrun/core/rewards.js), damit logic.js dependency-frei bleibt.
// index.html lädt die echten Module zusätzlich per <script>; Jest requirt sie
// direkt. Tests: tests/unit/spiele-ergebnisse.test.js

// msg: { type:'knobel:result', mode:'mauer'|'kaefige', stufe, tipps, xp, seed }
// heute: 'YYYY-MM-DD' (oder jedes andere Tagesformat, solange konsistent).
// computeKnobelXPFn: computeKnobelXP(opt, tagesXpBisher) -> { xp, gedeckelt, basis }
function applyKnobelResult(state, msg, heute, computeKnobelXPFn) {
  // Dieselbe Nachricht (z.B. durch doppeltes postMessage) nicht zweimal
  // gutschreiben — Signatur des zuletzt verarbeiteten Ergebnisses merken.
  const signatur = JSON.stringify([msg.mode, msg.stufe, msg.tipps, msg.xp, msg.seed]);
  const letzte = state.knobel.letzteNachricht;
  if (letzte && letzte.datum === heute && letzte.signatur === signatur) {
    return { state: Object.assign({}, state), creditedXp: 0 };
  }

  const bisher = state.knobel.tagesXp.datum === heute ? state.knobel.tagesXp.xp : 0;
  // tagesraetsel ist im Ergebnis nicht bekannt -> Obergrenze mit dem
  // großzügigsten Fall (Tagesrätsel-Bonus) berechnen und darauf kappen.
  const obergrenze = computeKnobelXPFn({ stufe: msg.stufe, tipps: msg.tipps, tagesraetsel: true }, bisher).xp;
  // Nicht-numerische/absurde xp (gefälschte Nachricht) darf den Zähler nicht
  // mit NaN zerstören — Math.min/-max geben bei nicht-numerischen Operanden NaN.
  const gemeldeteXp = typeof msg.xp === 'number' && isFinite(msg.xp) ? msg.xp : 0;
  const credit = Math.max(0, Math.min(gemeldeteXp, obergrenze));
  const stufe = Object.assign({}, state.knobel.stufe);
  if (msg.mode) stufe[msg.mode] = msg.stufe;
  return {
    state: Object.assign({}, state, {
      xp: (state.xp || 0) + credit,
      knobel: { tagesXp: { datum: heute, xp: bisher + credit }, stufe: stufe, letzteNachricht: { datum: heute, signatur: signatur } },
    }),
    creditedXp: credit,
  };
}

// msg: { type:'jnr:result', level, medaillen, funken, xp }
// mergeResultFn: rewards.mergeResult(jnr, msg) -> neues jnr (idempotent)
// Lumo gibt keine XP (Marco 30.10.2026): msg.xp wird ignoriert, auch wenn ein altes Lumo aus dem
// Cache noch XP meldet. Medaillen, Funken und Fortschritt übernimmt mergeResult.
function applyJnrResult(state, msg, mergeResultFn) {
  const jnr = mergeResultFn(state.jnr, msg);
  return {
    state: Object.assign({}, state, { jnr: jnr }),
    creditedXp: 0,
  };
}

// msg: { type:'jnr:tutorial', gesehen:true } (Vertrag jumpnrun/core/host.js): Lumos Mitmach-Tutorial
// ist durch oder uebersprungen. Setzt state.jnr.tutorialGesehen, keine XP. Gibt ohne gesehen:true
// denselben State zurueck, mutiert nichts.
function applyJnrTutorial(state, msg) {
  if (!msg || msg.gesehen !== true) return state;
  return Object.assign({}, state, { jnr: Object.assign({}, state.jnr, { tutorialGesehen: true }) });
}

// Lernstand je Reihe fuer Lumo (Feld `lernstand` in jnr:init, Vertrag jumpnrun/core/host.js).
// Wert je Reihe 2..10 = Mittel ueber die Faktoren 1..10 von min(consecutiveCorrect, 6) / 6,
// also derselbe Leitner-Massstab wie im Statistik-Screen (6 richtige in Folge = gemeistert).
// Ungesehene Faktoren zaehlen 0. Nur Reihen mit mindestens 3 verschiedenen beantworteten Aufgaben
// kommen ins Ergebnis. Gerundet auf 2 Stellen, mutiert nichts.
const LERNSTAND_MASTERY = 6;
const LERNSTAND_MIN_FAKTOREN = 3; // erst ab 3 verschiedenen beantworteten Aufgaben gilt eine Reihe als geuebt
function computeLernstand(questionStats) {
  const out = {};
  if (!questionStats || typeof questionStats !== 'object') return out;
  for (let r = 2; r <= 10; r++) {
    const row = questionStats[r];
    if (!row || typeof row !== 'object') continue;
    let sum = 0, seen = 0;
    for (let f = 1; f <= 10; f++) {
      const q = row[f];
      if (!q || typeof q !== 'object') continue;
      if ((q.correct || 0) > 0 || (q.wrong || 0) > 0) seen++;
      const cc = typeof q.consecutiveCorrect === 'number' && isFinite(q.consecutiveCorrect) ? q.consecutiveCorrect : 0;
      sum += Math.max(0, Math.min(cc, LERNSTAND_MASTERY)) / LERNSTAND_MASTERY;
    }
    if (seen >= LERNSTAND_MIN_FAKTOREN) out[r] = Math.round((sum / 10) * 100) / 100;
  }
  return out;
}

// Marathon-Modus Schwierigkeit pro Frage: sublineare sqrt-Kurve.
// qCount=0 → max=3, qCount=20 → max=13, qCount=50 → max=18, qCount=100 → max=25.
// Wird gecappt bei maxReihe (Großes 1×1 = 20).
function marathonDifficulty(qCount, maxReihe) {
  const raw = 3 + Math.floor(Math.sqrt(qCount * 5));
  return Math.min(raw, maxReihe);
}

// ── MULTIPLAYER PAYLOAD-LOGIK (testbar, kein DOM/fetch) ─────────────────────

// Baut das Score-Upload-Payload für POST /api/scores. offlinePlayed=true wenn
// kein gültiger Challenge-Bezug (kein lastChallengeId ODER seedDate ≠ heute).
function buildScorePayload(state, game, todayStr) {
  const isOffline = !state.mp.lastChallengeId || state.mp.lastSeedDate !== todayStr;
  return {
    challengeId: state.mp.lastChallengeId || '__offline__',
    score: game.score,
    correctCount: game.correct,
    offlinePlayed: isOffline,
    seedDate: state.mp.lastSeedDate,
  };
}

// Meldung einer Blitz-Runde an POST /api/blitz-runden (14.12.2026): jede Runde in jedem
// Bereich zählt; die Wochen-Rangliste nimmt je Kind die beste.
function buildBlitzRundePayload(game, datum, offline) {
  const bereich = game.bereich || 'einmaleins';
  const p = { bereich, datum, score: game.score, correctCount: game.correct, offlinePlayed: !!offline };
  if (bereich === 'einmaleins') p.umfang = game.umfang;
  return p;
}

// Kennung einer Blitz-Runde: Mit ihr zählt der Server dieselbe Runde nur einmal. (crypto.randomUUID fehlt ohne https.)
function rundenKennung() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}
// Inhalt eines wartenden Eintrags, wie er gesendet wird. Runden aus App 2.17 und älter haben noch keine Kennung. Sie
// ergibt sich aus dem Eintrag selbst: So ist sie bei jedem Versuch gleich, auch in einem zweiten Fenster.
function mitKennung(upload) {
  const p = upload.payload;
  if (upload.type !== 'blitz-runden' || p.kennung) return p;
  return { ...p, kennung: ['alt', upload.createdAt, p.bereich, p.datum, p.score, p.correctCount].join('-') };
}

// Einmaleins-Blitz kommt nur mit dem ganzen 1×1 in die Rangliste (Marco, 15.12.2026):
// 'klein' bei allen Reihen bis 10, 'gross' bei allen Reihen mit großem 1×1, sonst null.
// cfg ist der Umfang der gespielten Runde (blitzRundenCfg oder duellRundenCfg).
function blitzUmfang(cfg) {
  if (!cfg) return null;
  const alle = cfg.alleReihen || !(cfg.reihen && cfg.reihen.length);
  if (!alle) return null;
  return cfg.grosses1x1 ? 'gross' : 'klein';
}

// Namen anderer Kinder: höchstens 20 Zeichen (sonst gekürzt mit …) und als Text
// eingesetzt, damit niemand über seinen Namen HTML oder Code einschleust (15.12.2026).
function htmlSicher(text) {
  return String(text ?? '').replace(/[&<>"'`]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[c]);
}
// Zahl aus Serverdaten für HTML: nur endliche Zahlen, sonst 0 (16.12.2026).
function zahl(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Hinweis bei 429 (zu viele falsche PINs, 16.12.2026); retryAfter in Sekunden.
function sperrHinweis(retryAfter) {
  const m = Math.ceil(Number(retryAfter) / 60);
  if (!(m > 0)) return 'Zu oft die falsche PIN. Versuch es später noch einmal.';
  return `Zu oft die falsche PIN. Versuch es in ${m} ${m === 1 ? 'Minute' : 'Minuten'} noch einmal.`;
}

function namensAnzeige(name) {
  if (typeof name !== 'string') return '';
  const zeichen = [...name];
  return htmlSicher(zeichen.length > 20 ? zeichen.slice(0, 19).join('') + '…' : name);
}

// Seed für eine neue Blitz-Runde: jede Runde neue Aufgaben (keine Tagesfolge mehr).
// Eine Herausforderung gibt den Seed weiter, damit beide dieselben Aufgaben rechnen.
function zufallsSeed(zufall = Math.random) { return Math.floor(zufall() * 2147483646) + 1; }

// Aufgabenumfang einer Einmaleins-Blitz-Runde: Reihen, Rechenart und großes 1×1, wie sie wirklich
// gespielt werden, also nach Klasse und Einstellungen. einmaleins kommt aus ProfilLogic.inhalteFuer.
// Das Ergebnis passt auch als settings für getMaxReihe, getMaxFactor und blitzUmfang.
function blitzRundenCfg(blitzConfig, settings, einmaleins) {
  const gross = !!settings.grosses1x1;
  const fest = einmaleins.rechenart === 'mult' ? 'mult' : settings.rechenart;
  let reihen = blitzConfig.alleReihen ? [] : blitzConfig.reihen.slice();
  if (einmaleins.reihen.length < 10) { // Klasse 2 im 1. Halbjahr: nur die Kernreihen (#37)
    const erlaubt = einmaleins.reihen.slice();
    for (let r = 11; r <= getMaxReihe(settings); r++) erlaubt.push(r);
    reihen = reihen.filter(r => erlaubt.includes(r));
    if (!reihen.length) reihen = erlaubt;
  }
  const cfg = { alleReihen: !reihen.length, reihen,
                rechenart: (fest && fest !== 'both' ? fest : blitzConfig.rechenart) || 'mult', grosses1x1: gross };
  if (gross) cfg.reiheMax = reiheMaxGeprueft(settings.reiheMax);
  return cfg;
}

// Größte Zahl je Reihe 1 bis 20; was fehlt oder keine ganze Zahl von 10 bis 20 ist, gilt als 20.
function reiheMaxGeprueft(reiheMax) {
  const out = {};
  for (let r = 1; r <= 20; r++) {
    const m = reiheMax && reiheMax[r];
    out[r] = Number.isInteger(m) && m >= 10 && m <= 20 ? m : 20;
  }
  return out;
}

// Reihen eines empfangenen Duells: nur ganze Zahlen von 1 bis 20 zählen, ohne eine davon gelten alle Reihen.
function duellReihen(reihenConfig) {
  const alle = reihenConfig.alleReihen ?? true;
  const reihen = alle || !Array.isArray(reihenConfig.reihen) ? []
    : reihenConfig.reihen.filter(r => Number.isInteger(r) && r >= 1 && r <= 20);
  return { alleReihen: !reihen.length, reihen };
}

// Umfang eines angenommenen Duells. Duelle aus Version 2.17 und älter kennen grosses1x1 nicht:
// Dort gelten wie bisher die eigenen Einstellungen.
function duellRundenCfg(reihenConfig, eigeneSettings) {
  if (!reihenConfig) return null;
  const quelle = typeof reihenConfig.grosses1x1 === 'boolean' ? reihenConfig : eigeneSettings;
  const cfg = {
    ...duellReihen(reihenConfig),
    rechenart:  reihenConfig.rechenart ?? 'mult',
    grosses1x1: !!quelle.grosses1x1,
  };
  if (cfg.grosses1x1) cfg.reiheMax = reiheMaxGeprueft(quelle.reiheMax);
  return cfg;
}

// Umfang eines Duells in Worten, für die Seite „Offene Herausforderungen“.
function duellUmfangText(cfg) {
  const { alleReihen, reihen: liste } = duellReihen(cfg);
  const reihen = alleReihen ? 'alle Reihen' : `Reihen: ${liste.join(', ')}`;
  if (cfg.grosses1x1 === true) return `${reihen}, großes 1×1`;
  return alleReihen && cfg.grosses1x1 === false ? `${reihen}, kleines 1×1` : reihen;
}

// Baut das Direct-Challenge-Payload für POST /api/challenges. rundenCfg ist der Umfang der
// gespielten Runde (blitzRundenCfg), damit das herausgeforderte Kind dieselben Aufgaben bekommt.
function buildChallengePayload(state, score, correctCount, targetNickname, rundenCfg) {
  return {
    challengedNickname: targetNickname,
    seed: state.mp.lastSeed,
    seedDate: state.mp.lastSeedDate,
    score,
    correctCount,
    reihenConfig: rundenCfg,
  };
}

// Vergleicht zwei Versions-Strings ('2.9' vs '2.10') semver-stil.
// Liefert <0 wenn a < b, 0 bei Gleichheit, >0 wenn a > b.
// String-Compare reicht NICHT: '2.10' < '2.9' string-mäßig, aber 2.10 > 2.9 numerisch.
function compareVersion(a, b) {
  const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

// Liefert die CHANGELOG-Einträge, die einem User mit seenVersion auf currentVersion
// angezeigt werden sollen — gefiltert auf seenVersion < e.version <= currentVersion.
// Sortiert absteigend (neueste oben). Wenn seenVersion null/undefined → [] (erste
// Installation, kein retroaktives Modal). Obergrenze currentVersion verhindert,
// dass CHANGELOG-Einträge für eine künftige Version angezeigt werden, deren
// Features im aktuellen Build noch nicht alle drin sind.
function changelogSince(changelog, seenVersion, currentVersion) {
  if (!Array.isArray(changelog)) return [];
  if (seenVersion == null) return [];
  const filtered = changelog.filter(e =>
    compareVersion(e.version, seenVersion) > 0 &&
    (currentVersion == null || compareVersion(e.version, currentVersion) <= 0)
  );
  return filtered.slice().sort((a, b) => compareVersion(b.version, a.version));
}

// Cleart aktive Challenge-Felder aus state.mp — pure, kein Side-Effect.
// Wird von quitGame gerufen, damit ein abgebrochener Challenge-Run keinen
// stale _activeChallengeId zurücklässt, der spätere endGames ungewollt
// als Challenge-Submit deuten würde.
function resetActiveChallengeState(state) {
  const mp = (state && state.mp) || {};
  return Object.assign({}, state, {
    mp: Object.assign({}, mp, {
      _activeChallengeId: null,
      _activeChallengeTheirScore: null,
    }),
  });
}

// #47: Nach wie vielen Millisekunden die Blitz-Aufgabe verdeckt wird (0 = nie).
// Ohne eigene Wahl (null) gilt der Standard: 1 s, in Klasse 1 2 s (Marco, 08.12.2026).
var VERDECK_STUFEN = [0, 500, 1000, 2000];
function standardVerdeckZeit(klasse) { return klasse === 1 ? 2000 : 1000; }
function verdeckZeit(cfg, klasse) {
  const ms = cfg ? cfg.verdecken : null;
  return VERDECK_STUFEN.includes(ms) ? ms : standardVerdeckZeit(klasse);
}

// Blitz: Aufgabe nach dieser Zeit ohne Antwort überspringen (Henry, Marco 14.12.2026); 0 = aus,
// dann bleibt sie stehen wie früher. Ohne eigene Wahl (null) 5 s, in Klasse 1 und 2 8 s.
// Richtwerte: Schulmaterial nennt 4 bis 5 s als Ziel für Klasse 3, Einstiegsübungen bis 10 s.
var UEBERSPRING_STUFEN = [0, 3000, 5000, 8000, 10000];
function standardUeberspringZeit(klasse) { return klasse === 1 || klasse === 2 ? 8000 : 5000; }
function ueberspringZeit(cfg, klasse) {
  const ms = cfg ? cfg.ueberspringen : null;
  return UEBERSPRING_STUFEN.includes(ms) ? ms : standardUeberspringZeit(klasse);
}

// #50: Hat das Kind in der Runde überhaupt etwas beantwortet (richtig oder falsch)?
// Eine Blitz-Runde ohne Antwort ist nicht „geübt“ und zählt nicht für Serie und Spielzähler.
function rundeHatAntworten(game) {
  if (!game) return false;
  // Übersprungene Aufgaben (Blitz ohne Antwort) zählen nicht als Antwort.
  return (game.correct || 0) + (game.wrong || 0) - (game.uebersprungen || 0) > 0;
}

// Entscheidet, ob eine ausgehende Challenge wirklich gesendet werden soll.
// Verhindert den Tab-im-Hintergrund-Fall (Timer läuft auf 0 ohne Antworten),
// wo eine 0-Punkte-Challenge an den Gegner ginge.
function shouldSubmitOutgoingChallenge(game) {
  if (!game) return false;
  return (game.correct || 0) > 0;
}

// Bestimmt die Labels für die Challenge-Ergebnis-Tabelle (Bug 4).
// Echte Nicknames werden bevorzugt; "Du"/"Gegner" als Fallback wenn fehlend.
function formatChallengeResultLabels(myNickname, opponentNickname) {
  return {
    myLabel:    (myNickname    && String(myNickname).trim())    || 'Du',
    theirLabel: (opponentNickname && String(opponentNickname).trim()) || 'Gegner',
  };
}

// Formatiert ein "vor X Sekunden/Minuten/Stunden/Tagen"-Label für Challenge-Alter.
// Eingabe: secondsAgo (kann auch negativ sein bei Uhr-Drift). Pure.
// Tests: tests/unit/challenge-format.test.js
function formatChallengeAge(secondsAgo) {
  const s = Math.max(0, Math.floor(secondsAgo || 0));
  if (s < 60) return 'gerade eben';
  const min = Math.floor(s / 60);
  if (min < 60) return min === 1 ? 'vor 1 Minute' : `vor ${min} Minuten`;
  const hr = Math.floor(s / 3600);
  if (hr < 24) return hr === 1 ? 'vor 1 Stunde' : `vor ${hr} Stunden`;
  const days = Math.floor(s / 86400);
  return days === 1 ? 'gestern' : `vor ${days} Tagen`;
}

// Formatiert eine ausgehende Challenge für die UI-Anzeige.
// Eingabe: challenge-Objekt vom Worker, nowSec = aktueller Unix-Timestamp in Sekunden.
// Output: { title, subtitle } — pure, kein DOM.
function formatOutgoingChallengeRow(challenge, nowSec) {
  const nick = challenge.challenged_nickname || 'Unbekannt';
  const age  = formatChallengeAge(nowSec - (challenge.created_at || nowSec));
  const score = challenge.challenger_score ?? 0;
  const correct = challenge.challenger_correct ?? 0;
  return {
    title:    `Du hast ${nick} herausgefordert`,
    subtitle: `${age} · ${score} Punkte, ${correct} richtig`,
  };
}

// ── Duelle: Texte und Regeln (Spec „Duelle rund machen Design“, Abschnitt 5) ──
function duellAusgangText(result, name) {
  return result === 'won' ? `🏆 Gewonnen gegen ${name}!`
    : result === 'tied' ? `🤝 Unentschieden mit ${name}!`
    : `💪 ${name} war diesmal besser.`;
}

// Zahlen beider Kinder. Die Punkte stehen nur dabei, wenn sie den Ausgang erklären.
function duellZahlen(e, name) {
  const mitPunkten = e.myCorrect === e.theirCorrect && e.myScore !== e.theirScore;
  const wer = (n, richtig, punkte) => `${n} ${richtig} richtig` + (mitPunkten ? `, ${punkte} Punkte` : '');
  return { mitPunkten, ich: wer('Du', e.myCorrect, e.myScore), anderes: wer(name, e.theirCorrect, e.theirScore) };
}

// Eintrag unter „Ergebnisse“ aus GET /api/challenges/stand.
function duellErgebnisZeilen(e, nowSec) {
  const name = e.challenged_nickname;
  const alter = formatChallengeAge(nowSec - e.responded_at);
  if (e.status === 'declined') return { titel: `${name} möchte gerade nicht spielen.`, zeile: alter };
  const z = duellZahlen(e, name);
  return { titel: duellAusgangText(e.result, name), zeile: `${z.ich} · ${z.anderes} · ${alter}` };
}

// Einblendung für ein angenommenes Duell, wenn das Kind den Ergebnisbildschirm schon verlassen hat.
function duellEinblendung(e) {
  const z = duellZahlen(e, e.theirNickname);
  return `${duellAusgangText(e.result, e.theirNickname)} ${z.ich}${z.mitPunkten ? ' ·' : ','} ${z.anderes}.`;
}

// Zweite Zeile in der Auswahlliste „Wen willst du herausfordern?“, null ohne offenes Duell.
// Dieselbe Grenze prüft der Server beim Anlegen (cloudflare/worker.js).
const DUELLE_OFFEN_MAX = 3;
const DUELLE_OFFEN_SEK = 7 * 86400;
function duellAuswahlHinweis(name, eingehend, ausgehend, nowSec) {
  const eigene = ausgehend.filter(c => c.challenged_nickname === name);
  if (eigene.filter(c => nowSec - c.created_at < DUELLE_OFFEN_SEK).length >= DUELLE_OFFEN_MAX)
    return { text: `📤 Warte, bis ${name} gespielt hat`, gesperrt: true };
  if (eingehend.some(c => c.challenger_nickname === name)) return { text: '📬 wartet auf dich', gesperrt: false };
  return eigene.length ? { text: '📤 hat noch nicht gespielt', gesperrt: false } : null;
}

// Pause bis zur nächsten Nachfrage nach dem Stand der Duelle, in Millisekunden.
function duellStandAbstand(fehler) { return Math.min(2 ** fehler, 10) * 60000; }

// Liste ohne genau diesen Eintrag (derselbe, kein gleicher). Steht er nicht darin, bleibt alles stehen.
function ohneEintrag(liste, eintrag) { return liste.filter(x => x !== eintrag); }

// Liefert neuen State mit zurückgesetztem mp-Feld — restlicher State (xp,
// streak, stars, name etc.) bleibt unangetastet. Pure: gibt neues Objekt
// zurück, mutiert nicht.
function mpStateAfterLogout(state) {
  return Object.assign({}, state, { mp: defaultState().mp });
}

// Eintippen-Modus: true, sobald die Eingabe nur aus Ziffern besteht und mindestens
// so viele Stellen hat wie das Ergebnis. Dann wird die Antwort ohne „Bestätigen“
// gewertet (der iOS-Ziffernblock hat keine Enter-Taste). Führende Nullen zählen mit.
function sollAutoAbsenden(eingabe, ergebnis) {
  if (typeof eingabe !== 'string' || !/^[0-9]+$/.test(eingabe)) return false;
  if (!Number.isInteger(ergebnis) || ergebnis < 0) return false;
  return eingabe.length >= String(ergebnis).length;
}

// Blitz-Restzeit als Ampel (#42): grün über 30 s, gelb bis 11 s, rot ab 10 s.
function blitzZeitStufe(sekunden) {
  if (sekunden > 30) return 'gruen';
  if (sekunden > 10) return 'gelb';
  return 'rot';
}

// Ganze Aufgabe mit richtigem Ergebnis (#44): "7 × 8 = ?" → "7 × 8 = 56".
function loesungsText(q) {
  // Lückenaufgabe (Plus/Minus P2): das Kästchen ist die gesuchte Zahl.
  // Kommazahlen (Klasse 5 und 6) mit Komma und höchstens drei Nachkommastellen.
  const ans = Number.isInteger(q.ans) || typeof q.ans !== 'number' ? String(q.ans)
    : String(Math.round(q.ans * 1000) / 1000).replace('.', ',');
  if (String(q.display).includes('□')) return String(q.display).replace('□', ans);
  const ohneFrage = String(q.display).replace(/\s*\?\s*$/, '').replace(/\s+$/, '');
  return `${ohneFrage} ${ans}`;
}

// ── MARATHON FORTSETZEN ────────────────────────────────
// Ein laufender Marathon wird im Gerät gesichert, damit das Kind nach dem Verlassen der App
// (iOS beendet PWAs im Hintergrund) dort weiterspielt. Nur Zahlen und die offene Aufgabe.
var MARATHON_SICHERUNG_VERSION = 1;
var MARATHON_ZAHLEN = ['score', 'correct', 'wrong', 'combo', 'maxCombo', 'xpEarned', 'qCount'];

// Eigener Speicherplatz je Bereich (Marco, 10.12.2026): je ein Einmaleins-, Plus- und
// Minus-Marathon kann offen sein. Das Einmaleins behält den alten Schlüssel.
var MARATHON_BEREICHE = ['einmaleins'].concat(PM_BEREICHE);
function marathonSchluessel(bereich) {
  return PM_BEREICHE.indexOf(bereich) >= 0 ? 'henry_marathon_' + bereich : 'henry_marathon';
}

function marathonSicherung(game, jetzt) {
  if (!game || game.mode !== 'turnier' || !game.active) return null;
  // 0 Leben nur nach der letzten (gewerteten) Antwort: Das Ergebnis steht noch aus und
  // wird beim nächsten Start nachgeholt, damit die XP der Runde nicht verloren gehen.
  if (!(game.lives > 0) && !(game.lives === 0 && game.answered)) return null;
  const bereich = MARATHON_BEREICHE.indexOf(game.bereich) >= 0 ? game.bereich : 'einmaleins';
  const s = { v: MARATHON_SICHERUNG_VERSION, mode: 'turnier', inputType: game.inputType, rechenart: game.rechenart,
              bereich, pakete: bereich === 'einmaleins' ? null : (game.pakete || []).slice(),
              gesichertUm: Number.isFinite(jetzt) ? jetzt : Date.now() };
  MARATHON_ZAHLEN.forEach(k => { s[k] = game[k]; });
  s.lives = game.lives;
  s.ersterFehlerNach = Number.isInteger(game.ersterFehlerNach) ? game.ersterFehlerNach : null;
  // In der Rückmeldephase ist die Aufgabe schon gewertet: nach dem Fortsetzen kommt eine neue.
  s.q = game.answered ? null : (game.q || null);
  // Schon geübte Zeit der offenen Aufgabe (Sterne für Übungszeit): zählt nach dem Fortsetzen weiter.
  s.frageMs = s.q && typeof game.frageMs === 'number' && isFinite(game.frageMs) && game.frageMs > 0 ? game.frageMs : 0;
  return s;
}

function marathonWiederherstellen(s) {
  if (!s || typeof s !== 'object' || s.v !== MARATHON_SICHERUNG_VERSION || s.mode !== 'turnier') return null;
  if (!MARATHON_ZAHLEN.every(k => Number.isInteger(s[k]) && s[k] >= 0)) return null;
  if (!Number.isInteger(s.lives) || s.lives < 0 || s.lives > 3) return null;
  if (s.lives === 0 && s.q != null) return null;
  if (s.inputType !== 'tap' && s.inputType !== 'type') return null;
  const bereich = s.bereich == null ? 'einmaleins' : s.bereich;
  if (MARATHON_BEREICHE.indexOf(bereich) < 0) return null;
  if (bereich === 'einmaleins' ? ['mult', 'div', 'gemischt'].indexOf(s.rechenart) < 0 : s.rechenart !== bereich) return null;
  let pakete = null;
  if (bereich !== 'einmaleins') {
    if (!Array.isArray(s.pakete) || !s.pakete.length || !s.pakete.every(p => typeof p === 'string')) return null;
    pakete = s.pakete.slice();
  }
  if (s.gesichertUm != null && !Number.isFinite(s.gesichertUm)) return null;
  const fehler = s.ersterFehlerNach;
  if (fehler != null && !(Number.isInteger(fehler) && fehler >= 0)) return null;
  let q = null;
  if (s.q != null) {
    const f = s.q;
    // Einmaleins, Plus und Minus haben ganze Zahlen; die Bereiche für Klasse 5 und 6 auch Kommazahlen.
    const zahlOk = bereich === 'einmaleins' || bereich === 'plus' || bereich === 'minus'
      ? (x) => Number.isInteger(x) : (x) => Number.isFinite(x) && x >= 0;
    const ok = f && typeof f.display === 'string' && zahlOk(f.ans) && zahlOk(f.a) &&
      zahlOk(f.b) && Array.isArray(f.choices) && f.choices.length === 4 && f.choices.indexOf(f.ans) >= 0;
    if (!ok) return null;
    q = f;
  }
  const game = { mode: 'turnier', reihen: null, inputType: s.inputType, sequence: null, perReihe: {}, bereich, pakete,
                 lives: s.lives, timeLeft: 60, timer: null, answered: false, active: true, q,
                 rechenart: s.rechenart, pausiert: true, frageWartet: q === null,
                 frageMs: q && typeof s.frageMs === 'number' && isFinite(s.frageMs) && s.frageMs > 0 ? s.frageMs : 0,
                 // Alte Sicherung ohne das Feld, aber mit Fehlern: Zeitpunkt unbekannt, also 0
                 // (sonst könnte „Perfekter Marathon“ zu Unrecht kommen).
                 ersterFehlerNach: fehler != null ? fehler : (s.wrong > 0 ? 0 : null) };
  MARATHON_ZAHLEN.forEach(k => { game[k] = s[k]; });
  return game;
}

// Von mehreren Speicherplätzen den zuletzt gesicherten gültigen (optional gefiltert, bekommt die
// wiederhergestellte Runde). Alte Sicherungen ohne Zeitpunkt zählen als älteste.
function neuesteMarathonSicherung(liste, filter) {
  let beste = null;
  (liste || []).forEach(function (s) {
    const g = marathonWiederherstellen(s);
    if (!g || (filter && !filter(g))) return;
    if (!beste || (s.gesichertUm || 0) > (beste.gesichertUm || 0)) beste = s;
  });
  return beste;
}

// Beim App-Start den Marathon sofort (pausiert) öffnen? Nicht nach „Später“; dann wartet er
// als Karte auf der Startseite. Ist das letzte Leben schon verloren, wird das Ergebnis immer nachgeholt.
function marathonSofortOeffnen(s) {
  if (!marathonWiederherstellen(s)) return false;
  return !s.spaeter || s.lives === 0;
}

// Wie lange die Rückmeldung nach einer Antwort stehen bleibt (ms). Falsch im Training 4 s, damit
// das Kind die Lösung lesen kann (Marco, 10.12.2026); Blitz und Marathon bleiben flott.
function rueckmeldeZeit(ok, mode) {
  if (ok) return 600;
  if (mode === 'training') return 4000;
  return mode === 'blitz' ? 1500 : 2000;
}

// Bildschirm wach halten (Screen Wake Lock), solange die App sichtbar ist und das Kind innerhalb der
// Frist zuletzt getippt hat; danach sperrt das iPhone wie eingestellt (Marco, 10.12.2026).
var WACH_FRIST_MS = 2 * 60 * 1000;
function wachHaltenSoll(sichtbar, letzteAktivitaet, jetzt) {
  return !!sichtbar && (jetzt - letzteAktivitaet) < WACH_FRIST_MS;
}

// „Runde beenden“ im Marathon: XP gibt es auch beim vorzeitigen Ende, aber weniger als beim
// Durchspielen bis zum letzten Leben (Marcos Entscheidung, 29.11.2026): die Hälfte, abgerundet.
function xpBeimBeenden(xpVerdient) {
  if (typeof xpVerdient !== 'number' || !(xpVerdient > 0)) return 0;
  return Math.floor(xpVerdient / 2);
}

// ── REIHEN-AUSWAHL (Blitz und Training) ────────────────
// Nie leer: keine einzelne Reihe heißt „Alle Reihen“. Bei „Alle Reihen“ wählt das Antippen
// einer Reihe nur diese (ein Klick). maxAnzahl (Blitz: 4) verdrängt die älteste.
function reiheUmschalten(cfg, n, maxAnzahl) {
  const reihen = cfg.alleReihen ? [] : (cfg.reihen || []).slice();
  const i = reihen.indexOf(n);
  if (i >= 0) reihen.splice(i, 1);
  else {
    if (maxAnzahl && reihen.length >= maxAnzahl) reihen.shift();
    reihen.push(n);
  }
  return Object.assign({}, cfg, { reihen, alleReihen: reihen.length === 0 });
}

function alleReihenWaehlen(cfg) {
  return Object.assign({}, cfg, { reihen: [], alleReihen: true });
}

function reihenAuswahlNormalisieren(cfg) {
  const reihen = Array.isArray(cfg.reihen) ? cfg.reihen : [];
  if (cfg.alleReihen || reihen.length === 0) return Object.assign({}, cfg, { reihen: [], alleReihen: true });
  return cfg;
}

// Trophäe „Alle Reihen trainiert“: jede Aufgabe (Reihe × Faktor) aller Reihen mindestens
// einmal im Training beantwortet, richtig oder falsch.
function alleAufgabenTrainiert(questionStats, settings) {
  const maxR = getMaxReihe(settings);
  for (let r = 1; r <= maxR; r++) {
    const maxF = getMaxFactor(settings, r);
    for (let f = 1; f <= maxF; f++) {
      const qs = questionStats && questionStats[r] && questionStats[r][f];
      if (!qs || ((qs.correct || 0) + (qs.wrong || 0)) === 0) return false;
    }
  }
  return true;
}

// Trophäe „Perfekter Marathon“: die ersten 10 Aufgaben eines Marathons ohne Fehler.
// ersterFehlerNach = Zahl der richtigen Antworten vor dem ersten Fehler (null: noch kein Fehler).
function perfekterMarathon(game) {
  if (!game || game.mode !== 'turnier') return false;
  const fehlerfrei = game.ersterFehlerNach == null ? (game.wrong === 0 ? game.correct : 0) : game.ersterFehlerNach;
  return fehlerfrei >= 10;
}

// ── „GEMEISTERT“ (eine Regel für Startseite, Training, Reihen-Power, Trophäen) ──
// Eine Aufgabe ist sicher, wenn sie 6-mal in Folge richtig beantwortet wurde; eine Reihe ist
// gemeistert, wenn alle ihre Aufgaben sicher sind (Marcos Entscheidung, Option 1, 01.12.2026).
var SICHER_AB = 6;
function reiheFortschritt(questionStats, settings, reihe) {
  const gesamt = getMaxFactor(settings, reihe);
  let sicher = 0, geuebt = false;
  // Auch eine beantwortete ×0-Aufgabe (#48) macht die Reihe „geübt“; für „sicher“ zählt sie nicht.
  const nullStat = questionStats && questionStats[reihe] && questionStats[reihe][0];
  if (nullStat && (nullStat.correct || 0) + (nullStat.wrong || 0) > 0) geuebt = true;
  for (let f = 1; f <= gesamt; f++) {
    const qs = questionStats && questionStats[reihe] && questionStats[reihe][f];
    if (!qs) continue;
    if ((qs.correct || 0) + (qs.wrong || 0) > 0) geuebt = true;
    if ((qs.consecutiveCorrect || 0) >= SICHER_AB) sicher++;
  }
  return { sicher, gesamt, gemeistert: gesamt > 0 && sicher === gesamt, geuebt };
}

function gemeisterteReihen(questionStats, settings) {
  let n = 0;
  for (let r = 1; r <= getMaxReihe(settings); r++) {
    if (reiheFortschritt(questionStats, settings, r).gemeistert) n++;
  }
  return n;
}

if (typeof module !== 'undefined') {
  module.exports = { MARATHON_BEREICHE, ohneEintrag, ladeSpielstand, blitzZahl, marathonZahl, baueEinmaleinsFrage, defaultProfil, defaultPM, PM_BEREICHE, verdeckZeit, standardVerdeckZeit, VERDECK_STUFEN, rundeHatAntworten, getMaxReihe, getMaxFactor, getQuestionWeight, pickWeightedFactor,
                     generateTrainingSequence,
                     pickBlitzReihe, addBlitzListeEntry,
                     resolveRechenart, shuffle, rnd,
                     compareVersion, changelogSince,
                     formatChallengeAge, formatOutgoingChallengeRow,
                     duellErgebnisZeilen, duellEinblendung, duellAuswahlHinweis, duellStandAbstand,
                     resetActiveChallengeState, shouldSubmitOutgoingChallenge,
                     formatChallengeResultLabels,
                     STATE_VERSION, LEVELS, STERN_UEBUNG_SEK, STERN_VORRAT_MAX, UEBUNG_MAX_JE_AUFGABE_SEK,
                     defaultSettings, defaultReiheStats, defaultState, defaultQS,
                     STATE_MIGRATIONS, migrateState, ohnePruefwert, getLevelInfo,
                     computeAnswerXP, uebungZaehlen, sternVerdienen, sternFortschrittText, XP_MODE_MULTIPLIERS,
                     nextDiamondCost, canBuyDiamond, applyDiamondPurchase,
                     computeStreakProtection,
                     DIAMOND_PRICE, DIAMOND_CAP,
                     GAME_RULES, getGameAccess, tickStarTime, rundeSchaltetKnobelFrei,
                     ordneOhneDirekteWiederholung, zieheOhneWiederholung,
                     lumoAktivNeu, applyJnrAktiv, lumoTimerSollLaufen, invaderTimerSollLaufen, zeitAbgelaufenAktion, zeitAnzeige, sammleSpielzeit,
                     lumoBeendenGewuenscht, LUMO_BEENDEN_FALLBACK_MS, lumoZeitendeBestaetigt, schliessKnopfAktion,
                     sternZeitEinloesen, spielGeladen, lokalesDatum,
                     applyKnobelResult, applyJnrResult, applyJnrTutorial, computeLernstand,
                     marathonDifficulty, UEBERSPRING_STUFEN, ueberspringZeit, sollAutoAbsenden, blitzZeitStufe, loesungsText, rueckmeldeZeit, wachHaltenSoll, WACH_FRIST_MS, marathonSicherung, marathonWiederherstellen, marathonSofortOeffnen, marathonSchluessel, neuesteMarathonSicherung, xpBeimBeenden, reiheUmschalten, alleReihenWaehlen, reihenAuswahlNormalisieren, alleAufgabenTrainiert, perfekterMarathon, reiheFortschritt, gemeisterteReihen,
                     mulberry32, initSeededRNG, resetRNG,
                     buildScorePayload, buildBlitzRundePayload, rundenKennung, mitKennung, blitzUmfang, namensAnzeige, htmlSicher, sperrHinweis, zahl, zufallsSeed, blitzRundenCfg, duellRundenCfg, duellUmfangText, buildChallengePayload, mpStateAfterLogout };
}
