DROP INDEX IF EXISTS rounds_created_at;

CREATE TABLE stats (
  atypical TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  eligible INTEGER NOT NULL,
  differ INTEGER NOT NULL
);

INSERT INTO stats (atypical, n, eligible, differ)
SELECT
  COALESCE(atypical, ''),
  COUNT(*),
  SUM(ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none'),
  SUM(ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none' AND human_pick <> ai_pick)
FROM rounds
WHERE human_pick IS NOT NULL
GROUP BY COALESCE(atypical, '');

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
