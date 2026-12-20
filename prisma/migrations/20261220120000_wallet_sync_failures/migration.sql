-- CreateTable
CREATE TABLE "wallet_sync_failures" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "wallet" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "last_error" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_sync_failures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "wallet_sync_failures_last_attempt_at_idx" ON "wallet_sync_failures"("last_attempt_at");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_sync_failures_card_id_wallet_key" ON "wallet_sync_failures"("card_id", "wallet");

-- AddForeignKey
ALTER TABLE "wallet_sync_failures" ADD CONSTRAINT "wallet_sync_failures_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

