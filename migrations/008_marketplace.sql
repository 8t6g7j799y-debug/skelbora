ALTER TABLE users DROP CONSTRAINT users_seller_type_check;
ALTER TABLE users ADD CONSTRAINT users_seller_type_check CHECK (seller_type IN ('private','self_employed','farmer','company'));

ALTER TABLE listings ADD COLUMN sub text;
ALTER TABLE listings DROP CONSTRAINT listings_price_cents_check;
ALTER TABLE listings ADD CONSTRAINT listings_price_cents_check CHECK (price_cents BETWEEN 0 AND 1000000000);
ALTER TABLE listings ADD COLUMN stock integer NOT NULL DEFAULT 1 CHECK (stock BETWEEN 0 AND 100000);
ALTER TABLE listings ADD COLUMN multi boolean NOT NULL DEFAULT false;      -- parduodama po kelis vienetus
ALTER TABLE listings ADD COLUMN allow_offers boolean NOT NULL DEFAULT true;
UPDATE listings SET stock=0 WHERE status IN ('reserved','sold');
CREATE INDEX listings_sub_idx ON listings (category, sub, created_at DESC) WHERE status='active';

ALTER TABLE orders ADD COLUMN quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0);
-- Kiekį nuo šiol saugo listings.stock >= 0: jis mažinamas užrakinus skelbimą, todėl parduoti daugiau nei turima neįmanoma.
DROP INDEX orders_one_deal_per_listing;
CREATE INDEX orders_listing_idx ON orders (listing_id, status);

CREATE TABLE offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id),
  buyer_id uuid NOT NULL REFERENCES users(id),
  seller_id uuid NOT NULL REFERENCES users(id),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','countered','accepted','declined','withdrawn','expired','used')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (buyer_id <> seller_id)
);
CREATE UNIQUE INDEX offers_one_open ON offers (listing_id, buyer_id) WHERE status IN ('pending','countered','accepted');
CREATE INDEX offers_buyer_idx ON offers (buyer_id, updated_at DESC);
CREATE INDEX offers_seller_idx ON offers (seller_id, updated_at DESC);

CREATE TABLE cart_items (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 999),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE shops (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  about text NOT NULL,
  field text NOT NULL,
  website text NOT NULL DEFAULT '',
  logo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE follows (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES shops(user_id) ON DELETE CASCADE,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, shop_id)
);
CREATE INDEX follows_shop_idx ON follows (shop_id);
CREATE INDEX follows_due_idx ON follows (checked_at);
