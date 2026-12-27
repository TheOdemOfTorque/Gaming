SELECT
  (SELECT COUNT(*) FROM session_events) AS spielzeiten,
  (SELECT COUNT(*) FROM session_events WHERE played_at < unixepoch('now', '-90 days')) AS spielzeiten_alt,
  (SELECT COUNT(*) FROM progress_snapshots) AS lernstaende,
  (SELECT COUNT(*) - COUNT(DISTINCT player_id) FROM progress_snapshots) AS lernstaende_alt,
  (SELECT COUNT(*) FROM blitz_runden) AS blitzrunden,
  (SELECT COUNT(*) FROM blitz_runden WHERE datum < date('now', '-12 months') OR submitted_at < unixepoch('now', '-12 months')) AS blitzrunden_alt,
  (SELECT COUNT(*) FROM direct_challenges) AS duelle,
  (SELECT COUNT(*) FROM direct_challenges WHERE COALESCE(responded_at, created_at) < unixepoch('now', '-12 months')) AS duelle_alt,
  (SELECT COUNT(*) FROM scores) AS tagesergebnisse,
  (SELECT COUNT(*) FROM scores WHERE submitted_at < unixepoch('now', '-12 months')) AS tagesergebnisse_alt;
