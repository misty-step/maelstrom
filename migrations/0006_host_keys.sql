-- Operator provisioning uses an account ID and a private login alias digest.
-- User self-service may only create personal connections.
CREATE TABLE host_keys (
  user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  connection TEXT UNIQUE,
  sealed TEXT,
  alias_digest TEXT UNIQUE,
  CHECK (alias_digest IS NULL OR length(alias_digest)=64),
  CHECK (sealed IS NULL OR (alias_digest IS NULL AND connection IS NOT NULL)),
  CHECK (connection IS NULL OR sealed IS NOT NULL OR alias_digest IS NOT NULL)
) STRICT;

CREATE UNIQUE INDEX one_active_commission_per_host ON rooms(json_extract(setup,'$.sponsor.owner'))
WHERE json_extract(setup,'$.job') IS NOT NULL AND json_extract(setup,'$.sponsor.owner') IS NOT NULL;
CREATE INDEX host_receipts ON rooms(json_extract(setup,'$.sponsor.owner'),updated);
