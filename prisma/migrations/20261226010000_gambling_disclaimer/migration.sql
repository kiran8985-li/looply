-- A betting or gambling tenant keeps the conservative wording.
--
-- CLAUDE.md section 1 calls this mandatory, and the domain already refuses to change it. This is
-- the second half of that rule (section 6: enforced in the domain AND the database), because the
-- cost of getting it wrong is not a broken page — it is a gambling venue advertising an incentive
-- to play on a card the regulator may read.
--
-- Any row already holding something else is corrected first, so the constraint can be trusted
-- from the moment it exists rather than only for rows written after it.
UPDATE "organisations"
   SET "disclaimer" = 'Visit record only. Not a redeemable ticket.'
 WHERE "sector" = 'gambling_betting'
   AND "disclaimer" <> 'Visit record only. Not a redeemable ticket.';

ALTER TABLE "organisations" ADD CONSTRAINT "gambling_keeps_the_standard_disclaimer"
  CHECK (
    "sector" <> 'gambling_betting'
    OR "disclaimer" = 'Visit record only. Not a redeemable ticket.'
  );
