import { describe, expect, it } from "vitest";
import { dhakaDayStart, lastDays, parseDateRange, previousRange, rangeInstants } from "../../src/modules/reports/dates";

// Report date ranges: Dhaka calendar dates, both inclusive, as a half-open UTC interval.

describe("parseDateRange", () => {
  it("defaults to the first of this month up to today (Dhaka)", () => {
    expect(parseDateRange(undefined, undefined, "2026-11-15")).toEqual({ from: "2026-11-01", to: "2026-11-15" });
  });

  it("accepts a single day and a full year", () => {
    expect(parseDateRange("2026-03-01", "2026-03-01")).toEqual({ from: "2026-03-01", to: "2026-03-01" });
    expect(parseDateRange("2025-01-01", "2025-12-31").to).toBe("2025-12-31");
  });

  it.each([
    ["2026-02-30", "2026-03-01"],
    ["2026-13-01", "2026-12-01"],
    ["15-11-2026", "2026-11-16"],
    ["2026-11-16", "2026-11-15"],
    ["2024-01-01", "2026-01-01"],
  ])("refuses %s to %s", (from, to) => {
    expect(() => parseDateRange(from, to)).toThrow();
  });
});

describe("previousRange", () => {
  it("is as many days, ending the day before, over a month, a year and a leap day", () => {
    expect(previousRange({ from: "2026-12-01", to: "2026-12-01" })).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    expect(previousRange({ from: "2026-01-01", to: "2026-01-07" })).toEqual({ from: "2025-12-25", to: "2025-12-31" });
    expect(previousRange({ from: "2028-03-01", to: "2028-03-30" })).toEqual({ from: "2028-01-31", to: "2028-02-29" });
  });
});

describe("lastDays (dashboard ranges)", () => {
  it("counts back from today, inclusive, across a month end", () => {
    expect(lastDays(1, "2026-11-23")).toEqual({ from: "2026-11-23", to: "2026-11-23" });
    expect(lastDays(7, "2026-11-23")).toEqual({ from: "2026-11-17", to: "2026-11-23" });
    expect(lastDays(30, "2026-03-01")).toEqual({ from: "2026-01-31", to: "2026-03-01" });
  });
  it("refuses a range that is empty or too long", () => {
    expect(() => lastDays(0, "2026-11-23")).toThrow();
    expect(() => lastDays(367, "2026-11-23")).toThrow();
  });
});

describe("Dhaka day boundaries", () => {
  it("starts a Dhaka day at 18:00 UTC of the previous day", () => {
    expect(dhakaDayStart("2026-11-15").toISOString()).toBe("2026-11-14T18:00:00.000Z");
  });

  it("covers the whole last day and nothing of the next (month and year boundaries)", () => {
    const november = rangeInstants({ from: "2026-11-01", to: "2026-11-30" });
    expect(november.start.toISOString()).toBe("2026-10-31T18:00:00.000Z");
    expect(november.end.toISOString()).toBe("2026-11-30T18:00:00.000Z");
    const lastInstant = new Date("2026-11-30T17:59:59.999Z"); // 23:59:59.999 on 30 November in Dhaka
    expect(lastInstant >= november.start && lastInstant < november.end).toBe(true);
    const nextMidnight = new Date("2026-11-30T18:00:00.000Z"); // 00:00 on 1 December in Dhaka
    expect(nextMidnight < november.end).toBe(false);
    expect(rangeInstants({ from: "2026-12-31", to: "2026-12-31" }).end.toISOString()).toBe("2026-12-31T18:00:00.000Z");
  });

  it("handles a leap day", () => {
    expect(rangeInstants({ from: "2028-02-29", to: "2028-02-29" }).end.toISOString()).toBe("2028-02-29T18:00:00.000Z");
  });
});
