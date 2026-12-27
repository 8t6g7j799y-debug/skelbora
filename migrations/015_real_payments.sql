-- Tikri mokėjimai: pardavėjo sąskaita pas partnerį ir banko ginčai.
CREATE TABLE payout_accounts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL,
  ref text NOT NULL,
  ready boolean NOT NULL DEFAULT false,      -- partneris patvirtino tapatybę, pervesti galima
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, ref)
);
ALTER TABLE payments ADD COLUMN provider_charge text;   -- mokėjimo numeris, kurį mini banko ginčas
ALTER TABLE payments ADD COLUMN chargeback text CHECK (chargeback IN ('open', 'won', 'lost'));
ALTER TABLE payments ADD COLUMN part_refunded boolean NOT NULL DEFAULT false;   -- dalinis grąžinimas jau atliktas
UPDATE payments SET part_refunded=true WHERE refund_cents > 0 AND status='released';
CREATE UNIQUE INDEX payments_charge ON payments (provider, provider_charge) WHERE provider_charge IS NOT NULL;
ALTER TABLE payments DROP CONSTRAINT payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('created','paid','release_pending','released','refund_pending','refunded','failed','lost'));
