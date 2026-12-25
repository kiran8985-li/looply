/**
 * CSV download. Manager only, checked on the server, and every download is written to the audit
 * log with the staff id (CLAUDE.md section 6, rule 7).
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getContainer } from "@/config/container";
import { scopeOf } from "@/ports/auth";
import { exportFilename, toCsv } from "@/domain/services/export-csv";
import { formatLocal } from "@/domain/calendar";

export const runtime = "nodejs";

const whatSchema = z.enum(["customers", "visits", "ledger"]);

export async function GET(request: NextRequest) {
  const { auth, dashboard, auditLog, clock } = getContainer();
  const staff = await auth.currentStaff();
  if (!staff) {
    return NextResponse.redirect(new URL("/sign-in", request.nextUrl.origin), { status: 303 });
  }
  if (staff.role !== "manager") {
    return NextResponse.json({ error: "Only a manager can export." }, { status: 403 });
  }

  const what = whatSchema.safeParse(request.nextUrl.searchParams.get("what"));
  if (!what.success) return NextResponse.json({ error: "Unknown export." }, { status: 400 });

  const now = clock.now();
  // Times are shown in the venue's own zone, the same one the stamp rules measure days in.
  const timeZone = staff.venueTimeZone;
  let csv: string;
  let rowCount: number;

  if (what.data === "customers") {
    const rows = await dashboard.exportCustomers(scopeOf(staff), staff.venueSlug);
    rowCount = rows.length;
    csv = toCsv(
      [
        "Card code",
        "Name",
        "Mobile",
        "Stamps",
        "Status",
        "Registered",
        "Consented",
        "How they agreed",
        "Staff present",
        "Last stamp",
      ],
      rows.map((row) => [
        row.cardCode,
        row.customerName,
        // Blank, not "null": an erased customer has no number, and the CSV should read that way.
        row.mobile ?? "",
        row.stamps,
        row.status,
        formatLocal(row.registeredAt, timeZone),
        formatLocal(row.consentAt, timeZone),
        row.consentMethod === "venue_tablet" ? "On the venue tablet" : "On their own phone",
        row.registeredByName ?? "",
        row.lastStampAt ? formatLocal(row.lastStampAt, timeZone) : "",
      ]),
    );
  } else if (what.data === "ledger") {
    const rows = await getContainer().ledger.forExport(scopeOf(staff), staff.venueSlug);
    rowCount = rows.length;
    csv = toCsv(
      ["When", "Card code", "Name", "Movement", "Change", "Balance after", "Local date", "Staff", "Note"],
      rows.map((row) => [
        formatLocal(row.at, timeZone),
        row.cardCode,
        row.customerName,
        row.kind,
        row.delta > 0 ? `+${row.delta}` : String(row.delta),
        row.balanceAfter,
        row.localDate ?? "",
        row.staffName ?? "",
        row.reason ?? "",
      ]),
    );
  } else {
    const rows = await dashboard.exportVisits(scopeOf(staff), staff.venueSlug);
    rowCount = rows.length;
    csv = toCsv(
      ["Card code", "Name", "Source", "Status", "Requested", "Decided", "London date", "Staff", "ID checked", "Reason"],
      rows.map((row) => [
        row.cardCode,
        row.customerName,
        row.source,
        row.status,
        formatLocal(row.requestedAt, timeZone),
        row.decidedAt ? formatLocal(row.decidedAt, timeZone) : "",
        row.approvedDate ?? "",
        row.staffName ?? "",
        row.idChecked ? "yes" : "no",
        row.reason ?? "",
      ]),
    );
  }

  await auditLog.record({
    staffId: staff.id,
    action: "export.download",
    targetType: "venue",
    targetId: staff.venueId,
    // The rows themselves are never logged, only how many there were.
    details: { what: what.data, rows: rowCount },
    at: now,
  });

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFilename(what.data, staff.venueSlug, now)}"`,
      "Cache-Control": "no-store",
    },
  });
}
