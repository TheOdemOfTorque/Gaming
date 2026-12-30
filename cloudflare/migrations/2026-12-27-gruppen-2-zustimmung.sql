-- Gruppen schützen, Teil 3 (27.12.2026): Zustimmung der Eltern je Kind, Kennung je Blitz-Runde.
-- Läuft nur einmal, ein zweiter Lauf scheitert. Vorher die Datenbank exportieren, danach erst den Server aktualisieren.
--   wrangler d1 execute rechenheld-db-eu --remote --file migrations/2026-12-27-gruppen-2-zustimmung.sql
ALTER TABLE players ADD COLUMN zustimmung_at INTEGER;
ALTER TABLE players ADD COLUMN zustimmung_fassung TEXT;
ALTER TABLE blitz_runden ADD COLUMN kennung TEXT;
CREATE UNIQUE INDEX idx_blitz_runden_kennung ON blitz_runden(player_id, kennung);
