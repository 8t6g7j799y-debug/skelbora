-- Tiesioginis pirkimas: pirkėjas moka apsaugos mokestį, o neapmokėjus, neišsiuntus ar tylint terminai baigiasi patys.
ALTER TABLE orders ADD COLUMN protection_cents integer NOT NULL DEFAULT 0 CHECK (protection_cents >= 0);
ALTER TABLE orders ADD COLUMN pay_by timestamptz;       -- iki kada apmokėti
ALTER TABLE orders ADD COLUMN ship_by timestamptz;      -- iki kada išsiųsti
ALTER TABLE orders ADD COLUMN complete_by timestamptz;  -- kada pinigai pervedami, jei pirkėjas nieko nepraneša
ALTER TABLE orders ADD COLUMN ship_reminded boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN extend_days integer CHECK (extend_days IN (3, 5));
ALTER TABLE orders ADD COLUMN extend_state text CHECK (extend_state IN ('asked', 'yes', 'no'));
ALTER TABLE orders ADD COLUMN return_state text CHECK (return_state IN ('requested', 'sent'));
ALTER TABLE orders ADD COLUMN return_tracking text NOT NULL DEFAULT '';
CREATE INDEX orders_deadlines ON orders (status) WHERE status IN ('accepted', 'shipped');
