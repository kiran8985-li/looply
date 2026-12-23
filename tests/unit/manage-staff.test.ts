import { describe, expect, it } from "vitest";
import {
  canChangeRole,
  canRemove,
  checkStaffInput,
  countManagers,
} from "@/domain/services/manage-staff";

const team = [
  { id: "a", role: "manager" as const },
  { id: "b", role: "staff" as const },
  { id: "c", role: "staff" as const },
];
const twoManagers = [...team, { id: "d", role: "manager" as const }];

describe("checkStaffInput", () => {
  const good = { name: "Demo Robin", email: "robin@example.invalid", role: "staff" as const };

  it("accepts a sound entry and tidies it", () => {
    const out = checkStaffInput({ ...good, name: "  Demo   Robin ", email: "ROBIN@Example.Invalid" });
    expect(out).toEqual({ valid: true, name: "Demo Robin", email: "robin@example.invalid", role: "staff" });
  });

  it.each([
    ["name", { name: "A" }],
    ["email", { email: "nope" }],
    ["role", { role: "owner" as unknown as "staff" }],
  ] as const)("refuses a bad %s", (field, override) => {
    expect(checkStaffInput({ ...good, ...override })).toMatchObject({ valid: false, field });
  });
});

describe("never leave a tenant without a manager", () => {
  it("refuses to demote the only manager", () => {
    expect(canChangeRole(team, "a", "staff")).toMatchObject({ allowed: false });
  });

  it("allows demoting a manager when another remains", () => {
    expect(canChangeRole(twoManagers, "a", "staff")).toEqual({ allowed: true });
  });

  it("allows promoting anyone", () => {
    expect(canChangeRole(team, "b", "manager")).toEqual({ allowed: true });
  });

  it("is a no-op when the role does not change", () => {
    expect(canChangeRole(team, "a", "manager")).toEqual({ allowed: true });
  });

  it("refuses to remove the only manager", () => {
    expect(canRemove(team, "a", "b")).toMatchObject({ allowed: false });
  });

  it("allows removing a manager when another remains", () => {
    expect(canRemove(twoManagers, "a", "d")).toEqual({ allowed: true });
  });

  it("will not let anyone remove themselves", () => {
    expect(canRemove(twoManagers, "a", "a")).toMatchObject({
      allowed: false,
      message: expect.stringContaining("your own"),
    });
  });

  it("refuses someone who has already gone", () => {
    expect(canRemove(team, "zz", "a")).toMatchObject({ allowed: false });
    expect(canChangeRole(team, "zz", "manager")).toMatchObject({ allowed: false });
  });

  it("counts managers", () => {
    expect(countManagers(team)).toBe(1);
    expect(countManagers(twoManagers)).toBe(2);
  });
});
