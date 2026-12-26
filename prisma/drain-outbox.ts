/**
 * Work through the outbox once, from a terminal or a scheduler.
 *
 * Safe to run alongside another drain: claimed rows are locked, so two runs take different work.
 */

import { existsSync } from "node:fs";
import { drainOutbox } from "../src/domain/services/wallet-push";
import { getContainer } from "../src/config/container";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

async function main() {
  const c = getContainer();
  const swept = await c.rateLimiter.sweep();
  if (swept > 0) console.log(`Swept ${swept} expired rate-limit window(s).`);
  const result = await drainOutbox(
    { cards: c.cards, wallets: c.wallets, outbox: c.outbox, clock: c.clock },
    200,
  );
  const counts = await c.outbox.counts(c.clock.now());
  console.log(
    `Outbox: ${result.claimed} claimed, ${result.done} done, ${result.retrying} to retry, ` +
      `${result.gaveUp} given up.`,
  );
  console.log(`Waiting: ${counts.pending} pending (${counts.dueNow} due now), ${counts.failed} failed.`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
