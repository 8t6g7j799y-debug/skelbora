CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Paieška be lietuviškų diakritinių ženklų: „kėdė“ randama ir įvedus „kede“.
CREATE FUNCTION fold_lt(t text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT translate(lower(t), 'ąčęėįšųūžĄČĘĖĮŠŲŪŽ', 'aceeisuuzaceeisuuz') $$;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  name text NOT NULL,
  city text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  seller_type text NOT NULL DEFAULT 'private' CHECK (seller_type IN ('private','self_employed','company')),
  company_name text NOT NULL DEFAULT '',
  company_code text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_uq ON users (lower(email));

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  description text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  category text NOT NULL,
  condition text NOT NULL,
  city text NOT NULL,
  delivery text[] NOT NULL CHECK (cardinality(delivery) > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','reserved','hidden','sold','removed')),
  views integer NOT NULL DEFAULT 0,
  search text GENERATED ALWAYS AS (fold_lt(title || ' ' || description)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listings_feed_idx ON listings (status, created_at DESC);
CREATE INDEX listings_cat_idx ON listings (category, created_at DESC) WHERE status = 'active';
CREATE INDEX listings_seller_idx ON listings (seller_id);
CREATE INDEX listings_search_idx ON listings USING gin (search gin_trgm_ops);

CREATE TABLE listing_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  file text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX listing_images_idx ON listing_images (listing_id, created_at);

CREATE TABLE favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id),
  buyer_id uuid NOT NULL REFERENCES users(id),
  seller_id uuid NOT NULL REFERENCES users(id),
  buyer_read_at timestamptz NOT NULL DEFAULT 'epoch',
  seller_read_at timestamptz NOT NULL DEFAULT 'epoch',
  last_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, buyer_id),
  CHECK (buyer_id <> seller_id)
);
CREATE INDEX conversations_buyer_idx ON conversations (buyer_id, last_at DESC);
CREATE INDEX conversations_seller_idx ON conversations (seller_id, last_at DESC);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX messages_idx ON messages (conversation_id, created_at);
