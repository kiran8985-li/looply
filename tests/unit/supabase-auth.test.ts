/**
 * Supabase Auth, tested against a mocked client — the real keys are the owner's, so this proves
 * the mapping and the refusals without them.
 */

import { describe, expect, it, vi } from "vitest";
import { SupabaseStaffAuth } from "@/adapters/auth/supabase/supabase-staff-auth";
import type { StaffMember } from "@/ports/auth";

const demoStaff: StaffMember = {
  id: "staff-1",
  authUserId: "auth-1",
  name: "Demo Sam",
  email: "demo.sam@example.invalid",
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

function mockClient(over: {
  user?: { id: string } | null;
  signInError?: boolean;
  signOut?: () => void;
}) {
  const signOut = vi.fn(async () => {
    over.signOut?.();
    return { error: null };
  });
  return {
    client: {
      auth: {
        getUser: async () => ({
          data: { user: over.user ?? null },
          error: over.user ? null : { message: "no session" },
        }),
        signInWithPassword: async () => ({
          data: { user: over.signInError ? null : (over.user ?? null) },
          error: over.signInError ? { message: "Invalid login credentials" } : null,
        }),
        signOut,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    signOut,
  };
}

describe("SupabaseStaffAuth", () => {
  it("reports its kind, so the login page renders the password form", () => {
    const { client } = mockClient({ user: null });
    expect(new SupabaseStaffAuth(async () => client).kind).toBe("supabase");
  });

  it("maps a signed-in Supabase user to the staff row", async () => {
    const { client } = mockClient({ user: { id: "auth-1" } });
    const auth = new SupabaseStaffAuth(
      async () => client,
      async (id) => (id === "auth-1" ? demoStaff : null),
    );
    await expect(auth.currentStaff()).resolves.toEqual(demoStaff);
  });

  it("has no current staff when nobody is signed in", async () => {
    const { client } = mockClient({ user: null });
    const auth = new SupabaseStaffAuth(async () => client, async () => demoStaff);
    await expect(auth.currentStaff()).resolves.toBeNull();
  });

  it("signs in a staff member", async () => {
    const { client } = mockClient({ user: { id: "auth-1" } });
    const auth = new SupabaseStaffAuth(async () => client, async () => demoStaff);
    await expect(auth.signIn({ email: "a@b.invalid", password: "x" })).resolves.toEqual({
      ok: true,
      staff: demoStaff,
    });
  });

  it("refuses a wrong password without saying whether the email exists", async () => {
    const { client } = mockClient({ user: { id: "auth-1" }, signInError: true });
    const auth = new SupabaseStaffAuth(async () => client, async () => demoStaff);
    const result = await auth.signIn({ email: "a@b.invalid", password: "wrong" });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) {
      expect(result.message).toBe("That email and password did not match.");
      expect(result.message).not.toMatch(/exist|unknown|found/i);
    }
  });

  it("refuses a Supabase user who is not staff, and signs them back out", async () => {
    let signedOut = false;
    const { client } = mockClient({ user: { id: "auth-9" }, signOut: () => (signedOut = true) });
    const auth = new SupabaseStaffAuth(async () => client, async () => null);
    const result = await auth.signIn({ email: "a@b.invalid", password: "x" });
    expect(result).toMatchObject({ ok: false });
    expect(signedOut).toBe(true);
  });
});
