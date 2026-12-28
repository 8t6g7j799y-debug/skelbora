-- Kainos derybos matomos pokalbyje: tokias žinutes įrašo sistema, veikiant siūlančiajam ar atsakančiajam.
ALTER TABLE messages ADD COLUMN kind text NOT NULL DEFAULT 'text' CHECK (kind IN ('text','offer'));
