/**
 * Draining the outbox: what gets done, what comes back later, and what is given up on.
 */

import { describe, expect, it, vi } from "vitest";
import { MAX_ATTEMPTS } from "@/domain/outbox";
import { drainOutbox, handleWalletSync, queueWalletSync } from "@/domain/services/wallet-push";
import { fixedClock } from "@/ports/clock";
import type { CardView, OutboxEventRow } from "@/ports/repositories";
import type { WalletProvider } from "@/ports/wallet";

const NOW = new Date("2026-12-24T12:00:00Z");

const view: CardView = {
  organisation: {
    id: "org-1",
    name: "Demo Leisure",
    slug: "demo-co",
    sector: "general",
    disclaimer: "Visit record only. Not a redeemable ticket.",
    brandInk: "#1c2a4a",
    brandAccent: "#f5b000",
    logoUri: null,
  },
  card: { id: "card-1", publicCode: "DEM-0001", status: "active", stamps: 3 },
  cardToken: "tok",
  completedAt: null,
  redemptions: [],
  campaign: {
    id: "c1",
    name: "Coffee card",
    startsAt: new Date("2026-12-01T00:00:00Z"),
    endsAt: new Date("2027-12-01T00:00:00Z"),
    stampCount: 6,
    stampLabels: ["a", "b", "c", "d", "e", "f"],
    rewardLabel: null,
    rewardExpiryDays: null,
  },
  venue: {
    id: "venue-1",
    organisationId: "org-1",
    name: "High Street",
    slug: "high-street",
    timeZone: "Europe/London",
    countryCode: "GB",
    latitude: null,
    longitude: null,
  },
  customer: { id: "cust-1", fullName: "Demo Alex", erasedAt: null },
  visits: [],
  approvedDates: ["2026-12-22", "2026-12-23", "2026-12-24"],
};

function wallet(over: Partial<WalletProvider> & { fail?: boolean } = {}): WalletProvider {
  return {
    kind: "google",
    isEnabled: () => over.isEnabled?.() ?? true,
    addToWalletUrl: async () => null,
    revokePass: async () => {},
    updatePass:
      over.updatePass ??
      (over.fail
        ? async () => {
            throw new Error("Google is down");
          }
        : async () => undefined),
  };
}

function fakes(events: OutboxEventRow[] = [], cardView: CardView | null = view) {
  const done = vi.fn(async () => undefined);
  const retryLater = vi.fn(async () => undefined);
  const giveUp = vi.fn(async () => undefined);
  const enqueue = vi.fn(async () => undefined);
  return {
    done,
    retryLater,
    giveUp,
    enqueue,
    outbox: {
      enqueue,
      claim: async () => events,
      done,
      retryLater,
      giveUp,
      counts: async () => ({ pending: 0, failed: 0, dueNow: 0 }),
    },
    cards: {
      findByCardIdAcrossTenants: async () => cardView,
    } as unknown as CardView extends never ? never : Parameters<typeof drainOutbox>[0]["cards"],
  };
}

const event = (over: Partial<OutboxEventRow> = {}): OutboxEventRow => ({
  id: "event-1",
  type: "wallet.sync",
  payload: { cardId: "card-1", wallet: "google" },
  attempts: 0,
  ...over,
});

describe("queueWalletSync", () => {
  it("queues one event per switched-on Wallet, keyed so it coalesces", async () => {
    const f = fakes();
    await queueWalletSync({ wallets: [wallet()], outbox: f.outbox }, "card-1");
    expect(f.enqueue).toHaveBeenCalledWith({
      type: "wallet.sync",
      dedupeKey: "wallet.sync:card-1:google",
      payload: { cardId: "card-1", wallet: "google" },
    });
  });

  it("queues nothing while every Wallet is off", async () => {
    const f = fakes();
    await queueWalletSync({ wallets: [wallet({ isEnabled: () => false })], outbox: f.outbox }, "c");
    expect(f.enqueue).not.toHaveBeenCalled();
  });
});

describe("handleWalletSync", () => {
  it("pushes the card's CURRENT state, not a copy from when it was queued", async () => {
    const updatePass = vi.fn(async () => undefined);
    const f = fakes();
    const out = await handleWalletSync(
      { cards: f.cards, wallets: [wallet({ updatePass })], outbox: f.outbox, clock: fixedClock(NOW) },
      { cardId: "card-1", wallet: "google" },
    );
    expect(out).toEqual({ ok: true });
    expect(updatePass).toHaveBeenCalledWith(
      expect.objectContaining({ card: expect.objectContaining({ stamps: 3 }) }),
      "Stamp 3 recorded",
    );
  });

  it("is done, not failed, when the card has gone", async () => {
    const f = fakes([], null);
    const out = await handleWalletSync(
      { cards: f.cards, wallets: [wallet()], outbox: f.outbox, clock: fixedClock(NOW) },
      { cardId: "card-1", wallet: "google" },
    );
    expect(out).toEqual({ ok: true });
  });

  it("is done when the Wallet has been switched off since it was queued", async () => {
    const f = fakes();
    const out = await handleWalletSync(
      {
        cards: f.cards,
        wallets: [wallet({ isEnabled: () => false })],
        outbox: f.outbox,
        clock: fixedClock(NOW),
      },
      { cardId: "card-1", wallet: "google" },
    );
    expect(out).toEqual({ ok: true });
  });

  it("reports a push that threw, without throwing itself", async () => {
    const f = fakes();
    const out = await handleWalletSync(
      { cards: f.cards, wallets: [wallet({ fail: true })], outbox: f.outbox, clock: fixedClock(NOW) },
      { cardId: "card-1", wallet: "google" },
    );
    expect(out).toMatchObject({ ok: false, error: "Google is down" });
  });

  it("refuses an event that names nothing useful", async () => {
    const f = fakes();
    const out = await handleWalletSync(
      { cards: f.cards, wallets: [wallet()], outbox: f.outbox, clock: fixedClock(NOW) },
      {},
    );
    expect(out).toMatchObject({ ok: false });
  });
});

describe("drainOutbox", () => {
  const deps = (f: ReturnType<typeof fakes>, w: WalletProvider[] = [wallet()]) => ({
    cards: f.cards,
    wallets: w,
    outbox: f.outbox,
    clock: fixedClock(NOW),
  });

  it("marks work done when it goes through", async () => {
    const f = fakes([event()]);
    expect(await drainOutbox(deps(f))).toMatchObject({ claimed: 1, done: 1, retrying: 0 });
    expect(f.done).toHaveBeenCalledWith("event-1", NOW);
  });

  it("schedules a retry with backoff when it fails", async () => {
    const f = fakes([event()]);
    const result = await drainOutbox(deps(f, [wallet({ fail: true })]));
    expect(result).toMatchObject({ claimed: 1, done: 0, retrying: 1, gaveUp: 0 });
    expect(f.retryLater).toHaveBeenCalledWith(
      "event-1",
      1,
      new Date("2026-12-24T12:01:00.000Z"),
      "Google is down",
    );
  });

  it("gives up rather than retrying for ever", async () => {
    const f = fakes([event({ attempts: MAX_ATTEMPTS - 1 })]);
    const result = await drainOutbox(deps(f, [wallet({ fail: true })]));
    expect(result).toMatchObject({ gaveUp: 1, retrying: 0 });
    expect(f.giveUp).toHaveBeenCalledWith("event-1", MAX_ATTEMPTS, "Google is down", NOW);
  });

  it("does not stop at the first failure", async () => {
    const f = fakes([event({ id: "a" }), event({ id: "b" }), event({ id: "c" })]);
    const result = await drainOutbox(deps(f, [wallet({ fail: true })]));
    expect(result.claimed).toBe(3);
    expect(f.retryLater).toHaveBeenCalledTimes(3);
  });

  it("retries an event of a type nobody handles, rather than losing it", async () => {
    const f = fakes([event({ type: "something.unknown" })]);
    const result = await drainOutbox(deps(f));
    expect(result).toMatchObject({ retrying: 1 });
    expect(f.retryLater).toHaveBeenCalledWith(
      "event-1",
      1,
      expect.any(Date),
      expect.stringContaining("No handler"),
    );
  });

  it("does nothing, happily, when there is nothing due", async () => {
    const f = fakes([]);
    expect(await drainOutbox(deps(f))).toEqual({ claimed: 0, done: 0, retrying: 0, gaveUp: 0 });
  });
});
