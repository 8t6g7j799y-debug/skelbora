-- Pretenzija kurjeriui dėl siuntos, kurios nuostolį padengė platforma.
CREATE TABLE courier_claims (
  order_id uuid PRIMARY KEY REFERENCES orders(id),
  loss_cents integer NOT NULL CHECK (loss_cents > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','sent','paid','denied')),
  got_cents integer NOT NULL DEFAULT 0 CHECK (got_cents >= 0),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  done_at timestamptz,
  CHECK ((status = 'paid') = (got_cents > 0))
);
INSERT INTO courier_claims (order_id, loss_cents, created_at)
  SELECT o.id, a.cents + o.shipping_cents, a.created_at FROM seller_adjustments a JOIN orders o ON o.id=a.order_id WHERE a.kind='parcel';
-- Mokesčių inspekcijai teikti failai. docs užšifruota: pardavėjas → { ref, body }. Pagal tai sudaromi pataisymai.
CREATE TABLE tax_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('new','fix','none')),
  ref text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','accepted','rejected')),
  sellers integer NOT NULL,
  docs text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX tax_reports_year_idx ON tax_reports (year, created_at);
