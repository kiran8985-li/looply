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
        generateLink: vi.fn(async () => ({
          data: {
            user: { id: "auth-2" },
            properties: { action_link: "https://looply.example/auth/v1/verify?token=abc" },
          },
          error: null,
        })),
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

describe("createSetupLink", () => {
  it("hands the link back rather than emailing it", async () => {
    // Supabase's built-in mail sends two an hour and only to the project's own team, so an
    // emailed invite never reaches a real member of staff. The link goes on the screen.
    const a = admin();
    const result = await accounts(a).createSetupLink({
      email: "robin@venue.example",
      type: "invite",
      redirectTo: "https://looply.example/auth/callback?next=/set-password",
    });
    expect(result).toMatchObject({
      ok: true,
      authUserId: "auth-2",
      link: "https://looply.example/auth/v1/verify?token=abc",
    });
    expect(a.auth.admin.generateLink).toHaveBeenCalledWith(
      expect.objectContaining({ type: "invite", email: "robin@venue.example" }),
    );
  });

  it("never carries a password, whoever is asking", async () => {
    const a = admin();
    await accounts(a).createSetupLink({
      email: "robin@venue.example",
      type: "invite",
      redirectTo: "https://looply.example/auth/callback",
    });
    const first = (a.auth.admin.generateLink.mock.calls as unknown as unknown[][])[0]!;
    expect(first[0]).not.toHaveProperty("password");
  });

  it("makes a recovery link for someone who has forgotten theirs", async () => {
    const a = admin();
    const result = await accounts(a).createSetupLink({
      email: "robin@venue.example",
      type: "recovery",
      redirectTo: "https://looply.example/auth/callback",
    });
    expect(result).toMatchObject({ ok: true });
    expect(a.auth.admin.generateLink).toHaveBeenCalledWith(
      expect.objectContaining({ type: "recovery" }),
    );
  });

  it("refuses when the provider gives back no link", async () => {
    const a = admin({
      generateLink: vi.fn(async () => ({ data: { user: { id: "x" }, properties: {} }, error: null })),
    });
    const result = await accounts(a).createSetupLink({
      email: "r@v.example",
      type: "invite",
      redirectTo: "https://x.example",
    });
    expect(result).toMatchObject({ ok: false });
  });

  it("explains the team-only mail restriction in terms of what to do", async () => {
    const a = admin({
      generateLink: vi.fn(async () => ({
        data: {},
        error: { message: "Email address not authorized" },
      })),
    });
    const result = await accounts(a).createSetupLink({
      email: "r@v.example",
      type: "invite",
      redirectTo: "https://x.example",
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.message).toMatch(/Hand over the setup link|SMTP/i);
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
