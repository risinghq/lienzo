-- Whether the login is one of the team's people, who may run hosted sessions.
-- Each sign-in asks GitHub again. Everyone who signed in before this was.
ALTER TABLE users ADD COLUMN member INTEGER NOT NULL DEFAULT 0;
UPDATE users SET member = 1;
