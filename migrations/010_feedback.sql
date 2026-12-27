-- Bandytojų pastabos apie pačią svetainę
CREATE TABLE feedback (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  task text NOT NULL DEFAULT '',
  body text NOT NULL,
  page text NOT NULL DEFAULT '',
  device text NOT NULL DEFAULT '',
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feedback_open_idx ON feedback (created_at DESC) WHERE NOT done;
