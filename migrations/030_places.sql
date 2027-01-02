-- Atpažintas miestas (žr. web/js/cities.js) atstumui skaičiuoti. NULL – dar netikrinta, '' – nežinomas.
ALTER TABLE listings ADD COLUMN place text;
CREATE INDEX listings_place_idx ON listings (place, created_at DESC) WHERE status = 'active';
CREATE INDEX listings_noplace_idx ON listings (id) WHERE place IS NULL;
