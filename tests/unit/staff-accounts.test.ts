/**
 * The Supabase accounts adapter, against a mocked client.
 *
 * The owner holds the real keys, so this checks the things that are ours: which client is used
 * for which job, what the caller is told when the provider complains, and that a failure never
 * takes a flow down with it.
 */

import { describe, expect, it, vi } from "vitest";
import { SupabaseStaffAccounts } from "@/adapters/auth/supabase/supabase-staff-accounts";

function admin(over: Record<string, unknown> = {}) {
  return {
    auth: {
      admin: {
        createUser: vi.fn(async () => ({ data: { user: { id: "auth-1" } }, error: null })),
        inviteUserByEmail: vi.fn(async () => ({ data: { user: { id: "auth-2" } }, error: null })),
        deleteUser: vi.fn(async () => ({ data: {}, error: null })),
        ...over,
      },
    },
  };
}

function request(over: Record<string, unknown> = {}) {
  return {
    auth: {
      updateUser: vi.fn(async () => ({ data: {}, error: null })),
      resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
      ...over,
    },
  };
}

function accounts(a = admin(), r = request(), enabled = true) {
  return new SupabaseStaffAccounts(
    () => a as never,
    async () => r as never,
    () => enabled,
  );
}

describe("create", () => {
  it("makes a confirmed account and returns its id", async () => {
    const a = admin();
    const result = await accounts(a).create({ email: "pat@venue.example", password: "a".repeat(14) });
    expect(result).toEqual({ ok: true, authUserId: "auth-1" });
    // Confirmed on the spot: they are at the form having just typed the address.
    expect(a.auth.admin.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: "pat@venue.example", email_confirm: true }),
    );
  });

  it("turns a duplicate into something a person can read", async () => {
    const a = admin({
      createUser: vi.fn(async () => ({
        data: { user: null },
        error: { message: "A user with this email address has already been registered" },
      })),
    });
    const result = await accounts(a).create({ email: "pat@venue.example", password: "x".repeat(14) });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toBe("There is already an account with that email.");
  });

  it("does not pass an unknown provider message through to the screen", async () => {
    // Supabase writes for developers, and some of its messages say more than a visitor should see.
    const a = admin({
      createUser: vi.fn(async () => ({
        data: { user: null },
        error: { message: "pq: duplicate key value violates unique constraint auth_users_pkey" },
      })),
    });
    const result = await accounts(a).create({ email: "p@v.example", password: "x".repeat(14) });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) {
      expect(result.message).not.toMatch(/pq:|constraint/i);
      expect(result.message).toBe("That could not be done just now. Please try again.");
    }
  });

  it("survives the client throwing", async () => {
    const a = admin({
      createUser: vi.fn(async () => {
        throw new Error("network down");
      }),
    });
    const result = await accounts(a).create({ email: "p@v.example", password: "x".repeat(14) });
    expect(result).toMatchObject({ ok: false });
  });

  it("refuses when the keys are absent", async () => {
    const result = await accounts(admin(), request(), false).create({
      email: "p@v.example",
      password: "x".repeat(14),
    });
    expect(result).toMatchObject({ ok: false });
  });
});

describe("invite", () => {
  it("sends an invite and never a password", async () => {
    const a = admin();
    const result = await accounts(a).invite({
      email: "robin@venue.example",
      redirectTo: "https://looply.example/auth/callback?next=/set-password",
    });
    expect(result).toEqual({ ok: true, authUserId: "auth-2" });
    const call = a.auth.admin.inviteUserByEmail.mock.calls[0] as unknown as [
      string,
      { redirectTo: string },
    ];
    const [email, options] = call;
    expect(email).toBe("robin@venue.example");
    expect(options).toMatchObject({ redirectTo: expect.stringContaining("/auth/callback") });
    // A manager never sets another person's password: no argument carries one. (The redirect
    // legitimately ends in /set-password, which is where the invited person goes to choose it.)
    expect(options).not.toHaveProperty("password");
    expect(Object.keys(options ?? {})).toEqual(["redirectTo"]);
  });
});

describe("sendPasswordReset", () => {
  it("uses the request client, so the link belongs to this site's session", async () => {
    const r = request();
    await accounts(admin(), r).sendPasswordReset({
      email: "pat@venue.example",
      redirectTo: "https://looply.example/auth/callback",
    });
    expect(r.auth.resetPasswordForEmail).toHaveBeenCalled();
  });

  it("says nothing at all when the provider fails", async () => {
    // Otherwise the difference between the answers tells a stranger which emails have accounts.
    const r = request({
      resetPasswordForEmail: vi.fn(async () => {
        throw new Error("smtp refused");
      }),
    });
    await expect(
      accounts(admin(), r).sendPasswordReset({ email: "p@v.example", redirectTo: "https://x.example" }),
    ).resolves.toBeUndefined();
  });

  it("does nothing when the keys are absent, and still says nothing", async () => {
    const r = request();
    await accounts(admin(), r, false).sendPasswordReset({
      email: "p@v.example",
      redirectTo: "https://x.example",
    });
    expect(r.auth.resetPasswordForEmail).not.toHaveBeenCalled();
  });
});

describe("setOwnPassword", () => {
  it("goes through the request client, never the admin one", async () => {
    // The session decides whose password changes. Nothing the browser sends names a user.
    const a = admin();
    const r = request();
    const result = await accounts(a, r).setOwnPassword("a quiet harbour");
    expect(result).toEqual({ ok: true });
    expect(r.auth.updateUser).toHaveBeenCalledWith({ password: "a quiet harbour" });
    expect(a.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it("reports a refusal without repeating the provider's wording", async () => {
    const r = request({
      updateUser: vi.fn(async () => ({ data: {}, error: { message: "AuthApiError: whatever" } })),
    });
    const result = await accounts(admin(), r).setOwnPassword("a quiet harbour");
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).not.toMatch(/AuthApiError/);
  });
});

describe("remove", () => {
  it("deletes the account", async () => {
    const a = admin();
    await accounts(a).remove("auth-9");
    expect(a.auth.admin.deleteUser).toHaveBeenCalledWith("auth-9");
  });

  it("never throws, because the staff row has already gone", async () => {
    const a = admin({
      deleteUser: vi.fn(async () => {
        throw new Error("gone");
      }),
    });
    await expect(accounts(a).remove("auth-9")).resolves.toBeUndefined();
  });
});
