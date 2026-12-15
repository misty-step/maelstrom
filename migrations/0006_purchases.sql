-- Access to studio-funded editions is provisioned only by an operator.
CREATE TABLE studio_hosts (
 user_id TEXT PRIMARY KEY REFERENCES accounts(id),
 connection TEXT UNIQUE,
 alias_digest TEXT UNIQUE NOT NULL CHECK(length(alias_digest)=64)
) STRICT;

CREATE TABLE purchases (
 id TEXT PRIMARY KEY,
 owner TEXT NOT NULL REFERENCES accounts(id),
 created INTEGER NOT NULL,
 checkout TEXT UNIQUE,
 paid INTEGER,
 expired INTEGER,
 amount INTEGER NOT NULL CHECK(amount>0),
 CHECK(paid IS NULL OR (checkout IS NOT NULL AND expired IS NULL))
) STRICT;
CREATE UNIQUE INDEX one_checkout ON purchases(owner) WHERE paid IS NULL AND expired IS NULL;
CREATE INDEX purchases_by_owner ON purchases(owner,created);
-- Redemption is part of the same atomic write as starting the room. A failed
-- design releases the claim without removing the original purchase or trace.
CREATE UNIQUE INDEX one_use ON rooms(json_extract(setup,'$.sponsor.purchase'))
WHERE json_extract(setup,'$.sponsor.purchase') IS NOT NULL;
CREATE UNIQUE INDEX one_active_commission_per_host ON rooms(json_extract(setup,'$.sponsor.owner'))
WHERE json_extract(setup,'$.job') IS NOT NULL AND json_extract(setup,'$.sponsor.owner') IS NOT NULL;
CREATE INDEX host_receipts ON rooms(json_extract(setup,'$.sponsor.owner'),updated);
