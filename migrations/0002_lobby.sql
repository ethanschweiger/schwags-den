-- Match the lobby predicate so looking for an active table skips archived rooms.
CREATE INDEX IF NOT EXISTS rooms_open_poker ON rooms(code)
WHERE json_extract(state, '$.single') = 1 AND json_extract(state, '$.closed') = 0;
