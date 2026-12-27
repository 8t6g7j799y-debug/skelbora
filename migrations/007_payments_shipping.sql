-- Užsakymo suma ir ar jį būtina apmokėti platformoje fiksuojami užsakymo metu.
ALTER TABLE orders ADD COLUMN shipping_cents integer NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0);
ALTER TABLE orders ADD COLUMN pay_required boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN locker_id text;

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  provider text NOT NULL,
  provider_ref text,
  checkout_url text,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  fee_cents integer NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),       -- platformos komisinis
  payout_cents integer NOT NULL CHECK (payout_cents >= 0),           -- tenka pardavėjui
  currency text NOT NULL DEFAULT 'EUR',
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','paid','release_pending','released','refund_pending','refunded','failed')),
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_ref)
);
-- Vienas užsakymas negali būti apmokėtas du kartus.
CREATE UNIQUE INDEX payments_one_live ON payments (order_id) WHERE status IN ('created','paid','release_pending','released');
CREATE INDEX payments_order_idx ON payments (order_id, created_at DESC);
CREATE INDEX payments_due_idx ON payments (next_at) WHERE status IN ('release_pending','refund_pending');
-- Kiekvienas tiekėjo pranešimas apdorojamas tik kartą.
CREATE TABLE webhook_events (
  provider text NOT NULL, event_id text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, event_id)
);

CREATE TABLE shipments (
  order_id uuid PRIMARY KEY REFERENCES orders(id),
  provider text NOT NULL,
  provider_ref text NOT NULL,
  carrier text NOT NULL,
  tracking text NOT NULL,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','in_transit','delivered')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_ref)
);

ALTER TABLE messages ADD COLUMN image text;
CREATE TABLE listing_views (
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  day date NOT NULL,
  views integer NOT NULL DEFAULT 0,
  PRIMARY KEY (listing_id, day)
);
