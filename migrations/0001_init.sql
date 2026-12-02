CREATE TABLE IF NOT EXISTS assets (
  asset_id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL,
  modes TEXT NOT NULL,
  category TEXT NOT NULL,
  keywords TEXT NOT NULL,
  meaning TEXT NOT NULL,
  alt TEXT NOT NULL,
  source_url TEXT NOT NULL,
  origin_url TEXT,
  licence TEXT NOT NULL,
  mime TEXT NOT NULL,
  translations TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rounds (
  token TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  example_id TEXT,
  asset_ids TEXT NOT NULL,
  display_order TEXT NOT NULL,
  ai_pick TEXT,
  fallback TEXT,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  human_pick TEXT,
  atypical TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  answered_at INTEGER
);
