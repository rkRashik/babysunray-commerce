import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { seedCommerce, staffPage } from "./dashboard-seed";
import { seedCatalogue, shoot } from "./rebuild-seed";
import { E2E_OWNER, signIn, testDatabase } from "./support";

// Review screenshots of the everyday operations (Orders, stock, catalogue) with fictional data, for the founder's Gate 3 review.
// Opt-in: does nothing unless OPS_SHOTS_DIR names a folder outside the project. The same run works before and after a
// redesign, so the two sets compare one to one. Run:
//   OPS_SHOTS_DIR=<folder> npm run test:e2e -- tests/e2e/operations-shots.spec.ts

const OUT = process.env.OPS_SHOTS_DIR;
/** Only the screenshots whose name matches (a regular expression), while working on one screen. */
const ONLY = process.env.OPS_SHOTS_ONLY ? new RegExp(process.env.OPS_SHOTS_ONLY) : null;
const WIDTHS = { desktop: [1440, 900], laptop: [1280, 800], tablet: [768, 1024], phone: [390, 844] } as const;
type Width = keyof typeof WIDTHS;

/** One order id of a kind the seed made, newest first. */
async function orderWhere(where: string): Promise<string> {
  const db = await testDatabase();
  try {
    return (await db.query<{ id: string }>(`select id from orders where ${where} order by created_at desc limit 1`)).rows[0].id;
  } finally {
    await db.end();
  }
}

/** A draft count of every active SKU, three of them counted (one short, one over, one right). */
async function seedCount(): Promise<string> {
  const db = await testDatabase();
  try {
    const owner = (await db.query<{ id: string }>("select id from auth_users where email = $1", [E2E_OWNER.email])).rows[0].id;
    const id = (await db.query<{ id: string }>("insert into stock_counts (status, scope, created_by_user_id) values ('draft', 'all', $1) returning id", [owner])).rows[0].id;
    await db.query(
      `insert into stock_count_lines (count_id, variant_id, snapshot_on_hand, snapshot_reserved)
       select $1, v.id, coalesce(b.on_hand, 0), coalesce(b.reserved, 0) from variants v left join inventory_balances b on b.variant_id = v.id where v.status = 'active'`,
      [id],
    );
    const lines = (await db.query<{ variant_id: string; snapshot_on_hand: number }>("select variant_id, snapshot_on_hand from stock_count_lines where count_id = $1 order by variant_id limit 3", [id])).rows;
    for (const [n, l] of lines.entries()) {
      const counted = [Math.max(0, l.snapshot_on_hand - 1), l.snapshot_on_hand + 2, l.snapshot_on_hand][n];
      await db.query(
        `update stock_count_lines set counted = $3, counted_at = now(), basis_on_hand = snapshot_on_hand,
           basis_movement_id = coalesce((select max(m.id) from stock_movements m where m.variant_id = $2), 0) where count_id = $1 and variant_id = $2`,
        [id, l.variant_id, counted],
      );
    }
    return id;
  } finally {
    await db.end();
  }
}

async function at(page: Page, width: Width, url: string, name: string, full = true): Promise<boolean> {
  if (ONLY && !ONLY.test(name)) return false;
  const [w, h] = WIDTHS[width];
  await page.setViewportSize({ width: w, height: h });
  const response = await page.goto(url);
  if (!response || response.status() >= 400) return false;
  await shoot(page, path.join(OUT!, `${name}-${w}.png`), full);
  return true;
}

test("operations review screenshots (opt-in: OPS_SHOTS_DIR)", async ({ browser, page }) => {
  test.skip(!OUT, "Set OPS_SHOTS_DIR to a folder outside the project.");
  test.setTimeout(1_200_000);
  expect(path.resolve(OUT!).toLowerCase().startsWith(process.cwd().toLowerCase())).toBe(false);
  mkdirSync(OUT!, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await seedCommerce(await seedCatalogue());
  const countId = await seedCount();
  const delivered = await orderWhere("order_status = 'confirmed' and fulfilment_status = 'delivered' and cod_collected_paisa = 0 and payment_method = 'cod'").catch(() => orderWhere("fulfilment_status = 'delivered'"));
  const packed = await orderWhere("order_status = 'confirmed' and fulfilment_status = 'packed' and payment_method = 'cod'");
  const toPack = await orderWhere("order_status = 'confirmed' and fulfilment_status = 'unfulfilled'");
  const rto = await orderWhere("fulfilment_status = 'rto_received'");
  const cancelled = await orderWhere("order_status = 'cancelled' and payment_method = 'bkash' and advance_refunded_paisa = 0");
  const codCollected = await orderWhere("payment_method = 'cod' and fulfilment_status = 'delivered' and cod_collected_paisa > 0 and cod_settled_paisa = 0");
  const closedUnpaid = await orderWhere("order_status = 'closed' and cod_collected_paisa = 0");
  const sku = await (async () => {
    const db = await testDatabase();
    try {
      return (await db.query<{ sku: string }>("select v.sku from variants v join inventory_balances b on b.variant_id = v.id where b.reserved > 0 order by v.sku limit 1")).rows[0].sku;
    } finally {
      await db.end();
    }
  })();

  const pages: [string, string, Width[]][] = [
    ["/admin/orders", "orders-list", ["desktop", "laptop", "tablet", "phone"]],
    ["/admin/orders?queue=to_dispatch", "orders-to-dispatch", ["desktop", "phone"]],
    [`/admin/orders/${delivered}`, "order-delivered", ["desktop", "laptop", "phone"]],
    [`/admin/orders/${packed}`, "order-packed", ["desktop", "phone"]],
    [`/admin/orders/${toPack}`, "order-to-pack", ["desktop"]],
    [`/admin/orders/${codCollected}`, "order-cod-collected", ["desktop", "phone"]],
    [`/admin/orders/${closedUnpaid}`, "order-closed-unpaid", ["desktop"]],
    [`/admin/orders/${rto}`, "order-rto", ["desktop", "phone"]],
    [`/admin/orders/${cancelled}`, "order-cancelled", ["desktop"]],
    ["/admin/inventory", "inventory", ["desktop", "laptop", "tablet", "phone"]],
    [`/admin/skus/${encodeURIComponent(sku)}`, "sku", ["desktop", "phone"]],
    ["/admin/never-stocked", "never-stocked", ["desktop"]],
    ["/admin/stock-counts", "stock-counts", ["desktop", "phone"]],
    [`/admin/stock-counts/${countId}`, "stock-count", ["desktop", "phone"]],
    ["/admin/categories", "categories", ["desktop", "phone"]],
    ["/admin/catalogue-preparation", "catalogue-checklist", ["desktop", "phone"]],
    ["/admin/product-reviews", "product-reviews", ["desktop", "phone"]],
    ["/admin/import", "import", ["desktop", "phone"]],
  ];
  for (const [url, name, widths] of pages) for (const width of widths) await at(page, width, url, name);

  // The packing and dispatch step: the confirmation a dispatch asks for.
  await at(page, "desktop", `/admin/orders/${packed}`, "order-packed", false);
  const dispatch = page.getByRole("region", { name: "Next step" }).getByRole("button", { name: /^Dispatch/ }).first();
  if ((!ONLY || ONLY.test("dispatch-confirm")) && (await dispatch.isVisible().catch(() => false))) {
    await dispatch.click();
    await page.getByRole("alertdialog").waitFor({ timeout: 3_000 }).catch(() => undefined);
    await shoot(page, path.join(OUT!, "dispatch-confirm-1440.png"), false);
    await page.keyboard.press("Escape");
  }

  // Contextual work in dialogs and side panels: receiving stock, the quick view, editing a category, starting a count.
  const opened = async (name: string, url: string, open: () => Promise<void>) => {
    if (ONLY && !ONLY.test(name)) return;
    for (const width of ["desktop", "phone"] as const) {
      const [w, h] = WIDTHS[width];
      await page.setViewportSize({ width: w, height: h });
      await page.goto(url);
      await open();
      await page.getByRole("dialog").first().waitFor();
      await shoot(page, path.join(OUT!, `${name}-${w}.png`), false);
      await page.keyboard.press("Escape");
    }
  };
  await opened("receive-stock", `/admin/inventory?q=${encodeURIComponent(sku)}`, () => page.locator('button[aria-label^="Receive stock for"]:visible').first().click());
  await opened("quick-view", "/admin/orders", () => page.locator("[data-quickview]:visible").first().click());
  await opened("category-edit", "/admin/categories", () => page.locator("button:visible", { hasText: /^Edit/ }).first().click());
  await opened("start-count", "/admin/stock-counts", () => page.getByRole("button", { name: "Start count" }).click());

  // What each staff role meets.
  for (const role of ["manager", "orders", "inventory", "catalogue"] as const) {
    if (ONLY && !ONLY.test(`role-${role}`)) continue;
    const staff = await staffPage(browser, role);
    for (const [url, name] of [
      ["/admin/orders", "orders-list"],
      [`/admin/orders/${delivered}`, "order-delivered"],
      ["/admin/orders?queue=unsettled", "refused-unsettled"],
      ["/admin/inventory", "inventory"],
      [`/admin/stock-counts/${countId}`, "stock-count"],
      ["/admin/categories", "categories"],
    ] as const) {
      await staff.setViewportSize({ width: 1440, height: 900 });
      await staff.goto(url);
      await shoot(staff, path.join(OUT!, `role-${role}-${name}-1440.png`), false);
    }
    await staff.context().close();
  }
});
