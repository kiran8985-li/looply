import { notFound } from "next/navigation";
import { brandOf, brandStyle } from "@/domain/branding";
import { getContainer } from "@/config/container";
import { campaignPhase, stampLabelsFor } from "@/domain/campaign";
import { formatLocal } from "@/domain/calendar";
import { Disclaimer } from "@/components/Disclaimer";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ venue: string }>;
  searchParams: Promise<{ error?: string; field?: string }>;
};

/** Registration, reached by tapping NFC tag 1 or scanning its QR code. */
export default async function JoinPage({ params, searchParams }: Props) {
  const { venue: venueSlug } = await params;
  const { error, field } = await searchParams;

  const { campaigns, clock } = getContainer();
  const found = await campaigns.currentForVenue(venueSlug);
  if (!found) notFound();

  const { organisation, venue, campaign } = found;
  const phase = campaignPhase(campaign, clock.now());
  const labels = stampLabelsFor(campaign);

  return (
    <main className="mx-auto max-w-md px-5 py-8" style={brandStyle(brandOf(organisation))}>
      <header>
        <p className="text-xs font-semibold tracking-widest text-brand-ink/60 uppercase">
          {organisation.name} · {venue.name}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{campaign.name}</h1>
        <p className="mt-2 text-sm text-brand-ink/80">
          {campaign.stampCount} stamps, one per visit. Runs {formatLocal(campaign.startsAt, venue.timeZone)} to{" "}
          {formatLocal(campaign.endsAt, venue.timeZone)}.
        </p>
      </header>

      {phase !== "running" ? (
        <p className="mt-8 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
          {phase === "before"
            ? "Sign-ups open when the campaign starts. Please ask a member of staff."
            : "This card has finished. Please ask staff about the next one."}
        </p>
      ) : (
        <form action="/api/join" method="post" className="mt-8 space-y-5" noValidate>
          <input type="hidden" name="venue" value={venue.slug} />

          {error ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">
              {error}
            </p>
          ) : null}

          <div>
            <label htmlFor="fullName" className="block text-sm font-semibold">
              Full name
            </label>
            <input
              id="fullName"
              name="fullName"
              type="text"
              autoComplete="name"
              required
              maxLength={80}
              aria-invalid={field === "fullName"}
              className="mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
            />
          </div>

          <div>
            <label htmlFor="mobile" className="block text-sm font-semibold">
              Mobile number
            </label>
            <input
              id="mobile"
              name="mobile"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              placeholder="07700 900123"
              aria-invalid={field === "mobile"}
              className="mt-1 w-full rounded-xl border border-brand-ink/20 bg-white px-3 py-3 text-base"
            />
          </div>

          <div className="rounded-xl bg-white p-4 shadow-sm">
            <label className="flex gap-3 text-sm">
              <input
                id="consent"
                name="consent"
                type="checkbox"
                value="yes"
                required
                aria-invalid={field === "consent"}
                className="mt-0.5 size-5 shrink-0"
              />
              <span>
                I agree that {organisation.name} may hold my name and mobile number to run this
                loyalty card. Nothing else is collected, and I can ask them to delete it at any
                time.
              </span>
            </label>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-brand-ink px-4 py-4 text-base font-bold text-brand-on-ink"
          >
            Get my card
          </button>

          <p className="text-xs text-brand-ink/70">
            Staff check ID at the door. Your first visit appears for staff to approve.
          </p>
          <Disclaimer text={organisation.disclaimer} />
        </form>
      )}

      <section className="mt-10">
        <h2 className="text-sm font-semibold">What you collect</h2>
        <ol className="mt-3 space-y-1 text-sm text-brand-ink/80">
          {labels.map((label, index) => (
            <li key={`${index}-${label}`}>
              {index + 1}. {label}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
