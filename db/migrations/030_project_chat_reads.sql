-- 030: Store per-message read receipts; see odd/tasks/project-chat-inbox.md (S2).
CREATE TABLE IF NOT EXISTS project_chat_reads (
  message_id INTEGER NOT NULL REFERENCES project_chat_messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, user_id)
);
