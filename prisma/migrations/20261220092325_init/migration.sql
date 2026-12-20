-- CreateEnum
CREATE TYPE "card_status" AS ENUM ('active', 'completed', 'expired');

-- CreateEnum
CREATE TYPE "visit_status" AS ENUM ('pending', 'approved', 'rejected', 'voided');

-- CreateEnum
CREATE TYPE "visit_source" AS ENUM ('nfc', 'qr', 'staff_scan', 'registration');

-- CreateEnum
CREATE TYPE "staff_role" AS ENUM ('staff', 'manager');

-- CreateTable
CREATE TABLE "venues" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "venues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" UUID NOT NULL,
    "venue_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "stamp_count" INTEGER NOT NULL DEFAULT 6,
    "stamp_labels" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cards" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "public_code" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" "card_status" NOT NULL DEFAULT 'active',
    "stamps" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visits" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "source" "visit_source" NOT NULL,
    "status" "visit_status" NOT NULL DEFAULT 'pending',
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(3),
    "approved_date" DATE,
    "staff_id" UUID,
    "id_checked" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,

    CONSTRAINT "visits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL,
    "auth_user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "staff_role" NOT NULL DEFAULT 'staff',
    "venue_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apple_devices" (
    "device_library_id" TEXT NOT NULL,
    "push_token" TEXT NOT NULL,
    "card_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "apple_devices_pkey" PRIMARY KEY ("device_library_id","card_id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "staff_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "venues_slug_key" ON "venues"("slug");

-- CreateIndex
CREATE INDEX "campaigns_venue_id_idx" ON "campaigns"("venue_id");

-- CreateIndex
CREATE INDEX "customers_mobile_idx" ON "customers"("mobile");

-- CreateIndex
CREATE UNIQUE INDEX "cards_public_code_key" ON "cards"("public_code");

-- CreateIndex
CREATE UNIQUE INDEX "cards_token_key" ON "cards"("token");

-- CreateIndex
CREATE INDEX "cards_campaign_id_idx" ON "cards"("campaign_id");

-- CreateIndex
CREATE UNIQUE INDEX "cards_customer_id_campaign_id_key" ON "cards"("customer_id", "campaign_id");

-- CreateIndex
CREATE INDEX "visits_card_id_requested_at_idx" ON "visits"("card_id", "requested_at");

-- CreateIndex
CREATE INDEX "visits_status_requested_at_idx" ON "visits"("status", "requested_at");

-- CreateIndex
CREATE UNIQUE INDEX "staff_auth_user_id_key" ON "staff"("auth_user_id");

-- CreateIndex
CREATE INDEX "staff_venue_id_idx" ON "staff"("venue_id");

-- CreateIndex
CREATE INDEX "apple_devices_card_id_idx" ON "apple_devices"("card_id");

-- CreateIndex
CREATE INDEX "audit_log_at_idx" ON "audit_log"("at");

-- CreateIndex
CREATE INDEX "audit_log_staff_id_at_idx" ON "audit_log"("staff_id", "at");

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visits" ADD CONSTRAINT "visits_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff" ADD CONSTRAINT "staff_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "apple_devices" ADD CONSTRAINT "apple_devices_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Business rules enforced in the database, not only in the code.
-- See CLAUDE.md section 6. The code may be wrong; these must still hold.
-- ---------------------------------------------------------------------------

-- Rule 2: at most one approved visit per card per calendar day (Europe/London).
-- approved_date is the London date, written in the same transaction as the approval.
CREATE UNIQUE INDEX "visits_one_approved_per_card_per_london_day"
  ON "visits" ("card_id", "approved_date")
  WHERE "status" = 'approved';

-- An approved visit must carry its London date and its decision time; a pending one must not.
ALTER TABLE "visits" ADD CONSTRAINT "visits_approved_has_date"
  CHECK (("status" <> 'approved') OR ("approved_date" IS NOT NULL AND "decided_at" IS NOT NULL));

ALTER TABLE "visits" ADD CONSTRAINT "visits_pending_has_no_decision"
  CHECK (("status" <> 'pending') OR ("decided_at" IS NULL AND "approved_date" IS NULL AND "staff_id" IS NULL));

-- Rule 6: voiding needs a reason.
ALTER TABLE "visits" ADD CONSTRAINT "visits_voided_has_reason"
  CHECK (("status" <> 'voided') OR ("reason" IS NOT NULL AND length(btrim("reason")) > 0));

-- Rule 3: stamps never go below zero.
ALTER TABLE "cards" ADD CONSTRAINT "cards_stamps_not_negative" CHECK ("stamps" >= 0);

-- Campaigns run forwards and have a positive stamp count.
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_dates_in_order" CHECK ("ends_at" > "starts_at");
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_stamp_count_positive" CHECK ("stamp_count" > 0);

-- Rule 3 (cross-table): stamps never exceed the campaign's stamp_count. A CHECK cannot read
-- another table, so this is a trigger.
CREATE OR REPLACE FUNCTION "looply_cards_stamps_within_campaign"() RETURNS trigger AS $$
DECLARE
  max_stamps integer;
BEGIN
  SELECT "stamp_count" INTO max_stamps FROM "campaigns" WHERE "id" = NEW."campaign_id";
  IF max_stamps IS NULL THEN
    RAISE EXCEPTION 'looply: card % references a campaign that does not exist', NEW."id";
  END IF;
  IF NEW."stamps" > max_stamps THEN
    RAISE EXCEPTION 'looply: card % would hold % stamps, campaign allows %',
      NEW."id", NEW."stamps", max_stamps
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "cards_stamps_within_campaign"
  BEFORE INSERT OR UPDATE OF "stamps", "campaign_id" ON "cards"
  FOR EACH ROW EXECUTE FUNCTION "looply_cards_stamps_within_campaign"();

-- Rule 4 (cross-table): no approval before starts_at or after ends_at.
CREATE OR REPLACE FUNCTION "looply_visits_within_campaign_dates"() RETURNS trigger AS $$
DECLARE
  window_start timestamptz;
  window_end   timestamptz;
BEGIN
  IF NEW."status" <> 'approved' THEN
    RETURN NEW;
  END IF;
  SELECT c."starts_at", c."ends_at" INTO window_start, window_end
    FROM "cards" ca JOIN "campaigns" c ON c."id" = ca."campaign_id"
    WHERE ca."id" = NEW."card_id";
  IF window_start IS NULL THEN
    RAISE EXCEPTION 'looply: visit % references a card that does not exist', NEW."id";
  END IF;
  IF NEW."decided_at" < window_start OR NEW."decided_at" > window_end THEN
    RAISE EXCEPTION 'looply: approval at % falls outside the campaign window % to %',
      NEW."decided_at", window_start, window_end
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "visits_within_campaign_dates"
  BEFORE INSERT OR UPDATE OF "status", "decided_at" ON "visits"
  FOR EACH ROW EXECUTE FUNCTION "looply_visits_within_campaign_dates"();
