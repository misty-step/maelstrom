-- Existing accounts opt in by creating a code. Its plaintext never enters D1.
ALTER TABLE accounts ADD COLUMN recovery_digest TEXT
  CHECK (recovery_digest IS NULL OR (password IS NOT NULL AND length(recovery_digest) = 64));
