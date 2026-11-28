CREATE TABLE users (
  login TEXT PRIMARY KEY,
  github_id INTEGER NOT NULL,
  created INTEGER NOT NULL
);

-- A CLI token is shown once. Only its SHA-256 is kept.
CREATE TABLE tokens (
  hash TEXT PRIMARY KEY,
  login TEXT NOT NULL REFERENCES users (login),
  label TEXT NOT NULL,
  created INTEGER NOT NULL,
  last_used INTEGER
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users (login),
  repo TEXT NOT NULL,
  root TEXT NOT NULL,
  config TEXT NOT NULL,
  created INTEGER NOT NULL,
  UNIQUE (owner, repo, root)
);
