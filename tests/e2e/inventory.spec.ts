import { expect, type Page, test } from "@playwright/test";
import { staffPage } from "./dashboard-seed";
import { clearSignInLimits, expectNoAxeViolations, openPanel, seedSku, signIn, smallTargets, testDatabase } from "./support";

// The inventory list and the everyday operations pages in a real browser (Gate 3): one state per size in words, never stocked
// apart from sold out, receiving through the ledger receipt, phones without sideways scrolling, and each role's direct access to
// the pages it may and may not open. Fictional data only.

test.beforeEach(clearSignInLimits);
test.afterEach(async ({ browser, context }) => {
  for (const other of browser.contexts()) if (other !== context) await other.close();
});

const row = (page: Page, sku: string) => page.getByRole("table", { name: "Stock by size" }).locator(`tr[data-sku="${sku}"]`);
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("inventory: never stocked is not sold out, receiving moves a size into stock once, filters and phones", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const never = await seedSku(0);
  const stocked = await seedSku(2);
  const soldOut = await seedSku(1);
  const db = await testDatabase();
  try {
    await db.query("update inventory_balances set on_hand = 0 where variant_id = (select id from variants where sku = $1)", [soldOut]);
    await db.query("insert into stock_movements (variant_id, movement_type, quantity_delta, reason, actor_type, actor_ref) select id, 'adjustment', -1, 'Fictional damage', 'system', 'e2e-seed' from variants where sku = $1", [soldOut]);
  } finally {
    await db.end();
  }

  for (const [sku, state] of [
    [never, "Never stocked"],
    [stocked, "Low"],
    [soldOut, "None available"],
  ]) {
    await page.goto(`/admin/inventory?q=${sku}`);
    await expect(row(page, sku)).toContainText(state);
  }
  await expect(page.getByRole("heading", { level: 1, name: "Inventory" })).toBeVisible();
  await expectNoAxeViolations(page);

  // Filters are views of the same rows: never stocked and none available are different lists.
  await page.goto(`/admin/inventory?q=${never}&state=never`);
  await expect(row(page, never)).toBeVisible();
  await page.goto(`/admin/inventory?q=${soldOut}&state=never`);
  await expect(page.getByRole("status")).toHaveText("No size is in this state now.");
  await page.goto(`/admin/inventory?q=${soldOut}&state=none`);
  await expect(row(page, soldOut)).toBeVisible();

  // Receiving: the same receipt panel as the product page; the size leaves "never stocked" with one ledger movement.
  await page.goto(`/admin/inventory?q=${never}`);
  await row(page, never).getByRole("button", { name: /^Receive stock for/ }).click();
  await page.getByLabel("Pieces received").fill("6");
  await page.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByRole("status").first()).toContainText("Received 6");
  await expect(row(page, never)).toContainText("In stock");
  await expect(row(page, never).locator("td").nth(1)).toHaveText("6");
  const check = await testDatabase();
  try {
    const { rows } = await check.query<{ n: number }>("select count(*)::int as n from stock_movements m join variants v on v.id = m.variant_id where v.sku = $1", [never]);
    expect(rows[0].n).toBe(1);
  } finally {
    await check.end();
  }

  // A phone: no sideways scroll, large controls, a card per product.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/admin/inventory?q=${never}`);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  expect(await smallTargets(page)).toEqual([]);
  await expect(page.getByRole("list", { name: "Stock by product" })).toContainText("6 available");
  await expectNoAxeViolations(page);
});

test("each role opens only its own operations and workspace pages, by link and by address", async ({ browser }) => {
  const sku = await seedSku(1);
  // stock:read for every role; receiving only for those who may receive stock.
  const expectations = {
    manager: { allowed: ["/admin/inventory", "/admin/orders", "/admin/stock-counts", "/admin/categories", "/admin/product-reviews", "/admin/reports", "/admin/reports?tab=inventory", "/admin/storefront-preview"], refused: ["/admin/orders?queue=unsettled", "/admin/reports?tab=cod", "/admin/settings", "/admin/settings/store", "/admin/staff", "/admin/exports", "/admin/launch-readiness"], receive: true },
    orders: { allowed: ["/admin/inventory", "/admin/orders", "/admin/product-reviews"], refused: ["/admin/stock-counts", "/admin/categories", "/admin/import", "/admin/orders?queue=refund_due", "/admin/reports", "/admin/storefront-preview", "/admin/settings", "/admin/settings/store", "/admin/staff", "/admin/exports", "/admin/launch-readiness"], receive: false },
    catalogue: { allowed: ["/admin/inventory", "/admin/categories", "/admin/catalogue-preparation", "/admin/product-reviews", "/admin/import"], refused: ["/admin/orders", "/admin/stock-counts", "/admin/reports", "/admin/settings", "/admin/settings/store", "/admin/staff", "/admin/exports", "/admin/launch-readiness"], receive: false },
    inventory: { allowed: ["/admin/inventory", "/admin/stock-counts", `/admin/skus/${sku}`], refused: ["/admin/orders", "/admin/categories", "/admin/import", "/admin/reports", "/admin/storefront-preview", "/admin/media-health", "/admin/settings", "/admin/settings/store", "/admin/staff", "/admin/exports", "/admin/launch-readiness"], receive: true },
  } as const;
  for (const [role, e] of Object.entries(expectations) as [keyof typeof expectations, (typeof expectations)[keyof typeof expectations]][]) {
    const staff = await staffPage(browser, role);
    for (const path of e.allowed) expect((await staff.goto(path))!.status(), `${role} ${path}`).toBeLessThan(400);
    for (const path of e.refused) {
      // Refused as a permission (403, the role's own page), never as a failure.
      expect((await staff.goto(path))!.status(), `${role} ${path}`).toBe(403);
      await expect(staff.getByRole("heading", { name: "This page is not part of your role" }), `${role} ${path}`).toBeVisible();
    }
    await staff.goto(`/admin/inventory?q=${sku}`);
    await expect(row(staff, sku), role).toBeVisible();
    await expect(row(staff, sku).getByRole("button", { name: /^Receive stock for/ }), role).toHaveCount(e.receive ? 1 : 0);
    // The navigation offers Inventory to everyone who may read stock.
    await expect(staff.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Inventory" }), role).toBeVisible();
    await staff.context().close();
  }
});

test("on a phone, a long stock count keeps Save in view without covering what is typed or the bottom bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const skus: string[] = [];
  for (let i = 0; i < 14; i += 1) skus.push(await seedSku(1));
  await page.goto("/admin/stock-counts");
  const start = await openPanel(page, "Start count");
  await start.getByLabel("Only the SKUs listed below").check();
  await start.getByLabel("SKUs to count").fill(skus.join(","));
  await start.getByRole("button", { name: "Start count" }).click();
  await expect(page.getByRole("status").first()).toContainText("Stock count started");
  const save = page.getByRole("button", { name: "Save counts" });
  const bar = page.getByRole("navigation", { name: "Quick links" });
  // Scrolled into the middle of the list, Save stays on screen, above the bottom bar.
  await page.getByLabel(`Counted units of ${skus[6]}`).scrollIntoViewIfNeeded();
  await expect(save).toBeInViewport({ ratio: 1 });
  const barTop = (await bar.boundingBox())!.y;
  expect((await save.boundingBox())!.y + (await save.boundingBox())!.height).toBeLessThanOrEqual(barTop);
  // Moving through the counts with the keyboard, each field lands above Save, never under it.
  await page.getByLabel(`Counted units of ${skus[0]}`).focus();
  for (const sku of skus.slice(1)) {
    // Each row's SKU link comes before its field in the page order.
    const field = page.getByLabel(`Counted units of ${sku}`);
    for (let i = 0; i < 4 && !(await field.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
    await expect(field).toBeFocused();
    const box = (await field.boundingBox())!;
    expect(box.y + box.height, sku).toBeLessThanOrEqual((await save.boundingBox())!.y);
    await page.keyboard.type("1");
  }
  // Saving keeps the draft; nothing in stock changes until a count is applied.
  await save.click();
  await expect(page.getByRole("status").first()).toContainText("Counted quantities saved");
  await expect(page.getByTestId("count-status")).toContainText("In progress");
});
