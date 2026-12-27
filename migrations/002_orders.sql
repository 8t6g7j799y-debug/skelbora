CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id),
  buyer_id uuid NOT NULL REFERENCES users(id),
  seller_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,             -- pavadinimas ir kaina užfiksuojami užsakymo metu
  price_cents integer NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN
    ('pending','accepted','shipped','completed','rejected','cancelled','disputed','resolved_buyer')),
  delivery text NOT NULL,
  address text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  shipping_carrier text,
  tracking_code text,
  dispute_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> seller_id)
);
-- Vienas pirkėjas negali turėti dviejų aktyvių to paties skelbimo užklausų.
CREATE UNIQUE INDEX orders_one_open_per_buyer ON orders (listing_id, buyer_id)
  WHERE status IN ('pending','accepted','shipped','disputed');
-- Vieno daikto negalima parduoti dviem pirkėjams.
CREATE UNIQUE INDEX orders_one_deal_per_listing ON orders (listing_id)
  WHERE status IN ('accepted','shipped','disputed','completed');
CREATE INDEX orders_buyer_idx ON orders (buyer_id, created_at DESC);
CREATE INDEX orders_seller_idx ON orders (seller_id, created_at DESC);

CREATE TABLE order_events (
  id bigserial PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id),
  status text NOT NULL,
  detail text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX order_events_idx ON order_events (order_id, id);

CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id),
  seller_id uuid NOT NULL REFERENCES users(id),
  author_id uuid NOT NULL REFERENCES users(id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '',
  reply text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_seller_idx ON reviews (seller_id, created_at DESC);
