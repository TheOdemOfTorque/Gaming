CREATE TABLE IF NOT EXISTS groups (
  id           TEXT PRIMARY KEY,
  code         TEXT UNIQUE NOT NULL,
  name         TEXT NOT NULL,
  admin_pin_hash TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  pin_wert     TEXT,                       -- neuer Prüfwert der Admin-PIN, wie bei players
  beitritt_zu  INTEGER NOT NULL DEFAULT 0  -- 1: nimmt keine neuen Kinder auf
);

CREATE TABLE IF NOT EXISTS players (
  id           TEXT PRIMARY KEY,
  group_id     TEXT NOT NULL REFERENCES groups(id),
  nickname     TEXT NOT NULL,
  pin_hash     TEXT NOT NULL,  -- SHA-256 der PIN, nur noch für den Rückweg zum vorigen Server; leer = geleert
  created_at   INTEGER NOT NULL,
  pin_wert     TEXT,           -- „Zufallswert:HMAC“, leer (NULL) = noch nicht umgestellt
  anmeldung_ab INTEGER,        -- in Millisekunden; ältere Anmeldungen hat „Neue PIN“ beendet
  zustimmung_at      INTEGER,  -- wann die Eltern zugestimmt haben (Uhr des Servers), leer (NULL) = nie
  zustimmung_fassung TEXT,     -- welchem Text, siehe TEXTFASSUNGEN in worker.js
  -- Freundes-Code, 30.12.2026. Kinder ohne Gruppe stehen in der technischen Gruppe (letzter Befehl dieser Datei).
  anzeigename      TEXT,       -- Spitzname eines Kindes ohne Gruppe, darf mehrmals vorkommen; nickname ist dort Zufall
  eltern_code_wert TEXT,       -- Prüfwert des Eltern-Codes (HMAC mit PIN_SECRET), nur ohne Gruppe
  freunde_zustimmung_at INTEGER, -- wann die Eltern den Freunden zugestimmt haben, leer (NULL) = Freunde sind aus
  freunde_fassung  TEXT,       -- welchem Text, siehe FREUNDE_FASSUNGEN in worker.js
  zuletzt_at       INTEGER,    -- letzter Tag mit einer Anfrage, nur ohne Gruppe; leer (NULL) = noch nie gemeldet
  geraet_wert      TEXT,       -- SHA-256 der Kennung vom Gerät, damit ein zweiter Versuch kein zweites Kind anlegt
  anmeldung_ausser INTEGER,    -- diese ältere Anmeldung gilt trotz anmeldung_ab: das Gerät, das den Eltern-Code erneuert hat
  UNIQUE(group_id, nickname)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_players_eltern_code ON players(eltern_code_wert);
CREATE UNIQUE INDEX IF NOT EXISTS idx_players_geraet ON players(geraet_wert);

-- Je Paar eine Zeile, die kleinere Kennung zuerst
CREATE TABLE IF NOT EXISTS freundschaften (
  id         TEXT PRIMARY KEY,
  a_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  b_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  neu_fuer   TEXT,             -- Kind, dessen Code benutzt wurde, bis es die Freundschaft gesehen hat
  UNIQUE(a_id, b_id),
  CHECK (a_id < b_id)
);
CREATE INDEX IF NOT EXISTS idx_freundschaften_b ON freundschaften(b_id);

-- Je Kind höchstens ein gültiger Freundes-Code
CREATE TABLE IF NOT EXISTS freundes_codes (
  player_id   TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  wert        TEXT NOT NULL UNIQUE, -- Prüfwert (HMAC mit PIN_SECRET)
  gueltig_bis INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS challenges (
  id           TEXT PRIMARY KEY,
  group_id     TEXT NOT NULL REFERENCES groups(id),
  date         TEXT NOT NULL,
  seed         INTEGER NOT NULL,
  reihen_config TEXT NOT NULL,
  UNIQUE(group_id, date)
);

CREATE TABLE IF NOT EXISTS scores (
  id           TEXT PRIMARY KEY,
  player_id    TEXT NOT NULL REFERENCES players(id),
  challenge_id TEXT NOT NULL REFERENCES challenges(id),
  score        INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL,
  offline_played INTEGER DEFAULT 0,
  UNIQUE(player_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS progress_snapshots (
  id              TEXT PRIMARY KEY,
  player_id       TEXT NOT NULL REFERENCES players(id),
  snapshotted_at  INTEGER NOT NULL,
  reihe_stats     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS session_events (
  id           TEXT PRIMARY KEY,
  player_id    TEXT NOT NULL REFERENCES players(id),
  game_mode    TEXT NOT NULL,
  duration_s   INTEGER NOT NULL,
  played_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS direct_challenges (
  id                  TEXT PRIMARY KEY,
  group_id            TEXT NOT NULL REFERENCES groups(id),
  challenger_id       TEXT NOT NULL REFERENCES players(id),
  challenged_id       TEXT NOT NULL REFERENCES players(id),
  seed                INTEGER NOT NULL,
  seed_date           TEXT NOT NULL,
  reihen_config       TEXT NOT NULL DEFAULT '{"alleReihen":true,"rechenart":"mult"}',
  challenger_score    INTEGER NOT NULL,
  challenger_correct  INTEGER NOT NULL,
  challenged_score    INTEGER,
  challenged_correct  INTEGER,
  status              TEXT NOT NULL DEFAULT 'pending',  -- 'pending' | 'completed' | 'declined'
  created_at          INTEGER NOT NULL,
  responded_at        INTEGER,
  gesehen_at          INTEGER  -- wann das herausfordernde Kind das Ergebnis gesehen hat, 27.12.2026
);
CREATE INDEX IF NOT EXISTS idx_duelle_eingehend ON direct_challenges(challenged_id, status);
CREATE INDEX IF NOT EXISTS idx_duelle_ausgehend ON direct_challenges(challenger_id, status);

-- Blitz-Runden je Bereich (14.12.2026): jede Runde zählt, die Wochen-Rangliste nimmt je Kind die beste.
CREATE TABLE IF NOT EXISTS blitz_runden (
  id             TEXT PRIMARY KEY,
  player_id      TEXT NOT NULL REFERENCES players(id),
  group_id       TEXT NOT NULL REFERENCES groups(id),
  bereich        TEXT NOT NULL,
  datum          TEXT NOT NULL,
  score          INTEGER NOT NULL,
  correct_count  INTEGER NOT NULL,
  submitted_at   INTEGER NOT NULL,
  offline_played INTEGER DEFAULT 0,
  umfang         TEXT, -- nur Einmaleins: 'klein' (Reihen 1 bis 10) oder 'gross' (bis 20), 15.12.2026
  kennung        TEXT  -- vom Gerät, je Kind einmalig: Dieselbe Runde zählt nur einmal. Leer bei App bis 2.17
);
CREATE INDEX IF NOT EXISTS idx_blitz_runden_gruppe ON blitz_runden(group_id, bereich, datum);
CREATE UNIQUE INDEX IF NOT EXISTS idx_blitz_runden_kennung ON blitz_runden(player_id, kennung);

-- Falsche PIN-Versuche je Ziel (spieler:CODE:Name, admin:CODE, master) und je Adresse (ip:…), 16.12.2026.
CREATE TABLE IF NOT EXISTS fehlversuche (
  schluessel   TEXT PRIMARY KEY,
  anzahl       INTEGER NOT NULL,
  seit         INTEGER NOT NULL,
  gesperrt_bis INTEGER NOT NULL DEFAULT 0
);

-- Was sich der Server merkt: pin_kontrolle (erkennt ein falsches PIN_SECRET), pin_alt_geleert (alte
-- Prüfwerte sind geleert, der Server schreibt keine mehr), phase_b_gesehen (in Millisekunden: seit wann der
-- tägliche Lauf Phase B sieht), 27.12.2026.
CREATE TABLE IF NOT EXISTS einstellungen (
  name TEXT PRIMARY KEY,
  wert TEXT NOT NULL
);

-- Die technische Gruppe für Kinder ohne Gruppe. Ihr Code ist Zufall und steht nirgends, niemand kann ihr beitreten.
INSERT INTO groups (id, code, name, admin_pin_hash, created_at, beitritt_zu)
VALUES ('reservierte-gruppe', hex(randomblob(16)), 'Kinder ohne Gruppe', '', 0, 1) ON CONFLICT DO NOTHING;
