import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH, checkPassword, checkPasswordsMatch } from "@/domain/passwords";

const good = "quiet harbour lantern";

describe("checkPassword", () => {
  it("accepts a long passphrase", () => {
    expect(checkPassword(good)).toMatchObject({ valid: true });
  });

  it("refuses anything under the minimum", () => {
    expect(checkPassword("a".repeat(MIN_PASSWORD_LENGTH - 1))).toMatchObject({ valid: false });
  });

  it("asks for length rather than symbols", () => {
    // The message is the rule people actually read, so it is tested.
    const result = checkPassword("short");
    expect(result).toMatchObject({ valid: false });
    if (!result.valid) expect(result.message).toMatch(/at least 12 characters/);
  });

  it("does not demand a digit or a symbol", () => {
    expect(checkPassword("thistlewood meadow")).toMatchObject({ valid: true });
  });

  it("keeps spaces exactly as typed", () => {
    const result = checkPassword("  leading and trailing  ");
    expect(result).toMatchObject({ valid: true });
    if (result.valid) expect(result.password).toBe("  leading and trailing  ");
  });

  it("refuses the obvious ones, whatever the case", () => {
    expect(checkPassword("PasswordPassword")).toMatchObject({ valid: false });
    expect(checkPassword("letmeinletmein")).toMatchObject({ valid: false });
  });

  it("refuses the person's own email", () => {
    expect(checkPassword("pat@venue.example", { email: "Pat@Venue.example" })).toMatchObject({
      valid: false,
    });
  });

  it("refuses the local part of their email", () => {
    expect(checkPassword("patthemanager", { email: "patthemanager@venue.example" })).toMatchObject({
      valid: false,
    });
  });

  it("refuses the venue's own name, which anyone standing there can read", () => {
    expect(checkPassword("Main Street Cafe", { venueName: "Main Street Cafe" })).toMatchObject({
      valid: false,
    });
  });

  it("refuses one character repeated", () => {
    expect(checkPassword("aaaaaaaaaaaaaaa")).toMatchObject({ valid: false });
  });

  it("refuses something absurdly long", () => {
    expect(checkPassword("a quiet harbour ".repeat(40))).toMatchObject({ valid: false });
  });

  it("allows a venue name as part of a longer phrase", () => {
    // The rule is "not the venue name", not "must not contain it".
    expect(
      checkPassword("main street cafe by the river", { venueName: "Main Street Cafe" }),
    ).toMatchObject({ valid: true });
  });
});

describe("checkPasswordsMatch", () => {
  it("accepts two that agree", () => {
    expect(checkPasswordsMatch(good, good)).toMatchObject({ valid: true });
  });

  it("refuses two that do not", () => {
    expect(checkPasswordsMatch(good, `${good}!`)).toMatchObject({ valid: false });
  });

  it("is case sensitive", () => {
    expect(checkPasswordsMatch("abcdefghijkl", "ABCDEFGHIJKL")).toMatchObject({ valid: false });
  });
});
