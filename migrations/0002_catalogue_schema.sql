CREATE TABLE assets_upgrade (
  asset_id TEXT PRIMARY KEY,
  keywords TEXT NOT NULL,
  meaning TEXT NOT NULL,
  alt TEXT NOT NULL,
  source_url TEXT NOT NULL,
  mime TEXT NOT NULL
);

INSERT INTO assets_upgrade (asset_id, keywords, meaning, alt, source_url, mime)
SELECT asset_id, keywords, meaning, alt, source_url, mime FROM assets;

DROP TABLE assets;
ALTER TABLE assets_upgrade RENAME TO assets;
