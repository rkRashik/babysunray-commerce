import { mkdirSync } from "node:fs";
import path from "node:path";
import { hashPassword } from "better-auth/crypto";
import { type Browser, expect, type Page, test } from "@playwright/test";
import sharp from "sharp";
import { clearSignInLimits, expectNoAxeViolations, openSection, signIn, smallTargets, testDatabase, uniqueName } from "./support";

// The founder's product journey in the real Admin against PostgreSQL: draft, text, photos, sizes with starting stock, size chart,
// review and publishing; lost answers; unsaved changes; and what each role may do. With PRODUCT_SHOTS_DIR set (a folder outside
// the repository) each step is also captured. Fictional data only.

const SHOTS = process.env.PRODUCT_SHOTS_DIR;
async function shot(page: Page, name: string, full = true): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const size = page.viewportSize()!;
  // A tall window instead of a stitched page, so the sticky header and the bottom bar stay where they belong.
  if (full) await page.setViewportSize({ width: size.width, height: Math.max(size.height, await page.evaluate(() => document.documentElement.scrollHeight)) });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${size.width}.png`), animations: "disabled" });
  if (full) await page.setViewportSize(size);
}
async function sideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

/** A drawn garment, never a photo of a real product. */
const garment = (fabric: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#e6e2ec"/><path d="M300 210 Q400 255 500 210 L640 290 L605 390 L545 362 L548 640 L560 820 L440 830 L410 700 L390 700 L360 830 L240 820 L252 640 L255 362 L195 390 L160 290 Z" fill="${fabric}"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

async function sql<T>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = await testDatabase();
  try {
    return (await db.query(text, params)).rows as T[];
  } finally {
    await db.end();
  }
}

const PASSWORD = "fictional staff long password";
async function staffPage(browser: Browser, role: "manager" | "catalogue" | "inventory" | "orders", viewport = { width: 1440, height: 900 }): Promise<Page> {
  const email = `e2e-${role}-${uniqueName("s").slug}@example.test`;
  const [{ id }] = await sql<{ id: string }>("insert into auth_users (name, email, created_at, updated_at) values ($1, $2, now(), now()) returning id", [`E2E ${role}`, email]);
  await sql("insert into auth_accounts (account_id, provider_id, user_id, password, created_at, updated_at) values ($1, 'credential', $2, $3, now(), now())", [id, id, await hashPassword(PASSWORD)]);
  await sql("insert into user_access (user_id, role) values ($1, $2)", [id, role]);
  await clearSignInLimits();
  const page = await (await browser.newContext({ viewport, ignoreHTTPSErrors: true })).newPage();
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  return page;
}

async function draft(page: Page, name = "Little Cloud Romper"): Promise<string> {
  const { slug } = uniqueName("cloud");
  await page.goto("/admin/products/new");
  await page.getByLabel("Name (English)").fill(name);
  await page.getByLabel("Name (Bangla)").fill("লিটল ক্লাউড রম্পার");
  await page.getByLabel("Web address").fill(slug);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}/);
  return new URL(page.url()).pathname.split("/")[3];
}
/** Adds one drawn photo through the panel; it becomes place `i`. */
async function addPhoto(page: Page, i: number, fabric: string, described = true): Promise<void> {
  const panel = page.getByRole("dialog", { name: i ? "Add a photo" : "Add the main photo" });
  // An upload is a full page load: a press before its script has taken over does nothing.
  await expect(async () => {
    if (!(await panel.isVisible())) await page.getByRole("button", { name: i ? "Add photo" : "Add the main photo" }).click();
    await expect(panel).toBeVisible({ timeout: 2_000 });
  }).toPass();
  await panel.locator("input[type=file]").setInputFiles({ name: `cloud-${i}.png`, mimeType: "image/png", buffer: await garment(fabric) });
  if (described) {
    await panel.getByLabel("What the photo shows (English)").fill(`Lavender romper, view ${i + 1}`);
    await panel.getByLabel("What the photo shows (Bangla)").fill(`ল্যাভেন্ডার রম্পার, ছবি ${i + 1}`);
  }
  await panel.getByRole("button", { name: "Upload photo" }).click();
  await expect(page.getByTestId(`photo-${i}`)).toBeVisible();
  await page.waitForLoadState("networkidle");
}
async function threeRows(page: Page): Promise<void> {
  for (const s of ["3-6M", "6-9M", "9-12M"]) await page.getByRole("checkbox", { name: s, exact: true }).check({ force: true });
  await page.getByLabel("Colour", { exact: true }).fill("Beige");
  await page.getByLabel("Price for each").fill("790");
  await page.getByRole("button", { name: "Add 3 rows" }).click();
}
const stock = (page: Page, row: number) => page.getByLabel(`Starting stock, new row ${row}`, { exact: true });
const save = (page: Page) => page.getByTestId("header-save").getByRole("button", { name: "Save" });
const actionRequest = (url: URL | string) => String(url).includes("/admin/products/");

test.beforeEach(async () => clearSignInLimits());
// Contexts a test opened itself are closed even when it fails, with their pages and connections.
test.afterEach(async ({ browser, context }) => {
  for (const other of browser.contexts()) if (other !== context) await other.close();
});

test("the whole journey: draft, text, photos, sizes with 5, 1 and 0 in stock, size chart, review and publish", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const { slug } = uniqueName("journey");

  // A draft needs a name; nothing else.
  await page.goto("/admin/products/new");
  await shot(page, "01-new-product");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("needs a name");
  await shot(page, "02-new-product-error");
  await page.getByLabel("Name (English)").fill("Little Cloud Romper");
  await page.getByLabel("Name (Bangla)").fill("লিটল ক্লাউড রম্পার");
  await page.getByLabel("Web address").fill(slug);
  // A category made here is chosen, and nothing typed is lost.
  await page.getByRole("button", { name: "New category" }).click();
  const dialog = page.getByRole("dialog", { name: "New category" });
  await dialog.getByLabel("Name (English)").fill("Fictional rompers");
  await dialog.getByLabel(/^Web address/).fill(`${slug}-cat`);
  await dialog.getByRole("button", { name: "Create category" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel("Name (English)")).toHaveValue("Little Cloud Romper");
  await expect(page.getByLabel("Category", { exact: true }).locator("option:checked")).toHaveText("Fictional rompers");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByTestId("product-status")).toHaveText("Draft");
  await expect(page.getByTestId("next-step")).toContainText("Add a photo");
  await expect(page.getByTestId("product-glance")).toContainText("Fictional rompers");
  const id = new URL(page.url()).pathname.split("/")[3];
  await shot(page, "03-draft-overview");

  // Text in both languages; the address is fixed now.
  await openSection(page, "Name and description");
  await expect(page.getByTestId("slug")).toHaveText(`/${slug}`);
  await expect(page.getByTestId("header-save")).toContainText("All changes saved");
  await page.getByLabel("Description (English)").fill("A soft romper with press studs, for easy changes.");
  await page.getByLabel("Description (Bangla)").fill("প্রেস বোতামসহ নরম রম্পার, সহজে বদলানো যায়।");
  await expect(page.getByTestId("header-save")).toContainText("Unsaved changes");
  await shot(page, "04-details-unsaved");
  await save(page).click();
  await expect(page.getByRole("status")).toHaveText("Name and description saved.");
  await expect(page).toHaveURL(new RegExp(`/admin/products/${id}/edit$`));
  await expect(page.getByTestId("header-save")).toContainText("All changes saved");

  // Photos, described.
  await openSection(page, "Photos");
  await shot(page, "05-photos-empty");
  for (const [i, fabric] of ["#a9a3c2", "#8f88ad", "#c7b299", "#9fb4a5"].entries()) await addPhoto(page, i, fabric);
  await shot(page, "05-photos");

  // Sizes: errors beside their fields, nothing invented, nothing saved.
  await openSection(page, "Sizes and stock");
  await shot(page, "06-sizes-empty");
  await threeRows(page);
  await expect(stock(page, 1)).toHaveValue("");
  await stock(page, 1).fill("-1");
  await stock(page, 2).fill("1.5");
  await page.getByRole("button", { name: "Add a row" }).click();
  await page.getByLabel("Size, new row 4", { exact: true }).selectOption("3-6M");
  await expect(page.getByText("Same size and colour as new row 1")).toBeVisible();
  await save(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("4 new rows need attention");
  await expect(page.getByText("Whole pieces, 0 or more")).toHaveCount(2);
  await expect(page.getByText("Enter 0 if none yet")).toHaveCount(2);
  await shot(page, "07-sizes-errors");
  expect((await sql<{ n: number }>("select count(*)::int n from variants where product_id = $1", [id]))[0].n).toBe(0);
  await page.getByRole("button", { name: "Remove, new row 4" }).click();
  await stock(page, 1).fill("5");
  await stock(page, 2).fill("1");
  await stock(page, 3).fill("0");
  await expect(page.getByTestId("stock-totals")).toHaveText("New stock 6On hand after saving 6");
  await shot(page, "08-sizes-5-1-0");
  await save(page).click();
  const confirm = page.getByRole("alertdialog", { name: "Save 3 sizes and receive 6 pieces?" });
  await expect(confirm).toContainText("0, no receipt");
  await shot(page, "09-sizes-confirm", false);
  await confirm.getByRole("button", { name: "Save and receive" }).click();
  await expect(page.getByRole("status")).toHaveText("3 sizes saved, 6 pieces received");
  const table = page.getByRole("table", { name: "Sizes, prices and stock" });
  await expect(table.getByRole("row", { name: /^3-6M Beige/ })).toContainText("5 on hand");
  await expect(table.getByRole("row", { name: /^9-12M Beige/ })).toContainText("0 on hand");
  await expect(table.getByRole("row", { name: /^9-12M Beige/ })).toContainText("Never stocked");
  await expect(page.getByRole("main")).not.toContainText(/awaiting/i);
  await expect(page.getByTestId("stock-totals")).toHaveText("On hand 6Reserved 0Available 6");
  await shot(page, "10-sizes-saved");
  expect(
    await sql(
      `select v.size, v.price_paisa::int price, b.on_hand, b.reserved, coalesce(json_agg(json_build_array(m.movement_type, m.quantity_delta, m.reason)) filter (where m.id is not null), '[]') ledger
         from variants v join inventory_balances b on b.variant_id = v.id left join stock_movements m on m.variant_id = v.id where v.product_id = $1 group by 1, 2, 3, 4 order by v.size desc`,
      [id],
    ),
  ).toEqual([
    { size: "9-12M", price: 79_000, on_hand: 0, reserved: 0, ledger: [] },
    { size: "6-9M", price: 79_000, on_hand: 1, reserved: 0, ledger: [["receipt", 1, "Opening stock"]] },
    { size: "3-6M", price: 79_000, on_hand: 5, reserved: 0, ledger: [["receipt", 5, "Opening stock"]] },
  ]);

  // A saved size: the SKU is shown, never edited; its price is.
  await page.getByRole("button", { name: "Edit 6-9M, Beige" }).click();
  const sheet = page.getByRole("dialog", { name: "6-9M, Beige" });
  await expect(sheet).toContainText("SKU, cannot be changed");
  await expect(sheet.getByLabel("SKU")).toHaveCount(0);
  await shot(page, "11-edit-size", false);
  await sheet.getByLabel("Price (BDT)").fill("810.50");
  await sheet.getByRole("button", { name: "Save size" }).click();
  await expect(page.getByRole("status")).toHaveText("Size saved.");
  await expect(sheet).toBeHidden();
  await expect(table.getByRole("row", { name: /^6-9M Beige/ })).toContainText("810.50");

  // Fabric and care.
  await openSection(page, "Fabric and care");
  for (const [label, text] of [["Fabric (English)", "Fictional cotton"], ["Fabric (Bangla)", "কাল্পনিক সুতি"], ["Care instructions (English)", "Wash cold"], ["Care instructions (Bangla)", "ঠান্ডা পানিতে ধুন"]]) await page.getByLabel(label).fill(text);
  await page.getByLabel(/I confirm the fabric statement/).check();
  await shot(page, "12-fabric");
  await save(page).click();
  await expect(page.getByTestId("fabric-confirmation")).toContainText("Fabric confirmed");

  // Size chart: a refused value, corrected.
  await openSection(page, "Size chart");
  await shot(page, "13-chart-empty");
  for (const point of ["Chest", "Length"]) await page.getByRole("button", { name: `Add ${point}` }).click();
  for (const size of ["3-6M", "6-9M", "9-12M"]) {
    await page.getByLabel(`Chest (cm), size ${size}`, { exact: true }).fill(size === "9-12M" ? "48.55" : "46");
    await page.getByLabel(`Length (cm), size ${size}`, { exact: true }).fill("56");
  }
  await save(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("at most one decimal");
  await expect(page.getByLabel("Chest (cm), size 9-12M", { exact: true })).toBeFocused();
  await shot(page, "13-chart-error");
  await page.getByLabel("Chest (cm), size 9-12M", { exact: true }).fill("48.5");
  await save(page).click();
  await expect(page.getByRole("status")).toHaveText("Size chart saved.");
  await expect(page.getByLabel("Chest (cm), size 9-12M", { exact: true })).toHaveValue("48.5");

  await openSection(page, "Overview");
  await expect(page.getByTestId("product-glance")).toContainText("Active sizes3");
  await expect(page.getByTestId("product-glance")).toContainText("Sizes available2 of 3");
  await expect(page.getByTestId("product-glance")).toContainText("On hand6Reserved0Available6");
  await expect(page.getByRole("main")).not.toContainText(/on sale|for sale/i);
  await shot(page, "14-overview");

  // Review, then publish what was reviewed.
  await openSection(page, "Review and publish");
  await expect(page.getByTestId("review-total")).toHaveText("6");
  await expect(page.getByRole("main")).not.toContainText(/on sale|awaiting/i);
  await expect(page.getByTestId("publication-blockers")).toHaveText("Not yet. Needs a current review.");
  await expect(page.getByRole("button", { name: "Publish to the shop" })).toHaveCount(0);
  await shot(page, "15-review");
  await page.getByRole("button", { name: "Mark the current content as reviewed" }).click();
  await expect(page.getByTestId("review-state")).toContainText("has not changed since");
  await expect(page.getByTestId("publication-blockers")).toHaveCount(0);
  await page.getByRole("button", { name: "Publish to the shop" }).click();
  await shot(page, "16-publish-confirm", false);
  await page.getByRole("alertdialog").getByRole("button", { name: "Publish to the shop" }).click();
  await expect(page.getByTestId("publication-state")).toContainText("Published");
  await shot(page, "17-published");
  // The size at zero was published with the others, with its price, and without a ledger row.
  expect(await sql("select v.status, v.price_paisa::int price, b.on_hand, (select count(*)::int from stock_movements m where m.variant_id = v.id) moves from variants v join inventory_balances b on b.variant_id = v.id where v.product_id = $1 and v.size = '9-12M'", [id])).toEqual([
    { status: "active", price: 79_000, on_hand: 0, moves: 0 },
  ]);
  expect(await sql("select status, slug from products where id = $1", [id])).toEqual([{ status: "published", slug }]);

  // Published: no new sizes, no text edits; stock is still received, a size can still be taken off sale.
  await openSection(page, "Sizes and stock");
  await expect(page.getByRole("button", { name: "Add a row" })).toHaveCount(0);
  await page.getByRole("button", { name: "Receive stock for 9-12M, Beige" }).click();
  await page.getByLabel("Pieces received").fill("0");
  await page.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByText("A receipt needs at least 1 piece")).toBeVisible();
  await page.getByLabel("Pieces received").fill("2");
  await shot(page, "18-receive", false);
  await page.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByRole("status")).toHaveText("Received 2 × 9-12M, Beige");
  await expect(page.getByTestId("stock-totals")).toHaveText("On hand 8Reserved 0Available 8");
  await openSection(page, "Name and description");
  await expect(page.getByRole("main")).toContainText("so its text cannot be changed");
});

test("a lost answer is never called a failure: the save is checked and finished without counting twice", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const id = await draft(page);
  await openSection(page, "Sizes and stock");
  await threeRows(page);
  for (const [i, n] of ["5", "1", "0"].entries()) await stock(page, i + 1).fill(n);

  // 1. The server saves it, but its answer never arrives.
  let drop = true;
  await page.route(actionRequest, async (route) => {
    if (drop && route.request().method() === "POST" && route.request().headers()["next-action"]) {
      drop = false;
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.fallback();
  });
  await save(page).click();
  await page.getByRole("button", { name: "Save and receive" }).click();
  const unknown = page.getByTestId("sizes-unknown");
  await expect(unknown).toContainText("could not confirm whether these 3 sizes were saved");
  await expect(page.getByRole("main")).not.toContainText("Nothing was saved");
  await expect(stock(page, 1)).toBeDisabled();
  await expect(page.getByTestId("header-save")).toHaveText("Not confirmed");
  await expect(page.getByTestId("stock-totals")).toHaveText("On hand not confirmed");
  await shot(page, "20-not-confirmed");
  await expectNoAxeViolations(page);

  // A reload keeps it: still not confirmed, with the same rows.
  await page.reload();
  await expect(unknown).toBeVisible();
  await page.getByRole("button", { name: "Check what was saved" }).click();
  await expect(page.getByRole("status")).toHaveText("3 sizes saved, 6 pieces received");
  await expect(page.getByTestId("stock-totals")).toContainText("On hand 6");
  expect((await sql<{ n: number; u: number }>("select count(*)::int n, sum(quantity_delta)::int u from stock_movements m join variants v on v.id = m.variant_id where v.product_id = $1", [id]))[0]).toEqual({ n: 2, u: 6 });

  // 2. A request that never reached the server: the check says so, and saving again saves once.
  await page.getByRole("button", { name: "Add a row" }).click();
  await page.getByLabel("Size, new row 1", { exact: true }).selectOption("12-18M");
  await page.getByLabel("Colour, new row 1", { exact: true }).fill("Beige");
  await page.getByLabel("Price in taka, new row 1", { exact: true }).fill("850");
  await stock(page, 1).fill("4");
  let block = true;
  await page.route(actionRequest, (route) => (block && route.request().method() === "POST" ? route.abort("connectionrefused") : route.fallback()));
  await save(page).click();
  await page.getByRole("button", { name: "Save and receive" }).click();
  await expect(unknown).toBeVisible();
  await page.getByRole("button", { name: "Check what was saved" }).click();
  await expect(unknown).toContainText("The server cannot be reached right now");
  block = false;
  await page.getByRole("button", { name: "Check what was saved" }).click();
  await expect(unknown).toContainText("Nothing of it is recorded so far");
  await page.getByRole("button", { name: "Save again" }).click();
  await expect(page.getByRole("status")).toHaveText("1 size saved, 4 pieces received");
  await expect(page.getByTestId("stock-totals")).toContainText("On hand 10");

  // 3. One receipt whose answer is lost: the row says not confirmed, no balance is claimed, and it counts once.
  drop = true;
  await page.getByRole("button", { name: "Receive stock for 3-6M, Beige" }).click();
  await page.getByLabel("Pieces received").fill("3");
  await page.getByRole("button", { name: "Record receipt" }).click();
  await expect(page.getByTestId("receipt-unknown")).toContainText("could not confirm whether this receipt of 3 was recorded");
  await expect(page.locator('[data-unconfirmed]')).toHaveCount(1);
  await shot(page, "21-receipt-not-confirmed", false);
  await page.getByRole("button", { name: "Close" }).first().click();
  await expect(page.getByRole("row", { name: /^3-6M Beige/ })).toContainText("Not confirmed");
  await expect(page.getByTestId("stock-totals")).toHaveText("On hand not confirmed");
  await page.getByRole("button", { name: "Check the receipt for 3-6M, Beige" }).click();
  await page.getByRole("button", { name: "Check what was recorded" }).click();
  await expect(page.getByRole("status")).toHaveText("Received 3 × 3-6M, Beige");
  await expect(page.getByRole("row", { name: /^3-6M Beige/ })).toContainText("8 on hand");
  expect((await sql<{ n: number }>("select count(*)::int n from stock_movements m join variants v on v.id = m.variant_id where v.product_id = $1", [id]))[0].n).toBe(4);
});

test("refused by the server: nothing is saved, the row is named, and the correction goes through", async ({ page }) => {
  await signIn(page);
  const id = await draft(page);
  const other = uniqueName("taken").sku;
  const [{ id: otherProduct }] = await sql<{ id: string }>("insert into products (slug, name_en) values ($1, 'Other') returning id", [uniqueName("other").slug]);
  await sql("with v as (insert into variants (product_id, sku, size, price_paisa) values ($1, $2, '0-3M', 100) returning id) insert into inventory_balances (variant_id) select id from v", [otherProduct, other]);
  await openSection(page, "Sizes and stock");
  await threeRows(page);
  for (const i of [1, 2, 3]) await stock(page, i).fill("1");
  await page.getByRole("button", { name: "Change the SKU, new row 2" }).click();
  await page.getByLabel("SKU, new row 2", { exact: true }).fill(other);
  await save(page).click();
  await page.getByRole("button", { name: "Save and receive" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Nothing was saved. New row 2: A variant with this SKU already exists");
  await expect(page.getByLabel("SKU, new row 2", { exact: true })).toHaveAttribute("aria-invalid", "true");
  expect((await sql<{ n: number }>("select count(*)::int n from variants where product_id = $1", [id]))[0].n).toBe(0);
  await page.getByLabel("SKU, new row 2", { exact: true }).fill(uniqueName("free").sku);
  await save(page).click();
  await page.getByRole("button", { name: "Save and receive" }).click();
  await expect(page.getByRole("status")).toHaveText("3 sizes saved, 3 pieces received");
});

test("unsaved changes: a link, Back, the command menu and another form all ask; Keep editing keeps, Discard restores", async ({ page }) => {
  await signIn(page);
  const id = await draft(page);
  await openSection(page, "Fabric and care");
  await openSection(page, "Name and description");
  const description = page.getByLabel("Description (English)");
  await expect(page.getByTestId("header-save")).toContainText("All changes saved");
  await description.fill("Not saved yet");
  const ask = page.getByRole("alertdialog", { name: "Leave without saving?" });
  const keep = async () => {
    await expect(ask).toBeVisible();
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(ask).toBeHidden();
    await expect(description).toHaveValue("Not saved yet");
    await expect(page).toHaveURL(new RegExp(`${id}/edit`));
  };
  await openSection(page, "Photos");
  await shot(page, "22-leave", false);
  await keep();
  await page.evaluate(() => history.back());
  await keep();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search or go to" }).fill("Categories");
  await page.keyboard.press("Enter");
  await keep();
  await page.getByTestId("header-save").getByRole("button", { name: "Discard" }).click();
  await expect(description).toHaveValue("");
  await expect(page.getByTestId("header-save")).toContainText("All changes saved");
  await description.fill("Again");
  await openSection(page, "Photos");
  await ask.getByRole("button", { name: "Discard changes" }).click();
  await expect(page).toHaveURL(new RegExp(`${id}/photos`));
  expect(await sql("select description_en from products where id = $1", [id])).toEqual([{ description_en: null }]);
  // New rows are guarded too.
  await openSection(page, "Sizes and stock");
  await page.getByRole("button", { name: "Add a row" }).click();
  await openSection(page, "Photos");
  await expect(ask).toBeVisible();
});

test("someone else's newer version is not overwritten", async ({ page, context }) => {
  await signIn(page);
  const id = await draft(page);
  await page.goto(`/admin/products/${id}/edit`);
  const other = await context.newPage();
  await other.goto(`/admin/products/${id}/edit`);
  await other.getByLabel("Description (English)").fill("First");
  await save(other).click();
  await expect(other.getByRole("status")).toHaveText("Name and description saved.");
  await page.getByLabel("Description (English)").fill("Second");
  await save(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("changed after you loaded it");
  await expect(page.getByLabel("Description (English)")).toHaveValue("Second");
  expect(await sql("select description_en from products where id = $1", [id])).toEqual([{ description_en: "First" }]);
});

test("each role does its part: Catalogue adds, Inventory receives from the handoff, nobody else more than they may", async ({ browser, page }) => {
  test.setTimeout(240_000);
  await signIn(page);

  const catalogue = await staffPage(browser, "catalogue");
  const id = await draft(catalogue, "Handoff Romper");
  await openSection(catalogue, "Sizes and stock");
  await threeRows(catalogue);
  await expect(stock(catalogue, 1)).toHaveCount(0);
  await expect(catalogue.getByRole("table", { name: "Sizes, prices and stock" }).getByText("No stock", { exact: true })).toHaveCount(3);
  await shot(catalogue, "30-catalogue-rows");
  await save(catalogue).click();
  await expect(catalogue.getByRole("status")).toHaveText("3 sizes saved, no stock recorded");
  await expect(catalogue.getByRole("button", { name: /^Receive/ })).toHaveCount(0);
  await shot(catalogue, "31-catalogue-saved");
  await openSection(catalogue, "Review and publish");
  await expect(catalogue.getByRole("button", { name: /reviewed|Publish/ })).toHaveCount(0);
  const refused = await catalogue.goto("/admin/never-stocked");
  expect(refused!.status()).toBeGreaterThanOrEqual(400);

  const inventory = await staffPage(browser, "inventory");
  await inventory.goto("/admin");
  await expect(inventory.getByTestId("never-stocked")).toBeVisible();
  await inventory.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Never stocked" }).click();
  const group = inventory.getByRole("region", { name: "Handoff Romper" });
  await shot(inventory, "32-never-stocked");
  await expectNoAxeViolations(inventory);
  await group.getByRole("button", { name: /3-6M, Beige/ }).click();
  await inventory.getByLabel("Pieces received").fill("5");
  await inventory.getByRole("button", { name: "Record receipt" }).click();
  await expect(inventory.getByRole("status")).toHaveText("Received 5 × 3-6M, Beige");
  await expect(group.getByRole("button", { name: /3-6M, Beige/ })).toHaveCount(0);
  await inventory.goto(`/admin/products/${id}/variants`);
  await expect(inventory.getByRole("button", { name: /Add a row|^Edit/ })).toHaveCount(0);
  await expect(inventory.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Name and description/ })).toHaveCount(0);
  await shot(inventory, "33-inventory-sizes");
  expect((await inventory.goto(`/admin/products/${id}/edit`))!.status()).toBeGreaterThanOrEqual(400);

  const orders = await staffPage(browser, "orders");
  await orders.goto(`/admin/products/${id}/variants`);
  await expect(orders.getByRole("button", { name: /Receive|Edit|Add a row/ })).toHaveCount(0);
  for (const path of [`/admin/products/${id}/edit`, `/admin/products/${id}/fabric`, "/admin/products/new", "/admin/never-stocked"]) expect((await orders.goto(path))!.status(), path).toBeGreaterThanOrEqual(400);

  const manager = await staffPage(browser, "manager");
  await manager.goto(`/admin/products/${id}/variants`);
  await manager.getByRole("button", { name: "Receive stock for 6-9M, Beige" }).click();
  await manager.getByLabel("Pieces received").fill("1");
  await manager.getByRole("button", { name: "Record receipt" }).click();
  await expect(manager.getByRole("status")).toHaveText("Received 1 × 6-9M, Beige");
  await openSection(manager, "Review and publish");
  await expect(manager.getByRole("button", { name: "Mark the current content as reviewed" })).toBeVisible();
  await expect(manager.getByRole("button", { name: "Publish to the shop" })).toHaveCount(0);
  expect(
    await sql("select u.name, m.quantity_delta::int n from stock_movements m join variants v on v.id = m.variant_id join auth_users u on u.id = m.actor_user_id where v.product_id = $1 order by m.id", [id]),
  ).toEqual([
    { name: "E2E inventory", n: 5 },
    { name: "E2E manager", n: 1 },
  ]);
});

test("every section at 1440, 1280, 768 and 390 px: nothing runs off the side, nothing is covered, no accessibility violation", async ({ browser, page: owner }) => {
  test.setTimeout(400_000);
  await signIn(owner);
  const id = await draft(owner);
  await owner.goto(`/admin/products/${id}/photos`);
  for (const [i, fabric] of ["#a9a3c2", "#8f88ad", "#c7b299", "#9fb4a5", "#b98f8f"].entries()) await addPhoto(owner, i, fabric, i !== 2);
  // A second size chart to look at: every measurement in use.
  await owner.goto(`/admin/products/${id}/variants`);
  await openSection(owner, "Sizes and stock");
  await threeRows(owner);
  for (const [i, n] of ["5", "1", "0"].entries()) await stock(owner, i + 1).fill(n);
  await save(owner).click();
  await owner.getByRole("button", { name: "Save and receive" }).click();
  await expect(owner.getByTestId("stock-totals")).toContainText("On hand 6");
  await openSection(owner, "Size chart");
  for (const point of ["Chest", "Waist", "Hip", "Length", "Shoulder", "Sleeve", "Inseam", "Foot length"]) {
    await owner.getByRole("button", { name: `Add ${point}` }).click();
    for (const size of ["3-6M", "6-9M", "9-12M"]) await owner.getByLabel(`${point} (cm), size ${size}`, { exact: true }).fill("102.5");
  }
  await save(owner).click();
  await expect(owner.getByRole("status")).toHaveText("Size chart saved.");
  const state = await owner.context().storageState();

  for (const [width, height] of [[1440, 900], [1280, 800], [768, 1024], [390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, storageState: state, ignoreHTTPSErrors: true, hasTouch: width < 800, isMobile: width === 390, reducedMotion: "reduce" });
    const page = await context.newPage();
    for (const [name, path] of [["new", "/admin/products/new"], ["overview", ""], ["details", "/edit"], ["photos", "/photos"], ["sizes", "/variants"], ["fabric", "/fabric"], ["chart", "/measurements"], ["review", "/publish"], ["list", "/admin"], ["never-stocked", "/admin/never-stocked"]]) {
      await page.goto(path.startsWith("/admin") ? path : `/admin/products/${id}${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await shot(page, `40-${name}`);
      expect(await sideways(page), `${name} at ${width}`).toBe(false);
      if (name === "sizes") {
        await page.getByRole("button", { name: "Add several sizes" }).click();
        await page.getByRole("button", { name: "Add a row" }).click();
        await page.getByLabel("Size, new row 1", { exact: true }).selectOption("12-18M");
        await page.getByLabel("Colour, new row 1", { exact: true }).fill("Beige");
        await page.getByLabel("Price in taka, new row 1", { exact: true }).fill("850");
        await shot(page, "41-sizes-new-row");
        expect(await sideways(page), `new row at ${width}`).toBe(false);
        // The field being typed in is never under the sticky header or the bottom bar.
        await stock(page, 1).focus();
        const box = (await stock(page, 1).boundingBox())!;
        const over = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); return el?.matches("input") ? "the field" : (el?.outerHTML.slice(0, 160) ?? "nothing"); }, [box.x + box.width / 2, box.y + box.height / 2]);
        expect(over, `covered at ${width}`).toBe("the field");
        // An amount never splits from its taka sign.
        for (const price of await page.locator("[data-variant] [role=cell]").filter({ hasText: "৳" }).all()) {
          const { h, lh } = await price.evaluate((el) => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) }));
          expect(h).toBeLessThan(lh * 1.6);
        }
        if (width === 390) await shot(page, "41-typing", false);
        await page.getByTestId("header-save").getByRole("button", { name: "Discard" }).click();
      }
      if (name === "chart") {
        // Every field of every measurement is in reach: in the window itself, without a wide table inside it.
        const fields = page.locator("[data-point]");
        await expect(fields).toHaveCount(24);
        for (const box of await fields.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))) {
          expect(box.left, `chart at ${width}`).toBeGreaterThanOrEqual(0);
          expect(box.right, `chart at ${width}`).toBeLessThanOrEqual(width);
          expect(box.width).toBeGreaterThan(48);
        }
      }
      if (name === "photos") {
        await page.getByRole("button", { name: "Edit photo 3" }).click();
        await expect(page.getByRole("dialog", { name: "Photo 3 of 5" })).toBeVisible();
        await page.getByRole("dialog").getByRole("img").evaluate((img: HTMLImageElement) => img.decode());
        await shot(page, "41-photo-edit", false);
        if (width === 1440 || width === 390) await expectNoAxeViolations(page);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("button", { name: "Edit photo 3" })).toBeFocused();
        await page.getByRole("button", { name: "Add photo" }).click();
        await shot(page, "41-photo-add", false);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
      if (width === 1440 || width === 390) await expectNoAxeViolations(page);
      if (width === 390 && name !== "list") expect(await smallTargets(page), name).toEqual([]);
    }
    // Pages not rebuilt in this gate, still working in the new shell.
    if (SHOTS) {
      for (const [name, path] of [["dashboard", "/admin/dashboard"], ["orders", "/admin/orders"], ["store-settings", "/admin/settings/store"], ["categories", "/admin/categories"]]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await shot(page, `50-not-rebuilt-${name}`);
      }
    }
    if (width === 390) {
      // The phone's way through: the overview lists every section, and each has a way back.
      await page.goto(`/admin/products/${id}`);
      await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Sizes and stock/ }).tap();
      await expect(page.getByRole("heading", { level: 2, name: "Sizes and stock" })).toBeVisible();
      await page.getByRole("button", { name: "Receive stock for 9-12M, Beige" }).tap();
      await page.getByLabel("Pieces received").fill("2");
      await shot(page, "42-receive", false);
      await expectNoAxeViolations(page);
      await page.getByRole("button", { name: "Record receipt" }).tap();
      await expect(page.getByTestId("stock-totals")).toContainText("On hand 8");
      await page.getByRole("link", { name: "Overview", exact: true }).tap();
      await expect(page.getByTestId("product-glance")).toContainText("On hand8");
      await page.getByTestId("admin-menu-button").tap();
      await shot(page, "43-menu", false);
    }
    await context.close();
  }
});

test("several photos: order by keyboard, main photo, descriptions, unsaved typing, a lost answer, a stale page, replace and remove", async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const id = await draft(page);
  await openSection(page, "Photos");
  for (const [i, fabric] of ["#a9a3c2", "#8f88ad", "#c7b299", "#9fb4a5"].entries()) await addPhoto(page, i, fabric);
  const order = async () => (await sql<{ alt_en: string }>("select alt_en from product_media where product_id = $1 order by position", [id])).map((r) => r.alt_en.slice(-1)).join("");
  const positions = async () => (await sql<{ position: number }>("select position from product_media where product_id = $1 order by position", [id])).map((r) => r.position);
  const tiles = page.getByRole("list", { name: "Photos in order" }).getByRole("listitem");
  await expect(tiles).toHaveCount(4);
  await expect(tiles.first()).toContainText("Main photo");
  // The gallery holds no editing form: those are in the panel.
  await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Move photo 1 earlier" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Move photo 4 later" })).toBeDisabled();

  // Keyboard: the moved photo keeps the focus, so it can be moved again.
  await page.getByRole("button", { name: "Move photo 4 earlier" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Photo moved to place 3 of 4");
  await expect(page.getByRole("button", { name: "Move photo 3 earlier" })).toBeFocused();
  // Reading the page again does not bring back the notice of the upload before it.
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("status")).toHaveText("Photo moved to place 3 of 4");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Move photo 2 earlier" })).toBeFocused();
  expect(await order()).toBe("1423");

  // Main photo, from its panel.
  await page.getByRole("button", { name: "Edit photo 4" }).click();
  await page.getByRole("button", { name: "Make this the main photo" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(tiles.first().getByRole("img")).toHaveAttribute("alt", "Lavender romper, view 3");
  expect(await order()).toBe("3142");

  // Descriptions: closing over typing asks; saved, the panel closes and focus returns to its button.
  await page.getByRole("button", { name: "Edit photo 2" }).click();
  const panel = page.getByRole("dialog", { name: "Photo 2 of 4" });
  await panel.getByLabel("What the photo shows (English)").fill("Lavender romper, opened 1");
  await page.keyboard.press("Escape");
  const ask = page.getByRole("alertdialog", { name: "Close without saving?" });
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(panel.getByLabel("What the photo shows (English)")).toHaveValue("Lavender romper, opened 1");
  await panel.getByRole("button", { name: "Save descriptions" }).click();
  await expect(page.getByRole("status")).toHaveText("Photo descriptions saved.");
  await expect(panel).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit photo 2" })).toBeFocused();
  await expect(tiles.nth(1)).toContainText("Lavender romper, opened 1");

  // A move whose answer is lost: said so, and the same press moves it once.
  let drop = true;
  await page.route(actionRequest, async (route) => {
    if (drop && route.request().method() === "POST" && route.request().headers()["next-action"]) {
      drop = false;
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.fallback();
  });
  await page.getByRole("button", { name: "Move photo 1 later" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("there was no answer");
  expect(await order()).toBe("1342");
  await page.getByRole("button", { name: "Move photo 1 later" }).click();
  await expect(tiles.first().getByRole("img")).toHaveAttribute("alt", "Lavender romper, opened 1");
  expect(await order()).toBe("1342");

  // A page loaded before someone else's change cannot reorder over it.
  const stale = await context.newPage();
  await stale.goto(`/admin/products/${id}/photos`);
  await page.getByRole("button", { name: "Move photo 4 earlier" }).click();
  await expect(page.getByRole("status")).toHaveText("Photo moved to place 3 of 4");
  expect(await order()).toBe("1324");
  await stale.getByRole("button", { name: "Move photo 1 later" }).click();
  await expect(stale.getByRole("main").getByRole("alert")).toContainText("changed after you loaded it");
  expect(await order()).toBe("1324");
  await stale.close();

  // Replace keeps the place and the descriptions; remove needs the tick and the dialog, and closes the gap.
  const before = (await sql<{ id: string; storage_key: string }>("select id, storage_key from product_media where product_id = $1 and position = 1", [id]))[0];
  await page.getByRole("button", { name: "Edit photo 2" }).click();
  await page.getByRole("dialog").locator("input[type=file]").setInputFiles({ name: "new.png", mimeType: "image/png", buffer: await garment("#334455") });
  await page.getByRole("button", { name: "Replace photo" }).click();
  await expect(page.getByRole("status")).toContainText("Photo replaced");
  const after = (await sql<{ storage_key: string; alt_en: string }>("select storage_key, alt_en from product_media where product_id = $1 and position = 1", [id]))[0];
  expect(after.storage_key).not.toBe(before.storage_key);
  expect(after.alt_en).toBe("Lavender romper, view 3");
  await page.getByRole("button", { name: "Edit photo 3" }).click();
  await page.getByRole("button", { name: "Remove photo 3" }).click();
  await page.getByTestId("confirm-accept").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Tick the box");
  await page.getByLabel("Yes, remove photo 3 and delete its stored file").check();
  await page.getByRole("button", { name: "Remove photo 3" }).click();
  await page.getByTestId("confirm-accept").click();
  await expect(page.getByRole("status")).toHaveText("Photo removed and its stored file deleted.");
  await expect(tiles).toHaveCount(3);
  expect(await order()).toBe("134");
  expect(await positions()).toEqual([0, 1, 2]);
});

test("size chart: columns in use, adding one, and removing one never loses values unasked", async ({ page }) => {
  await signIn(page);
  const id = await draft(page);
  await openSection(page, "Sizes and stock");
  await threeRows(page);
  for (const i of [1, 2, 3]) await stock(page, i).fill("0");
  await save(page).click();
  await expect(page.getByRole("status")).toHaveText("3 sizes saved");
  const stored = () => sql("select size, point, value_mm from product_measurements where product_id = $1 order by size, point", [id]);
  await openSection(page, "Size chart");
  await expect(page.locator("[data-point]")).toHaveCount(0);
  await page.getByRole("button", { name: "Add Chest" }).click();
  await expect(page.getByLabel("Chest (cm), size 3-6M", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Add Waist" }).click();
  // An empty column goes without a question.
  await page.getByRole("button", { name: "Add Hip" }).click();
  await page.getByRole("button", { name: "Remove Hip" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.getByLabel("Chest (cm), size 3-6M", { exact: true }).fill("46.5");
  await page.getByLabel("Waist (cm), size 3-6M", { exact: true }).fill("44");
  await page.getByLabel("Waist (cm), size 6-9M", { exact: true }).fill("45.1");
  await save(page).click();
  await expect(page.getByRole("status")).toHaveText("Size chart saved.");
  const saved = [
    { size: "3-6M", point: "chest", value_mm: 465 },
    { size: "3-6M", point: "waist", value_mm: 440 },
    { size: "6-9M", point: "waist", value_mm: 451 },
  ];
  expect(await stored()).toEqual(saved);

  // Saving again with another column added keeps every value, to the millimetre.
  await page.getByRole("button", { name: "Add Length" }).click();
  // Adding a column moves the focus to its first value; type elsewhere only after that.
  await expect(page.getByLabel("Length (cm), size 3-6M", { exact: true })).toBeFocused();
  await page.getByLabel("Length (cm), size 9-12M", { exact: true }).fill("58");
  await save(page).click();
  await expect(page.getByTestId("header-save")).toContainText("All changes saved");
  await expect.poll(stored).toEqual([...saved, { size: "9-12M", point: "length", value_mm: 580 }]);

  // Removing a column with values asks and says how many; keeping it, or discarding, changes nothing.
  await page.getByRole("button", { name: "Remove Waist" }).click();
  const ask = page.getByRole("alertdialog", { name: "Remove Waist from the chart?" });
  await expect(ask).toContainText("2 values are removed");
  await ask.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByLabel("Waist (cm), size 6-9M", { exact: true })).toHaveValue("45.1");
  await page.getByRole("button", { name: "Remove Waist" }).click();
  await ask.getByRole("button", { name: "Remove Waist" }).click();
  await expect(page.getByTestId("header-save")).toContainText("Unsaved changes");
  await page.getByTestId("header-save").getByRole("button", { name: "Discard" }).click();
  await expect(page.getByLabel("Waist (cm), size 6-9M", { exact: true })).toHaveValue("45.1");
  expect(await stored()).toHaveLength(4);
  await page.getByRole("button", { name: "Remove Waist" }).click();
  await ask.getByRole("button", { name: "Remove Waist" }).click();
  await save(page).click();
  await expect(page.getByTestId("header-save")).toContainText("All changes saved");
  await expect.poll(stored).toEqual([saved[0], { size: "9-12M", point: "length", value_mm: 580 }]);
});

test("keyboard only: rows are added, filled and saved, dialogs hold and return focus", async ({ page }) => {
  await signIn(page);
  const id = await draft(page);
  await page.goto(`/admin/products/${id}/variants`);
  await page.getByRole("button", { name: "Add a row" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Size, new row 1", { exact: true })).toBeFocused();
  await page.getByLabel("Size, new row 1", { exact: true }).selectOption("0-3M");
  await page.getByLabel("Price in taka, new row 1", { exact: true }).focus();
  await page.keyboard.type("650");
  await stock(page, 1).focus();
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByRole("button", { name: "Back" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toBeHidden();
  await stock(page, 1).focus();
  await page.keyboard.press("Enter");
  await confirm.getByRole("button", { name: "Save and receive" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("1 size saved, 2 pieces received");
  const receive = page.getByRole("button", { name: "Receive stock for 0-3M" });
  await receive.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Receive stock" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(receive).toBeFocused();
});
