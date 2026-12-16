-- Begrenzung falscher PIN-Versuche (16.12.2026). Einmal auf der echten Datenbank ausführen:
--   wrangler d1 execute 1x1-trainer-db --remote --file migrations/2026-12-16-fehlversuche.sql
CREATE TABLE IF NOT EXISTS fehlversuche (
  schluessel   TEXT PRIMARY KEY,
  anzahl       INTEGER NOT NULL,
  seit         INTEGER NOT NULL,
  gesperrt_bis INTEGER NOT NULL DEFAULT 0
);
