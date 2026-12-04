ALTER TABLE rounds ADD COLUMN cost_usd REAL NOT NULL DEFAULT 0;
ALTER TABLE rounds ADD COLUMN latency_ms INTEGER;
CREATE INDEX IF NOT EXISTS rounds_created_at ON rounds (created_at, cost_usd);
