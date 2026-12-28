-- Duelle rund machen, Datei 3 von 3 (27.12.2026): Schon beendete Duelle gelten als gesehen, sonst bekämen
-- Kinder alte Ergebnisse als Neuigkeit. Einmal direkt nach Datei 1 und 2 ausführen.
--   wrangler d1 execute 1x1-trainer-db --remote --file migrations/2026-12-27-duelle-3-altbestand.sql
UPDATE direct_challenges SET gesehen_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE status != 'pending' AND gesehen_at IS NULL;
