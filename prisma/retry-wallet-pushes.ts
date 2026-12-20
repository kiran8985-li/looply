/**
 * Catch-up for Wallet pushes that failed even after their retries (see
 * src/domain/services/wallet-push.ts). Safe to run as often as you like: each pass is rebuilt
 * from the database, and a card that is already up to date just gets the same state again.
 *
 *   pnpm wallet:retry
 */

import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

async function main() {
  // Imported after the env files are loaded, because the container reads the environment.
  const { getContainer } = await import("../src/config/container");
  const { retryFailedWalletPushes } = await import("../src/domain/services/wallet-push");
  const c = getContainer();
  const result = await retryFailedWalletPushes({
    cards: c.cards,
    wallets: c.wallets,
    walletSync: c.walletSync,
    clock: c.clock,
  });
  console.log(
    `Wallet catch-up: ${result.attempted} tried, ${result.succeeded} caught up, ` +
      `${result.failed} still failing, ${result.dropped} dropped.`,
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
