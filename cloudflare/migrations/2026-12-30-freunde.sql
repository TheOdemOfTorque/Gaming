-- Freundes-Code (30.12.2026): Kinder ohne Gruppe, Freundschaften, Codes.
-- Erst einspielen, wenn der Server mit „Gruppen schützen“ läuft, er ist der Rückweg. Vorher die Datenbank exportieren,
-- danach erst den Server aktualisieren. Läuft nur einmal: Ein zweiter Lauf scheitert am ersten Befehl und ändert nichts.
--   wrangler d1 execute rechenheld-db-eu --remote --file migrations/2026-12-30-freunde.sql
-- Was die Spalten bedeuten, steht in schema.sql.
ALTER TABLE players ADD COLUMN anzeigename TEXT;
ALTER TABLE players ADD COLUMN eltern_code_wert TEXT;
ALTER TABLE players ADD COLUMN freunde_zustimmung_at INTEGER;
ALTER TABLE players ADD COLUMN freunde_fassung TEXT;
ALTER TABLE players ADD COLUMN zuletzt_at INTEGER;
ALTER TABLE players ADD COLUMN geraet_wert TEXT;
ALTER TABLE players ADD COLUMN anmeldung_ausser INTEGER;
CREATE UNIQUE INDEX idx_players_eltern_code ON players(eltern_code_wert);
CREATE UNIQUE INDEX idx_players_geraet ON players(geraet_wert);
CREATE TABLE freundschaften (
  id         TEXT PRIMARY KEY,
  a_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  b_id       TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  neu_fuer   TEXT,
  UNIQUE(a_id, b_id),
  CHECK (a_id < b_id)
);
CREATE INDEX idx_freundschaften_b ON freundschaften(b_id);
CREATE TABLE freundes_codes (
  player_id   TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  wert        TEXT NOT NULL UNIQUE,
  gueltig_bis INTEGER NOT NULL
);
-- Die technische Gruppe. Ihr Code ist Zufall und steht nirgends, niemand kann ihr beitreten.
INSERT INTO groups (id, code, name, admin_pin_hash, created_at, beitritt_zu)
VALUES ('reservierte-gruppe', hex(randomblob(16)), 'Kinder ohne Gruppe', '', 0, 1) ON CONFLICT DO NOTHING;
