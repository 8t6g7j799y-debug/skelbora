-- Sumažintos nuotraukos sąrašams. NULL – dar nebandyta, '' – sumažinti nepavyko, rodoma pilna.
ALTER TABLE listing_images ADD COLUMN thumb text;
CREATE INDEX listing_images_no_thumb ON listing_images (created_at) WHERE thumb IS NULL;

-- Abipusiai atsiliepimai: vertinamas ir pardavėjas, ir pirkėjas.
ALTER TABLE reviews RENAME COLUMN seller_id TO subject_id;
ALTER TABLE reviews ADD COLUMN about text NOT NULL DEFAULT 'seller' CHECK (about IN ('seller', 'buyer'));
ALTER TABLE reviews DROP CONSTRAINT reviews_order_id_key;
ALTER TABLE reviews ADD CONSTRAINT reviews_order_about_key UNIQUE (order_id, about);
