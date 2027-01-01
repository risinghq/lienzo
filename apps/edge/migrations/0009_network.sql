-- The hosts the project's owner lets its sessions reach, as a JSON list. Apart
-- from `config`, which agents and a repository's own lienzo.json can set.
ALTER TABLE projects ADD COLUMN hosts TEXT NOT NULL DEFAULT '[]';
