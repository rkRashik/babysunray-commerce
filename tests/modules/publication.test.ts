import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APPROVED_PUBLICATION_RULE, PROPOSED_PUBLICATION_RULE, publicationBlockers } from "../../src/modules/catalogue/publication";
import { evaluateReadiness, READINESS_ITEMS, type ReadinessInput } from "../../src/modules/catalogue/readiness";

const ROOT = path.resolve(import.meta.dirname, "../..");
const files = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    return statSync(path.join(ROOT, rel)).isDirectory() ? files(rel) : [rel];
  });

const complete: ReadinessInput = {
  nameEn: "Romper",
  nameBn: "রম্পার",
  descriptionEn: "Fictional.",
  descriptionBn: "কাল্পনিক।",
  fabricEn: "Cotton (fictional).",
  fabricBn: "সুতি (কাল্পনিক)।",
  fabricConfirmedAt: new Date(),
  careEn: "Wash cold.",
  careBn: "ঠান্ডা পানিতে ধুন।",
  categoryId: "00000000-0000-4000-8000-000000000000",
  variants: [{ size: "0-3M", status: "active" }],
  measurements: [{ size: "0-3M" }],
  media: [{ altEn: "Front", altBn: "সামনে" }],
};
const rule = { id: "unit-test-rule", items: ["fabric", "photo"] } as const;

describe("publication rules", () => {
  it("no publication rule is approved (requirement I-6), so every product is blocked", () => {
    expect(APPROVED_PUBLICATION_RULE).toBeNull();
    expect(publicationBlockers({ status: "draft", items: evaluateReadiness(complete), reviewCurrent: true }, APPROVED_PUBLICATION_RULE)).toEqual(["no_approved_rule"]);
  });

  it("under a rule: a current review, a draft, the rule's items and always the founder-stated items", () => {
    expect(publicationBlockers({ status: "draft", items: evaluateReadiness(complete), reviewCurrent: true }, rule)).toEqual([]);
    expect(publicationBlockers({ status: "published", items: evaluateReadiness(complete), reviewCurrent: true }, rule)).toEqual(["not_draft"]);
    expect(publicationBlockers({ status: "archived", items: evaluateReadiness(complete), reviewCurrent: false }, rule)).toEqual(["not_draft", "review_not_current"]);
    const incomplete = evaluateReadiness({ ...complete, nameBn: null, fabricConfirmedAt: null, media: [] });
    expect(publicationBlockers({ status: "draft", items: incomplete, reviewCurrent: true }, rule)).toEqual(["item:name", "item:fabric", "item:photo"]);
    // An empty rule still requires the founder-stated items (names, descriptions, an active priced SKU).
    expect(publicationBlockers({ status: "draft", items: evaluateReadiness({ ...complete, variants: [] }), reviewCurrent: true }, { id: "empty", items: [] })).toEqual(["item:variant"]);
  });

  it("the proposed rule (acceptance only) is every product readiness item; it is not the approved rule", () => {
    expect([...PROPOSED_PUBLICATION_RULE.items].sort()).toEqual(READINESS_ITEMS.map((i) => i.id).sort());
    expect(PROPOSED_PUBLICATION_RULE.id).toBe("i6-proposed-acceptance");
    expect(APPROVED_PUBLICATION_RULE).not.toBe(PROPOSED_PUBLICATION_RULE);
  });

  it("only the Owner's product page and Admin actions reach the publication services, and nothing on the API or the shop", () => {
    const reachable = [...files("src/app"), ...files("src/api")].filter((f) => /\.(ts|tsx)$/.test(f));
    expect(reachable.length).toBeGreaterThan(50);
    const offenders = reachable.filter((f) => /from "[^"]*catalogue\/publication"/.test(readFileSync(path.join(ROOT, f), "utf8")));
    // The product list, the preparation overview, the review queue and the dashboard read which rule applies (publicationRuleFor) and nothing else.
    const readOnly = ["src/app/admin/catalogue-preparation/page.tsx", "src/app/admin/dashboard/page.tsx", "src/app/admin/page.tsx", "src/app/admin/product-reviews/page.tsx"];
    for (const f of readOnly) expect(readFileSync(path.join(ROOT, f), "utf8")).toMatch(/import \{ publicationRuleFor \} from "@\/modules\/catalogue\/publication";/);
    // The product workspace reads the rule and what publishing still needs; only its publish page shows the history.
    expect(readFileSync(path.join(ROOT, "src/app/admin/products/_lib/workspace.ts"), "utf8")).toMatch(/import \{ publicationRuleFor, publicationState \} from "@\/modules\/catalogue\/publication";/);
    expect(readFileSync(path.join(ROOT, "src/app/admin/products/[productId]/publish/page.tsx"), "utf8")).toMatch(/import \{ publicationHistory \} from "@\/modules\/catalogue\/publication";/);
    const product = ["src/app/admin/products/[productId]/publish/page.tsx", "src/app/admin/products/_lib/workspace.ts"];
    expect(offenders.sort()).toEqual(["src/app/admin/actions.ts", ...readOnly, ...product].sort());
    const actions = readFileSync(path.join(ROOT, "src/app/admin/actions.ts"), "utf8");
    expect(actions).toMatch(/requireAdmin\("catalog:publish"\)[\s\S]*publishProductOnce/);
    const importers = files("src").filter((f) => f !== "src/modules/catalogue/publication.ts" && /from "[^"]*catalogue\/publication"/.test(readFileSync(path.join(ROOT, f), "utf8")));
    expect(importers.sort()).toEqual(["src/app/admin/actions.ts", ...readOnly, ...product, "src/modules/launch/readiness.ts"].sort());
  });
});
