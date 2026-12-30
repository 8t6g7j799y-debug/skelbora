-- Dingusi, sugadinta arba neatsiimta siunta. Tokį ginčą sprendžia administracija, ne pardavėjas.
ALTER TABLE orders ADD COLUMN claim text CHECK (claim IN ('lost','damaged','returned'));
ALTER TABLE orders ADD COLUMN late_told boolean NOT NULL DEFAULT false;
-- Grąžinimo siunta: pardavėjas pasirenka paštomatą, pirkėjas gauna etiketę, o jos kaina atimama iš grąžinamos sumos.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_return_state_check;
ALTER TABLE orders ADD CONSTRAINT orders_return_state_check CHECK (return_state IN ('requested','sent','contested'));
ALTER TABLE orders ADD COLUMN return_locker text;
ALTER TABLE orders ADD COLUMN return_by timestamptz;
CREATE INDEX orders_return_by_idx ON orders (return_by) WHERE return_by IS NOT NULL;
CREATE TABLE return_shipments (
  order_id uuid PRIMARY KEY REFERENCES orders(id),
  provider text NOT NULL,
  provider_ref text NOT NULL,
  carrier text NOT NULL,
  tracking text NOT NULL,
  cost_cents integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','in_transit','delivered')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  UNIQUE (provider, provider_ref)
);
ALTER TABLE payments ADD COLUMN return_cents integer NOT NULL DEFAULT 0 CHECK (return_cents >= 0 AND return_cents < amount_cents);
-- Pardavėjo sąskaita su platforma: + kompensacija už dingusią siuntą, − skola po pralaimėto banko ginčo.
CREATE TABLE seller_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES users(id),
  order_id uuid NOT NULL REFERENCES orders(id),
  kind text NOT NULL CHECK (kind IN ('parcel','chargeback')),
  cents integer NOT NULL CHECK (cents > 0),
  left_cents integer NOT NULL CHECK (left_cents >= 0 AND left_cents <= cents),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  reason text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  last_error text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz,
  UNIQUE (order_id, kind)
);
CREATE INDEX adjustments_open_idx ON seller_adjustments (seller_id) WHERE status = 'open';
-- Kiek iš šio pervedimo sulaikyta skolai. NULL – dar neskaičiuota.
ALTER TABLE payments ADD COLUMN withheld_cents integer CHECK (withheld_cents >= 0 AND withheld_cents <= payout_cents);
-- Sąskaitos faktūros. Numeris suteikiamas toje pačioje transakcijoje, todėl tarpų nebūna. Išrašytos nekeičiamos.
CREATE TABLE invoice_counters (series text PRIMARY KEY, last integer NOT NULL DEFAULT 0);
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series text NOT NULL,
  number integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('invoice','credit')),
  order_id uuid NOT NULL REFERENCES orders(id),
  credits uuid REFERENCES invoices(id),
  issued_at timestamptz NOT NULL DEFAULT now(),
  seller jsonb NOT NULL,
  buyer_name text NOT NULL,
  lines jsonb NOT NULL,
  vat_rate numeric(5,2) NOT NULL,
  net_cents integer NOT NULL,
  vat_cents integer NOT NULL,
  total_cents integer NOT NULL,
  UNIQUE (series, number),
  UNIQUE (order_id, kind),
  CHECK (net_cents + vat_cents = total_cents)
);
CREATE INDEX invoices_issued_idx ON invoices (issued_at);
CREATE FUNCTION invoices_locked() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Išrašytos sąskaitos keisti negalima.'; END $$;
CREATE TRIGGER invoices_locked BEFORE UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION invoices_locked();
