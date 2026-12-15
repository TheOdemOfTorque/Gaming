-- Einmaleins-Runden kommen nur mit dem ganzen 1×1 in die Rangliste (15.12.2026).
-- Einmal auf der echten Datenbank ausführen, nachdem blitz_runden angelegt ist:
--   wrangler d1 execute 1x1-trainer-db --remote --file migrations/2026-12-15-blitz-runden-umfang.sql
ALTER TABLE blitz_runden ADD COLUMN umfang TEXT;
