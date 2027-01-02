CREATE TABLE profiles (
  id TEXT PRIMARY KEY,
  born INTEGER NOT NULL,
  data TEXT NOT NULL,
  seen INTEGER NOT NULL
);
CREATE INDEX profiles_seen ON profiles (seen);
