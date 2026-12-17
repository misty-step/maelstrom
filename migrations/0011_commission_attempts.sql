-- An operator who unlocks the ledger while playing may fund a run from that
-- player session. Earlier ledger sessions remain read-only.
ALTER TABLE studio_sessions ADD COLUMN player_session TEXT;

-- An explicit retry at the same table is a separate, auditable commission.
CREATE TABLE failed_commissions (
  run TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES rooms(code),
  opened INTEGER NOT NULL,
  stopped INTEGER NOT NULL,
  funding TEXT NOT NULL,
  stage TEXT NOT NULL,
  checkpoint TEXT NOT NULL CHECK(json_valid(checkpoint))
) STRICT;
CREATE TABLE print_runs (
  run TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES rooms(code),
  reserved_cents INTEGER NOT NULL,
  created INTEGER NOT NULL
) STRICT;
CREATE TABLE print_sheets (
  run TEXT NOT NULL REFERENCES print_runs(run),
  sheet INTEGER NOT NULL CHECK(sheet BETWEEN 0 AND 5),
  id TEXT NOT NULL UNIQUE,
  created INTEGER NOT NULL,
  result TEXT NOT NULL,
  image BLOB,
  PRIMARY KEY(run,sheet)
) STRICT;
-- Carry forward existing claims, including uncertain deliveries. Leave old
-- image bytes and all original rows in place so historical URLs never change.
INSERT INTO print_runs
SELECT coalesce(json_extract(r.setup,'$.runId'),c.code),c.code,c.reserved_cents,c.created
FROM commissions c JOIN rooms r ON r.code=c.code;
INSERT INTO print_sheets(run,sheet,id,created,result)
SELECT r.run,p.sheet,p.id,p.created,p.result FROM paintings p JOIN print_runs r ON r.code=p.code;
CREATE VIEW sheet_images AS
SELECT p.id, coalesce(p.image,old.image) AS image
FROM print_sheets p LEFT JOIN paintings old ON old.id=p.id WHERE p.result='ready';
