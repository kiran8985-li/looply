-- AlterTable
ALTER TABLE "venues" ADD COLUMN     "country_code" TEXT NOT NULL DEFAULT 'GB';


-- Two letters, upper case. Google rejects anything else, and the error it gives back is not one
-- a venue manager could act on, so the database refuses it here instead.
ALTER TABLE "venues" ADD CONSTRAINT "country_code_is_two_letters"
  CHECK ("country_code" ~ '^[A-Z]{2}$');
