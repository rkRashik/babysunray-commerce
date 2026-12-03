import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { staffPage } from "./dashboard-seed";
import { shoot } from "./rebuild-seed";
import { signIn, testDatabase } from "./support";

// The inventory list past its 2,000-size cut, in a real browser on fictional data: 800 products with three sizes each (in
// stock 10, low 2, never stocked), so 2,400 sizes. Opt-in, because the seeded sizes stay in the test database for the rest of
// a run (stock movements cannot be deleted) and would change what later files see: it runs only when INVENTORY_SCALE_DIR
// names a folder outside the project, where it also saves the review screenshots. Run it on its own:
//   INVENTORY_SCALE_DIR=<folder> npm run test:e2e -- tests/e2e/inventory-scale.spec.ts

const OUT = process.env.INVENTORY_SCALE_DIR;
const PRODUCTS = 800;
const row = (page: Page, sku: string) => page.getByRole("table", { name: "Stock by size" }).locator(`tr[data-sku="${sku}"]`);
const filter = (page: Page, label: string) => page.getByRole("navigation", { name: "Stock states" }).getByRole("link", { name: new RegExp(`^${label}`) });

test("inventory past 2,000 sizes: exact figures, a stated cut, filters over every size, a size past the cut found and received", async ({ browser, page }) => {
  test.skip(!OUT, "Set INVENTORY_SCALE_DIR to a folder outside the project.");
  test.setTimeout(600_000);
  expect(path.resolve(OUT!).toLowerCase().startsWith(process.cwd().toLowerCase())).toBe(false);
  mkdirSync(OUT!, { recursive: true });

  const db = await testDatabase();
  let oracle: { on_hand: number; reserved: number; available: number; sizes: number };
  try {
    await db.query(
      `insert into products (slug, name_en, name_bn) select 'scale-p-' || lpad(g::text, 4, '0'), 'Scale Romper ' || lpad(g::text, 4, '0'), 'স্কেল রম্পার ' || g
         from generate_series(1, ${PRODUCTS}) g`,
    );
    await db.query(
      `insert into variants (product_id, sku, size, colour, price_paisa)
       select p.id, 'SCALE-' || substr(p.slug, 9) || '-' || v.n, v.size, 'Ivory', 50000 from products p
         cross join (values (1, '0-3M'), (2, '3-6M'), (3, '6-12M')) as v(n, size) where p.slug like 'scale-p-%'`,
    );
    // Ledger and balance agree: a receipt of 10 or 2 pieces; the third size has no movement at all (never stocked).
    await db.query(`insert into inventory_balances (variant_id, on_hand) select id, case when sku like '%-1' then 10 when sku like '%-2' then 2 else 0 end from variants where sku like 'SCALE-%'`);
    await db.query(
      `insert into stock_movements (variant_id, movement_type, quantity_delta, actor_type, actor_ref)
       select id, 'receipt', case when sku like '%-1' then 10 else 2 end, 'system', 'e2e-scale' from variants where sku like 'SCALE-%' and sku not like '%-3'`,
    );
    // The whole store's figures, computed apart from the page's own query.
    oracle = (
      await db.query(
        `select (select count(*)::int from variants) as sizes, coalesce(sum(b.on_hand), 0)::int as on_hand, coalesce(sum(b.reserved), 0)::int as reserved,
                coalesce(sum(b.on_hand - b.reserved) filter (where v.status = 'active' and p.status <> 'archived'), 0)::int as available
           from variants v join products p on p.id = v.product_id left join inventory_balances b on b.variant_id = v.id`,
      )
    ).rows[0];
  } finally {
    await db.end();
  }
  expect(oracle.sizes).toBeGreaterThan(2_000);
  const n = (value: number) => value.toLocaleString("en-IN");

  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);

  // The whole store: more than 2,000 sizes, the cut stated, the figures over every size.
  await page.goto("/admin/inventory");
  const totals = page.getByTestId("inventory-totals");
  await expect(totals).toContainText(`Available to sell${n(oracle.available)}`);
  await expect(totals).toContainText(`On hand${n(oracle.on_hand)}`);
  await expect(totals).toContainText(`Reserved for orders${n(oracle.reserved)}`);
  await expect(filter(page, "All sizes")).toContainText(String(oracle.sizes));
  await expect(page.getByTestId("inventory-truncated")).toHaveText(new RegExp(`Showing the first 2,000 of ${n(oracle.sizes)} sizes\\.`));
  expect(await page.locator("tr[data-sku]").count()).toBe(2_000);
  await shoot(page, path.join(OUT!, "inventory-whole-store-top-1440.png"), false);
  await page.getByTestId("inventory-truncated").scrollIntoViewIfNeeded();
  await shoot(page, path.join(OUT!, "inventory-whole-store-cut-1440.png"), false);

  // The 2,400 fictional sizes only: exact counts and totals, though 400 of them are not listed.
  await page.goto("/admin/inventory?q=Scale+Romper");
  await expect(totals).toContainText(`Available to sell${n(PRODUCTS * 12)}`);
  await expect(totals).toContainText(`On hand${n(PRODUCTS * 12)}`);
  await expect(totals).toContainText("Reserved for orders0");
  await expect(totals).toContainText("Awaiting inspection0");
  for (const [label, count] of [
    ["All sizes", 2_400],
    ["Low", 800],
    ["None available", 0],
    ["Never stocked", 800],
  ] as const)
    await expect(filter(page, label), label).toContainText(String(count));
  await expect(page.getByTestId("inventory-truncated")).toHaveText(/Showing the first 2,000 of 2,400 sizes\./);
  // The last product sorts past the cut: not listed here, and no figure above leaves it out.
  await expect(row(page, "SCALE-0800-3")).toHaveCount(0);

  // Each filter applies before the cut: all 800 low and all 800 never-stocked sizes are listed, none cut.
  await page.goto("/admin/inventory?q=Scale+Romper&state=low");
  expect(await page.locator("tr[data-sku]").count()).toBe(800);
  await expect(page.getByTestId("inventory-truncated")).toHaveCount(0);
  await expect(row(page, "SCALE-0800-2")).toContainText("Low");
  await page.goto("/admin/inventory?q=Scale+Romper&state=never");
  expect(await page.locator("tr[data-sku]").count()).toBe(800);
  await expect(row(page, "SCALE-0800-3")).toContainText("Never stocked");

  // A size past the cut, reached by search, received once through the ledger.
  await page.goto("/admin/inventory?q=SCALE-0800");
  expect(await page.locator("tr[data-sku]").count()).toBe(3);
  await shoot(page, path.join(OUT!, "inventory-past-cut-search-1440.png"), false);
  await row(page, "SCALE-0800-3").getByRole("button", { name: /^Receive stock for/ }).click();
  await page.getByLabel("Pieces received").fill("1");
  await page.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByRole("status").first()).toContainText("Received 1");
  await expect(row(page, "SCALE-0800-3")).toContainText("Low");
  await expect(row(page, "SCALE-0800-3").locator("td").nth(1)).toHaveText("1");
  await page.goto("/admin/inventory?q=Scale+Romper");
  await expect(filter(page, "Never stocked")).toContainText("799");
  await expect(totals).toContainText(`On hand${n(PRODUCTS * 12 + 1)}`);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/inventory?q=SCALE-0800");
  await expect(page.getByRole("list", { name: "Stock by product" })).toContainText("Scale Romper 0800");
  await shoot(page, path.join(OUT!, "inventory-past-cut-search-390.png"), false);
  await page.goto("/admin/inventory?q=Scale+Romper");
  await shoot(page, path.join(OUT!, "inventory-scale-top-390.png"), false);
  await page.getByTestId("inventory-truncated").scrollIntoViewIfNeeded();
  await shoot(page, path.join(OUT!, "inventory-scale-cut-390.png"), false);

  // Stock operations follow the role: Orders Staff read the size past the cut but are not offered Receive; Inventory Staff are.
  for (const [role, receive] of [
    ["orders", 0],
    ["inventory", 1],
  ] as const) {
    const staff = await staffPage(browser, role);
    await staff.setViewportSize({ width: 1440, height: 900 });
    await staff.goto("/admin/inventory?q=SCALE-0800");
    await expect(row(staff, "SCALE-0800-1"), role).toContainText("In stock");
    await expect(row(staff, "SCALE-0800-1").getByRole("button", { name: /^Receive stock for/ }), role).toHaveCount(receive);
    await staff.context().close();
  }
});
