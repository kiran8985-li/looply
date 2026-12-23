-- CreateEnum
CREATE TYPE "sector" AS ENUM ('general', 'gambling_betting');

-- AlterTable
ALTER TABLE "cards" ADD COLUMN     "completed_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "organisations" ADD COLUMN     "sector" "sector" NOT NULL DEFAULT 'general';

-- CreateTable
CREATE TABLE "redemptions" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "staff_id" UUID,
    "reward_label" TEXT NOT NULL,
    "stamps_used" INTEGER NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,
    "redeemed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "redemptions_redeemed_at_idx" ON "redemptions"("redeemed_at");

-- CreateIndex
CREATE UNIQUE INDEX "redemptions_card_id_completed_at_key" ON "redemptions"("card_id", "completed_at");

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A full card earns one reward, not one per time someone taps the button.
--
-- The unique index on (card_id, completed_at) is what makes that true: a second redemption of
-- the same completion is refused by the database, whatever the code or a double-tap does. It is
-- the same shape as the one-stamp-per-day index, for the same reason.
ALTER TABLE "redemptions" ADD CONSTRAINT "redemptions_stamps_used_positive" CHECK ("stamps_used" > 0);

-- A reward can only be recorded against a card that actually filled up.
CREATE OR REPLACE FUNCTION "looply_redemption_needs_a_full_card"() RETURNS trigger AS $$
DECLARE
  held integer;
  needed integer;
BEGIN
  SELECT c."stamps", ca."stamp_count" INTO held, needed
    FROM "cards" c JOIN "campaigns" ca ON ca."id" = c."campaign_id"
   WHERE c."id" = NEW."card_id";
  IF needed IS NULL THEN
    RAISE EXCEPTION 'looply: redemption % references a card that does not exist', NEW."id";
  END IF;
  IF held < needed THEN
    RAISE EXCEPTION 'looply: card % holds % of % stamps, so there is no reward to hand over',
      NEW."card_id", held, needed
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "redemption_needs_a_full_card"
  BEFORE INSERT ON "redemptions"
  FOR EACH ROW EXECUTE FUNCTION "looply_redemption_needs_a_full_card"();
