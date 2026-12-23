-- Each venue keeps its own calendar day.
--
-- "One stamp per calendar day" is the core rule, and until now it was measured in Europe/London
-- for every venue on the platform. For a venue abroad that rolls the day over at the wrong hour
-- every single day — quietly, with no error.
--
-- Existing rows default to Europe/London, which is what they were already being measured in, so
-- no venue's behaviour changes on this migration.
ALTER TABLE "venues" ADD COLUMN "time_zone" TEXT NOT NULL DEFAULT 'Europe/London';
