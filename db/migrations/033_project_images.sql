-- 029 named the inline body check automatically. Allow an empty body for
-- attachment-only messages; the API requires text or at least one attachment.
ALTER TABLE project_chat_messages
  DROP CONSTRAINT project_chat_messages_body_check,
  ADD CONSTRAINT project_chat_messages_body_check CHECK (length(trim(body)) <= 4000);

CREATE TABLE project_images (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  chat_message_id INTEGER,
  purpose TEXT NOT NULL CHECK (purpose IN ('notes', 'chat')),
  mime_type TEXT NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  drive_folder_id TEXT NOT NULL,
  drive_file_id TEXT NOT NULL UNIQUE,
  upload_token_hash TEXT UNIQUE,
  upload_session_url TEXT,
  next_byte INTEGER NOT NULL DEFAULT 0 CHECK (next_byte BETWEEN 0 AND size_bytes),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((upload_token_hash IS NULL) = (upload_session_url IS NULL)),
  CHECK ((upload_token_hash IS NULL) = (next_byte = size_bytes)),
  CHECK (chat_message_id IS NULL OR (purpose = 'chat' AND upload_token_hash IS NULL)),
  FOREIGN KEY (project_id, chat_message_id) REFERENCES project_chat_messages(project_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_project_images_project_chat ON project_images(project_id, chat_message_id, id);
