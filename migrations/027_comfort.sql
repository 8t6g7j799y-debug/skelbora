-- Mano dydžiai: pagal juos žmogui rodomi tinkami drabužiai ir avalynė.
ALTER TABLE users ADD COLUMN sizes jsonb NOT NULL DEFAULT '{}';
-- Iki 3 nuotraukų prie atsiliepimo.
ALTER TABLE reviews ADD COLUMN images text[] NOT NULL DEFAULT '{}' CHECK (cardinality(images) <= 3);
