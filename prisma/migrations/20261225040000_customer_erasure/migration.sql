-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "erased_at" TIMESTAMPTZ(3),
ALTER COLUMN "mobile" DROP NOT NULL;


-- Erasure, enforced where it cannot be forgotten.
--
-- A row that has been erased holds no name and no number. A row that has not been erased holds
-- both. Written as a constraint rather than left to the service, because a half-done erasure —
-- the flag set, the mobile still there — is exactly the failure that matters, and it is the
-- kind a future call site introduces by accident.
--
-- '(erased)' must stay in step with ERASED_NAME in src/domain/erasure.ts. A test asserts it.
ALTER TABLE "customers" ADD CONSTRAINT "erased_customers_hold_nothing"
  CHECK (
    ("erased_at" IS NULL AND "mobile" IS NOT NULL AND "full_name" <> '(erased)')
    OR
    ("erased_at" IS NOT NULL AND "mobile" IS NULL AND "full_name" = '(erased)')
  );

-- Erasure does not run backwards.
--
-- Nothing in the app offers an undo, but "nothing offers it" is not the same as "it cannot
-- happen". A row that has been emptied has nothing to restore from, so a later write clearing
-- the flag would leave a customer who is neither erased nor identified: a card belonging to
-- '(erased)' that the system believes is a live person. Refused outright.
CREATE OR REPLACE FUNCTION looply_erasure_is_final() RETURNS trigger AS $$
BEGIN
  IF OLD."erased_at" IS NOT NULL AND NEW."erased_at" IS NULL THEN
    RAISE EXCEPTION 'looply: a customer who has been erased cannot be un-erased';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "erasure_is_final"
  BEFORE UPDATE ON "customers"
  FOR EACH ROW EXECUTE FUNCTION looply_erasure_is_final();
