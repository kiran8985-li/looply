import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { brandOf, brandStyle } from "@/domain/branding";
import { getContainer } from "@/config/container";
import { campaignPhase } from "@/domain/campaign";
import { movedOnFrom } from "@/domain/moved-on";
import { Disclaimer } from "@/components/Disclaimer";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ venue: string }>;
  searchParams: Promise<{ error?: string }>;
};

/**
 * Check-in, reached by tapping NFC tag 2 or scanning its QR code.
 *
 * If this phone registered before, a cookie identifies the card and the check-in is created
 * straight away — pending, like every other, because a fixed tag address can be copied. If not,
 * the page asks the customer to show their pass to staff, who scan it on the tablet.
 */
export default async function CheckInPage({ params, searchParams }: Props) {
  const { venue: venueSlug } = await params;
  const { error } = await searchParams;

  const { campaigns, cards, clock } = getContainer();
  const found = await campaigns.currentForVenue(venueSlug);
  if (!found) notFound();

  const { organisation, venue, campaign } = found;
  const phase = campaignPhase(campaign, clock.now());
  const token = (await cookies()).get("looply_card")?.value;
  const known = token ? await cards.findByToken(token) : null;

  // A phone holding a card from an EARLIER campaign here: recognised, just out of date.
  const moved = known
    ? movedOnFrom({
        cardCampaignId: known.campaign.id,
        current: { id: campaign.id, name: campaign.name },
        currentPhase: phase,
        venueSlug: venue.slug,
      })
    : { moved: false as const };

  // A phone that already holds a card for this campaign goes straight to the check-in.
  if (known && known.campaign.id === campaign.id && phase === "running" && !error) {
    redirect(`/api/checkin?venue=${encodeURIComponent(venue.slug)}`);
  }

  return (
    <main className="mx-auto max-w-md px-5 py-8" style={brandStyle(brandOf(organisation))}>
      <p className="text-xs font-semibold tracking-widest text-brand-ink/60 uppercase">
        {organisation.name} · {venue.name}
      </p>
      <h1 className="mt-1 text-2xl font-bold">Check in</h1>

      {error ? (
        <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm font-medium text-red-800">
          {error}
        </p>
      ) : null}

      {phase !== "running" ? (
        <p className="mt-5 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
          {phase === "before"
            ? "The campaign has not started yet."
            : "This card has finished. Ask staff about the next one."}
        </p>
      ) : (
        <div className="mt-5 space-y-4">
          {moved.moved ? (
            <>
              {/* We recognise them perfectly. Their card is simply from the campaign before,
                  and telling a returning customer we do not know them is both untrue and
                  exactly the wrong thing to say to the person this product is for. */}
              <p className="rounded-xl bg-white p-4 text-sm shadow-sm">
                Welcome back. The card you were collecting on has finished — {venue.name} is
                running <span className="font-semibold">{moved.campaignName}</span> now.
              </p>
              <Link
                href={moved.joinPath}
                className="block rounded-xl bg-brand-ink px-4 py-4 text-center text-base font-bold text-brand-on-ink"
              >
                Start the new card
              </Link>
            </>
          ) : (
            <>
              <p className="rounded-xl bg-white p-4 text-sm shadow-sm">
                We do not recognise this phone. Open your card and show its QR code to a member
                of staff — they will scan it at the counter.
              </p>
              <Link
                href={`/join/${venue.slug}`}
                className="block rounded-xl bg-brand-ink px-4 py-4 text-center text-base font-bold text-brand-on-ink"
              >
                I do not have a card yet
              </Link>
            </>
          )}
        </div>
      )}

      <footer className="mt-8 border-t border-brand-ink/10 pt-4">
        <Disclaimer text={organisation.disclaimer} />
      </footer>
    </main>
  );
}
