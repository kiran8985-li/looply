import Link from "next/link";

/** A plain index. Customers never land here: they tap a tag that opens /join or /checkin. */
export default function Home() {
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-bold">Looply</h1>
      <p className="mt-2 text-sm text-merkur-deep/80">
        Digital loyalty card for MERKUR Slots. Customers reach this site by tapping an NFC tag or
        scanning the QR code beside it.
      </p>
      <ul className="mt-6 space-y-2 text-sm">
        <li>
          <Link className="font-semibold text-merkur-deep underline" href="/join/welling">
            /join/welling
          </Link>{" "}
          — registration tag
        </li>
        <li>
          <Link className="font-semibold text-merkur-deep underline" href="/checkin/welling">
            /checkin/welling
          </Link>{" "}
          — check-in tag
        </li>
        <li>
          <Link className="font-semibold text-merkur-deep underline" href="/dashboard">
            /dashboard
          </Link>{" "}
          — staff dashboard (tablet)
        </li>
      </ul>
    </main>
  );
}
