-- Vienas užsakymas gali turėti kelias to paties pardavėjo prekes ir vieną siuntą.
CREATE TABLE order_items (
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id),
  title text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_cents integer NOT NULL CHECK (unit_cents >= 0),
  PRIMARY KEY (order_id, listing_id)
);
CREATE INDEX order_items_listing_idx ON order_items (listing_id);
INSERT INTO order_items (order_id, listing_id, title, quantity, unit_cents) SELECT id, listing_id, title, quantity, price_cents / quantity FROM orders;
-- Dublius nuo šiol tikrina createOrder, laikydamas užrakintus visus skelbimus.
DROP INDEX orders_one_open_per_buyer;

-- Verslininko duomenys, kuriuos pirkėjas turi matyti prieš sudarydamas sutartį
ALTER TABLE users ADD COLUMN business_address text NOT NULL DEFAULT '';
-- Pardavėjo statusas fiksuojamas užsakymo metu: nuo jo priklauso pirkėjo teisės.
ALTER TABLE orders ADD COLUMN seller_type text NOT NULL DEFAULT 'private';
UPDATE orders o SET seller_type=u.seller_type FROM users u WHERE u.id=o.seller_id;

-- Sutarties atsisakymas (CK 6.228-10 str. 11–16 d.)
CREATE TABLE withdrawals (
  order_id uuid PRIMARY KEY REFERENCES orders(id),
  full_name text NOT NULL,
  email text NOT NULL,
  statement text NOT NULL,
  status text NOT NULL DEFAULT 'declared' CHECK (status IN ('declared','settled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
