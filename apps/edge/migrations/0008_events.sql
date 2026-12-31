-- What lienzo did in a hosted session: how long its start, its commands and its
-- edits took, what went wrong, and what a person reported. `n` tells apart two
-- events of one millisecond.
CREATE TABLE events (
  session TEXT NOT NULL,
  at INTEGER NOT NULL,
  n INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  ms INTEGER,
  text TEXT,
  PRIMARY KEY (session, at, n)
);
CREATE INDEX events_at ON events (at);
