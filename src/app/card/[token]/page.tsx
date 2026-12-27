import Link from "next/link";
import { notFound } from "next/navigation";
import { getContainer } from "@/config/container";
import { brandOf, brandStyle } from "@/domain/branding";
import { campaignPhase } from "@/domain/campaign";
import { movedOnFrom } from "@/domain/moved-on";
import { stampLabelsFor } from "@/domain/campaign";
import { formatLocal } from "@/domain/calendar";
import { cardStatusFor, stampsLabel, stampsRemaining } from "@/domain/stamp-rules";
import { rewardState } from "@/domain/services/redeem-reward";
import { isGoogleWalletEnabled } from "@/config/features";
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

  const { organisation, card, campaign, venue, customer, visits } = view;
  const now = clock.now();
  const status = cardStatusFor(card, campaign, now);
  const labels = stampLabelsFor(campaign);
  const reward = rewardState({
    sector: organisation.sector,
    card,
    completedAt: view.completedAt,
    alreadyRedeemed:
      view.completedAt !== null &&
      view.redemptions.some((r) => r.completedAt.getTime() === view.completedAt?.getTime()),
    campaign,
    timeZone: venue.timeZone,
    now,
  });
  const pending = visits.filter((v) => v.status === "pending").length;
  const approved = visits.filter((v) => v.status === "approved");

  /**
   * Has the venue moved on to a different card?
   *
   * Only asked once this one is no longer active, so an ordinary card costs no extra query.
   */
  const current =
    status === "active" ? null : await getContainer().campaigns.currentForVenue(venue.slug);
  const moved = current
    ? movedOnFrom({
        cardCampaignId: campaign.id,
        current: { id: current.campaign.id, name: current.campaign.name },
        currentPhase: campaignPhase(current.campaign, now),
        venueSlug: venue.slug,
      })
    : { moved: false as const };

  return (
    // Through brandStyle, so what reaches the style attribute has been checked to be a colour,
    // and the text on it is the one that can actually be read on it.
    <main className="mx-auto max-w-md px-5 pt-8 pb-20" style={brandStyle(brandOf(organisation))}>
      {notice ? (
        <p role="status" className="mb-4 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
          {notice}
        </p>
      ) : null}

      {welcomeBack ? (
        <p className="mb-4 rounded-xl bg-brand-accent/20 p-3 text-sm font-medium">
          You already have a card for this campaign — here it is.
        </p>
      ) : null}

      <section className="rounded-2xl bg-brand-ink p-5 text-brand-on-ink shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {organisation.logoUri ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={organisation.logoUri}
                alt=""
                width={40}
                height={40}
                className="size-10 shrink-0 rounded-lg bg-current/10 object-contain"
              />
            ) : null}
            <div>
              <p className="text-xs font-semibold tracking-widest uppercase opacity-70">
                {organisation.name} · {venue.name}
              </p>
              <h1 className="mt-1 text-xl font-bold">{campaign.name}</h1>
            </div>
          </div>
          <span className="rounded-full bg-current/15 px-3 py-1 text-xs font-bold">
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

      {reward.state === "ready" ? (
        <p className="mt-5 rounded-xl bg-brand-accent/25 p-4 text-sm font-semibold">
          Your card is full. Ask a member of staff for {reward.rewardLabel}.
          {reward.lapsesOn ? (
            <span className="block font-normal">Collect it by {reward.lapsesOn}.</span>
          ) : null}
        </p>
      ) : null}

      {moved.moved ? (
        /* Their saved link still works and still shows the stamps they earned — but it is a
           card the venue has moved on from, and without this a loyal customer is left holding
           a dead card with no way to the live one. */
        <section className="mt-5 rounded-xl border-2 border-brand-accent bg-white p-4 shadow-sm">
          <p className="text-sm font-semibold">
            This card has finished. {venue.name} is running {moved.campaignName} now.
          </p>
          <Link
            href={moved.joinPath}
            className="mt-3 block rounded-xl bg-brand-ink px-4 py-3.5 text-center text-base font-bold text-brand-on-ink"
          >
            Start the new card
          </Link>
          <p className="mt-2 text-xs text-brand-ink/60">
            The stamps below stay here. They belong to the card that has finished.
          </p>
        </section>
      ) : null}

      {reward.state === "lapsed" ? (
        <p className="mt-5 rounded-xl bg-white p-4 text-sm shadow-sm">
          {reward.rewardLabel} lapsed before it was collected. You can start a new card.
        </p>
      ) : null}

      {pending > 0 ? (
        <p className="mt-5 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
          Your visit is waiting for a member of staff to approve it. Show this screen at the counter.
        </p>
      ) : status === "active" ? (
        <p className="mt-5 text-sm text-brand-ink/80">
          {stampsRemaining(card, campaign)} stamps to go. Tap the check-in tag on your next visit.
        </p>
      ) : null}

      <section className="mt-6 rounded-xl bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold">Add to your phone</h2>
        {isGoogleWalletEnabled() ? (
          <div className="mt-3 space-y-2">
            <a
              href={`/api/wallet/google?token=${encodeURIComponent(token)}`}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3.5 text-base font-bold text-white"
            >
              Add to Google Wallet
            </a>
            <p className="text-xs text-brand-ink/70">
              The pass updates by itself when staff add a stamp.
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm text-brand-ink/80">
            Google Wallet is not switched on yet. Save this page to your home screen — the stamps
            on it are the real record.
          </p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-semibold">Your visits</h2>
        {approved.length === 0 ? (
          <p className="mt-2 text-sm text-brand-ink/70">No approved visits yet.</p>
        ) : (
          <ol className="mt-2 space-y-1 text-sm text-brand-ink/80">
            {approved.map((visit, index) => (
              <li key={visit.id}>
                Stamp {index + 1} · {visit.decidedAt ? formatLocal(visit.decidedAt, venue.timeZone) : visit.approvedDate}
              </li>
            ))}
          </ol>
        )}
      </section>

      <footer className="mt-8 space-y-2 border-t border-brand-ink/10 pt-4">
        <p className="text-xs text-brand-ink/70">
          Campaign {formatLocal(campaign.startsAt, venue.timeZone)} to {formatLocal(campaign.endsAt, venue.timeZone)}. Staff check
          ID at the door.
        </p>
        <Disclaimer text={organisation.disclaimer} />
      </footer>
    </main>
  );
}
