CREATE TABLE channel_subscription (
  user_id varchar(191) NOT NULL,
  channel_id varchar(191) NOT NULL,
  title text NOT NULL,
  avatar text NOT NULL,
  created_at timestamp NOT NULL,
  PRIMARY KEY (user_id, channel_id),
  FOREIGN KEY (user_id) REFERENCES `user`(id) ON DELETE CASCADE
);
