CREATE TABLE notifications (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL,
  link text NOT NULL DEFAULT '',
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_idx ON notifications (user_id, id DESC);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES users(id),
  listing_id uuid REFERENCES listings(id),
  user_id uuid REFERENCES users(id),
  reason text NOT NULL,
  detail text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','upheld','dismissed')),
  resolution text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(listing_id, user_id) = 1)
);
CREATE UNIQUE INDEX reports_listing_once ON reports (reporter_id, listing_id) WHERE status = 'open' AND listing_id IS NOT NULL;
CREATE UNIQUE INDEX reports_user_once ON reports (reporter_id, user_id) WHERE status = 'open' AND user_id IS NOT NULL;

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL,
  target text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Audito žurnalas tik pildomas: įrašų pakeisti ar ištrinti negalima.
CREATE FUNCTION audit_readonly() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'audit_log yra tik pildomas'; END $$;
CREATE TRIGGER audit_log_readonly BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_readonly();
