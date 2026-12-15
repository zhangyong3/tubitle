CREATE TABLE IF NOT EXISTS invite_code (
  id varchar(191) PRIMARY KEY,
  code varchar(191) NOT NULL UNIQUE,
  max_uses int NOT NULL DEFAULT 1,
  used_count int NOT NULL DEFAULT 0,
  trial_days int NOT NULL DEFAULT 15,
  note varchar(500) DEFAULT '',
  created_by varchar(191),
  expires_at timestamp NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES `user`(id)
);

CREATE TABLE IF NOT EXISTS user_invite (
  id varchar(191) PRIMARY KEY,
  user_id varchar(191) NOT NULL,
  invite_code_id varchar(191) NOT NULL,
  activated_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  trial_ends_at timestamp NOT NULL,
  FOREIGN KEY (user_id) REFERENCES `user`(id),
  FOREIGN KEY (invite_code_id) REFERENCES invite_code(id),
  INDEX idx_user_invite_user (user_id),
  INDEX idx_user_invite_code (invite_code_id)
);

ALTER TABLE invite_code ADD COLUMN purpose varchar(191) NOT NULL DEFAULT 'registration';
ALTER TABLE invite_code ADD COLUMN bonus_credits int NOT NULL DEFAULT 0;
ALTER TABLE invite_code ADD COLUMN disabled_at timestamp NULL;

CREATE TABLE beta_redemption (
  user_id varchar(191) PRIMARY KEY,
  invite_code_id varchar(191) NOT NULL,
  grant_id varchar(191) NOT NULL,
  bonus_credits int NOT NULL,
  redeemed_at timestamp NOT NULL,
  pro_ends_at timestamp NOT NULL,
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE,
  FOREIGN KEY (invite_code_id) REFERENCES invite_code(id),
  INDEX idx_beta_redemption_code (invite_code_id)
);
