/** Staff authentication port. Supabase Auth sits behind this (Day 2). */

import type { StaffRole } from "@/domain/types";

export type StaffMember = {
  id: string;
  authUserId: string;
  name: string;
  role: StaffRole;
  venueId: string;
};

export interface StaffAuth {
  /** The signed-in staff member for the current request, or null. */
  currentStaff(): Promise<StaffMember | null>;
}
