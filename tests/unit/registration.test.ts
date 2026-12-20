import { describe, expect, it } from "vitest";
import {
  REGISTRATION_COUNTS_AS_VISIT_1,
  checkRegistration,
  normaliseUkMobile,
  publicCardCode,
  registrationVisitPlan,
} from "@/domain/registration";

describe("registration as visit 1 (owner decision, 20 Dec 2026)", () => {
  it("counts registration as visit 1", () => {
    expect(REGISTRATION_COUNTS_AS_VISIT_1).toBe(true);
  });

  it("creates a visit that still needs staff approval (rule 1)", () => {
    expect(registrationVisitPlan()).toEqual({ source: "registration" });
  });
});

describe("normaliseUkMobile", () => {
  it.each([
    ["07700900123", "+447700900123"],
    ["07700 900123", "+447700900123"],
    ["+44 7700 900123", "+447700900123"],
    ["00447700900123", "+447700900123"],
    ["(07700) 900-123", "+447700900123"],
  ])("accepts %s", (input, expected) => {
    expect(normaliseUkMobile(input)).toBe(expected);
  });

  it.each(["", "0770090012", "077009001234", "0123456789", "+15551234567", "not a number"])(
    "rejects %s",
    (input) => {
      expect(normaliseUkMobile(input)).toBeNull();
    },
  );
});

describe("checkRegistration", () => {
  const good = { fullName: "Demo Alex", mobile: "07700 900123", consent: true };

  it("accepts a complete registration and tidies the name", () => {
    expect(checkRegistration({ ...good, fullName: "  Demo   Alex " })).toEqual({
      valid: true,
      fullName: "Demo Alex",
      mobile: "+447700900123",
    });
  });

  it("requires a name", () => {
    expect(checkRegistration({ ...good, fullName: "A" })).toMatchObject({ valid: false, field: "fullName" });
  });

  it("requires a UK mobile", () => {
    expect(checkRegistration({ ...good, mobile: "123" })).toMatchObject({ valid: false, field: "mobile" });
  });

  it("requires the privacy consent tick", () => {
    expect(checkRegistration({ ...good, consent: false })).toMatchObject({ valid: false, field: "consent" });
  });
});

describe("publicCardCode", () => {
  it("builds a venue-prefixed code", () => {
    expect(publicCardCode("welling", 1)).toBe("WEL-0001");
    expect(publicCardCode("welling", 1234)).toBe("WEL-1234");
  });
  it("copes with short or odd slugs", () => {
    expect(publicCardCode("a1", 7)).toBe("AXX-0007");
  });
});
