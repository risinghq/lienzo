-- What a session's container ran for. `seen` is the last time it was known to
-- run, and `ended` is when it stopped. Both stay empty for a share, which has no
-- container.
ALTER TABLE sessions ADD COLUMN seen INTEGER;
ALTER TABLE sessions ADD COLUMN ended INTEGER;

-- The path of the session's canvas, once it runs, and the branch a proposal
-- targets. A session opened from the API has no branch.
ALTER TABLE sessions ADD COLUMN canvas TEXT;
ALTER TABLE sessions ADD COLUMN base TEXT;
