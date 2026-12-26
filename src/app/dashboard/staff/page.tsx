import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { isSupabaseAuthConfigured } from "@/config/features";
import { scopeOf } from "@/ports/auth";
import { isPasswordSignInConfigured } from "@/config/features";
import { StaffList } from "./StaffList";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const { auth, staff: staffRepo } = getContainer();
  const me = await auth.currentStaff();
  if (!me) redirect("/sign-in");
  if (me.role !== "manager") {
    return (
      <p className="rounded-xl bg-white p-6 text-sm shadow-sm">
        Only a manager can see who works here.
      </p>
    );
  }

  const scope = scopeOf(me);
  const [team, venues] = await Promise.all([staffRepo.list(scope), staffRepo.venues(scope)]);

  return (
    <div>
      <h2 className="text-base font-bold">Staff</h2>
      <p className="mt-1 text-sm text-merkur-deep/70">
        Everyone who can sign in at {me.organisationName}. Managers can change the campaign,
        export data and void a stamp; staff can approve and reject check-ins.
      </p>

      {isSupabaseAuthConfigured() ? (
        <p className="mt-3 rounded-xl border-2 border-dashed border-merkur-deep/25 bg-white p-3 text-sm">
          Adding someone here gives them a place on the team. They also need a Supabase account
          with the same email before they can sign in — that part is not wired up yet.
        </p>
      ) : null}

      <StaffList
        me={{ id: me.id, name: me.name }}
        team={team.map((person) => ({
          id: person.id,
          name: person.name,
          email: person.email,
          role: person.role,
          venueName: person.venueName,
        }))}
        venues={venues}
        usesPasswords={isPasswordSignInConfigured()}
      />
    </div>
  );
}
