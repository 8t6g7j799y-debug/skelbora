-- Skelbimų tikrinimo eilė. Skelbimas lieka matomas, administratorius tik gauna sąrašą, į ką pažiūrėti.
ALTER TABLE listings ADD COLUMN review_flags jsonb NOT NULL DEFAULT '[]';   -- [{ k: ženklas, listing: susijęs skelbimas }]
ALTER TABLE listings ADD COLUMN review_ok text[] NOT NULL DEFAULT '{}';     -- ženklai, kuriuos administratorius jau pripažino tinkamais
ALTER TABLE listings ADD COLUMN queued_at timestamptz;
CREATE INDEX listings_queue_idx ON listings (queued_at) WHERE queued_at IS NOT NULL;
CREATE INDEX listings_same_text_idx ON listings (md5(description));

ALTER TABLE listing_images ADD COLUMN phash bit(64);                        -- nuotraukos „piršto atspaudas“ kopijoms rasti
ALTER TABLE listing_images ADD COLUMN seen boolean NOT NULL DEFAULT false;  -- administratorius peržiūrėjo
CREATE INDEX listing_images_unseen_idx ON listing_images (created_at) WHERE NOT seen;

-- Jautrių veiksmų ribojimas, bendras visiems serverio procesams. Adresai ir paštai laikomi tik kaip maišos.
CREATE UNLOGGED TABLE rate_hits (
  key text PRIMARY KEY,
  n int NOT NULL,
  until timestamptz NOT NULL
);
CREATE INDEX rate_hits_until_idx ON rate_hits (until);
