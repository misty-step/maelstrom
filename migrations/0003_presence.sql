-- Presence belongs to this particular seat, never to an account across rooms.
-- Existing lobbies get a full heartbeat window when this rolls out.
ALTER TABLE seats ADD COLUMN last_seen INTEGER NOT NULL DEFAULT 0;
UPDATE seats SET last_seen = unixepoch() * 1000
WHERE code IN (SELECT code FROM rooms WHERE phase = 'lobby');
