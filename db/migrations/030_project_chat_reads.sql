-- 030: Store each viewer's read position; see odd/tasks/project-chat-inbox.md (S2).
CREATE TABLE IF NOT EXISTS project_chat_reads (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id INTEGER NOT NULL CHECK (last_read_message_id > 0),
  PRIMARY KEY (project_id, user_id)
);
