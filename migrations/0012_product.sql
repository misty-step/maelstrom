-- Contact text stays here. Only the originating account sees its replies.
CREATE TABLE support_requests (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 topic TEXT NOT NULL CHECK(topic IN ('help','bug','feedback')),
 message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 2000),
 created INTEGER NOT NULL, reply TEXT, replied INTEGER,
 CHECK((reply IS NULL)=(replied IS NULL))
) STRICT;
CREATE INDEX support_owner ON support_requests(owner,created DESC);
CREATE INDEX support_inbox ON support_requests(replied,created);

-- The product feed has no identity, table code, prompt, URL or free text.
-- A new random series joins the phases of just one game.
CREATE TABLE product_events (
 id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
 at INTEGER NOT NULL DEFAULT (unixepoch()*1000),
 event TEXT NOT NULL, series TEXT, mode TEXT,
 exported INTEGER, reported INTEGER
) STRICT;
CREATE INDEX event_time ON product_events(at);
CREATE INDEX outbox ON product_events(exported,at);
CREATE TABLE product_checks (
 service TEXT PRIMARY KEY, checked INTEGER NOT NULL, outcome TEXT NOT NULL
) STRICT;

CREATE TRIGGER new_game AFTER INSERT ON rooms
WHEN json_extract(new.setup,'$.playthrough') IS NOT NULL BEGIN
 INSERT INTO product_events(at,event,series,mode)
 VALUES(new.updated,'table_opened',json_extract(new.setup,'$.playthrough'),coalesce(json_extract(new.state,'$.format'),'draft'));
 INSERT INTO product_events(at,event,series,mode)
 SELECT new.updated,'game_'||new.phase,json_extract(new.setup,'$.playthrough'),coalesce(json_extract(new.state,'$.format'),'draft')
 WHERE new.phase<>'lobby';
END;
CREATE TRIGGER change_phase AFTER UPDATE OF phase ON rooms
WHEN old.phase<>new.phase AND json_extract(new.setup,'$.playthrough') IS NOT NULL BEGIN
 INSERT INTO product_events(at,event,series,mode)
 VALUES(new.updated,'game_'||new.phase,json_extract(new.setup,'$.playthrough'),coalesce(json_extract(new.state,'$.format'),'draft'));
END;
CREATE TRIGGER checkout_started AFTER INSERT ON purchases BEGIN
 INSERT INTO product_events(event) VALUES('checkout_started');
END;
CREATE TRIGGER checkout_ended AFTER UPDATE ON purchases
WHEN old.paid IS NULL AND old.expired IS NULL AND (new.paid IS NOT NULL OR new.expired IS NOT NULL) BEGIN
 INSERT INTO product_events(event) VALUES(CASE WHEN new.paid IS NOT NULL THEN 'purchase_paid' ELSE 'checkout_expired' END);
END;
CREATE TRIGGER print_failed AFTER INSERT ON failed_commissions BEGIN
 INSERT INTO product_events(event) VALUES('commission_failed');
END;
CREATE TRIGGER contacted AFTER INSERT ON support_requests BEGIN
 INSERT INTO product_events(event) VALUES('support_received');
END;
CREATE TRIGGER player_feedback AFTER INSERT ON duel_feedback BEGIN
 INSERT INTO product_events(event) VALUES('duel_'||new.experience);
END;
