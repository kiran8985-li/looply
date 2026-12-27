/**
 * The decision service, with every port replaced by a fake. Proves what gets written, in what
 * order, and that a Wallet failure never undoes a stamp.
 */

import { describe, expect, it, vi } from "vitest";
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
  organisationBrand: { ink: "#1c2a4a", accent: "#f5b000" },
  organisationLogoUri: null,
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
    countryCode: "GB",
      latitude: null,
      longitude: null,
    },
    customer: { id: "customer-1", fullName: "Demo Alex", erasedAt: null },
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
  const enqueue = vi.fn(async () => undefined);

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
        // Erasure is not what these tests are about; the fake only has to satisfy the port.
        eraseCustomer: async () => ({ ok: false as const, code: "not_found" as const }),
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
        lapsedToday: async () => 0,
        pending: async () => [],
        approve,
        reject,
        voidStamp: voidWrite,
      },
      auditLog: { record },
      wallets: over.wallets ?? [],
      outbox: {
        enqueue,
        claim: async () => [],
        done: async () => undefined,
        retryLater: async () => undefined,
        giveUp: async () => undefined,
        counts: async () => ({ pending: 0, failed: 0, dueNow: 0 }),
      },
      clock: fixedClock(NOW),
    },
    approve,
    reject,
    voidWrite,
    createPending,
    record,
    enqueue,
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
    countryCode: "GB",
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

  it("queues a Wallet update rather than pushing inside the request", async () => {
    const wallet: WalletProvider = {
      kind: "google",
      isEnabled: () => true,
      addToWalletUrl: async () => "https://example.invalid",
      revokePass: async () => {},
      updatePass: async () => {
        throw new Error("the request must never wait on this");
      },
    };
    const f = fakeDeps({ wallets: [wallet] });
    const outcome = await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });

    // The stamp is saved and the staff member is answered; the pass is somebody else's problem.
    expect(outcome).toMatchObject({ ok: true, stamps: 2 });
    expect(f.enqueue).toHaveBeenCalledWith({
      type: "wallet.sync",
      dedupeKey: "wallet.sync:card-1:google",
      payload: { cardId: "card-1", wallet: "google" },
    });
  });

  it("queues nothing for a Wallet that is switched off", async () => {
    const wallet: WalletProvider = {
      kind: "apple",
      isEnabled: () => false,
      addToWalletUrl: async () => null,
      revokePass: async () => {},
      updatePass: async () => undefined,
    };
    const f = fakeDeps({ wallets: [wallet] });
    await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(f.enqueue).not.toHaveBeenCalled();
  });

  it("queues one event per switched-on Wallet", async () => {
    const make = (kind: "apple" | "google"): WalletProvider => ({
      kind,
      isEnabled: () => true,
      addToWalletUrl: async () => null,
      revokePass: async () => {},
      updatePass: async () => undefined,
    });
    const f = fakeDeps({ wallets: [make("apple"), make("google")] });
    await approveVisit(f.deps, { visitId: "visit-1", staff, idChecked: false });
    expect(f.enqueue).toHaveBeenCalledTimes(2);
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
