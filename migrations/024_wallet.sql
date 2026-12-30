-- Pardavėjo balansas: užbaigus užsakymą pinigai lieka jo sąskaitoje pas partnerį, į banką išmokami pardavėjui paprašius.
ALTER TABLE payout_accounts ADD COLUMN held boolean NOT NULL DEFAULT false;     -- partneris pats į banką neišmoka
ALTER TABLE payments ADD COLUMN wallet_at timestamptz;                          -- kada suma pateko į balansą
ALTER TABLE seller_adjustments ADD COLUMN wallet_at timestamptz;
CREATE TABLE payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  provider text NOT NULL,
  cents integer NOT NULL CHECK (cents > 0),
  auto boolean NOT NULL DEFAULT false,          -- išmokėta be prašymo, nes baigėsi laikymo terminas
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','sent','paid','failed')),
  provider_ref text,
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);
CREATE UNIQUE INDEX payouts_one_open_idx ON payouts (user_id) WHERE status = 'new';
CREATE INDEX payouts_user_idx ON payouts (user_id, created_at DESC);
CREATE INDEX payouts_todo_idx ON payouts (next_at) WHERE status = 'new';
CREATE INDEX payouts_check_idx ON payouts (checked_at) WHERE status IN ('sent','paid');
