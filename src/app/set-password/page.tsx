import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { isPasswordSignInConfigured } from "@/config/features";
import { MIN_PASSWORD_LENGTH } from "@/domain/passwords";
import { SetPasswordForm } from "./SetPasswordForm";

export const dynamic = "force-dynamic";

export default async function SetPasswordPage() {
  if (!isPasswordSignInConfigured()) redirect("/sign-in");

  // Reached from an invite or reset link, which leaves a session behind. Without one there is
  // nobody whose password this would be.
  const staff = await getContainer().auth.currentStaff();

  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Choose a password</h1>
      {staff ? (
        <>
          <p className="mt-2 text-sm text-merkur-deep/70">
            For {staff.name} at {staff.venueName}. At least {MIN_PASSWORD_LENGTH} characters — a
            few words you will remember is ideal.
          </p>
          <SetPasswordForm />
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-white p-4 text-sm text-merkur-deep/80 shadow-sm">
          This link has expired or was already used. Ask for a new one from the sign-in page.
        </p>
      )}
    </main>
  );
}
