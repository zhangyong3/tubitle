CREATE TABLE ai_allowance (
  id text PRIMARY KEY NOT NULL,
  used integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0
);
CREATE TABLE ai_guest_analysis (
  id text PRIMARY KEY NOT NULL,
  guest text NOT NULL,
  day text NOT NULL,
  created_at integer NOT NULL,
  input_hash text NOT NULL,
  result text
);
CREATE INDEX idx_ai_guest_day ON ai_guest_analysis (guest, day);
CREATE TABLE ai_pro_trial (
  user_id text PRIMARY KEY NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  grant_id text NOT NULL,
  ends_at timestamp NOT NULL
);
