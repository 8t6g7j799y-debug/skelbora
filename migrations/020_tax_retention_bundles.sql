-- Amžius: kada žmogus patvirtino, kad jam yra 18.
ALTER TABLE users ADD COLUMN adult_at timestamptz;
-- Nuolaida perkant kelias to paties pardavėjo prekes, procentais.
ALTER TABLE users ADD COLUMN bundle_two int NOT NULL DEFAULT 0 CHECK (bundle_two BETWEEN 0 AND 50);
ALTER TABLE users ADD COLUMN bundle_more int NOT NULL DEFAULT 0 CHECK (bundle_more BETWEEN 0 AND 50);
-- Pardavėjo duomenys mokesčių ataskaitai (DAC7). data užšifruota tuo pačiu SECRET_KEY kaip dviejų žingsnių raktai.
CREATE TABLE tax_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Prašymas pateikti duomenis, du priminimai ir pervedimų sustabdymas.
CREATE TABLE tax_notices (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  year int NOT NULL,
  asked_at timestamptz NOT NULL DEFAULT now(),
  first_at timestamptz,
  second_at timestamptz,
  blocked_at timestamptz,
  told_at timestamptz,
  PRIMARY KEY (user_id, year)
);
CREATE INDEX tax_notices_blocked ON tax_notices (user_id) WHERE blocked_at IS NOT NULL;
CREATE INDEX order_events_done ON order_events (created_at) WHERE status = 'completed';
-- Filtrai pagal miestą ir kainą.
CREATE INDEX listings_city_idx ON listings (fold_lt(city) text_pattern_ops, price_cents) WHERE status = 'active';
CREATE INDEX listings_cat_price_idx ON listings (category, price_cents, id) WHERE status = 'active';
CREATE INDEX conversations_last_idx ON conversations (last_at);
