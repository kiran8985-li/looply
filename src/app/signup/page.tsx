import Link from "next/link";
import { redirect } from "next/navigation";
import { getContainer } from "@/config/container";
import { isDemoMode, isPasswordSignInConfigured, isSelfServeSignUpOpen } from "@/config/features";
import { SignUpForm } from "./SignUpForm";

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  if (await getContainer().auth.currentStaff()) redirect("/dashboard");

  if (!isSelfServeSignUpOpen()) {
    return (
      <main className="mx-auto max-w-md px-5 py-16">
        <h1 className="text-2xl font-bold">Sign-up is closed here</h1>
        <p className="mt-3 text-sm text-merkur-deep/80">
          This deployment does not take new businesses, because a live site does not let a passer-by
          create an account. If you have one already, you can{" "}
          <Link href="/sign-in" className="font-semibold underline">
            sign in
          </Link>
          .
        </p>
        <p className="mt-4 rounded-xl bg-merkur-deep/5 p-4 text-sm text-merkur-deep/80">
          <span className="font-semibold">Running this deployment yourself?</span> To open sign-up
          for a demo, set the environment variable{" "}
          <code className="font-mono font-semibold">DEMO_MODE</code> to{" "}
          <code className="font-mono font-semibold">true</code> on your host and redeploy. A new
          variable only takes effect on the next build, never on the site already running.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-lg px-5 py-10">
      {isDemoMode() ? (
        <p className="mb-5 rounded-xl border-2 border-dashed border-merkur-deep/25 bg-white p-3 text-sm font-medium">
          This is a demo. Accounts here have no password and anyone can create one, so do not put
          real customer details into it.
        </p>
      ) : null}

      <h1 className="text-2xl font-bold">Start your loyalty card</h1>
      <p className="mt-2 text-sm text-merkur-deep/80">
        Two minutes. You get a card your customers add to their phone, and a dashboard your staff
        run from a tablet. No app for anyone to download.
      </p>

      <SignUpForm withPassword={isPasswordSignInConfigured()} />

      <p className="mt-6 text-sm text-merkur-deep/70">
        Already set up?{" "}
        <Link href="/sign-in" className="font-semibold underline">
          Sign in
        </Link>
        .
      </p>
    </main>
  );
}
