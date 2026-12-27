-- Prekių savybės, galiojimas, nuotraukų tvarka
ALTER TABLE listings ADD COLUMN attrs jsonb NOT NULL DEFAULT '{}';
ALTER TABLE listings ADD COLUMN expires_at timestamptz NOT NULL DEFAULT now() + interval '60 days';
ALTER TABLE listings ADD COLUMN price_notified_at timestamptz;
ALTER TABLE listings ADD COLUMN removal_reason text; -- užpildyta tik jei pašalino administracija
CREATE INDEX listings_expiry_idx ON listings (expires_at) WHERE status = 'active';
CREATE INDEX listings_price_idx ON listings (price_cents) WHERE status = 'active';
ALTER TABLE listing_images ADD COLUMN position integer NOT NULL DEFAULT 0;

CREATE TABLE saved_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query text NOT NULL,
  label text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, query)
);
CREATE INDEX saved_searches_due_idx ON saved_searches (checked_at);

CREATE TABLE blocks (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_id),
  CHECK (user_id <> blocked_id)
);

-- Apeliacijos dėl pašalinto skelbimo (listing_id) arba apribotos paskyros (listing_id IS NULL)
CREATE TABLE appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  listing_id uuid REFERENCES listings(id),
  body text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','rejected')),
  resolution text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX appeals_listing_open ON appeals (listing_id) WHERE status = 'open' AND listing_id IS NOT NULL;
CREATE UNIQUE INDEX appeals_user_open ON appeals (user_id) WHERE status = 'open' AND listing_id IS NULL;

-- Dviejų žingsnių prisijungimas
ALTER TABLE users ADD COLUMN totp_secret text;
ALTER TABLE users ADD COLUMN totp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN totp_last_step bigint NOT NULL DEFAULT 0;
CREATE TABLE recovery_codes (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  PRIMARY KEY (user_id, code_hash)
);

-- El. pašto keitimas
ALTER TABLE email_tokens DROP CONSTRAINT email_tokens_kind_check;
ALTER TABLE email_tokens ADD CONSTRAINT email_tokens_kind_check CHECK (kind IN ('verify','reset','email'));
ALTER TABLE email_tokens ADD COLUMN new_email text;
