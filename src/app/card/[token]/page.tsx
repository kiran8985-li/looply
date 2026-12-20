import { notFound } from "next/navigation";
import { getContainer } from "@/config/container";
import { stampLabelsFor } from "@/domain/campaign";
import { formatLondon } from "@/domain/london";
import { cardStatusFor, stampsLabel, stampsRemaining } from "@/domain/stamp-rules";
import { isAppleWalletEnabled, isGoogleWalletEnabled } from "@/config/features";
import { Disclaimer } from "@/components/Disclaimer";
import { StampGrid } from "@/components/StampGrid";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ welcomeBack?: string; notice?: string }>;
};

const STATUS_TEXT = {
  active: "Active",
  completed: "Complete",
  expired: "Expired",
} as const;

/**
 * The web card: the fallback that always works, and the only card view until a Wallet's keys are
 * added. Stamps are read from the database, never from a Wallet.
 */
export default async function CardPage({ params, searchParams }: Props) {
  const { token } = await params;
  const { welcomeBack, notice } = await searchParams;

  const { cards, clock } = getContainer();
  const view = await cards.findByToken(token);
  if (!view) notFound();

  const { card, campaign, venue, customer, visits } = view;
  const now = clock.now();
  const status = cardStatusFor(card, campaign, now);
  const labels = stampLabelsFor(campaign);
  const pending = visits.filter((v) => v.status === "pending").length;
  const approved = visits.filter((v) => v.status === "approved");

  return (
    <main className="mx-auto max-w-md px-5 pt-8 pb-20">
      {notice ? (
        <p role="status" className="mb-4 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
          {notice}
        </p>
      ) : null}

      {welcomeBack ? (
        <p className="mb-4 rounded-xl bg-merkur-sun/20 p-3 text-sm font-medium">
          You already have a card for this campaign — here it is.
        </p>
      ) : null}

      <section className="rounded-2xl bg-merkur-deep p-5 text-white shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-widest uppercase opacity-70">
              MERKUR {venue.name}
            </p>
            <h1 className="mt-1 text-xl font-bold">{campaign.name} card</h1>
          </div>
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
            {STATUS_TEXT[status]}
          </span>
        </div>

        <p className="mt-5 text-4xl font-black tabular-nums">{stampsLabel(card, campaign)}</p>
        <p className="text-sm opacity-80">
          {customer.fullName} · {card.publicCode}
        </p>
      </section>

      <section className="mt-5">
        <StampGrid stamps={card.stamps} labels={labels} />
      </section>

      {pending > 0 ? (
        <p className="mt-5 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
          Your visit is waiting for a member of staff to approve it. Show this screen at the counter.
        </p>
      ) : status === "active" ? (
        <p className="mt-5 text-sm text-merkur-deep/80">
          {stampsRemaining(card, campaign)} stamps to go. Tap the check-in tag on your next visit.
        </p>
      ) : null}

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold">Add to your phone</h2>
        {isGoogleWalletEnabled() || isAppleWalletEnabled() ? (
          <div className="mt-3 space-y-2">
            {isGoogleWalletEnabled() ? (
              <a
                href={`/api/wallet/google?token=${encodeURIComponent(token)}`}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-merkur-ink px-4 py-3.5 text-base font-bold text-white"
              >
                Add to Google Wallet
              </a>
            ) : null}
            {isAppleWalletEnabled() ? (
              <a
                href={`/api/wallet/apple?token=${encodeURIComponent(token)}`}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-merkur-ink px-4 py-3.5 text-base font-bold text-white"
              >
                Add to Apple Wallet
              </a>
            ) : null}
            <p className="text-xs text-merkur-deep/70">
              The pass updates by itself when staff add a stamp.
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-merkur-deep/80">
            Apple Wallet and Google Wallet are not switched on yet. Save this page to your home
            screen — the stamps on it are the real record.
          </p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-semibold">Your visits</h2>
        {approved.length === 0 ? (
          <p className="mt-2 text-sm text-merkur-deep/70">No approved visits yet.</p>
        ) : (
          <ol className="mt-2 space-y-1 text-sm text-merkur-deep/80">
            {approved.map((visit, index) => (
              <li key={visit.id}>
                Stamp {index + 1} · {visit.decidedAt ? formatLondon(visit.decidedAt) : visit.approvedDate}
              </li>
            ))}
          </ol>
        )}
      </section>

      <footer className="mt-8 space-y-2 border-t border-merkur-deep/10 pt-4">
        <p className="text-xs text-merkur-deep/70">
          Campaign {formatLondon(campaign.startsAt)} to {formatLondon(campaign.endsAt)}. Staff check
          ID at the door.
        </p>
        <Disclaimer />
      </footer>
    </main>
  );
}
