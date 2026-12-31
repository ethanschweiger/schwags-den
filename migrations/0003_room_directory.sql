-- The host directory includes closed poker tables, ordered by recent activity.
DROP INDEX IF EXISTS rooms_open_poker;
CREATE INDEX IF NOT EXISTS rooms_recent ON rooms(touched DESC, code);
