WITH cards AS (
  SELECT
    date(r.created_at / 1000, 'unixepoch') AS day,
    strftime('%G-W%V', r.created_at / 1000, 'unixepoch') AS week,
    r.media_kind AS media, r.set_type AS set_type,
    c.key AS slot, c.value AS asset_id,
    c.value = r.human_pick AS picked,
    CASE WHEN r.ai_pick IS NOT NULL THEN c.value = r.ai_pick END AS ai_picked,
    CASE c.key WHEN 0 THEN r.card_0_flags WHEN 1 THEN r.card_1_flags WHEN 2 THEN r.card_2_flags ELSE r.card_3_flags END AS f
  FROM rounds r, json_each(r.display_order) c
  WHERE r.card_0_flags IS NOT NULL
)
SELECT day, week, media, set_type, slot, asset_id, picked, ai_picked,
  f & 1 > 0 AS ai_generated, f & 2 > 0 AS ai_edited, f & 4 > 0 AS manual,
  f & 8 > 0 AS auto_copy, f & 16 > 0 AS copy_image, f & 32 > 0 AS copy_link,
  f & 64 > 0 AS download_started, f & 128 > 0 AS native_share_completed,
  f & 256 > 0 AS exported_with_caption
FROM cards ORDER BY day, week, slot;

SELECT strftime('%G-W%V', created_at / 1000, 'unixepoch') AS week, set_type, COUNT(*) AS rounds,
  SUM(human_pick = ai_pick) AS agreed, SUM(ai_pick IS NOT NULL AND human_pick <> 'none') AS agreed_of,
  ROUND(100.0 * SUM(human_pick = ai_pick) / SUM(ai_pick IS NOT NULL AND human_pick <> 'none'), 1) AS agreed_pct
FROM rounds WHERE card_0_flags IS NOT NULL GROUP BY week, set_type ORDER BY week, set_type;

WITH cards AS (
  SELECT strftime('%G-W%V', r.created_at / 1000, 'unixepoch') AS week,
    c.value = r.human_pick AS picked, r.media_kind AS media, r.set_type AS set_type,
    CASE c.key WHEN 0 THEN r.card_0_flags WHEN 1 THEN r.card_1_flags WHEN 2 THEN r.card_2_flags ELSE r.card_3_flags END AS f
  FROM rounds r, json_each(r.display_order) c
  WHERE r.card_0_flags IS NOT NULL
)
SELECT week, picked, media, set_type, SUM(f & 240 > 0) AS exported, COUNT(*) AS cards,
  ROUND(100.0 * SUM(f & 240 > 0) / COUNT(*), 1) AS export_pct,
  SUM(f & 256 > 0) AS exported_with_caption
FROM cards GROUP BY week, picked, media, set_type ORDER BY week, picked DESC, media, set_type;

WITH cards AS (
  SELECT strftime('%G-W%V', r.created_at / 1000, 'unixepoch') AS week, r.prompt_version,
    CASE c.key WHEN 0 THEN r.card_0_flags WHEN 1 THEN r.card_1_flags WHEN 2 THEN r.card_2_flags ELSE r.card_3_flags END AS f
  FROM rounds r, json_each(r.display_order) c
  WHERE r.card_0_flags IS NOT NULL
), rates (week, prompt_version, measure, part, whole) AS (
  SELECT week, prompt_version, 'ai_edit_rate', SUM(f & 2 > 0), COUNT(*) FROM cards WHERE f & 1 GROUP BY week, prompt_version
  UNION ALL SELECT week, prompt_version, 'any_export_ai_card', SUM(f & 240 > 0), COUNT(*) FROM cards WHERE f & 1 GROUP BY week, prompt_version
  UNION ALL SELECT week, prompt_version, 'any_export_manual_card', SUM(f & 240 > 0), COUNT(*) FROM cards WHERE f & 4 GROUP BY week, prompt_version
  UNION ALL SELECT week, prompt_version, 'any_export_edited_card', SUM(f & 240 > 0), COUNT(*) FROM cards WHERE f & 2 GROUP BY week, prompt_version
)
SELECT week, prompt_version, measure, part, whole, ROUND(100.0 * part / whole, 1) AS pct FROM rates ORDER BY week, prompt_version, measure;
