import { describe, expect, it } from "vitest";
import { campaignChanges, checkCampaignEdit } from "@/domain/services/edit-campaign";
import type { Campaign } from "@/domain/types";

const before: Campaign = {
  id: "c1",
  name: "Festive",
  startsAt: new Date("2026-12-26T00:00:00Z"),
  endsAt: new Date("2027-01-03T23:59:59Z"),
  stampCount: 6,
  stampLabels: ["a", "b", "c", "d", "e", "f"],
};

const good = {
  name: "Festive",
  startsAt: "2026-12-26T00:00:00Z",
  endsAt: "2027-01-03T23:59:59Z",
  stampCount: 6,
  stampLabels: ["a", "b", "c", "d", "e", "f"],
};

describe("checkCampaignEdit", () => {
  it("accepts a sound edit and trims the name", () => {
    const out = checkCampaignEdit({ ...good, name: "  Festive 2027 " }, { highestStampsHeld: 0 });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.edit.name).toBe("Festive 2027");
  });

  it("refuses an end before the start", () => {
    const out = checkCampaignEdit(
      { ...good, endsAt: "2026-12-01T00:00:00Z" },
      { highestStampsHeld: 0 },
    );
    expect(out).toMatchObject({ ok: false, field: "endsAt" });
  });

  it("refuses an end equal to the start", () => {
    const out = checkCampaignEdit({ ...good, endsAt: good.startsAt }, { highestStampsHeld: 0 });
    expect(out).toMatchObject({ ok: false, field: "endsAt" });
  });

  it("refuses a date that is not a date", () => {
    expect(checkCampaignEdit({ ...good, startsAt: "soon" }, { highestStampsHeld: 0 })).toMatchObject({
      ok: false,
      field: "startsAt",
    });
  });

  it("refuses a name that is too short", () => {
    expect(checkCampaignEdit({ ...good, name: "F" }, { highestStampsHeld: 0 })).toMatchObject({
      ok: false,
      field: "name",
    });
  });

  it.each([0, 21, 2.5])("refuses a stamp count of %s", (stampCount) => {
    expect(checkCampaignEdit({ ...good, stampCount }, { highestStampsHeld: 0 })).toMatchObject({
      ok: false,
      field: "stampCount",
    });
  });

  it("will not shorten a card below what a customer already holds (rule 3)", () => {
    const out = checkCampaignEdit({ ...good, stampCount: 3 }, { highestStampsHeld: 5 });
    expect(out).toMatchObject({ ok: false, field: "stampCount" });
    if (!out.ok) expect(out.message).toContain("5");
  });

  it("allows shortening down to exactly what the highest holder has", () => {
    const out = checkCampaignEdit(
      { ...good, stampCount: 5, stampLabels: ["a", "b", "c", "d", "e"] },
      { highestStampsHeld: 5 },
    );
    expect(out.ok).toBe(true);
  });

  it("pads missing labels and trims the extra ones", () => {
    const out = checkCampaignEdit(
      { ...good, stampCount: 4, stampLabels: ["one", "two"] },
      { highestStampsHeld: 0 },
    );
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.edit.stampLabels).toEqual(["one", "two", "Stamp 3", "Stamp 4"]);
  });

  it("refuses a blank label", () => {
    const out = checkCampaignEdit(
      { ...good, stampLabels: ["a", "   ", "c", "d", "e", "f"] },
      { highestStampsHeld: 0 },
    );
    expect(out).toMatchObject({ ok: false, field: "stampLabels" });
  });
});

describe("campaignChanges", () => {
  it("is empty when nothing moved", () => {
    const out = checkCampaignEdit(good, { highestStampsHeld: 0 });
    expect(out.ok).toBe(true);
    if (out.ok) expect(campaignChanges(before, out.edit)).toEqual({});
  });

  it("records only what changed, with before and after", () => {
    const out = checkCampaignEdit({ ...good, name: "Spring" }, { highestStampsHeld: 0 });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(campaignChanges(before, out.edit)).toEqual({
        name: { from: "Festive", to: "Spring" },
      });
    }
  });

  it("records a label change", () => {
    const out = checkCampaignEdit(
      { ...good, stampLabels: ["a", "b", "c", "d", "e", "CHANGED"] },
      { highestStampsHeld: 0 },
    );
    expect(out.ok).toBe(true);
    if (out.ok) expect(campaignChanges(before, out.edit)).toHaveProperty("stampLabels");
  });
});
