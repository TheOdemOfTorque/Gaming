-- Gruppen schützen, Teil 1 (27.12.2026): neuer PIN-Prüfwert, Ende aller Anmeldungen, Beitritt geschlossen.
-- Läuft nur einmal, ein zweiter Lauf scheitert. Vorher die Datenbank exportieren, danach erst den Server aktualisieren.
--   wrangler d1 execute rechenheld-db-eu --remote --file migrations/2026-12-27-gruppen-1-schutz.sql
ALTER TABLE groups ADD COLUMN pin_wert TEXT;
ALTER TABLE groups ADD COLUMN beitritt_zu INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN pin_wert TEXT;
ALTER TABLE players ADD COLUMN anmeldung_ab INTEGER;
CREATE TABLE einstellungen (
  name TEXT PRIMARY KEY,
  wert TEXT NOT NULL
);
