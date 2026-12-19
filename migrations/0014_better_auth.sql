-- Better Auth tables over Maelstrom's existing D1 database (wildmagic):
-- passwordless email links, passkeys, personal API keys, and rate limiting.
CREATE TABLE "user" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL UNIQUE,
  "emailVerified" INTEGER NOT NULL,
  "image" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);
CREATE TABLE "session" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "expiresAt" DATE NOT NULL,
  "token" TEXT NOT NULL UNIQUE,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE
);
CREATE INDEX "session_userId_idx" ON "session" ("userId");
CREATE TABLE "account" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "accountId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "accessToken" TEXT,
  "refreshToken" TEXT,
  "idToken" TEXT,
  "accessTokenExpiresAt" DATE,
  "refreshTokenExpiresAt" DATE,
  "scope" TEXT,
  "password" TEXT,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);
CREATE INDEX "account_userId_idx" ON "account" ("userId");
CREATE TABLE "verification" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "identifier" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "expiresAt" DATE NOT NULL,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL
);
CREATE INDEX "verification_identifier_idx" ON "verification" ("identifier");
CREATE TABLE "passkey" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT,
  "publicKey" TEXT NOT NULL,
  "userId" TEXT NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  "credentialID" TEXT NOT NULL,
  "counter" INTEGER NOT NULL,
  "deviceType" TEXT NOT NULL,
  "backedUp" INTEGER NOT NULL,
  "transports" TEXT,
  "createdAt" DATE,
  "aaguid" TEXT
);
CREATE INDEX "passkey_userId_idx" ON "passkey" ("userId");
CREATE INDEX "passkey_credentialID_idx" ON "passkey" ("credentialID");
CREATE TABLE "apikey" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "configId" TEXT NOT NULL,
  "name" TEXT,
  "start" TEXT,
  "referenceId" TEXT NOT NULL,
  "prefix" TEXT,
  "key" TEXT NOT NULL,
  "refillInterval" INTEGER,
  "refillAmount" INTEGER,
  "lastRefillAt" DATE,
  "enabled" INTEGER,
  "rateLimitEnabled" INTEGER,
  "rateLimitTimeWindow" INTEGER,
  "rateLimitMax" INTEGER,
  "requestCount" INTEGER,
  "remaining" INTEGER,
  "lastRequest" DATE,
  "expiresAt" DATE,
  "createdAt" DATE NOT NULL,
  "updatedAt" DATE NOT NULL,
  "permissions" TEXT,
  "metadata" TEXT
);
CREATE INDEX "apikey_configId_idx" ON "apikey" ("configId");
CREATE INDEX "apikey_referenceId_idx" ON "apikey" ("referenceId");
CREATE INDEX "apikey_key_idx" ON "apikey" ("key");
CREATE TABLE "rateLimit" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "count" INTEGER NOT NULL,
  "lastRequest" BIGINT NOT NULL
);

-- Link Maelstrom's canonical accounts table (which owns seats, worlds, purchases,
-- dashboard_access, ratings, and support tickets) to Better Auth users.
ALTER TABLE accounts ADD COLUMN auth_user_id TEXT;
CREATE UNIQUE INDEX accounts_auth_user ON accounts(auth_user_id) WHERE auth_user_id IS NOT NULL;

-- Migrate every existing saved password account into Better Auth's user table
-- using its stable account ID and a non-routable stand-in address so existing
-- passwords, recovery codes, passkeys, seats and saved libraries keep working.
INSERT OR IGNORE INTO "user" ("id", "name", "email", "emailVerified", "image", "createdAt", "updatedAt")
SELECT
  id,
  name,
  lower(id) || '@legacy.invalid',
  0,
  NULL,
  strftime('%Y-%m-%dT%H:%M:%fZ', created / 1000.0, 'unixepoch'),
  strftime('%Y-%m-%dT%H:%M:%fZ', created / 1000.0, 'unixepoch')
FROM accounts
WHERE password IS NOT NULL;

UPDATE accounts
SET auth_user_id = id
WHERE password IS NOT NULL AND auth_user_id IS NULL;

-- Migrate previously registered WebAuthn passkeys into Better Auth's passkey
-- table (converting base64url COSE public keys to standard base64) so existing
-- passkey holders sign in directly through Better Auth without re-enrolling.
INSERT OR IGNORE INTO "passkey" (
  "id", "name", "publicKey", "userId", "credentialID",
  "counter", "deviceType", "backedUp", "transports", "createdAt", "aaguid"
)
SELECT
  'legacy_' || p.id,
  'Saved passkey',
  replace(replace(p.public_key, '-', '+'), '_', '/') || substr('===', 1, (4 - length(p.public_key) % 4) % 4),
  a.auth_user_id,
  p.id,
  p.counter,
  'multiDevice',
  1,
  'internal',
  strftime('%Y-%m-%dT%H:%M:%fZ', p.created / 1000.0, 'unixepoch'),
  NULL
FROM passkeys p
JOIN accounts a ON a.id = p.user_id
WHERE a.auth_user_id IS NOT NULL;
