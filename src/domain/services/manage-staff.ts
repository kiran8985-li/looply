/**
 * Adding, changing and removing the people who run a venue.
 *
 * The rule worth naming: a tenant must never be left without a manager. Only a manager can add
 * staff, edit the campaign or export data, so demoting or removing the last one locks the
 * business out of its own dashboard with no way back in.
 */

import type { StaffRole } from "../types";

export type StaffInput = { name: string; email: string; role: StaffRole };

export type StaffCheck =
  | { valid: true; name: string; email: string; role: StaffRole }
  | { valid: false; field: "name" | "email" | "role"; message: string };

export function checkStaffInput(input: StaffInput): StaffCheck {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) {
    return { valid: false, field: "name", message: "Enter the person's name." };
  }
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) {
    return { valid: false, field: "email", message: "Enter a working email address." };
  }
  if (input.role !== "staff" && input.role !== "manager") {
    return { valid: false, field: "role", message: "Choose staff or manager." };
  }
  return { valid: true, name, email, role: input.role };
}

export type ExistingStaff = { id: string; role: StaffRole };

export type ChangeOutcome = { allowed: true } | { allowed: false; message: string };

/** Rule: never leave a tenant with no manager. */
export function canChangeRole(
  everyone: readonly ExistingStaff[],
  staffId: string,
  newRole: StaffRole,
): ChangeOutcome {
  const target = everyone.find((person) => person.id === staffId);
  if (!target) return { allowed: false, message: "That person is no longer on the team." };
  if (target.role === newRole) return { allowed: true };

  if (target.role === "manager" && newRole === "staff" && countManagers(everyone) <= 1) {
    return {
      allowed: false,
      message:
        "This is the only manager. Make someone else a manager first, or nobody will be able to " +
        "change the campaign or add staff.",
    };
  }
  return { allowed: true };
}

export function canRemove(
  everyone: readonly ExistingStaff[],
  staffId: string,
  actingStaffId: string,
): ChangeOutcome {
  if (staffId === actingStaffId) {
    return { allowed: false, message: "You cannot remove your own account." };
  }
  const target = everyone.find((person) => person.id === staffId);
  if (!target) return { allowed: false, message: "That person is no longer on the team." };
  if (target.role === "manager" && countManagers(everyone) <= 1) {
    return { allowed: false, message: "This is the only manager. Make someone else a manager first." };
  }
  return { allowed: true };
}

export function countManagers(everyone: readonly ExistingStaff[]): number {
  return everyone.filter((person) => person.role === "manager").length;
}
