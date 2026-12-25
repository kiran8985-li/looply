import Link from "next/link";
import { isPasswordSignInConfigured } from "@/config/features";
import { ForgotPasswordForm } from "./ForgotPasswordForm";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Forgotten password</h1>
      {isPasswordSignInConfigured() ? (
        <>
          <p className="mt-2 text-sm text-merkur-deep/70">
            Give the email you sign in with and we will send a link to set a new password.
          </p>
          <ForgotPasswordForm />
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-white p-4 text-sm text-merkur-deep/80 shadow-sm">
          This deployment does not use passwords yet, so there is nothing to reset.
        </p>
      )}
      <p className="mt-6 text-sm">
        <Link href="/sign-in" className="font-semibold underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </main>
  );
}
