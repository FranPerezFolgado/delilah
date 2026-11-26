-- Which coding agent runs a task (spec 016). All nullable: NULL = Claude.
ALTER TABLE tasks    ADD COLUMN agent        TEXT;
ALTER TABLE tasks    ADD COLUMN phase_agents TEXT;
ALTER TABLE tasks    ADD COLUMN agent_model  TEXT;
ALTER TABLE sessions ADD COLUMN agent        TEXT;
