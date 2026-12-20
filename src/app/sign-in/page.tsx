import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { allStaff } from "@/adapters/auth/staff-lookup";
import { SignInForm } from "./SignInForm";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  const auth = getContainer().auth;
  if (await auth.currentStaff()) redirect("/dashboard");

  const devStaff = auth.kind === "development" ? await allStaff() : [];

  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Staff sign-in</h1>
      <p className="mt-2 text-sm text-merkur-deep/80">Looply dashboard for MERKUR.</p>

      {auth.kind === "unavailable" ? (
        <p className="mt-8 rounded-xl bg-white p-4 text-sm shadow-sm">
          Staff sign-in is not configured yet. Add the Supabase keys to switch it on.
        </p>
      ) : (
        <SignInForm kind={auth.kind} staff={devStaff.map((s) => ({ id: s.id, name: s.name, role: s.role, venueName: s.venueName }))} />
      )}
    </main>
  );
}
