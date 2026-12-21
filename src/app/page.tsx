import Link from "next/link";
import { isDemoMode, isSelfServeSignUpOpen } from "@/config/features";

const STEPS = [
  {
    title: "They tap a tag",
    body: "An NFC tag on your counter, or the printed QR code beside it. The card opens in their browser — nothing to download, no account to make.",
  },
  {
    title: "Your staff approve the visit",
    body: "Every stamp needs a tap on your tablet, so a copied tag earns nobody anything. One stamp per customer per day, and never more than the card holds.",
  },
  {
    title: "The card lives on their phone",
    body: "Google Wallet, or a web page saved to the home screen. It updates itself the moment a stamp is approved.",
  },
] as const;

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      {isDemoMode() ? (
        <p className="mb-6 rounded-xl border-2 border-dashed border-merkur-deep/25 bg-white p-3 text-sm font-medium">
          Demo deployment. Accounts have no password and anyone can make one — please do not put
          real customer details into it.
        </p>
      ) : null}

      <p className="text-xs font-semibold tracking-widest text-merkur-deep/60 uppercase">Looply</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-5xl">
        The paper stamp card, on your customers&apos; phones.
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-merkur-deep/80">
        Set it up in two minutes. Your customers tap a tag on the counter and the card is on their
        phone — no app, no sign-up. Your staff approve each visit from a tablet, so nobody collects
        a stamp they did not earn.
      </p>

      {isSelfServeSignUpOpen() ? (
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-xl bg-merkur-deep px-6 py-4 text-base font-bold text-white"
          >
            Start your loyalty card
          </Link>
          <Link
            href="/sign-in"
            className="rounded-xl border-2 border-merkur-deep/20 px-6 py-4 text-base font-bold"
          >
            Sign in
          </Link>
        </div>
      ) : (
        <div className="mt-8">
          <Link
            href="/sign-in"
            className="rounded-xl bg-merkur-deep px-6 py-4 text-base font-bold text-white"
          >
            Sign in
          </Link>
        </div>
      )}

      <section className="mt-14 grid gap-4 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <div key={step.title} className="rounded-xl bg-white p-5 shadow-sm">
            <span className="flex size-8 items-center justify-center rounded-full bg-merkur-sun text-sm font-black">
              {index + 1}
            </span>
            <h2 className="mt-3 text-base font-bold">{step.title}</h2>
            <p className="mt-1.5 text-sm text-merkur-deep/80">{step.body}</p>
          </div>
        ))}
      </section>

      <section className="mt-12 rounded-xl bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold">What you get on day one</h2>
        <ul className="mt-3 grid gap-2 text-sm text-merkur-deep/80 sm:grid-cols-2">
          <li>A card with as many stamps as you choose, and your own wording on each.</li>
          <li>A tablet dashboard: who is waiting, who has been in, who has finished a card.</li>
          <li>Your own name and colours on the card, not ours.</li>
          <li>Customers and visits exported to a spreadsheet whenever you want them.</li>
          <li>Every decision recorded — who approved what, and when.</li>
          <li>Google Wallet passes that update themselves.</li>
        </ul>
      </section>

      <footer className="mt-12 border-t border-merkur-deep/10 pt-5 text-xs text-merkur-deep/60">
        Looply holds a customer&apos;s name and mobile number, and records their visits. It issues
        nothing and redeems nothing.
      </footer>
    </main>
  );
}
