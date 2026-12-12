DROP TRIGGER IF EXISTS rounds_tally;
DROP TRIGGER IF EXISTS rounds_tally_answer;
DROP TRIGGER IF EXISTS rounds_tally_activity;
DROP VIEW IF EXISTS round_metrics;
DROP TABLE IF EXISTS tallies;

CREATE TABLE stats_by_mode (
  media TEXT NOT NULL,
  atypical TEXT NOT NULL,
  n INTEGER NOT NULL,
  eligible INTEGER NOT NULL,
  differ INTEGER NOT NULL,
  PRIMARY KEY (media, atypical)
);

INSERT INTO stats_by_mode (media, atypical, n, eligible, differ)
SELECT COALESCE(media_kind, ''), COALESCE(atypical, ''), COUNT(*),
  SUM(ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none'),
  SUM(ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none' AND human_pick <> ai_pick)
FROM rounds
GROUP BY COALESCE(media_kind, ''), COALESCE(atypical, '');

DROP TRIGGER IF EXISTS rounds_stats;
DROP TRIGGER IF EXISTS rounds_stats_answer;
DROP TABLE IF EXISTS stats;
ALTER TABLE stats_by_mode RENAME TO stats;

CREATE TRIGGER rounds_stats AFTER INSERT ON rounds
BEGIN
  INSERT INTO stats (media, atypical, n, eligible, differ)
  VALUES (
    COALESCE(NEW.media_kind, ''),
    COALESCE(NEW.atypical, ''),
    1,
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none',
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none' AND NEW.human_pick <> NEW.ai_pick
  )
  ON CONFLICT (media, atypical) DO UPDATE SET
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
  WHERE media = COALESCE(NEW.media_kind, '') AND atypical = '';
  INSERT INTO stats (media, atypical, n, eligible, differ)
  VALUES (
    COALESCE(NEW.media_kind, ''),
    NEW.atypical,
    1,
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none',
    NEW.ai_pick IS NOT NULL AND NEW.human_pick IS NOT NULL AND NEW.human_pick <> 'none' AND NEW.human_pick <> NEW.ai_pick
  )
  ON CONFLICT (media, atypical) DO UPDATE SET
    n = n + 1,
    eligible = eligible + excluded.eligible,
    differ = differ + excluded.differ;
END;
