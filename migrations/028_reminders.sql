-- Kada pardavėjui priminta apie neatsakytą pirkėjo klausimą: primename tik kartą.
ALTER TABLE conversations ADD COLUMN reminded_at timestamptz;
CREATE INDEX conversations_wait_idx ON conversations (last_at) WHERE reminded_at IS NULL;
