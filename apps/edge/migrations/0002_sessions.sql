-- A hosted session's readable host label, its container id and who opened it.
-- The label is not a secret; the owner decides who may open the host.
CREATE TABLE sessions (
  label TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  owner TEXT,
  created INTEGER NOT NULL
);
