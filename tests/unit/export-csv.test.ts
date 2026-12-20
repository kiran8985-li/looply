import { describe, expect, it } from "vitest";
import { csvCell, exportFilename, toCsv } from "@/domain/services/export-csv";

describe("csvCell", () => {
  it("leaves plain text alone", () => {
    expect(csvCell("Demo Alex")).toBe("Demo Alex");
    expect(csvCell(6)).toBe("6");
  });

  it("renders null and undefined as empty", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(csvCell("Smith, Alex")).toBe('"Smith, Alex"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("defuses a value a spreadsheet would run as a formula", () => {
    // A reason field typed by staff must never execute in Excel.
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+44 7700 900123")).toBe("'+44 7700 900123");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@someone")).toBe("'@someone");
  });

  it("quotes a defused value that also needs quoting", () => {
    expect(csvCell("=SUM(1,2)")).toBe('"\'=SUM(1,2)"');
  });
});

describe("toCsv", () => {
  it("writes a header and rows with CRLF and a trailing newline", () => {
    expect(toCsv(["a", "b"], [[1, 2], [3, 4]])).toBe("a,b\r\n1,2\r\n3,4\r\n");
  });

  it("writes just the header when there are no rows", () => {
    expect(toCsv(["a", "b"], [])).toBe("a,b\r\n");
  });
});

describe("exportFilename", () => {
  it("names the venue, the content and the day", () => {
    expect(exportFilename("customers", "welling", new Date("2026-12-28T12:00:00Z"))).toBe(
      "looply-welling-customers-2026-12-28.csv",
    );
  });
});
