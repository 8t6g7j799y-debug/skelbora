-- Taisyklių versijos. NULL – paskyra sukurta ne per registraciją (pvz., pavyzdiniai duomenys), '' – dar neklausta.
ALTER TABLE users ADD COLUMN terms_version text;
UPDATE users SET terms_version = '';
CREATE TABLE terms_accepted (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, version)
);
-- Pašto dėžutė, kuri laiškų nebepriima.
ALTER TABLE users ADD COLUMN email_bad_at timestamptz;
-- Pagalbos užklausos. Rašyti gali ir neprisijungęs.
CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  email text NOT NULL,
  topic text NOT NULL,
  body text NOT NULL,
  reply text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);
CREATE INDEX support_open_idx ON support_tickets (created_at) WHERE status = 'open';
ALTER TABLE email_outbox ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE email_outbox ADD COLUMN reply_to text NOT NULL DEFAULT '';
-- Siuntos dydis ir gavėjo telefonas kurjeriui.
ALTER TABLE listings ADD COLUMN parcel text CHECK (parcel IN ('s','m','l','xl'));
UPDATE listings SET parcel = 'm' WHERE delivery && ARRAY['locker','courier'];
ALTER TABLE orders ADD COLUMN parcel text CHECK (parcel IN ('s','m','l','xl'));
ALTER TABLE orders ADD COLUMN phone text NOT NULL DEFAULT '';
ALTER TABLE shipments ADD COLUMN checked_at timestamptz;
-- Kasdienis sutikrinimas su mokėjimų partneriu.
ALTER TABLE payments ADD COLUMN checked_at timestamptz;
ALTER TABLE payments ADD COLUMN mismatch text NOT NULL DEFAULT '';
CREATE INDEX payments_mismatch_idx ON payments (updated_at) WHERE mismatch <> '';
