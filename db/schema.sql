CREATE TABLE rooms (
  id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  document TEXT NOT NULL,
  audience TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE replay_budgets (
  actor_id TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL
);
