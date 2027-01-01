ALTER TABLE rounds ADD COLUMN year_off INTEGER;
CREATE INDEX rounds_times ON rounds (created_at) WHERE media_kind = 'times';
INSERT INTO rounds (token, example_id, asset_ids, display_order, ai_pick, human_pick, atypical, model, prompt_version, created_at, expires_at, answered_at, media_kind, set_type, year_off)
WITH RECURSIVE picks (sign, atypical, pick, n) AS (
  SELECT sign, atypical, 0, p0 FROM plays UNION ALL SELECT sign, atypical, 1, p1 FROM plays
  UNION ALL SELECT sign, atypical, 2, p2 FROM plays UNION ALL SELECT sign, atypical, 3, p3 FROM plays
), games (sign, atypical, pick, n) AS (
  SELECT * FROM picks WHERE n > 0 UNION ALL SELECT sign, atypical, pick, n - 1 FROM games WHERE n > 1
), numbered AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY sign, atypical ORDER BY pick, n) AS i FROM games)
SELECT lower(hex(randomblob(16))), g.sign, '["0","1","2","3"]', '["0","1","2","3"]', s.ai_pick, CAST(g.pick AS TEXT), NULLIF(g.atypical, ''), 'claude-sonnet-5-6', '2026-12-31-sign',
  1798761600000 + (g.sign - 1) * 86400000, 1798761600000 + (g.sign - 1) * 86400000, 1798761600000 + (g.sign - 1) * 86400000, 'times', 'daily', CASE g.i WHEN 1 THEN p.off ELSE 0 END
FROM numbered g JOIN plays p ON p.sign = g.sign AND p.atypical = g.atypical JOIN signs s ON s.type = 'daily' AND s.id = g.sign;
