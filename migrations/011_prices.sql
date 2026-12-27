-- Kainų istorija: kad sumažinta kaina būtų lyginama su tikra mažiausia ankstesne kaina.
CREATE TABLE listing_prices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price_cents integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX listing_prices_listing ON listing_prices (listing_id, id);
INSERT INTO listing_prices (listing_id, price_cents) SELECT id, price_cents FROM listings;
CREATE FUNCTION log_listing_price() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.price_cents <> OLD.price_cents THEN
    INSERT INTO listing_prices (listing_id, price_cents, created_at) VALUES (NEW.id, NEW.price_cents, clock_timestamp());
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER listing_price_log AFTER INSERT OR UPDATE OF price_cents ON listings FOR EACH ROW EXECUTE FUNCTION log_listing_price();
