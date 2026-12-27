-- Pranešimai telefone. Prenumerata priklauso nuo prisijungimo: atsijungus arba pakeitus slaptažodį ji dingsta.
CREATE TABLE push_subs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_hash text NOT NULL UNIQUE REFERENCES sessions(token_hash) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subs_user_idx ON push_subs (user_id);
CREATE TABLE push_outbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  link text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Serverio paties susikurtos reikšmės (pranešimų raktai, užšifruoti SECRET_KEY)
CREATE TABLE app_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);
