-- Dalinis grąžinimas: pardavėjas siūlo sumą, pirkėjui sutikus prekė lieka jam, o likusi suma tenka pardavėjui.
ALTER TABLE orders ADD COLUMN partial_cents integer CHECK (partial_cents > 0);
ALTER TABLE orders ADD COLUMN partial_state text CHECK (partial_state IN ('offered', 'accepted', 'declined'));
ALTER TABLE payments ADD COLUMN refund_cents integer NOT NULL DEFAULT 0 CHECK (refund_cents >= 0 AND refund_cents <= amount_cents);
