-- A separate read-only authority. A player name or player cookie can never grant access.
CREATE TABLE studio_operators (
  digest TEXT PRIMARY KEY CHECK (length(digest)=64),
  created INTEGER NOT NULL
) STRICT;
CREATE TABLE studio_sessions (
  digest TEXT PRIMARY KEY CHECK (length(digest)=64),
  operator TEXT NOT NULL REFERENCES studio_operators(digest) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX studio_expiry ON studio_sessions(expires);

-- Append before calling a provider and append the outcome separately. A missing
-- outcome is deliberately visible. Neither step overwrites a prior receipt.
CREATE TABLE generation_events (
  id INTEGER PRIMARY KEY,
  run TEXT NOT NULL,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('begin','end','step')),
  stage TEXT NOT NULL,
  call_id TEXT,
  service TEXT CHECK (service IN ('writing','art')),
  input_tokens INTEGER,
  output_tokens INTEGER,
  nanodollars INTEGER CHECK (nanodollars >= 0),
  detail TEXT NOT NULL CHECK (json_valid(detail)),
  UNIQUE(call_id,kind)
) STRICT;
CREATE INDEX events_by_run ON generation_events(run,id);
CREATE INDEX editions_by_time ON library(world_id,created);
CREATE INDEX edition_tables ON rooms(world_id);
CREATE INDEX edition_runs ON rooms(json_extract(setup,'$.runId')) WHERE json_extract(setup,'$.runId') IS NOT NULL;
