-- Synthetic visitors (Simulacra walkthroughs, QA probes) stay labelled so they never count as people.
ALTER TABLE product_events ADD COLUMN traffic TEXT CHECK(traffic IN ('simulacra','qa'));

DROP TRIGGER new_game;
CREATE TRIGGER new_game AFTER INSERT ON rooms
WHEN json_extract(new.setup,'$.playthrough') IS NOT NULL BEGIN
 INSERT INTO product_events(at,event,series,mode,traffic)
 VALUES(new.updated,'table_opened',json_extract(new.setup,'$.playthrough'),coalesce(json_extract(new.state,'$.format'),'draft'),
  CASE WHEN json_extract(new.setup,'$.traffic') IN ('simulacra','qa') THEN json_extract(new.setup,'$.traffic') END);
 INSERT INTO product_events(at,event,series,mode,traffic)
 SELECT new.updated,'game_'||new.phase,json_extract(new.setup,'$.playthrough'),coalesce(json_extract(new.state,'$.format'),'draft'),
  CASE WHEN json_extract(new.setup,'$.traffic') IN ('simulacra','qa') THEN json_extract(new.setup,'$.traffic') END
 WHERE new.phase<>'lobby';
END;
DROP TRIGGER change_phase;
CREATE TRIGGER change_phase AFTER UPDATE OF phase ON rooms
WHEN old.phase<>new.phase AND json_extract(new.setup,'$.playthrough') IS NOT NULL BEGIN
 INSERT INTO product_events(at,event,series,mode,traffic)
 VALUES(new.updated,'game_'||new.phase,json_extract(new.setup,'$.playthrough'),coalesce(json_extract(new.state,'$.format'),'draft'),
  CASE WHEN json_extract(new.setup,'$.traffic') IN ('simulacra','qa') THEN json_extract(new.setup,'$.traffic') END);
END;
