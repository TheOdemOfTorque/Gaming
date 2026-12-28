-- Duelle rund machen, Datei 2 von 3 (27.12.2026): Ohne die Indizes liest jede Abfrage die ganze Tabelle.
--   wrangler d1 execute 1x1-trainer-db --remote --file migrations/2026-12-27-duelle-2-indizes.sql
CREATE INDEX IF NOT EXISTS idx_duelle_eingehend ON direct_challenges(challenged_id, status);
CREATE INDEX IF NOT EXISTS idx_duelle_ausgehend ON direct_challenges(challenger_id, status);
