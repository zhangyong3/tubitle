CREATE TABLE practice_attempt (
  id VARCHAR(191) NOT NULL PRIMARY KEY,
  user_id VARCHAR(191) NOT NULL,
  record_id VARCHAR(191) NOT NULL,
  result VARCHAR(191) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL,
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE,
  FOREIGN KEY (record_id) REFERENCES learning_record(id) ON DELETE CASCADE,
  INDEX idx_practice_attempt_user_created (user_id, created_at),
  INDEX idx_practice_attempt_record (record_id)
);
