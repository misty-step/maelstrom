-- One editable rating per registered account after the player finishes a public draft.
CREATE TABLE set_ratings (
  world_id TEXT NOT NULL REFERENCES worlds(id),
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),
  PRIMARY KEY (world_id,user_id)
) STRICT;
