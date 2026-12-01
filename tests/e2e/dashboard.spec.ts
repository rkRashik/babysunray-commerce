import { expect, type Page, test } from "@playwright/test";
import { seedCommerce, staffPage } from "./dashboard-seed";
import { seedCatalogue } from "./rebuild-seed";
import { clearSignInLimits, expectNoAxeViolations, signIn, smallTargets, testDatabase } from "./support";

// The dashboard in a real browser for every role, over thirty days of fictional history: figures against the database, the
// period switch, the charts and their tables, the stock lists, keyboard use, axe and four widths.

const MONEY_WORDS = /received|settled|refund|reconcil|collected/i;

test.beforeAll(async () => {
  await seedCommerce(await seedCatalogue());
});
// Published products would be in the shop other tests look at.
test.afterAll(async () => {
  await sql("update products set status = 'draft' where name_en in ('Cloud Bodysuit', 'Rose Print Set')");
});
test.beforeEach(clearSignInLimits);

async function sql<T>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = await testDatabase();
  try {
    return (await db.query(text, params)).rows as T[];
  } finally {
    await db.end();
  }
}
const taka = (paisa: number) => `৳ ${(paisa / 100).toLocaleString("en-US", { minimumFractionDigits: paisa % 100 ? 2 : 0 })}`.replace(/ /g, " ");
const text = async (page: Page, id: string) => ((await page.getByTestId(id).textContent()) ?? "").replace(/\s+/g, " ").replace(/ /g, " ").trim();
const settled = async (page: Page) => {
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("generated-at")).toHaveCount(1);
};

test("the Owner's figures are the database's, for today, 7 and 30 days; received is settled COD and verified advances only", async ({ page }) => {
  await signIn(page);
  for (const [key, label, days] of [["today", "Today", 1], ["7d", "Last 7 days", 7], ["30d", "Last 30 days", 30]] as const) {
    await page.goto("/admin/dashboard");
    await page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`range=${key}`));
    await expect(page.getByRole("navigation", { name: "Period" }).getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    await settled(page);
    const [m] = await sql<Record<string, string>>(
      `select coalesce(sum(amount_paisa) filter (where kind = 'settled'), 0) settled, coalesce(sum(amount_paisa) filter (where kind = 'advance_received'), 0) advance, coalesce(sum(amount_paisa) filter (where kind = 'advance_reversed'), 0) undone,
              coalesce(sum(amount_paisa) filter (where kind = 'collected'), 0) collected, coalesce(sum(amount_paisa) filter (where kind in ('refunded', 'advance_refunded')), 0) refunds
         from payment_entries where occurred_on > (now() at time zone 'Asia/Dhaka')::date - $1::int and occurred_on <= (now() at time zone 'Asia/Dhaka')::date`,
      [days],
    );
    const [o] = await sql<{ n: number }>("select count(*)::int n from orders where (created_at at time zone 'Asia/Dhaka')::date > (now() at time zone 'Asia/Dhaka')::date - $1::int and created_at <= now()", [days]);
    const n = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number(v)]));
    expect(await text(page, "metric-received"), key).toBe(taka(n.settled + n.advance - n.undone));
    expect(await text(page, "metric-refunds"), key).toBe(taka(n.refunds));
    expect(await text(page, "metric-orders"), key).toBe(String(o.n));
    if (n.settled + n.advance + n.undone + n.collected > 0) {
      expect(await text(page, "metric-settled"), key).toBe(taka(n.settled));
      expect(await text(page, "metric-advance"), key).toBe(taka(n.advance));
      expect(await text(page, "metric-collected"), key).toBe(taka(n.collected));
    }
    // No percentage anywhere, and no word for what the records cannot say.
    await expect(page.getByRole("main")).not.toContainText(/\d\s?%|revenue|growth|conversion rate|AOV/i);
  }
  // Expected, held and owed are apart from received.
  const [x] = await sql<Record<string, string>>(
    `select coalesce(sum(total_paisa - cod_collected_paisa - advance_received_paisa) filter (where order_status = 'confirmed' and fulfilment_status in ('unfulfilled', 'packed')), 0) expected,
            coalesce(sum(total_paisa - cod_collected_paisa - advance_received_paisa) filter (where order_status = 'confirmed' and fulfilment_status = 'dispatched'), 0) transit,
            coalesce(sum(total_paisa - cod_collected_paisa - advance_received_paisa) filter (where order_status = 'confirmed' and fulfilment_status = 'delivered'), 0) collect,
            coalesce(sum(cod_collected_paisa - cod_settled_paisa - cod_deducted_paisa), 0) held,
            coalesce(sum(advance_received_paisa - advance_refunded_paisa) filter (where order_status = 'cancelled' or fulfilment_status = 'rto_received'), 0) owed from orders`,
  );
  for (const key of ["expected", "transit", "collect", "held"]) expect(await text(page, `outstanding-${key}`)).toBe(taka(Number(x[key])));
  expect(await text(page, "expected-total")).toBe(taka(["expected", "transit", "collect", "held"].reduce((n, key) => n + Number(x[key]), 0)));
  await expect(page.getByRole("region", { name: "Expected, not received" })).toContainText("If all are delivered and paid. Not guaranteed");
  expect(await text(page, "refund-due")).toBe(taka(Number(x.owed)));
  await expect(page.getByTestId("dashboard-reconciled")).toHaveText("Records agree");
});

test("the COD list: every row adds up, the rows are the totals, and a fully prepaid order is not in it", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/reports?tab=cod");
  // The body is streamed in: read it once it is in place, once.
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("cod-table")).toHaveCount(1);
  await expect(page.getByTestId("cod-table")).toBeVisible();
  const rows = page.getByTestId("cod-table").locator("tbody tr");
  const paisa = (s: string) => Math.round(Number(s.replace(/[^0-9.-]/g, "")) * 100);
  const read = (await rows.evaluateAll((trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent ?? "")))).map(([order, fulfilment, ...amounts]) => ({ order, fulfilment, amounts: amounts.map(paisa) }));
  for (const { order, fulfilment, amounts } of read) {
    const [total, advance, collected, settledByCourier, kept, toCollect, held] = amounts;
    expect(held, order).toBe(collected - settledByCourier - kept);
    if (fulfilment === "Dispatched" || fulfilment === "Delivered") expect(toCollect, order).toBe(total - advance - collected);
    else expect(toCollect, order).toBe(0);
    expect(toCollect + held, order).toBeGreaterThan(0);
  }
  const [x] = await sql<Record<string, string>>(
    `select coalesce(sum(total_paisa - cod_collected_paisa - advance_received_paisa) filter (where order_status = 'confirmed' and fulfilment_status in ('dispatched', 'delivered')), 0) collect,
            count(*) filter (where (order_status = 'confirmed' and fulfilment_status in ('dispatched', 'delivered') and cod_collected_paisa + advance_received_paisa < total_paisa) or cod_settled_paisa + cod_deducted_paisa < cod_collected_paisa) n from orders`,
  );
  expect(read.length).toBe(Number(x.n));
  expect(read.reduce((n, r) => n + r.amounts[5], 0)).toBe(Number(x.collect));
  const prepaid = await sql<{ number: string }>("select number from orders where order_status = 'confirmed' and fulfilment_status = 'delivered' and advance_received_paisa = total_paisa");
  expect(prepaid.length).toBeGreaterThan(0);
  for (const { number } of prepaid) expect(read.map((r) => r.order)).not.toContain(`ORD-${String(number).padStart(6, "0")}`);
  // One verification undone after delivery: the row says what was still paid in advance and collects only the rest.
  expect(read.filter((r) => r.amounts[1] > 0).map((r) => r.amounts[5])).toContain(45_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("cod-cards").getByText("Paid in advance").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expectNoAxeViolations(page);
  // The payment records name each entry for what it is, never an advance as a refund.
  const [undone] = await sql<{ id: string }>("select o.id from orders o join payment_entries e on e.order_id = o.id where e.kind = 'advance_reversed' and o.fulfilment_status = 'delivered'");
  await page.goto(`/admin/orders/${undone.id}`);
  const records = page.getByRole("list", { name: "Payment records" });
  await expect(records).toContainText("Advance verified as received (bkash)");
  await expect(records).toContainText("Advance verification undone (bkash)");
  await expect(records).not.toContainText(/refunded/i);
});

test("the chart: two measures, a table with every figure, a tooltip from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto("/admin/dashboard?range=7d");
  await settled(page);
  await expect(page.getByTestId("chart-money")).toBeVisible();
  await expect(page.getByRole("list", { name: "Series" }).getByRole("listitem")).toHaveText(["COD settled by couriers", "Verified advance payments"]);
  // Keyboard: the plot takes the focus, the arrows move between days and the tooltip says the day's figures.
  await page.locator(".recharts-surface[tabindex='0']").focus();
  await page.keyboard.press("ArrowRight");
  const tip = page.locator(".recharts-tooltip-wrapper");
  await expect(tip).toContainText("Money received");
  await expect(tip).toContainText("৳");
  // Tabs with the arrow keys; one measure at a time, never two scales.
  await page.getByRole("tab", { name: "Money received" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Orders placed" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("chart-orders")).toBeVisible();
  await expect(page.locator(".recharts-yAxis")).toHaveCount(1);
  // Every figure in a table; the sums are the headline figures.
  await page.getByText("Show the figures").click();
  const table = page.getByRole("region", { name: "Figures per day" }).getByRole("table");
  await expect(table.locator("tbody tr")).toHaveCount(7);
  const column = async (i: number) => (await table.locator(`tbody tr td:nth-of-type(${i})`).allTextContents()).map((t) => Number(t.replace(/[^\d.-]/g, "")));
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  expect(sum(await column(1))).toBe(Number(await text(page, "metric-orders")));
  expect(sum(await column(5))).toBeCloseTo(Number((await text(page, "metric-received")).replace(/[^\d.-]/g, "")), 2);
  await expect(page.getByText("What these figures mean")).toBeVisible();
  await page.getByText("What these figures mean").click();
  await expect(page.getByRole("main")).toContainText("Profit, because no cost of goods is recorded");
  await page.goto("/admin/dashboard?range=today");
  await settled(page);
  await expect(page.getByTestId("business-summary")).toContainText("Last 7 days, today last");
  await page.goto("/admin/dashboard?range=forever");
  await settled(page);
  await expect(page.getByRole("heading", { name: "Business, last 7 days" })).toBeVisible();
});

test("alerts and steps: counts as in the order list, each thing once, links to the right place", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/dashboard");
  await settled(page);
  const keys = await page.locator("[data-queue]").evaluateAll((els) => els.map((el) => el.getAttribute("data-queue")));
  expect(new Set(keys).size).toBe(keys.length);
  for (const key of ["overdue", "payment_to_verify", "cancellation_requests", "refund_due", "toRefund", "toInspect", "stock", "pending", "to_pack", "to_dispatch", "in_transit", "returning"]) expect(keys, key).toContain(key);
  for (const queue of ["overdue", "payment_to_verify", "cancellation_requests", "to_pack", "returning"]) {
    const row = page.locator(`[data-queue="${queue}"]`);
    const shown = Number(await row.getByTestId(`count-${queue}`).textContent());
    await row.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`queue=${queue}`));
    await expect(page.getByRole("table", { name: "Orders" }).locator("tbody tr")).toHaveCount(shown);
    await page.goto("/admin/dashboard");
    await settled(page);
  }
  await page.locator('[data-queue="toRefund"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/admin\/orders\/[0-9a-f-]{36}$/);
  await page.goto("/admin/dashboard");
  await settled(page);
  await page.getByRole("link", { name: "Picking list" }).click();
  await expect(page).toHaveURL(/\/admin\/print\/picking$/);
  // Refresh reads again without leaving the page.
  await page.goto("/admin/dashboard?range=30d");
  await settled(page);
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
  await expect(page).toHaveURL(/range=30d/);
});

test("stock: none available, low and never stocked are three lists in the product pages' words; the low number is a view", async ({ page }) => {
  await signIn(page);
  await page.goto("/admin/dashboard");
  await settled(page);
  const stock = page.getByRole("region", { name: "Stock", exact: true });
  await expect(page.getByRole("main")).not.toContainText(/out of stock|awaiting/i);
  const [db] = await sql<Record<string, number>>(
    `select count(*) filter (where never)::int never, count(*) filter (where not never and available <= 0)::int none, count(*) filter (where available between 1 and 3)::int low, count(*) filter (where available between 1 and 10)::int low10 from (
       select b.on_hand - b.reserved available, not exists (select 1 from stock_movements m where m.variant_id = v.id) never from variants v join products p on p.id = v.product_id join inventory_balances b on b.variant_id = v.id where v.status = 'active' and p.status <> 'archived') s`,
  );
  for (const key of ["none", "low", "never"]) expect(Number(await text(page, `stock-${key}`)), key).toBe(db[key]);
  await stock.getByRole("tab", { name: /^Never stocked/ }).click();
  const panel = stock.getByRole("tabpanel");
  await expect(panel.getByRole("listitem").first()).toContainText("0 available");
  await expect(panel.getByRole("listitem").first()).toContainText("Never stocked");
  await stock.getByRole("tab", { name: /^Low/ }).click();
  await stock.getByRole("link", { name: "At most 10 available" }).click();
  await expect(page).toHaveURL(/low=10/);
  await expect(page.getByTestId("stock-low")).toHaveText(String(db.low10));
  await expect(stock.getByRole("tab", { name: /^Low/ })).toHaveAttribute("aria-selected", "true");
  // No form on the dashboard changes a balance: receiving opens the size's own page.
  await expect(page.getByRole("main").locator("form")).toHaveCount(0);
  const before = await sql("select sum(on_hand) o, (select count(*) from stock_movements) m from inventory_balances");
  await stock.getByRole("link", { name: /^Receive stock:/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/skus\//);
  expect(await sql("select sum(on_hand) o, (select count(*) from stock_movements) m from inventory_balances")).toEqual(before);
});

test("every role lands on its own dashboard and is given nothing it may not see", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const heads = async (page: Page) => (await page.getByRole("main").getByRole("heading", { level: 2 }).allTextContents()).map((t) => t.trim());

  const manager = await staffPage(browser, "manager");
  await settled(manager);
  expect(await heads(manager)).toEqual(expect.arrayContaining(["Orders to move", "Recent orders", "Needs attention", "Business, last 7 days", "Expected, not received", "Stock", "Catalogue"]));
  // Reporting, not money work: no payment checks, refunds or return decisions, and no Owner-only pages.
  for (const key of ["payment_to_verify", "refund_due", "toRefund", "toDecide", "setup", "zones"]) await expect(manager.locator(`[data-queue="${key}"]`), key).toHaveCount(0);

  const orders = await staffPage(browser, "orders");
  await settled(orders);
  expect(await heads(orders)).toEqual(["Needs attention", "Verify", "Pack", "Dispatch", "Recent orders", "With the courier"]);
  await expect(orders.locator('[data-queue="cancellation_requests"]')).toBeVisible();
  for (const key of ["payment_to_verify", "refund_due", "toRefund", "toDecide"]) await expect(orders.locator(`[data-queue="${key}"]`), key).toHaveCount(0);
  await expect(orders.getByRole("main")).not.toContainText(MONEY_WORDS);
  await expect(orders.getByRole("link", { name: "Picking list" })).toBeVisible();
  await orders.getByRole("region", { name: "Pack" }).getByRole("link").first().click();
  await expect(orders).toHaveURL(/\/admin\/orders\/[0-9a-f-]{36}$/);

  const catalogue = await staffPage(browser, "catalogue");
  await settled(catalogue);
  expect(await heads(catalogue)).toEqual(["Continue a draft", "Catalogue"]);
  await expect(catalogue.getByRole("main")).not.toContainText(/ORD-\d{6}|৳/);
  await expect(catalogue.getByRole("main")).not.toContainText(MONEY_WORDS);
  await expect(catalogue.getByRole("link", { name: "New order" })).toHaveCount(0);
  await catalogue.getByRole("region", { name: "Catalogue" }).getByRole("link", { name: /Description in English and Bangla/ }).click();
  await expect(catalogue).toHaveURL(/status=draft&missing=description/);

  const inventory = await staffPage(browser, "inventory");
  await settled(inventory);
  expect(await heads(inventory)).toEqual(["Stock", "Latest stock movements", "Stock counts", "On hand by size"]);
  await expect(inventory.getByRole("main")).not.toContainText(/ORD-\d{6}|৳/);
  await expect(inventory.getByRole("link", { name: /Add product|New order/ })).toHaveCount(0);
  await expect(inventory.getByRole("link", { name: /^Receive stock:/ }).first()).toBeVisible();

  // Not only hidden: the page sent to these roles holds no money figure, and the money pages refuse them.
  for (const [role, page] of [["orders", orders], ["catalogue", catalogue], ["inventory", inventory]] as const) {
    const html = await (await page.request.get(`${baseURL}/admin/dashboard?range=30d`)).text();
    for (const word of ["metric-received", "money-outstanding", "Verified advance", "settledPaisa", "advanceReceived"]) expect(html, `${role}: ${word}`).not.toContain(word);
    // An order number (a test SKU may hold the letters ORD).
    if (role !== "orders") expect(html, role).not.toMatch(/ORD-\d{6}/);
    for (const path of ["/admin/reports", "/admin/exports", "/admin/print/cod"]) expect((await page.goto(path))!.status(), `${role} ${path}`).toBeGreaterThanOrEqual(400);
  }
  // As the founder decided on 22 Nov 2026 (P2): the Store Manager reads aggregate reports; no staff role exports, from a link or a direct request.
  for (const path of ["/admin/reports?tab=cod", "/admin/print/cod"]) expect((await manager.goto(path))!.status(), path).toBe(200);
  expect((await manager.goto("/admin/exports"))!.status()).toBeGreaterThanOrEqual(400);
  for (const [role, page] of [["manager", manager], ["orders", orders], ["catalogue", catalogue], ["inventory", inventory]] as const)
    for (const dataset of ["orders", "payments"]) {
      const response = await page.request.post(`${baseURL}/admin/exports/download`, { form: { dataset, format: "csv" }, headers: { origin: baseURL as string }, maxRedirects: 0 });
      expect(response.status(), `${role} ${dataset}`).toBe(403);
    }
  for (const page of [manager, orders, catalogue, inventory]) await page.context().close();
});

test("every role at 1440, 1280, 768 and 390 px: nothing off the side, 44-pixel controls on a phone, no accessibility violation", async ({ browser, page: owner }) => {
  test.setTimeout(400_000);
  await signIn(owner);
  const pages: [string, Page][] = [["owner", owner]];
  for (const role of ["manager", "orders", "catalogue", "inventory"] as const) pages.push([role, await staffPage(browser, role)]);
  for (const [role, page] of pages) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [[1440, 900], [1280, 800], [768, 1024], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("/admin/dashboard?range=30d");
      await settled(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${role} at ${width}`).toBeLessThanOrEqual(0);
      // An amount never splits from its taka sign, and no figure is cut off.
      const broken = await page.getByTestId(/^(metric|outstanding)-|^expected-total$|^refund-due$/).evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getClientRects().length > 1).map((el) => el.textContent));
      expect(broken, `${role} at ${width}`).toEqual([]);
      if (width === 1440 || width === 390) await expectNoAxeViolations(page);
      if (width === 390) expect(await smallTargets(page), role).toEqual([]);
    }
  }
});
