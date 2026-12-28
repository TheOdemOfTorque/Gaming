-- Duelle rund machen, Datei 1 von 3 (27.12.2026): Das herausfordernde Kind hat das Ergebnis gesehen (leer = neu).
-- Läuft nur einmal, ein zweiter Lauf scheitert. Vorher die Datenbank exportieren.
--   wrangler d1 execute 1x1-trainer-db --remote --file migrations/2026-12-27-duelle-1-gesehen.sql
ALTER TABLE direct_challenges ADD COLUMN gesehen_at INTEGER;
