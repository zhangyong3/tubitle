CREATE TABLE ai_allowance (
  id varchar(191) PRIMARY KEY NOT NULL,
  used integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0
);
CREATE TABLE ai_guest_analysis (
  id varchar(191) PRIMARY KEY NOT NULL,
  guest varchar(191) NOT NULL,
  day varchar(191) NOT NULL,
  created_at integer NOT NULL,
  input_hash varchar(191) NOT NULL,
  result longtext
);
CREATE INDEX idx_ai_guest_day ON ai_guest_analysis (guest, day);
CREATE TABLE ai_pro_trial (
  user_id varchar(191) PRIMARY KEY NOT NULL,
  grant_id varchar(191) NOT NULL,
  ends_at timestamp NOT NULL,
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
);
