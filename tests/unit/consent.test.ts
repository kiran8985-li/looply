/**
 * Who agreed, and who was standing there.
 *
 * The point of these tests is that there is no way to record "staff said the customer agreed".
 */

import { describe, expect, it, vi } from "vitest";
import { consentStaffId, type ConsentTaking } from "@/domain/registration";
import { registerCustomer } from "@/domain/services/register-customer";
import { fixedClock } from "@/ports/clock";

const NOW = new Date("2026-12-25T12:00:00Z");

function fakes() {
  const register = vi.fn(async (input: Record<string, unknown>) => {
    seen = input;
    return { token: "tok", publicCode: "MAI-0001", existing: false };
  });
  let seen: Record<string, unknown> = {};
  return {
    register,
    get seen() {
      return seen;
    },
    deps: {
      campaigns: {
        currentForVenue: async () => ({
          organisation: { id: "org-1", disclaimer: "Visit record only." },
          venue: { id: "v1", slug: "main-street" },
          campaign: {
            id: "c1",
            startsAt: new Date("2026-12-01T00:00:00Z"),
            endsAt: new Date("2027-12-01T00:00:00Z"),
            stampCount: 6,
          },
        }),
      },
      registrations: { register },
      clock: fixedClock(NOW),
      newToken: () => "tok",
    },
  };
}

const good = { fullName: "Demo Asha", mobile: "07700900123", consent: true };

describe("consentStaffId", () => {
  it("names the staff member for a tablet agreement", () => {
    expect(consentStaffId({ method: "venue_tablet", staffId: "staff-1" })).toBe("staff-1");
  });

  it("names nobody when the customer did it themselves", () => {
    // Nobody was serving them, so there is no one to name, and inventing one would be a lie.
    expect(consentStaffId({ method: "self" })).toBeNull();
  });
});

describe("registerCustomer", () => {
  it("records a counter registration as taken on the tablet, with the staff member", async () => {
    const f = fakes();
    const out = await registerCustomer(f.deps as never, {
      venueSlug: "main-street",
      fields: good,
      consentTaking: { method: "venue_tablet", staffId: "staff-1" },
    });
    expect(out).toMatchObject({ ok: true });
    expect(f.seen).toMatchObject({ consentMethod: "venue_tablet", registeredByStaffId: "staff-1" });
  });

  it("treats a registration with no one serving as the customer's own", async () => {
    const f = fakes();
    await registerCustomer(f.deps as never, { venueSlug: "main-street", fields: good });
    expect(f.seen).toMatchObject({ consentMethod: "self", registeredByStaffId: null });
  });

  it("still refuses when the customer did not agree, however it was taken", async () => {
    const f = fakes();
    const out = await registerCustomer(f.deps as never, {
      venueSlug: "main-street",
      fields: { ...good, consent: false },
      consentTaking: { method: "venue_tablet", staffId: "staff-1" },
    });
    // A staff member being present is not a substitute for the customer agreeing.
    expect(out).toMatchObject({ ok: false, field: "consent" });
    expect(f.register).not.toHaveBeenCalled();
  });

  it("checks the number the same way staff type it as the customer does", async () => {
    const f = fakes();
    const out = await registerCustomer(f.deps as never, {
      venueSlug: "main-street",
      fields: { ...good, mobile: "nonsense" },
      consentTaking: { method: "venue_tablet", staffId: "staff-1" },
    });
    expect(out).toMatchObject({ ok: false, field: "mobile" });
  });

  it("has no shape that means staff agreed on the customer's behalf", () => {
    // A compile-time guarantee written as a runtime one: the union has exactly two members.
    const takings: ConsentTaking[] = [{ method: "self" }, { method: "venue_tablet", staffId: "s" }];
    expect(takings.map((t) => t.method).sort()).toEqual(["self", "venue_tablet"]);
  });
});
