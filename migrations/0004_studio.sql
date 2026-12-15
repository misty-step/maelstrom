-- One permanent reservation per table. Failed calls count against the same
-- non-renewing limit. An interrupted render cannot be billed twice.
CREATE TABLE commissions (
  code TEXT PRIMARY KEY REFERENCES rooms(code),
  reserved_cents INTEGER NOT NULL,
  created INTEGER NOT NULL
);
CREATE TABLE paintings (
  code TEXT NOT NULL REFERENCES commissions(code),
  sheet INTEGER NOT NULL CHECK(sheet BETWEEN 0 AND 5),
  id TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  result TEXT NOT NULL,
  image BLOB,
  PRIMARY KEY(code,sheet)
);
CREATE INDEX pending_studio ON rooms(updated) WHERE phase='lobby' AND json_extract(setup,'$.job') IS NOT NULL;
