DROP INDEX listings_cat_idx;
CREATE INDEX listings_new_idx ON listings (created_at DESC, id) WHERE status = 'active';
CREATE INDEX listings_cat_idx ON listings (category, created_at DESC, id) WHERE status = 'active';
