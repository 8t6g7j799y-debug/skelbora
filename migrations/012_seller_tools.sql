-- Atostogų režimas: pažymimi tik tie skelbimai, kuriuos paslėpė pats režimas, kad grįžus būtų parodyti būtent jie.
ALTER TABLE users ADD COLUMN away_since timestamptz;
ALTER TABLE listings ADD COLUMN away boolean NOT NULL DEFAULT false;
CREATE INDEX listings_away ON listings (seller_id) WHERE away;
CREATE INDEX favorites_listing ON favorites (listing_id);
