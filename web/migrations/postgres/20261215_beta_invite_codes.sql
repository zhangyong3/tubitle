ALTER TABLE invite_code ADD COLUMN purpose text NOT NULL DEFAULT 'registration';
ALTER TABLE invite_code ADD COLUMN bonus_credits integer NOT NULL DEFAULT 0;
ALTER TABLE invite_code ADD COLUMN disabled_at timestamp;

CREATE TABLE beta_redemption (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  invite_code_id text NOT NULL REFERENCES invite_code(id),
  grant_id text NOT NULL,
  bonus_credits integer NOT NULL,
  redeemed_at timestamp NOT NULL,
  pro_ends_at timestamp NOT NULL
);

CREATE INDEX idx_beta_redemption_code ON beta_redemption (invite_code_id);
