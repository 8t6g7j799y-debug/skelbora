-- Nebaigti skelbimai: saugomi paskyroje, todėl tęsti galima ir kitame įrenginyje.
CREATE TABLE drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  form jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX drafts_user_idx ON drafts (user_id, updated_at DESC);
CREATE INDEX drafts_old_idx ON drafts (updated_at);
-- Paskelbus nuotraukos perkeliamos į listing_images, failai lieka tie patys.
CREATE TABLE draft_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
  file text NOT NULL,
  thumb text,
  phash bit(64),
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX draft_images_idx ON draft_images (draft_id, position);
