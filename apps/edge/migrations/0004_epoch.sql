-- A claim to a host carries the epoch it was issued in. Revoking the host
-- raises the epoch, and every claim of an older one stops opening it.
ALTER TABLE sessions ADD COLUMN epoch INTEGER NOT NULL DEFAULT 0;
