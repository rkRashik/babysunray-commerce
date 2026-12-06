import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const files = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    return statSync(path.join(ROOT, rel)).isDirectory() ? files(rel) : /\.tsx?$/.test(rel) ? [rel] : [];
  });

// Orders and their money reach a page or the API only through reads that check the role (ADR-0014). The whole-record reads
// below check nothing, so no route, page, Server Action or API schema may call them.
describe("money reads", () => {
  it("pages and the API never call the reads that check no permission", () => {
    const raw = /^import [^;"]*\b(getOrderDetail|listOrders|orderQueueCounts|queueCondition|getOutstanding|getDailyMoney|getDailyOrders|referencesOnOtherOrders)\b[^;"]* from "/m;
    const found = [...files("src/app"), ...files("src/api")].filter((f) => raw.test(readFileSync(path.join(ROOT, f), "utf8")));
    expect(found).toEqual([]);
  });

  it("every answer with an order is projected for the caller's role", () => {
    const answers = files("src/app/api").filter((f) => readFileSync(path.join(ROOT, f), "utf8").includes("toOrderDto("));
    expect(answers.length).toBeGreaterThan(8);
    for (const f of answers) {
      const source = readFileSync(path.join(ROOT, f), "utf8");
      for (const [, argument] of source.matchAll(/toOrderDto\(([^)]*)/g)) expect(argument, f).toMatch(/^(orderView\(principal, value|await readOrder\(db, principal, orderId)/);
    }
  });
});
