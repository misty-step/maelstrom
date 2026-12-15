-- Clean break for the Magic rules engine. The old rooms and worlds used a
-- different card model, so they cannot be read by the new game. Accounts and
-- sessions survive.
DROP TABLE IF EXISTS library;
DROP TABLE IF EXISTS seats;
DROP TABLE IF EXISTS rooms;
DROP TABLE IF EXISTS worlds;

CREATE TABLE worlds (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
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
