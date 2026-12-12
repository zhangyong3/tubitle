CREATE TABLE channel_subscription (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  channel_id text NOT NULL,
  title text NOT NULL,
  avatar text NOT NULL,
  created_at timestamp NOT NULL,
  PRIMARY KEY (user_id, channel_id)
);
