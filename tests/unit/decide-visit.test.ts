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
  venueId: "venue-1",
  venueSlug: "welling",
  venueName: "Welling",
};

const manager: StaffMember = { ...staff, id: "staff-2", name: "Demo Morgan", role: "manager" };

function cardView(over: Partial<CardView> = {}): CardView {
  return {
    card: { id: "card-1", publicCode: "WEL-0001", status: "active", stamps: 1 },
    cardToken: "good-token",
    campaign: {
      id: "campaign-1",
      name: "Festive",
      startsAt: new Date("2026-12-26T00:00:00Z"),
      endsAt: new Date("2027-01-03T23:59:59Z"),
      stampCount: 6,
      stampLabels: ["a", "b", "c", "d", "e", "f"],
    },
    venue: { id: "venue-1", name: "Welling", slug: "welling", latitude: null, longitude: null },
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

  return {
    deps: {
      cards: {
        findByToken: async (token: string) => (token === "good-token" ? view : null),
        findByCardId: async () => view,
        findByPublicCode: async (code: string) => (code === "WEL-0001" ? view : null),
        countForCampaign: async () => 1,
        findForCustomerMobile: async () => null,
      },
      visits: {
        byId: async (visitId: string) => ({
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
        pendingForVenue: async () => [],
        approve,
        reject,
        voidStamp: voidWrite,
      },
      auditLog: { record },
      wallets: over.wallets ?? [],
      clock: fixedClock(NOW),
    },
    approve,
    reject,
    voidWrite,
    createPending,
    record,
  };
}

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
    });
    expect(f.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "visit.approve", staffId: "staff-1", targetId: "visit-1" }),
    );
  });

  it("refuses a card from another venue", async () => {
    const f = fakeDeps({
      view: cardView({ venue: { id: "venue-9", name: "Other", slug: "other", latitude: null, longitude: null } }),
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
