-- What a session opens: the project and the commit. Its page starts the
-- container, so the page has to find them after the button was pressed. A
-- session from the API names neither.
ALTER TABLE sessions ADD COLUMN project TEXT;
ALTER TABLE sessions ADD COLUMN sha TEXT;

-- Why the canvas did not start, for the session's page to say.
ALTER TABLE sessions ADD COLUMN failure TEXT;

CREATE INDEX sessions_project ON sessions (project);
