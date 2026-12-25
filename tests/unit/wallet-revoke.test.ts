/**
 * Retiring the pass of an erased customer.
 *
 * A pass sitting in somebody's Google Wallet is a copy we do not control, carrying their name.
 * Erasing our own row does not reach it, so these tests are about the instruction that does.
 */

import { describe, expect, it, vi } from "vitest";
import { walletRevokeKey } from "@/domain/outbox";
import { WALLET_REVOKE, handleWalletRevoke, queueWalletRevoke } from "@/domain/services/wallet-push";

type Enqueued = { type: string; dedupeKey: string; payload: Record<string, unknown> };

function wallet(kind: "apple" | "google", enabled = true, revoke = vi.fn(async () => {})) {
  return {
    kind,
    isEnabled: () => enabled,
    addToWalletUrl: async () => null,
    updatePass: async () => {},
    revokePass: revoke,
  };
}

describe("queueWalletRevoke", () => {
  it("queues one revoke per switched-on wallet", async () => {
    const queued: Enqueued[] = [];
    const enqueue = vi.fn(async (event: Enqueued) => {
      queued.push(event);
    });
    await queueWalletRevoke(
      { wallets: [wallet("google"), wallet("apple")], outbox: { enqueue } as never },
      "card-1",
    );
    expect(queued).toHaveLength(2);
    expect(queued[0]).toMatchObject({
      type: WALLET_REVOKE,
      dedupeKey: walletRevokeKey("card-1", "google"),
      payload: { cardId: "card-1", wallet: "google" },
    });
  });

  it("skips a wallet that is switched off", async () => {
    // It never issued a pass for this card, so it has nothing to retire.
    const enqueue = vi.fn(async () => {});
    await queueWalletRevoke(
      { wallets: [wallet("google", false)], outbox: { enqueue } as never },
      "card-1",
    );
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("uses a key that cannot collide with a sync for the same card", async () => {
    // Otherwise the outbox's one-pending-per-key index would treat "update this pass" and
    // "destroy this pass" as the same job.
    expect(walletRevokeKey("card-1", "google")).not.toBe("wallet.sync:card-1:google");
  });
});

describe("handleWalletRevoke", () => {
  it("asks the wallet to retire the pass", async () => {
    const revoke = vi.fn(async () => {});
    const result = await handleWalletRevoke({ wallets: [wallet("google", true, revoke)] }, {
      cardId: "card-1",
      wallet: "google",
    });
    expect(result).toEqual({ ok: true });
    expect(revoke).toHaveBeenCalledWith("card-1");
  });

  it("does not read the card back", async () => {
    // By design: there is no customer left to describe, and a card that reads as missing would
    // look exactly like a card that had been deleted.
    const revoke = vi.fn(async () => {});
    await handleWalletRevoke({ wallets: [wallet("google", true, revoke)] }, {
      cardId: "card-1",
      wallet: "google",
    });
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("reports a failure so the outbox retries it", async () => {
    const revoke = vi.fn(async () => {
      throw new Error("Google said no");
    });
    const result = await handleWalletRevoke({ wallets: [wallet("google", true, revoke)] }, {
      cardId: "card-1",
      wallet: "google",
    });
    expect(result).toMatchObject({ ok: false });
  });

  it("treats a wallet switched off since queueing as done", async () => {
    const result = await handleWalletRevoke({ wallets: [wallet("google", false)] }, {
      cardId: "card-1",
      wallet: "google",
    });
    expect(result).toEqual({ ok: true });
  });

  it("refuses an event with no card", async () => {
    const result = await handleWalletRevoke({ wallets: [wallet("google")] }, { wallet: "google" });
    expect(result).toMatchObject({ ok: false });
  });
});
