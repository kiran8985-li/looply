/**
 * The provider against a fake API and a throwaway RSA key. No Google account is involved, so
 * this runs on a fresh clone with no keys at all.
 */

import { generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import { GoogleWalletProvider } from "@/adapters/wallet/google/google-wallet-provider";
import { SAVE_URL_PREFIX, buildSaveUrl } from "@/adapters/wallet/google/save-link";
import { readServiceAccount } from "@/adapters/wallet/google/credentials";
import { resetEnvCache } from "@/config/env";
import type { WalletApi } from "@/adapters/wallet/google/api";
import type { LoyaltyClassPayload, LoyaltyObjectPayload } from "@/adapters/wallet/google/types";
import type { PassSubject } from "@/ports/wallet";

const ISSUER = "3388000000012345678";

// A throwaway key pair, made here. No real credential is ever in the repository.
const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const serviceAccount = { client_email: "looply@example.invalid", private_key: privateKey };

const subject: PassSubject = {
  brand: {
    organisationName: "MERKUR Slots",
    disclaimer: "Visit record only. Not a redeemable ticket.",
    brandInk: "#1c2a4a",
    logoUri: null,
  },
  card: { id: "card-1", publicCode: "WEL-0001", status: "active", stamps: 2 },
  cardToken: "Zm9vYmFyYmF6cXV4",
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
  customerName: "Demo Alex",
  venueName: "Welling",
    venueCountryCode: "GB",
  approvedDates: ["2026-12-26", "2026-12-27"],
};

function fakeApi(existing: { classes?: string[]; objects?: string[] } = {}) {
  const classes = new Map<string, LoyaltyClassPayload>(
    (existing.classes ?? []).map((id) => [id, { id } as LoyaltyClassPayload]),
  );
  const objects = new Set(existing.objects ?? []);
  const calls = {
    insertClass: vi.fn(async (p: LoyaltyClassPayload) => {
      classes.set(p.id, p);
    }),
    patchClass: vi.fn(async (id: string, p: Partial<LoyaltyClassPayload>) => {
      classes.set(id, { ...classes.get(id), ...p } as LoyaltyClassPayload);
    }),
    insertObject: vi.fn(async (p: LoyaltyObjectPayload) => {
      objects.add(p.id);
    }),
    patchObject: vi.fn(async () => undefined),
  };
  const api: WalletApi = {
    getClass: async (id) => classes.get(id) ?? null,
    getObject: async (id) => (objects.has(id) ? ({ id } as LoyaltyObjectPayload) : null),
    ...calls,
  };
  return { api, ...calls };
}

function provider(api: WalletApi) {
  return new GoogleWalletProvider(api, serviceAccount, ISSUER);
}

describe("GoogleWalletProvider", () => {
  beforeEach(() => {
    resetEnvCache();
    process.env.GOOGLE_WALLET_ISSUER_ID = ISSUER;
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(
      JSON.stringify(serviceAccount),
    ).toString("base64");
  });

  it("is switched off when its variables are absent", () => {
    resetEnvCache();
    delete process.env.GOOGLE_WALLET_ISSUER_ID;
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    expect(provider(fakeApi().api).isEnabled()).toBe(false);
    resetEnvCache();
  });

  it("is switched on when both variables are set", () => {
    expect(provider(fakeApi().api).isEnabled()).toBe(true);
  });

  it("creates the class once, then reuses it", async () => {
    const f = fakeApi();
    const p = provider(f.api);
    await p.addToWalletUrl(subject);
    await p.addToWalletUrl({ ...subject, card: { ...subject.card, id: "card-2" } });
    expect(f.insertClass).toHaveBeenCalledTimes(1);
  });

  it("does not rewrite a class that already matches the campaign", async () => {
    const f = fakeApi();
    const p = provider(f.api);
    await p.addToWalletUrl(subject);
    await p.addToWalletUrl({ ...subject, card: { ...subject.card, id: "card-2" } });
    expect(f.patchClass).not.toHaveBeenCalled();
  });

  it("patches the class when the campaign's stamp labels or name change", async () => {
    const f = fakeApi();
    const p = provider(f.api);
    await p.addToWalletUrl(subject);
    const edited = {
      ...subject,
      campaign: { ...subject.campaign, name: "Festive Plus", stampLabels: ["x", "b", "c", "d", "e", "f"] },
    };
    await p.addToWalletUrl(edited);
    expect(f.patchClass).toHaveBeenCalledTimes(1);
    const [, sent] = f.patchClass.mock.calls[0] as unknown as [string, Partial<LoyaltyClassPayload>];
    expect(sent.programName).toBe("Festive Plus card");
    expect(JSON.stringify(sent.textModulesData)).toContain("1. x");
    // Google owns the review status once the design is approved; it is never sent back.
    expect(sent).not.toHaveProperty("reviewStatus");

    // And once patched, the next call finds it current and writes nothing more.
    await p.addToWalletUrl(edited);
    expect(f.patchClass).toHaveBeenCalledTimes(1);
  });

  it("also brings the class up to date when a stamp is pushed", async () => {
    const f = fakeApi({ objects: [`${ISSUER}.card-card-1`] });
    const p = provider(f.api);
    await p.updatePass(subject, "Stamp 2 recorded");
    expect(f.insertClass).toHaveBeenCalledTimes(1);
    await p.updatePass(subject, "Stamp 2 recorded");
    expect(f.patchClass).not.toHaveBeenCalled();
  });

  it("sends the web card link and campaign dates with the stamp patch", async () => {
    const f = fakeApi({ objects: [`${ISSUER}.card-card-1`] });
    await provider(f.api).updatePass(subject, "Stamp 2 recorded");
    expect(f.patchObject).toHaveBeenCalledWith(
      `${ISSUER}.card-card-1`,
      expect.objectContaining({
        linksModuleData: { uris: [expect.objectContaining({ uri: expect.stringContaining("/card/Zm9vYmFyYmF6cXV4") })] },
        validTimeInterval: expect.any(Object),
      }),
    );
  });

  it("creates the object and returns a save link", async () => {
    const f = fakeApi();
    const url = await provider(f.api).addToWalletUrl(subject);
    expect(f.insertObject).toHaveBeenCalledTimes(1);
    expect(url).toMatch(new RegExp(`^${SAVE_URL_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  });

  it("refreshes an object that already exists instead of inserting it twice", async () => {
    const f = fakeApi({ classes: [`${ISSUER}.campaign-campaign-1`], objects: [`${ISSUER}.card-card-1`] });
    await provider(f.api).addToWalletUrl(subject);
    expect(f.insertObject).not.toHaveBeenCalled();
    expect(f.patchObject).toHaveBeenCalledTimes(1);
  });

  it("patches the stamp count on an approved visit", async () => {
    const f = fakeApi({ objects: [`${ISSUER}.card-card-1`] });
    await provider(f.api).updatePass(subject, "Stamp 2 recorded");
    expect(f.patchObject).toHaveBeenCalledWith(
      `${ISSUER}.card-card-1`,
      expect.objectContaining({ loyaltyPoints: { label: "Stamps", balance: { string: "2 / 6" } } }),
    );
  });

  it("does nothing when the customer never saved the pass", async () => {
    const f = fakeApi();
    await provider(f.api).updatePass(subject, "Stamp 2 recorded");
    expect(f.patchObject).not.toHaveBeenCalled();
    expect(f.insertObject).not.toHaveBeenCalled();
  });

  it("does nothing at all while the Wallet is switched off", async () => {
    resetEnvCache();
    delete process.env.GOOGLE_WALLET_ISSUER_ID;
    delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    const f = fakeApi();
    const p = provider(f.api);
    await expect(p.addToWalletUrl(subject)).resolves.toBeNull();
    await p.updatePass(subject, "Stamp 2 recorded");
    expect(f.insertObject).not.toHaveBeenCalled();
    expect(f.patchObject).not.toHaveBeenCalled();
    resetEnvCache();
  });
});

describe("buildSaveUrl", () => {
  it("signs the documented claims with RS256", () => {
    const url = buildSaveUrl(serviceAccount, { id: `${ISSUER}.card-1`, classId: `${ISSUER}.c` });
    const token = url.slice(SAVE_URL_PREFIX.length);
    const decoded = jwt.decode(token, { complete: true });

    expect(decoded?.header.alg).toBe("RS256");
    expect(decoded?.payload).toMatchObject({
      iss: "looply@example.invalid",
      aud: "google",
      typ: "savetowallet",
      origins: [],
      payload: { loyaltyObjects: [{ id: `${ISSUER}.card-1`, classId: `${ISSUER}.c` }] },
    });
    expect(typeof (decoded?.payload as { iat: number }).iat).toBe("number");
  });

  it("keeps the link short enough for a browser", () => {
    const url = buildSaveUrl(serviceAccount, { id: `${ISSUER}.card-1`, classId: `${ISSUER}.c` });
    expect(url.length).toBeLessThan(1800);
  });

  it("refuses a link that would be too long to open", () => {
    const huge = { id: "x".repeat(4000), classId: "y" };
    expect(() => buildSaveUrl(serviceAccount, huge)).toThrow(/over the 1800/);
  });
});

describe("readServiceAccount", () => {
  beforeEach(resetEnvCache);

  it("decodes base64 JSON and repairs escaped newlines", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(
      JSON.stringify({ client_email: "a@b.invalid", private_key: "line1\\nline2" }),
    ).toString("base64");
    expect(readServiceAccount().private_key).toBe("line1\nline2");
  });

  it("explains a bad value without echoing it", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = "not-base64-json";
    expect(() => readServiceAccount()).toThrow(/valid base64-encoded JSON/);
    try {
      readServiceAccount();
    } catch (error) {
      expect(String(error)).not.toContain("not-base64-json");
    }
  });

  it("names the missing field when the key file is incomplete", () => {
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON = Buffer.from(
      JSON.stringify({ client_email: "a@b.invalid" }),
    ).toString("base64");
    expect(() => readServiceAccount()).toThrow(/client_email or private_key/);
  });
});

describe("GoogleWalletApi request timeout", () => {
  it("gives up on a call that hangs, instead of holding up the counter", async () => {
    const { GoogleWalletApi } = await import("@/adapters/wallet/google/api");
    const hang = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "TimeoutError")),
            );
          }),
      );

    // 20 ms rather than the real ten seconds, so the test is instant.
    const api = new GoogleWalletApi(serviceAccount, "https://walletobjects.invalid", 20);
    await expect(api.getClass("x")).rejects.toThrow();
    hang.mockRestore();
  });
});
