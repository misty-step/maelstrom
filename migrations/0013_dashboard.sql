-- Private dashboard membership follows a saved account, never its display name.
-- Only a separate, player-bound studio_sessions ticket can authorize spending.
CREATE TABLE dashboard_access (
 user_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
) STRICT;
