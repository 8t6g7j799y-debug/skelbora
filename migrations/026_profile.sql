-- Žmogaus profilis: nuotrauka, trumpas prisistatymas ir kada paskutinį kartą naudojosi svetaine.
ALTER TABLE users
  ADD COLUMN avatar text,
  ADD COLUMN about text NOT NULL DEFAULT '',
  ADD COLUMN seen_at timestamptz;
-- Sekti galima bet kurį pardavėją, ne tik turintį parduotuvę.
ALTER TABLE follows DROP CONSTRAINT follows_shop_id_fkey;
ALTER TABLE follows ADD CONSTRAINT follows_shop_id_fkey FOREIGN KEY (shop_id) REFERENCES users(id) ON DELETE CASCADE;
