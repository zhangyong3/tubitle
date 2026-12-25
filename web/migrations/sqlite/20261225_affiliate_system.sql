-- Affiliate program tables for Tubitle (SQLite / Cloudflare D1)

CREATE TABLE IF NOT EXISTS affiliate_partner (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL UNIQUE REFERENCES "user"(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  tier text NOT NULL DEFAULT 'partner',
  default_code text NOT NULL UNIQUE,
  commission_bps integer NOT NULL DEFAULT 3000,
  recurring_months integer NOT NULL DEFAULT 12,
  cookie_days integer NOT NULL DEFAULT 60,
  trial_perk_days integer NOT NULL DEFAULT 10,
  trial_fast_track integer NOT NULL DEFAULT 1,
  channel_type text NOT NULL DEFAULT '',
  channel_url text NOT NULL DEFAULT '',
  contact_info text NOT NULL DEFAULT '',
  payout_method text NOT NULL DEFAULT '',
  payout_currency text NOT NULL DEFAULT 'USD',
  payout_account_enc text,
  payout_account_mask text NOT NULL DEFAULT '',
  min_payout_cents integer NOT NULL DEFAULT 2000,
  notes text NOT NULL DEFAULT '',
  approved_at integer,
  created_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)),
  updated_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer))
);

CREATE INDEX IF NOT EXISTS idx_aff_partner_status ON affiliate_partner (status, created_at);
CREATE INDEX IF NOT EXISTS idx_aff_partner_tier ON affiliate_partner (tier);

CREATE TABLE IF NOT EXISTS affiliate_link (
  id text PRIMARY KEY NOT NULL,
  partner_id text NOT NULL REFERENCES affiliate_partner(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT '',
  target_path text NOT NULL DEFAULT '/',
  is_promo_code integer NOT NULL DEFAULT 1,
  disabled_at integer,
  created_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer))
);

CREATE INDEX IF NOT EXISTS idx_aff_link_partner ON affiliate_link (partner_id);

CREATE TABLE IF NOT EXISTS affiliate_click_daily (
  partner_id text NOT NULL REFERENCES affiliate_partner(id) ON DELETE CASCADE,
  link_id text NOT NULL REFERENCES affiliate_link(id) ON DELETE CASCADE,
  day text NOT NULL,
  clicks integer NOT NULL DEFAULT 0,
  PRIMARY KEY (link_id, day)
);

CREATE INDEX IF NOT EXISTS idx_aff_click_partner_day ON affiliate_click_daily (partner_id, day);

CREATE TABLE IF NOT EXISTS affiliate_attribution (
  user_id text PRIMARY KEY NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  partner_id text NOT NULL REFERENCES affiliate_partner(id) ON DELETE CASCADE,
  link_id text REFERENCES affiliate_link(id) ON DELETE SET NULL,
  code text NOT NULL DEFAULT '',
  attribution_type text NOT NULL,
  sub_id text NOT NULL DEFAULT '',
  landing_path text NOT NULL DEFAULT '',
  first_paid_at integer,
  commission_until integer,
  attributed_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer))
);

CREATE INDEX IF NOT EXISTS idx_aff_attr_partner ON affiliate_attribution (partner_id, attributed_at);

CREATE TABLE IF NOT EXISTS affiliate_payout (
  id text PRIMARY KEY NOT NULL,
  payout_no text NOT NULL UNIQUE,
  partner_id text NOT NULL REFERENCES affiliate_partner(id) ON DELETE CASCADE,
  period_label text NOT NULL,
  amount_usd_cents integer NOT NULL,
  payout_currency text NOT NULL DEFAULT 'USD',
  fx_rate_micros integer NOT NULL DEFAULT 1000000,
  payout_minor integer NOT NULL,
  fee_minor integer NOT NULL DEFAULT 0,
  payout_method text NOT NULL,
  payout_account_mask text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  external_ref text NOT NULL DEFAULT '',
  paid_at integer,
  operator_id text,
  note text NOT NULL DEFAULT '',
  created_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)),
  updated_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer))
);

CREATE INDEX IF NOT EXISTS idx_aff_payout_partner ON affiliate_payout (partner_id, created_at);
CREATE INDEX IF NOT EXISTS idx_aff_payout_status ON affiliate_payout (status, created_at);

CREATE TABLE IF NOT EXISTS affiliate_commission (
  id text PRIMARY KEY NOT NULL,
  partner_id text NOT NULL REFERENCES affiliate_partner(id) ON DELETE CASCADE,
  buyer_user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  order_no text NOT NULL,
  entry_type text NOT NULL,
  product_id text NOT NULL DEFAULT '',
  gross_cents integer NOT NULL,
  fee_deduct_cents integer NOT NULL DEFAULT 0,
  net_base_cents integer NOT NULL,
  commission_bps integer NOT NULL,
  commission_cents integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  matured_at integer NOT NULL,
  payout_id text REFERENCES affiliate_payout(id) ON DELETE SET NULL,
  void_reason text NOT NULL DEFAULT '',
  created_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)),
  updated_at integer NOT NULL DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_aff_comm_order_entry ON affiliate_commission (order_no, entry_type);
CREATE INDEX IF NOT EXISTS idx_aff_comm_partner_status ON affiliate_commission (partner_id, status, matured_at);
CREATE INDEX IF NOT EXISTS idx_aff_comm_buyer ON affiliate_commission (buyer_user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_aff_comm_payout ON affiliate_commission (payout_id);
