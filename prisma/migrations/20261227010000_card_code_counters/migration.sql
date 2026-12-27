-- CreateTable
CREATE TABLE "card_code_counters" (
    "prefix" TEXT NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "card_code_counters_pkey" PRIMARY KEY ("prefix")
);


-- Start each prefix above whatever it has already handed out, so no existing card's code can
-- be issued a second time. Without this, every venue's next customer would collide with its
-- own first one.
INSERT INTO "card_code_counters" ("prefix", "used")
SELECT split_part("public_code", '-', 1) AS prefix,
       MAX(CAST(split_part("public_code", '-', 2) AS INTEGER)) AS used
  FROM "cards"
 WHERE "public_code" ~ '^[A-Z]{3}-[0-9]{4}$'
 GROUP BY split_part("public_code", '-', 1)
    ON CONFLICT ("prefix") DO NOTHING;
