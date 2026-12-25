-- CreateEnum
CREATE TYPE "consent_method" AS ENUM ('self', 'venue_tablet');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "consent_method" "consent_method" NOT NULL DEFAULT 'self',
ADD COLUMN     "registered_by_staff_id" UUID;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_registered_by_staff_id_fkey" FOREIGN KEY ("registered_by_staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A self-registration must never name a staff member: nobody was serving them, so naming
-- someone would be inventing a witness. True for ever, so a plain constraint holds it.
ALTER TABLE "customers" ADD CONSTRAINT "self_consent_names_nobody"
  CHECK ("consent_method" = 'venue_tablet' OR "registered_by_staff_id" IS NULL);

-- A tablet agreement must name the staff member who was serving — but only when it is WRITTEN.
--
-- This cannot be a plain constraint. A staff member who leaves is deleted and the reference is
-- set to null, and a constraint would then refuse to let them go: a leaver could never be
-- removed because they once stood at a counter. What matters is that the claim was true when it
-- was made, so the rule runs at insert and the record survives the person.
CREATE OR REPLACE FUNCTION looply_consent_names_who_took_it() RETURNS trigger AS $$
BEGIN
  IF NEW."consent_method" = 'venue_tablet' AND NEW."registered_by_staff_id" IS NULL THEN
    RAISE EXCEPTION 'looply: an agreement taken on the tablet must name the staff member serving';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "consent_names_who_took_it"
  BEFORE INSERT ON "customers"
  FOR EACH ROW EXECUTE FUNCTION looply_consent_names_who_took_it();
