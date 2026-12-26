import { describe, expect, it } from "vitest";
import { ERASED_NAME, checkErasure, erasureWarning, isErased } from "@/domain/erasure";

const card = { exists: true, erasedAt: null };

describe("checkErasure", () => {
  it("lets a manager erase a customer who is still here", () => {
    expect(checkErasure({ role: "manager", card })).toEqual({ ok: true });
  });

  it("refuses a staff member, however busy the counter", () => {
    // Not a judgement about staff: this cannot be undone, so it should not be one tap away.
    expect(checkErasure({ role: "staff", card })).toMatchObject({ code: "not_a_manager" });
  });

  it("refuses a card that has gone", () => {
    expect(checkErasure({ role: "manager", card: null })).toMatchObject({ code: "not_found" });
  });

  it("refuses a second erasure, and says there is nothing left", () => {
    const already = { exists: true, erasedAt: new Date("2026-12-25T00:00:00Z") };
    expect(checkErasure({ role: "manager", card: already })).toMatchObject({
      code: "already_erased",
    });
  });

  it("checks the role before anything else", () => {
    // A staff member must not learn whether a card exists by trying to erase it.
    expect(checkErasure({ role: "staff", card: null })).toMatchObject({ code: "not_a_manager" });
  });
});

describe("erasureWarning", () => {
  const base = { customerName: "Demo Asha", cardCode: "MAI-0001", stamps: 3, rewardOwed: false };

  it("names the person and says it cannot be undone", () => {
    const lines = erasureWarning(base);
    expect(lines.join(" ")).toContain("Demo Asha");
    expect(lines.join(" ")).toContain("MAI-0001");
    expect(lines.join(" ")).toMatch(/cannot be undone/i);
  });

  it("says the stamps stay, because they do", () => {
    expect(erasureWarning(base).join(" ")).toMatch(/3 stamps already recorded stay/);
  });

  it("counts one stamp as a stamp", () => {
    expect(erasureWarning({ ...base, stamps: 1 }).join(" ")).toMatch(/1 stamp already/);
  });

  it("warns when a reward is waiting, because erasing makes it undeliverable", () => {
    expect(erasureWarning({ ...base, rewardOwed: true }).join(" ")).toMatch(/no way to hand it over/);
  });

  it("says when it covers more than one card, and why", () => {
    const lines = erasureWarning({ ...base, cardCount: 3 });
    expect(lines.join(" ")).toMatch(/all 3 of their cards/);
    expect(lines.join(" ")).toMatch(/would leave their name and number/i);
  });

  it("says nothing about other cards when there is only the one", () => {
    expect(erasureWarning({ ...base, cardCount: 1 }).join(" ")).not.toMatch(/their cards here/);
    expect(erasureWarning(base).join(" ")).not.toMatch(/their cards here/);
  });

  it("does not mention a reward when none is owed", () => {
    expect(erasureWarning(base).join(" ")).not.toMatch(/reward/i);
  });
});

describe("the erased name", () => {
  it("is obviously not a person", () => {
    expect(ERASED_NAME).toBe("(erased)");
  });

  it("reads an erased row as erased", () => {
    expect(isErased({ erasedAt: new Date() })).toBe(true);
    expect(isErased({ erasedAt: null })).toBe(false);
  });
});
