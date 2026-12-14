-- Merge when green: JSON of the arm (method, armed_at, state, dropped); NULL = never armed.
ALTER TABLE pull_requests ADD COLUMN merge_when_green TEXT;
