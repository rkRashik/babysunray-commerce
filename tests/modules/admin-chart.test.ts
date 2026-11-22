import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DailyBarChart } from "../../src/app/admin/_components/bar-chart";

// The dashboard's day-by-day chart, rendered on the server as it is in Admin.
const render = (values: number[]) =>
  renderToStaticMarkup(
    createElement(DailyBarChart, { title: "Money", points: values.map((value, i) => ({ date: `2026-11-0${i + 1}`, value })), format: (n: number) => String(n) }),
  );

describe("DailyBarChart", () => {
  it("says nothing was recorded only when every day is zero", () => {
    expect(render([0, 0, 0])).toContain("Nothing recorded in these days");
    expect(render([0, 5, 0])).not.toContain("Nothing recorded");
  });
  it("draws a day below zero below the baseline instead of hiding it", () => {
    const html = render([0, -500, 0]);
    expect(html).not.toContain("Nothing recorded");
    expect(html).toContain("of-bar-below");
    expect(html).toContain("Total -500");
  });
  it("offers the same figures as a table", () => {
    expect(render([3, 4])).toMatch(/<table[\s\S]*Mon,? 2 Nov[\s\S]*4<\/td>/);
  });
});
