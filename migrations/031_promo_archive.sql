-- Pardavėjo pasiūlymas tiems, kas įsiminė prekę. Kol žmogus nesutiko, pardavėjas nemato, kas jis.
ALTER TABLE offers ADD COLUMN promo boolean NOT NULL DEFAULT false;
ALTER TABLE listings ADD COLUMN promo_at timestamptz;
-- Archyvuotas pokalbis grįžta į sąrašą, kai tik jame atsiranda naujesnė žinutė.
ALTER TABLE conversations ADD COLUMN buyer_archived_at timestamptz, ADD COLUMN seller_archived_at timestamptz;
