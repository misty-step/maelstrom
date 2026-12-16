-- A one-way receipt per seat and completed round prevents duplicate responses.
-- Keep notes out of rooms, snapshots, generation traces and exported editions.
CREATE TABLE duel_feedback (
  receipt TEXT PRIMARY KEY NOT NULL CHECK(length(receipt)=64),
  day TEXT NOT NULL,
  world_id TEXT NOT NULL REFERENCES worlds(id),
  seats INTEGER NOT NULL CHECK(seats BETWEEN 2 AND 8),
  round INTEGER NOT NULL CHECK(round BETWEEN 1 AND 3),
  experience TEXT NOT NULL CHECK(experience IN ('smooth','slow','confusing')),
  note TEXT NOT NULL CHECK(length(note)<=500)
) STRICT;
CREATE INDEX recent_feedback ON duel_feedback(day DESC);
