-- Tenancy: an organisation above venues. One paying customer of the platform per row.
--
-- The backfill deliberately creates ONE ORGANISATION PER EXISTING VENUE rather than folding
-- every venue into a single tenant. Merging two businesses into one tenant would let each see
-- the other's customers, which is the one failure this table exists to prevent. A chain that
-- wants its branches under one organisation can be merged afterwards, deliberately.

CREATE TABLE "organisations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "disclaimer" TEXT NOT NULL DEFAULT 'Visit record only. Not a redeemable ticket.',
    "brand_ink" TEXT NOT NULL DEFAULT '#1c2a4a',
    "brand_accent" TEXT NOT NULL DEFAULT '#f5b000',
    "logo_uri" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organisations_slug_key" ON "organisations"("slug");

ALTER TABLE "venues" ADD COLUMN "organisation_id" UUID;
ALTER TABLE "staff" ADD COLUMN "organisation_id" UUID;

-- One organisation per existing venue, taking its name and slug.
INSERT INTO "organisations" ("id", "name", "slug", "created_at")
SELECT gen_random_uuid(), v."name", v."slug", v."created_at" FROM "venues" v;

UPDATE "venues" v
   SET "organisation_id" = o."id"
  FROM "organisations" o
 WHERE o."slug" = v."slug";

UPDATE "staff" s
   SET "organisation_id" = v."organisation_id"
  FROM "venues" v
 WHERE v."id" = s."venue_id";

ALTER TABLE "venues" ALTER COLUMN "organisation_id" SET NOT NULL;
ALTER TABLE "staff" ALTER COLUMN "organisation_id" SET NOT NULL;

CREATE INDEX "venues_organisation_id_idx" ON "venues"("organisation_id");
CREATE INDEX "staff_organisation_id_idx" ON "staff"("organisation_id");

ALTER TABLE "venues" ADD CONSTRAINT "venues_organisation_id_fkey"
  FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff" ADD CONSTRAINT "staff_organisation_id_fkey"
  FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A staff member's organisation must be the one that owns their venue. Without this, a row could
-- be written that reads one tenant's dashboard while belonging to another.
CREATE OR REPLACE FUNCTION "looply_staff_matches_venue_organisation"() RETURNS trigger AS $$
DECLARE
  venue_org UUID;
BEGIN
  SELECT "organisation_id" INTO venue_org FROM "venues" WHERE "id" = NEW."venue_id";
  IF venue_org IS NULL THEN
    RAISE EXCEPTION 'looply: staff % references a venue that does not exist', NEW."id";
  END IF;
  IF venue_org <> NEW."organisation_id" THEN
    RAISE EXCEPTION 'looply: staff % belongs to organisation % but their venue belongs to %',
      NEW."id", NEW."organisation_id", venue_org
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "staff_matches_venue_organisation"
  BEFORE INSERT OR UPDATE OF "organisation_id", "venue_id" ON "staff"
  FOR EACH ROW EXECUTE FUNCTION "looply_staff_matches_venue_organisation"();
