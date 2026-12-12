CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password TEXT,
  created INTEGER NOT NULL
) STRICT;

CREATE TABLE sessions (
  digest TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE INDEX sessions_user ON sessions(user_id);

-- Short-lived request budgets. Keys use digests rather than retaining source IPs.
CREATE TABLE budgets (
  key TEXT PRIMARY KEY NOT NULL,
  used INTEGER NOT NULL,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX budgets_expiry ON budgets(expires);

-- Card definitions are immutable. Every room can refer to the same archived world.
CREATE TABLE worlds (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  rule_name TEXT NOT NULL,
  rule_text TEXT NOT NULL,
  data TEXT NOT NULL CHECK (json_valid(data))
) STRICT;

CREATE TABLE rooms (
  code TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated INTEGER NOT NULL,
  phase TEXT NOT NULL,
  title TEXT NOT NULL,
  players INTEGER NOT NULL,
  world_id TEXT REFERENCES worlds(id),
  setup TEXT NOT NULL CHECK (json_valid(setup)),
  state TEXT NOT NULL CHECK (json_valid(state))
) STRICT;

CREATE TABLE seats (
  code TEXT NOT NULL REFERENCES rooms(code),
  user_id TEXT NOT NULL REFERENCES accounts(id),
  PRIMARY KEY (code, user_id)
) STRICT;
CREATE INDEX seats_user ON seats(user_id);

CREATE TABLE library (
  user_id TEXT NOT NULL REFERENCES accounts(id),
  world_id TEXT NOT NULL REFERENCES worlds(id),
  created INTEGER NOT NULL,
  PRIMARY KEY (user_id, world_id)
) STRICT;
CREATE INDEX library_user_recent ON library(user_id, created DESC);
