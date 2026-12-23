/**
 * The decision service, with every port replaced by a fake. Proves what gets written, in what
 * order, and that a Wallet failure never undoes a stamp.
 */

import { describe, expect, it, vi } from "vitest";
import { retryFailedWalletPushes } from "@/domain/services/wallet-push";
import { approveVisit, rejectVisit, scanAndApprove, voidStamp } from "@/domain/services/decide-visit";
import { fixedClock } from "@/ports/clock";
import type { StaffMember } from "@/ports/auth";
import type { CardView } from "@/ports/repositories";
import type { WalletProvider } from "@/ports/wallet";

const NOW = new Date("2026-12-28T12:00:00Z");

const staff: StaffMember = {
  id: "staff-1",
  authUserId: "auth-1",
  name: "Demo Sam",
  email: null,
  role: "staff",
  organisationId: "org-1",
  organisationName: "Demo Leisure",
  venueId: "venue-1",
  venueSlug: "welling",
  venueName: "Welling",
  venueTimeZone: "Europe/London",
};

/** A staff member at a different business entirely. */
const otherTenantStaff: StaffMember = {
  ...staff,
  id: "staff-9",
  organisationId: "org-9",
  organisationName: "Someone Else Ltd",
  venueId: "venue-9",
};

const manager: StaffMember = { ...staff, id: "staff-2", name: "Demo Morgan", role: "manager" };

function cardView(over: Partial<CardView> = {}): CardView {
  return {
    card: { id: "card-1", publicCode: "WEL-0001", status: "active", stamps: 1 },
    cardToken: "good-token",
    completedAt: null,
    redemptions: [],
    campaign: {
      id: "campaign-1",
      name: "Festive",
      startsAt: new Date("2026-12-26T00:00:00Z"),
      endsAt: new Date("2027-01-03T23:59:59Z"),
      stampCount: 6,
      stampLabels: ["a", "b", "c", "d", "e", "f"],
    rewardLabel: null,
    rewardExpiryDays: null,
    },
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
    venue: {
      id: "venue-1",
      organisationId: "org-1",
      name: "Welling",
      slug: "welling",
      timeZone: "Europe/London",
      latitude: null,
      longitude: null,
    },
    customer: { id: "customer-1", fullName: "Demo Alex" },
    visits: [],
    approvedDates: [],
    ...over,
  };
}

function fakeDeps(over: { view?: CardView | null; visitStatus?: "pending" | "approved"; wallets?: WalletProvider[] } = {}) {
  const view = over.view === undefined ? cardView() : over.view;
  const approve = vi.fn(async () => undefined);
  const reject = vi.fn(async () => undefined);
  const voidWrite = vi.fn(async () => undefined);
  const createPending = vi.fn(async (input: { cardId: string }) => ({
    id: "visit-new",
    cardId: input.cardId,
    source: "staff_scan" as const,
    status: "pending" as const,
    requestedAt: NOW,
    decidedAt: null,
    approvedDate: null,
    staffId: null,
    idChecked: false,
    reason: null,
  }));
  const record = vi.fn(async () => undefined);
  const syncRecord = vi.fn(async () => undefined);
  const syncClear = vi.fn(async () => undefined);
  const sleep = vi.fn(async () => undefined);

  return {
    deps: {
      cards: {
        findByToken: async (token: string) => (token === "good-token" ? view : null),
        // These fakes enforce the scope exactly as the database does: a caller from another
        // organisation gets nothing, however valid the id or token they hold.
        findByTokenInTenant: async (scope: { organisationId: string }, token: string) =>
          token === "good-token" && view && scope.organisationId === view.venue.organisationId
            ? view
            : null,
        findByCardId: async (scope: { organisationId: string }) =>
          view && scope.organisationId === view.venue.organisationId ? view : null,
        findByCardIdAcrossTenants: async () => view,
        findByPublicCode: async (scope: { organisationId: string }, code: string) =>
          code === "WEL-0001" && view && scope.organisationId === view.venue.organisationId
            ? view
            : null,
      },
      visits: {
        byId: async (scope: { organisationId: string }, visitId: string) =>
          view && scope.organisationId !== view.venue.organisationId
            ? null
            : ({
          id: visitId,
          cardId: "card-1",
          source: "nfc" as const,
          status: (over.visitStatus ?? "pending") as "pending" | "approved",
          requestedAt: NOW,
          decidedAt: null,
          approvedDate: null,
          staffId: null,
          idChecked: false,
          reason: null,
        }),
        createPending,
        pending: async () => [],
        approve,
        reject,
        voidStamp: voidWrite,
      },
      auditLog: { record },
      wallets: over.wallets ?? [],
      walletSync: {
        recordFailure: syncRecord,
        clear: syncClear,
        listPending: async () => [],
      },
      sleep,
      clock: fixedClock(NOW),
    },
    approve,
    reject,
    voidWrite,
    createPending,
    record,
    syncRecord,
    syncClear,
    sleep,
  };
}

describe("tenant isolation (rule 8)", () => {
  it("will not let one business approve another business's check-in", async () => {
    const f = fakeDeps();
    const outcome = await approveVisit(f.deps, {
      visitId: "visit-1",
      staff: otherTenantStaff,
      idChecked: false,
    });
    expect(outcome).toMatchObject({ ok: false, code: "visit_not_found" });
    expect(f.approve).not.toHaveBeenCalled();
    expect(f.record).not.toHaveBeenCalled();
  });

  it("will not let one business scan another business's card token", async () => {
    const f = fakeDeps();
    const outcome = await scanAndApprove(f.deps, {
      code: "good-token",
      staff: otherTenantStaff,
      idChecked: false,
    });
    expect(outcome).toMatchObject({ ok: false, code: "visit_not_found" });
    expect(f.createPending).not.toHaveBeenCalled();
    expect(f.approve).not.toHaveBeenCalled();
  });

  it("will not let one business reject another business's check-in", async () => {
    const f = fakeDeps();
    const outcome = await rejectVisit(f.deps, {
      visitId: "visit-1",
      staff: otherTenantStaff,
      reason: null,
    });
    expect(outcome.ok).toBe(false);
    expect(f.reject).not.toHaveBeenCalled();
  });

  it("will not let a manager void another business's stamp", async () => {
    const f = fakeDeps({ visitStatus: "approved" });
    const outcome = await voidStamp(f.deps, {
      visitId: "visit-1",
      staff: { ...otherTenantStaff, role: "manager" },
      reason: "Not mine to void",
    });
    expect(outcome.ok).toBe(false);
    expect(f.voidWrite).not.toHaveBeenCalled();
  });

  it("still works normally inside the right tenant", async () => {
    const f = fakeDeps();
    await expect(
      approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false }),
    ).resolves.toMatchObject({ ok: true });
  });
});

describe("approveVisit", () => {
  it("writes the stamp, the London date and an audit entry", async () => {
    const f = fakeDeps();
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: true });

    expect(outcome).toMatchObject({ ok: true, stamps: 2, stampCount: 6, completesCard: false });
    expect(f.approve).toHaveBeenCalledWith({
      visitId: "visit-1",
      staffId: "staff-1",
      idChecked: true,
      decidedAt: NOW,
      approvedDate: "2026-12-28",
      stamps: 2,
      cardStatus: "active",
      completedAt: null,
    });
    expect(f.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "visit.approve", staffId: "staff-1", targetId: "visit-1" }),
    );
  });

  it("refuses a card from another venue", async () => {
    const f = fakeDeps({
      view: cardView({
        venue: {
          id: "venue-9",
          organisationId: "org-1",
          name: "Other",
          slug: "other",
          timeZone: "Europe/London",
          latitude: null,
          longitude: null,
        },
      }),
    });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: false, code: "wrong_venue" });
    expect(f.approve).not.toHaveBeenCalled();
  });

  it("refuses a second stamp on the same London day and writes nothing", async () => {
    const f = fakeDeps({ view: cardView({ approvedDates: ["2026-12-28"] }) });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: false, code: "already_stamped_today" });
    expect(f.approve).not.toHaveBeenCalled();
    expect(f.record).not.toHaveBeenCalled();
  });

  it("completes the card on the sixth stamp", async () => {
    const f = fakeDeps({ view: cardView({ card: { id: "card-1", publicCode: "WEL-0001", status: "active", stamps: 5 } }) });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: true, stamps: 6, completesCard: true });
    expect(f.approve).toHaveBeenCalledWith(expect.objectContaining({ cardStatus: "completed" }));
  });

  it("updates a switched-on Wallet after the stamp is saved", async () => {
    const updatePass = vi.fn(async () => undefined);
    const wallet: WalletProvider = {
      kind: "google",
      isEnabled: () => true,
      addToWalletUrl: async () => "https://example.invalid",
      updatePass,
    };
    const f = fakeDeps({ wallets: [wallet] });
    await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(updatePass).toHaveBeenCalledWith(
      expect.objectContaining({ card: expect.objectContaining({ stamps: 2 }) }),
      "Stamp 2 recorded",
    );
  });

  it("skips a switched-off Wallet", async () => {
    const updatePass = vi.fn(async () => undefined);
    const wallet: WalletProvider = {
      kind: "apple",
      isEnabled: () => false,
      addToWalletUrl: async () => null,
      updatePass,
    };
    const f = fakeDeps({ wallets: [wallet] });
    await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(updatePass).not.toHaveBeenCalled();
  });

  it("keeps the stamp when a Wallet update fails", async () => {
    const wallet: WalletProvider = {
      kind: "google",
      isEnabled: () => true,
      addToWalletUrl: async () => null,
      updatePass: async () => {
        throw new Error("Google is down");
      },
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = fakeDeps({ wallets: [wallet] });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: true, stamps: 2 });
    expect(f.approve).toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("Wallet push retries", () => {
  const failing = (times: number, kind: "google" | "apple" = "google") => {
    let calls = 0;
    const updatePass = vi.fn(async () => {
      calls++;
      if (calls <= times) throw new Error("Google is down");
    });
    const wallet: WalletProvider = {
      kind,
      isEnabled: () => true,
      addToWalletUrl: async () => null,
      updatePass,
    };
    return { wallet, updatePass };
  };

  it("retries with backoff and succeeds without recording a failure", async () => {
    const { wallet, updatePass } = failing(2);
    const f = fakeDeps({ wallets: [wallet] });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: true, stamps: 2 });
    expect(updatePass).toHaveBeenCalledTimes(3);
    expect(f.sleep).toHaveBeenCalledTimes(2);
    expect(f.syncRecord).not.toHaveBeenCalled();
    expect(f.syncClear).toHaveBeenCalledWith("card-1", "google");
  });

  it("records a push that fails every try, and still keeps the stamp", async () => {
    const { wallet, updatePass } = failing(99);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = fakeDeps({ wallets: [wallet] });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: true, stamps: 2 });
    expect(updatePass).toHaveBeenCalledTimes(3);
    expect(f.syncRecord).toHaveBeenCalledWith(
      expect.objectContaining({ cardId: "card-1", wallet: "google", error: "Google is down" }),
    );
    expect(f.syncClear).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("survives the failure record itself failing", async () => {
    const { wallet } = failing(99);
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = fakeDeps({ wallets: [wallet] });
    f.syncRecord.mockRejectedValue(new Error("db down"));
    await expect(
      approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false }),
    ).resolves.toMatchObject({ ok: true });
    errors.mockRestore();
  });

  it("pushes the completed status and today's date on the sixth stamp", async () => {
    const updatePass = vi.fn(async () => undefined);
    const wallet: WalletProvider = { kind: "google", isEnabled: () => true, addToWalletUrl: async () => null, updatePass };
    const f = fakeDeps({
      wallets: [wallet],
      view: cardView({
        card: { id: "card-1", publicCode: "WEL-0001", status: "active", stamps: 5 },
        approvedDates: ["2026-12-27"],
      }),
    });
    await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(updatePass).toHaveBeenCalledWith(
      expect.objectContaining({
        card: expect.objectContaining({ stamps: 6, status: "completed" }),
        approvedDates: ["2026-12-27", "2026-12-28"],
      }),
      "Stamp 6 recorded",
    );
  });

  it("pushes the lower count after a void", async () => {
    const updatePass = vi.fn(async () => undefined);
    const wallet: WalletProvider = { kind: "google", isEnabled: () => true, addToWalletUrl: async () => null, updatePass };
    const f = fakeDeps({ wallets: [wallet], visitStatus: "approved" });
    await voidStamp(f.deps, { visitId: "visit-1", staff: manager, reason: "Wrong card" });
    expect(updatePass).toHaveBeenCalledWith(
      expect.objectContaining({ card: expect.objectContaining({ stamps: 0 }) }),
      expect.any(String),
    );
  });
});

describe("retryFailedWalletPushes", () => {
  function setup(opts: { pushFails?: boolean; wallet?: boolean; view?: CardView | null } = {}) {
    const updatePass = vi.fn(async () => {
      if (opts.pushFails) throw new Error("still down");
    });
    const wallet: WalletProvider = {
      kind: "google",
      isEnabled: () => opts.wallet ?? true,
      addToWalletUrl: async () => null,
      updatePass,
    };
    const clear = vi.fn(async () => undefined);
    const recordFailure = vi.fn(async () => undefined);
    const view = opts.view === undefined ? cardView({ approvedDates: ["2026-12-27"] }) : opts.view;
    const deps = {
      cards: { findByCardIdAcrossTenants: async () => view } as unknown as import("@/ports/repositories").CardRepository,
      wallets: [wallet],
      walletSync: {
        recordFailure,
        clear,
        listPending: async () => [{ cardId: "card-1", wallet: "google" as const, attempts: 1 }],
      },
      clock: fixedClock(NOW),
      sleep: async () => undefined,
    };
    return { deps, updatePass, clear, recordFailure };
  }

  it("pushes the card's current database state and clears the record", async () => {
    const s = setup();
    const result = await retryFailedWalletPushes(s.deps);
    expect(result).toEqual({ attempted: 1, succeeded: 1, failed: 0, dropped: 0 });
    expect(s.updatePass).toHaveBeenCalledWith(
      expect.objectContaining({ card: expect.objectContaining({ stamps: 1 }), approvedDates: ["2026-12-27"] }),
      "Stamp 1 recorded",
    );
    expect(s.clear).toHaveBeenCalledWith("card-1", "google");
  });

  it("keeps the record when the push still fails", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const s = setup({ pushFails: true });
    const result = await retryFailedWalletPushes(s.deps);
    expect(result).toMatchObject({ attempted: 1, succeeded: 0, failed: 1 });
    expect(s.recordFailure).toHaveBeenCalled();
    expect(s.clear).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("drops the record for a card that no longer exists", async () => {
    const s = setup({ view: null });
    expect(await retryFailedWalletPushes(s.deps)).toMatchObject({ dropped: 1, attempted: 0 });
    expect(s.clear).toHaveBeenCalled();
  });

  it("leaves the record alone while the Wallet is switched off", async () => {
    const s = setup({ wallet: false });
    expect(await retryFailedWalletPushes(s.deps)).toMatchObject({ attempted: 0, dropped: 0 });
    expect(s.updatePass).not.toHaveBeenCalled();
    expect(s.clear).not.toHaveBeenCalled();
  });
});

describe("rejectVisit", () => {
  it("records the decision and the reason", async () => {
    const f = fakeDeps();
    const outcome = await rejectVisit(f.deps, { visitId: "visit-1", staff, reason: "Not a customer" });
    expect(outcome.ok).toBe(true);
    expect(f.reject).toHaveBeenCalledWith(
      expect.objectContaining({ visitId: "visit-1", staffId: "staff-1", reason: "Not a customer" }),
    );
    expect(f.record).toHaveBeenCalledWith(expect.objectContaining({ action: "visit.reject" }));
  });

  it("refuses a visit that was already decided", async () => {
    const f = fakeDeps({ visitStatus: "approved" });
    const outcome = await rejectVisit(f.deps, { visitId: "visit-1", staff, reason: null });
    expect(outcome.ok).toBe(false);
    expect(f.reject).not.toHaveBeenCalled();
  });
});

describe("scanAndApprove", () => {
  it("creates and approves a visit in one step", async () => {
    const f = fakeDeps();
    const outcome = await scanAndApprove(f.deps, { code: "good-token", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: true, stamps: 2 });
    expect(f.createPending).toHaveBeenCalled();
  });

  it("accepts the printed card code as well as the token", async () => {
    const f = fakeDeps();
    await expect(
      scanAndApprove(f.deps, { code: " wel-0001 ", staff, idChecked: false }),
    ).resolves.toMatchObject({ ok: true });
  });

  it("refuses an unknown code", async () => {
    const f = fakeDeps();
    const outcome = await scanAndApprove(f.deps, { code: "nope", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: false, code: "visit_not_found" });
    expect(f.createPending).not.toHaveBeenCalled();
  });

  it("leaves no stray pending visit when the rules refuse", async () => {
    const f = fakeDeps({ view: cardView({ approvedDates: ["2026-12-28"] }) });
    const outcome = await scanAndApprove(f.deps, { code: "good-token", staff, idChecked: false });
    expect(outcome).toMatchObject({ ok: false, code: "already_stamped_today" });
    expect(f.createPending).not.toHaveBeenCalled();
  });

  it("uses the customer's waiting check-in instead of making another", async () => {
    const pendingVisit = {
      id: "visit-waiting",
      cardId: "card-1",
      source: "nfc" as const,
      status: "pending" as const,
      requestedAt: NOW,
      decidedAt: null,
      approvedDate: null,
      staffId: null,
      idChecked: false,
      reason: null,
    };
    const f = fakeDeps({ view: cardView({ visits: [pendingVisit] }) });
    await scanAndApprove(f.deps, { code: "good-token", staff, idChecked: false });
    expect(f.createPending).not.toHaveBeenCalled();
    expect(f.approve).toHaveBeenCalledWith(expect.objectContaining({ visitId: "visit-waiting" }));
  });
});

describe("voidStamp", () => {
  it("lets a manager void with a reason", async () => {
    const f = fakeDeps({ visitStatus: "approved" });
    const outcome = await voidStamp(f.deps, {
      visitId: "visit-1",
      staff: manager,
      reason: "Stamped the wrong card",
    });
    expect(outcome.ok).toBe(true);
    expect(f.voidWrite).toHaveBeenCalledWith(
      expect.objectContaining({ stamps: 0, reason: "Stamped the wrong card", staffId: "staff-2" }),
    );
    expect(f.record).toHaveBeenCalledWith(expect.objectContaining({ action: "visit.void" }));
  });

  it("refuses a staff member, whatever the UI showed", async () => {
    const f = fakeDeps({ visitStatus: "approved" });
    const outcome = await voidStamp(f.deps, { visitId: "visit-1", staff, reason: "Oops" });
    expect(outcome.ok).toBe(false);
    expect(f.voidWrite).not.toHaveBeenCalled();
  });

  it("refuses a blank reason", async () => {
    const f = fakeDeps({ visitStatus: "approved" });
    const outcome = await voidStamp(f.deps, { visitId: "visit-1", staff: manager, reason: "  " });
    expect(outcome.ok).toBe(false);
    expect(f.voidWrite).not.toHaveBeenCalled();
  });
});
