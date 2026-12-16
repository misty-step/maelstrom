-- Freeze redirect parameters before the first Stripe call. NULL denotes a
-- pre-upgrade session. New sessions use '' for solo or a validated room code.
ALTER TABLE purchases ADD COLUMN return_table TEXT
  CHECK (return_table IS NULL OR return_table = '' OR
         (length(return_table)=6 AND return_table NOT GLOB '*[^A-Z2-9]*'));

-- Stripe keeps the card. A verified payment binds its Customer to exactly one
-- existing player, regardless of a later change to the player's login or name.
CREATE TABLE stripe_customers (
  owner TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id),
  customer TEXT UNIQUE NOT NULL CHECK(customer GLOB 'cus_*'),
  first_purchase TEXT UNIQUE NOT NULL REFERENCES purchases(id)
) STRICT;

-- Keep the checkout return on the same one of the two supported origins.
ALTER TABLE purchases ADD COLUMN return_legacy INTEGER NOT NULL DEFAULT 0
  CHECK(return_legacy IN (0,1));

-- Give a host time at Checkout. Its next lobby heartbeat releases this hold.
ALTER TABLE seats ADD COLUMN checkout_until INTEGER NOT NULL DEFAULT 0;
