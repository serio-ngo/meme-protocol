DROP TRIGGER IF EXISTS rounds_stats_answer;
DROP TRIGGER IF EXISTS rounds_stats;
DROP TABLE IF EXISTS stats;
DROP TABLE IF EXISTS rounds;
DROP TABLE IF EXISTS assets;

CREATE TABLE rounds (
  token TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  example_id TEXT,
  asset_ids TEXT NOT NULL,
  display_order TEXT NOT NULL,
  ai_pick TEXT,
  fallback TEXT,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER,
  human_pick TEXT,
  atypical TEXT,
  answered_at INTEGER
);

CREATE TABLE stats (
  atypical TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  eligible INTEGER NOT NULL,
  differ INTEGER NOT NULL
);

CREATE TRIGGER rounds_stats AFTER INSERT ON rounds
BEGIN
  INSERT INTO stats (atypical, n, eligible, differ)
  VALUES (
    COALESCE(NEW.atypical, ''),
    1,
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none',
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none' AND NEW.human_pick <> NEW.ai_pick
  )
  ON CONFLICT (atypical) DO UPDATE SET
    n = n + 1,
    eligible = eligible + excluded.eligible,
    differ = differ + excluded.differ;
END;

CREATE TRIGGER rounds_stats_answer AFTER UPDATE OF atypical ON rounds
WHEN OLD.atypical IS NULL AND NEW.atypical IS NOT NULL
BEGIN
  UPDATE stats SET
    n = n - 1,
    eligible = eligible - (NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none'),
    differ = differ - (NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none' AND NEW.human_pick <> NEW.ai_pick)
  WHERE atypical = '';
  INSERT INTO stats (atypical, n, eligible, differ)
  VALUES (
    NEW.atypical,
    1,
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none',
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none' AND NEW.human_pick <> NEW.ai_pick
  )
  ON CONFLICT (atypical) DO UPDATE SET
    n = n + 1,
    eligible = eligible + excluded.eligible,
    differ = differ + excluded.differ;
END;
