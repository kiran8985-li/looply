import Link from "next/link";
import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { isDemoMode, isSelfServeSignUpOpen } from "@/config/features";
import { SignInForm } from "./SignInForm";

export const dynamic = "force-dynamic";

/**
 * The seeded example accounts, written here rather than read from the database on purpose: this
 * page has no tenant yet, so any query across staff would show every business's people.
 */
const SEEDED_EXAMPLES = [
  "demo.pat@example.invalid (manager)",
  "demo.robin@example.invalid (staff)",
] as const;

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ problem?: string }>;
}) {
  const auth = getContainer().auth;
  if (await auth.currentStaff()) redirect("/dashboard");
  const { problem } = await searchParams;

  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Staff sign-in</h1>
      <p className="mt-2 text-sm text-merkur-deep/80">Sign in to your Looply dashboard.</p>

      {problem === "link" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
          That link has expired or was already used. Ask for a new one below.
        </p>
      ) : null}
      {problem === "off" ? (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
          Password sign-in is not switched on for this deployment.
        </p>
      ) : null}

      {auth.kind === "unavailable" ? (
        <p className="mt-8 rounded-xl bg-white p-4 text-sm shadow-sm">
          Staff sign-in is not switched on for this deployment. There are two ways to switch it
          on, both set in your host&rsquo;s environment variables and applied by a redeploy:
          set <code className="font-mono font-semibold">DEMO_MODE</code> to{" "}
          <code className="font-mono font-semibold">true</code> for a demo that signs in with an
          email and no password, or add the Supabase keys for real accounts with passwords.
        </p>
      ) : (
        <>
          {auth.kind === "development" ? (
            <div className="mt-6 rounded-xl border-2 border-dashed border-merkur-deep/25 bg-white p-4">
              <p className="text-sm font-bold">
                {isDemoMode() ? "Demo sign-in" : "Development sign-in"}
              </p>
              <p className="mt-1 text-sm text-merkur-deep/80">
                Supabase Auth is not configured, so there are no passwords yet: an email on its
                own signs you in. The seeded example accounts are{" "}
                {SEEDED_EXAMPLES.join(" and ")}.
              </p>
            </div>
          ) : null}
          <SignInForm kind={auth.kind} />
          {auth.kind === "supabase" ? (
            <p className="mt-4 text-sm">
              <Link
                href="/forgot-password"
                className="font-semibold underline underline-offset-4"
              >
                Forgotten your password?
              </Link>
            </p>
          ) : null}
        </>
      )}

      {isSelfServeSignUpOpen() ? (
        <p className="mt-6 text-sm text-merkur-deep/70">
          No account yet?{" "}
          <Link href="/signup" className="font-semibold underline">
            Start your loyalty card
          </Link>
          .
        </p>
      ) : null}
    </main>
  );
}
