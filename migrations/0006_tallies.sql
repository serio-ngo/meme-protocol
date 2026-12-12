CREATE TABLE IF NOT EXISTS tallies (
  media TEXT NOT NULL,
  atypical TEXT NOT NULL,
  metric TEXT NOT NULL,
  value INTEGER NOT NULL,
  PRIMARY KEY (media, atypical, metric)
);

CREATE VIEW IF NOT EXISTS round_metrics AS
SELECT token, COALESCE(media_kind, '') AS media, COALESCE(atypical, '') AS atypical,
  'rounds' AS metric, 1 AS value
FROM rounds
UNION ALL
SELECT token, COALESCE(media_kind, ''), COALESCE(atypical, ''), 'eligible',
  ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none'
FROM rounds
UNION ALL
SELECT token, COALESCE(media_kind, ''), COALESCE(atypical, ''), 'differ',
  ai_pick IS NOT NULL AND human_pick IS NOT NULL AND human_pick <> 'none' AND human_pick <> ai_pick
FROM rounds
UNION ALL
SELECT token, COALESCE(media_kind, ''), COALESCE(atypical, ''), 'action_' || bit.column1,
  ((COALESCE(card_0_flags, 0) | COALESCE(card_1_flags, 0) | COALESCE(card_2_flags, 0)
    | COALESCE(card_3_flags, 0)) >> bit.column1) & 1
FROM rounds,
  (VALUES (0), (1), (2), (3), (4), (5), (6), (7), (8), (9), (10), (11), (12), (13), (14), (15)) AS bit;

INSERT INTO tallies (media, atypical, metric, value)
SELECT media, atypical, metric, SUM(value) FROM round_metrics WHERE value > 0
GROUP BY media, atypical, metric;

DROP TRIGGER IF EXISTS rounds_stats;
DROP TRIGGER IF EXISTS rounds_stats_answer;
DROP TABLE IF EXISTS stats;

CREATE TRIGGER IF NOT EXISTS rounds_tally AFTER INSERT ON rounds
BEGIN
  INSERT INTO tallies (media, atypical, metric, value)
  SELECT media, atypical, metric, value FROM round_metrics WHERE token = NEW.token AND value > 0
  ON CONFLICT (media, atypical, metric) DO UPDATE SET value = value + excluded.value;
END;

CREATE TRIGGER IF NOT EXISTS rounds_tally_answer AFTER UPDATE OF atypical ON rounds
WHEN OLD.atypical IS NULL AND NEW.atypical IS NOT NULL
BEGIN
  UPDATE tallies SET value = value - (
    SELECT m.value FROM round_metrics m WHERE m.token = NEW.token AND m.metric = tallies.metric
  )
  WHERE media = COALESCE(NEW.media_kind, '') AND atypical = ''
    AND metric IN (SELECT metric FROM round_metrics WHERE token = NEW.token AND value > 0);
  INSERT INTO tallies (media, atypical, metric, value)
  SELECT media, atypical, metric, value FROM round_metrics WHERE token = NEW.token AND value > 0
  ON CONFLICT (media, atypical, metric) DO UPDATE SET value = value + excluded.value;
END;

CREATE TRIGGER IF NOT EXISTS rounds_tally_activity
AFTER UPDATE OF card_0_flags, card_1_flags, card_2_flags, card_3_flags ON rounds
BEGIN
  INSERT INTO tallies (media, atypical, metric, value)
  SELECT COALESCE(NEW.media_kind, ''), COALESCE(NEW.atypical, ''), 'action_' || bit.column1, 1
  FROM (VALUES (0), (1), (2), (3), (4), (5), (6), (7), (8), (9), (10), (11), (12), (13), (14), (15)) AS bit
  WHERE (((COALESCE(NEW.card_0_flags, 0) | COALESCE(NEW.card_1_flags, 0) | COALESCE(NEW.card_2_flags, 0) | COALESCE(NEW.card_3_flags, 0))
    & ~(COALESCE(OLD.card_0_flags, 0) | COALESCE(OLD.card_1_flags, 0) | COALESCE(OLD.card_2_flags, 0) | COALESCE(OLD.card_3_flags, 0)))
    >> bit.column1) & 1
  ON CONFLICT (media, atypical, metric) DO UPDATE SET value = value + 1;
END;
