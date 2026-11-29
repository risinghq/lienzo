-- A shared dev server has a host like a hosted session, but no container. Its
-- kind tells the edge where to send what the host receives.
ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'session';
