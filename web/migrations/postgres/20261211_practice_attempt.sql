CREATE TABLE IF NOT EXISTS practice_attempt (
  id TEXT NOT NULL PRIMARY KEY,
  user_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL,
  FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE,
  FOREIGN KEY (record_id) REFERENCES learning_record(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_practice_attempt_user_created ON practice_attempt (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_practice_attempt_record ON practice_attempt (record_id);
