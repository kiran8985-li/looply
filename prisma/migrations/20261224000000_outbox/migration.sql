-- CreateEnum
CREATE TYPE "outbox_status" AS ENUM ('pending', 'done', 'failed');

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "dedupe_key" TEXT,
    "payload" JSONB NOT NULL,
    "status" "outbox_status" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outbox_events_status_available_at_idx" ON "outbox_events"("status", "available_at");

-- CreateIndex
CREATE INDEX "outbox_events_type_status_idx" ON "outbox_events"("type", "status");


-- At most one PENDING event per dedupe key.
--
-- Ten stamps on one card in a day should queue one Wallet push, not ten. A partial unique index
-- is what makes that true no matter how the enqueue is written — the same shape as the
-- one-stamp-per-day index.
CREATE UNIQUE INDEX "outbox_one_pending_per_key"
  ON "outbox_events" ("dedupe_key")
  WHERE "status" = 'pending' AND "dedupe_key" IS NOT NULL;

ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_attempts_not_negative" CHECK ("attempts" >= 0);

-- A finished event has a finish time; a pending one does not.
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_pending_is_unfinished"
  CHECK (("status" = 'pending') = ("processed_at" IS NULL));

-- Carry across the Wallet pushes already waiting, so nothing queued is lost on upgrade.
INSERT INTO "outbox_events" ("id", "type", "dedupe_key", "payload", "status", "attempts",
                             "available_at", "last_error", "created_at")
SELECT gen_random_uuid(),
       'wallet.sync',
       'wallet.sync:' || f."card_id" || ':' || f."wallet",
       jsonb_build_object('cardId', f."card_id", 'wallet', f."wallet"),
       'pending',
       f."attempts",
       now(),
       f."last_error",
       f."created_at"
  FROM "wallet_sync_failures" f;

-- The wallet-specific queue is replaced by the general one.
DROP TABLE "wallet_sync_failures";
