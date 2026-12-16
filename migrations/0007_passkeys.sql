-- Only the public credential is stored here. Devices keep their signing keys.
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL CHECK (counter >= 0),
  created INTEGER NOT NULL,
  last_used INTEGER
) STRICT;
CREATE INDEX passkeys_owner ON passkeys(user_id);

CREATE TABLE passkey_challenges (
  challenge TEXT PRIMARY KEY NOT NULL,
  origin TEXT NOT NULL,
  session_digest TEXT,
  -- Only enrollment has an owner. Sign-in discovers the account from its credential.
  owner TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX passkey_expiry ON passkey_challenges(expires);
