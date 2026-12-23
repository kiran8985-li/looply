-- CreateEnum
CREATE TYPE "ledger_kind" AS ENUM ('stamp', 'reversal', 'redemption');

-- CreateTable
CREATE TABLE "stamp_ledger" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "kind" "ledger_kind" NOT NULL,
    "visit_id" UUID,
    "redemption_id" UUID,
    "staff_id" UUID,
    "local_date" DATE,
    "reason" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stamp_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stamp_ledger_card_id_at_idx" ON "stamp_ledger"("card_id", "at");

-- CreateIndex
CREATE INDEX "stamp_ledger_at_idx" ON "stamp_ledger"("at");

-- AddForeignKey
ALTER TABLE "stamp_ledger" ADD CONSTRAINT "stamp_ledger_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stamp_ledger" ADD CONSTRAINT "stamp_ledger_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- The ledger is the record of what happened. Three things make that true in the
-- database rather than only in the code.
-- ---------------------------------------------------------------------------

-- 1. Backfill from what already exists, so no card's history starts blank.
--    Approved visits become +1 entries in the order they were decided; rewards already handed
--    over become the negative entry that spent the card. The running balance is computed as we
--    go, so the result reads exactly as it would have if the ledger had always been there.
WITH movements AS (
  SELECT v."card_id",
         1 AS delta,
         'stamp'::"ledger_kind" AS kind,
         v."id" AS visit_id,
         NULL::uuid AS redemption_id,
         v."staff_id",
         v."approved_date" AS local_date,
         COALESCE(v."decided_at", v."requested_at") AS at
    FROM "visits" v
   WHERE v."status" = 'approved'
  UNION ALL
  SELECT r."card_id",
         -r."stamps_used",
         'redemption'::"ledger_kind",
         NULL::uuid,
         r."id",
         r."staff_id",
         NULL::date,
         r."redeemed_at"
    FROM "redemptions" r
),
ordered AS (
  SELECT *,
         SUM(delta) OVER (PARTITION BY "card_id" ORDER BY at, delta DESC
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS balance_after
    FROM movements
)
INSERT INTO "stamp_ledger"
  ("id", "card_id", "delta", "balance_after", "kind", "visit_id", "redemption_id", "staff_id",
   "local_date", "reason", "at")
SELECT gen_random_uuid(), "card_id", delta, balance_after, kind, visit_id, redemption_id,
       "staff_id", local_date, NULL, at
  FROM ordered;

-- 2. Append-only: an entry may never be changed or removed. A correction is a new entry.
CREATE OR REPLACE FUNCTION "looply_ledger_is_append_only"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION
    'looply: the stamp ledger is append-only. Record a correction as a new entry with a negative delta.'
    USING ERRCODE = 'check_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stamp_ledger_no_update"
  BEFORE UPDATE ON "stamp_ledger"
  FOR EACH ROW EXECUTE FUNCTION "looply_ledger_is_append_only"();

CREATE TRIGGER "stamp_ledger_no_delete"
  BEFORE DELETE ON "stamp_ledger"
  FOR EACH ROW EXECUTE FUNCTION "looply_ledger_is_append_only"();

-- 3. The running balance has to follow from the one before it, so the column cannot drift from
--    the entries it is meant to summarise.
CREATE OR REPLACE FUNCTION "looply_ledger_balance_follows"() RETURNS trigger AS $$
DECLARE
  previous integer;
BEGIN
  SELECT "balance_after" INTO previous
    FROM "stamp_ledger"
   WHERE "card_id" = NEW."card_id"
   ORDER BY "at" DESC, "id" DESC
   LIMIT 1;

  previous := COALESCE(previous, 0);

  IF NEW."balance_after" <> previous + NEW."delta" THEN
    RAISE EXCEPTION 'looply: ledger entry claims a balance of % but % + % is %',
      NEW."balance_after", previous, NEW."delta", previous + NEW."delta"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."balance_after" < 0 THEN
    RAISE EXCEPTION 'looply: a card cannot hold a negative number of stamps'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."delta" = 0 THEN
    RAISE EXCEPTION 'looply: a ledger entry that moves nothing is not an entry'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stamp_ledger_balance_follows"
  BEFORE INSERT ON "stamp_ledger"
  FOR EACH ROW EXECUTE FUNCTION "looply_ledger_balance_follows"();
