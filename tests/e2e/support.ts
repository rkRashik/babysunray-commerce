import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import type { Client } from "pg";
import { connectTestClient } from "../support/test-database";

// Shared helpers for the browser tests. Fictional identity only (example.test is reserved and non-routable).
export const E2E_OWNER = { email: "e2e-owner@example.test", name: "E2E Owner" };

/** The random password global-setup gave the fictional Owner for this run. */
export function ownerPassword(): string {
  const password = process.env.E2E_OWNER_PASSWORD;
  if (!password) throw new Error("Run the browser tests with `npm run test:e2e`.");
  return password;
}

/** Signs in through the real sign-in form and waits for the product list. */
export async function signIn(page: Page): Promise<void> {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(E2E_OWNER.email);
  await page.getByLabel("Password").fill(ownerPassword());
  await page.getByRole("button", { name: "Sign in" }).click();
  // Every role lands on its dashboard; the tests start from the product list, as before.
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Products" })).toBeVisible();
}

/** A verified connection to babysunray_test for assertions (identity checked again here). */
export function testDatabase(): Promise<Client> {
  return connectTestClient(process.env.E2E_TEST_DATABASE_URL);
}

/**
 * Better Auth allows 3 sign-in attempts per 10 seconds per client address, and every test signs in from
 * 127.0.0.1; each test starts with fresh counters (test database only).
 */
export async function clearSignInLimits(): Promise<void> {
  const db = await testDatabase();
  try {
    await db.query("delete from auth_rate_limits");
  } finally {
    await db.end();
  }
}

let counter = 0;
/** A slug and SKU unique within this run. */
export function uniqueName(prefix: string): { slug: string; sku: string } {
  counter += 1;
  const tag = `${Date.now().toString(36)}${counter}`;
  return { slug: `${prefix}-${tag}`, sku: `${prefix}-${tag}`.toUpperCase() };
}

/** Clicks a submit button and waits for the Server Action's answer, so the next step sees its result. */
export async function submitAndWait(page: Page, button: Locator): Promise<void> {
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && r.request().headers()["next-action"] !== undefined);
  await button.click();
  // A confirmation asked in Admin's own dialog is answered here: waiting for a response is not an action, so a locator
  // handler (acceptConfirmations) would not run.
  const confirm = page.getByTestId("confirm-accept");
  await confirm
    .waitFor({ state: "visible", timeout: 1_000 })
    .then(() => confirm.click())
    .catch(() => undefined);
  await answer;
}

/** A fictional draft product with one active SKU and `stock` units, written straight into babysunray_test. */
export async function seedSku(stock: number, pricePaisa = 50_000): Promise<string> {
  const { slug, sku } = uniqueName("e2e-ord");
  const db = await testDatabase();
  try {
    const product = await db.query<{ id: string }>("insert into products (slug, name_en) values ($1, 'E2E Order Romper') returning id", [slug]);
    const variant = await db.query<{ id: string }>(
      "insert into variants (product_id, sku, size, price_paisa) values ($1, $2, '0-3M', $3) returning id",
      [product.rows[0].id, sku, pricePaisa],
    );
    await db.query("insert into inventory_balances (variant_id, on_hand) values ($1, $2)", [variant.rows[0].id, stock]);
    // The ledger has no zero-unit receipts: a SKU seeded with no stock has no movement.
    if (stock > 0) {
      await db.query(
        "insert into stock_movements (variant_id, movement_type, quantity_delta, actor_type, actor_ref) values ($1, 'receipt', $2, 'system', 'e2e-seed')",
        [variant.rows[0].id, stock],
      );
    }
  } finally {
    await db.end();
  }
  return sku;
}

/** Both delivery zones configured (fictional test amounts), so order tests also run on their own. */
export async function ensureZones(): Promise<void> {
  const db = await testDatabase();
  try {
    await db.query(
      `insert into delivery_zones (code, charge_paisa, active, updated_by_user_id)
       select z.code, z.charge, true, u.id from (values ('dhaka_city', 6000), ('outside_dhaka', 12000)) as z(code, charge)
       cross join (select id from auth_users where email = $1) u
       on conflict (code) do update set active = true`,
      [E2E_OWNER.email],
    );
  } finally {
    await db.end();
  }
}

/** Every visible field has a label and no id repeats (a repeated id breaks label and hint associations). */
export async function expectLabelledFields(page: Page): Promise<void> {
  const unnamed = await page.locator("main input:not([type=hidden]), main select, main textarea").evaluateAll(
    (elements) => elements.filter((el) => !(el as HTMLInputElement).labels?.length && !el.getAttribute("aria-label")).length,
  );
  expect(unnamed).toBe(0);
  const duplicates = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(duplicates).toEqual([]);
}

/** The product (id, slug) a seeded SKU belongs to. */
export async function productOf(sku: string): Promise<{ id: string; slug: string }> {
  const db = await testDatabase();
  try {
    const { rows } = await db.query<{ id: string; slug: string }>("select p.id, p.slug from products p join variants v on v.product_id = p.id where v.sku = $1", [sku]);
    return rows[0];
  } finally {
    await db.end();
  }
}

/**
 * A complete fictional product for the storefront preview, written straight into babysunray_test: names and
 * text in both languages, a category, a confirmed fabric statement, three SKUs with stock, a size chart and one
 * generated photo in the run's throwaway media folder.
 */
export async function seedStorefrontProduct(options: { featured?: boolean } = {}): Promise<{ productId: string; slug: string; nameEn: string; nameBn: string; skus: string[] }> {
  const { slug, sku } = uniqueName("e2e-shop");
  const nameEn = `Fictional Romper ${slug.slice(-5)}`;
  const nameBn = `কাল্পনিক রম্পার ${slug.slice(-5)}`;
  const db = await testDatabase();
  try {
    const owner = await db.query<{ id: string }>("select id from auth_users where email = $1", [E2E_OWNER.email]);
    const category = await db.query<{ id: string }>(
      "insert into product_categories (slug, name_en, name_bn) values ($1, 'Fictional rompers', 'কাল্পনিক রম্পার') returning id",
      [`${slug}-cat`],
    );
    const product = await db.query<{ id: string }>(
      `insert into products (slug, name_en, name_bn, description_en, description_bn, category_id, fabric_en, fabric_bn, fabric_confirmed_at, fabric_confirmed_by_user_id, care_en, care_bn, featured)
       values ($1, $2, $3, 'A fictional romper for tests.', 'পরীক্ষার জন্য একটি কাল্পনিক রম্পার।', $4, 'Fictional fabric', 'কাল্পনিক কাপড়', now(), $5, 'Fictional care', 'কাল্পনিক যত্ন', $6) returning id`,
      [slug, nameEn, nameBn, category.rows[0].id, owner.rows[0].id, options.featured ?? false],
    );
    const productId = product.rows[0].id;
    const skus: string[] = [];
    for (const [suffix, size, colour, price, stock] of [["A", "0-3M", "Ivory", 85_000, 5], ["B", "3-6M", "Ivory", 92_050, 3], ["C", "3-6M", "Sand", 92_050, 0]] as const) {
      const v = await db.query<{ id: string }>("insert into variants (product_id, sku, size, colour, price_paisa) values ($1, $2, $3, $4, $5) returning id", [productId, `${sku}-${suffix}`, size, colour, price]);
      await db.query("insert into inventory_balances (variant_id, on_hand) values ($1, $2)", [v.rows[0].id, stock]);
      if (stock > 0) {
        await db.query("insert into stock_movements (variant_id, movement_type, quantity_delta, actor_type, actor_ref) values ($1, 'receipt', $2, 'system', 'e2e-seed')", [v.rows[0].id, stock]);
      }
      skus.push(`${sku}-${suffix}`);
    }
    for (const [size, point, mm] of [["0-3M", "chest", 245], ["0-3M", "length", 380], ["3-6M", "chest", 260], ["3-6M", "length", 410]] as const) {
      await db.query("insert into product_measurements (product_id, size, point, value_mm) values ($1, $2, $3, $4)", [productId, size, point, mm]);
    }
    const image = await sharp({ create: { width: 800, height: 1000, channels: 3, background: { r: 120, g: 84, b: 52 } } }).png().toBuffer();
    const key = `${randomBytes(16).toString("hex")}.png`;
    writeFileSync(path.join(process.env.E2E_MEDIA_DIR!, key), image);
    await db.query(
      "insert into product_media (product_id, storage_key, content_type, byte_size, width, height, sha256, alt_en, alt_bn, position, created_by_user_id) values ($1, $2, 'image/png', $3, 800, 1000, $4, 'Fictional romper, front', 'কাল্পনিক রম্পার, সামনে', 0, $5)",
      [productId, key, image.length, createHash("sha256").update(image).digest("hex"), owner.rows[0].id],
    );
    return { productId, slug, nameEn, nameBn, skus };
  } finally {
    await db.end();
  }
}

/** Fills the new-product form: English and Bangla side by side; a description waits behind its button. */
export async function fillNewProduct(page: Page, v: { slug?: string; nameEn?: string; nameBn?: string; descriptionBn?: string }) {
  if (v.nameEn !== undefined) await page.getByLabel("Name (English)").fill(v.nameEn);
  if (v.nameBn !== undefined) await page.getByLabel("Name (Bangla)").fill(v.nameBn);
  if (v.descriptionBn !== undefined) {
    await page.getByRole("button", { name: "Add a description now" }).click();
    await page.getByLabel("Description (Bangla)").fill(v.descriptionBn);
  }
  if (v.slug !== undefined) await page.getByLabel("Web address").fill(v.slug);
}

/** Opens an Admin action panel (a details element with this summary) unless it is already open. */
/**
 * Opens a less frequent task by its label and returns where its form is: a dialog opened by a button of that name (rebuilt
 * pages), or a folded panel (`details.of-panel`) on pages not rebuilt yet.
 */
export async function openPanel(page: Page, label: string): Promise<Locator> {
  const trigger = page.getByRole("button", { name: label, exact: true });
  if (await trigger.count()) {
    // The dialog the button opens (its title may say more than the button).
    const dialog = page.getByRole("dialog");
    // `next dev` can reload a page while it compiles, closing a dialog just opened; retry until it stays open.
    await expect(async () => {
      if (!(await dialog.isVisible())) await trigger.click();
      await expect(dialog).toBeVisible({ timeout: 2_000 });
    }).toPass();
    return dialog;
  }
  const panel = page.locator("details.of-panel").filter({ has: page.locator("summary", { hasText: label }) });
  // `next dev` can reload a page while it compiles, closing a panel just opened; retry until it stays open.
  await expect(async () => {
    if ((await panel.getAttribute("open")) === null) await panel.locator("summary").click();
    await expect(panel).toHaveAttribute("open", "", { timeout: 2_000 });
  }).toPass();
  return panel;
}

/** No WCAG 2.1 A or AA violation that axe can detect on the page as it is now. */
export async function expectNoAxeViolations(page: Page) {
  // Judge the page at rest: a notice fading in is half transparent, which axe would measure as low contrast. Finite
  // animations and transitions only (a loading shimmer runs forever and is skipped).
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Controls smaller than 44 px (the phone rule of mobile.spec.ts; a link inline in a sentence is exempt). */
export async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main a, main button, main input:not([type=hidden]), main select, main textarea, main summary, nav a, nav button")) {
      const choice = el.matches("input[type=radio], input[type=checkbox]");
      const target = choice ? (el.closest("label") ?? el.parentElement ?? el) : el;
      const r = target.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.tagName === "A" && getComputedStyle(el).display === "inline" && el.closest("p")) continue;
      if (r.height < 43.5 || r.width < 24) small.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    return small;
  });
}

/**
 * Accepts every confirmation the page asks: Admin's own confirmation dialog (its button marked confirm-accept) and, on
 * pages not yet rebuilt, the browser's confirm(). The replacement for `page.on("dialog", (d) => d.accept())`.
 */
export async function acceptConfirmations(page: Page): Promise<void> {
  page.on("dialog", (dialog) => void dialog.accept());
  await page.addLocatorHandler(page.getByTestId("confirm-accept"), async (button) => {
    await button.click();
  });
}

/** Signs out through the account menu in the top bar. */
export async function signOutFromMenu(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Account menu/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
}

/** The header's Save for the section being edited. */
export function headerSave(page: Page): Locator {
  return page.getByTestId("header-save").getByRole("button", { name: "Save" });
}

/** Adds a row in a draft's "Sizes and stock" section and fills it (nothing is saved). Returns the row. */
export async function newSizeRow(page: Page, v: { sku: string; size?: string; colour?: string; price: string; stock?: string }): Promise<Locator> {
  if (!new URL(page.url()).pathname.endsWith("/variants")) {
    await openSection(page, "Sizes and stock");
    await expect(page).toHaveURL(/\/variants(\?|$)/);
  }
  await page.getByRole("button", { name: "Add a row" }).click();
  const n = await page.locator("[data-new-row]").count();
  const field = (label: string) => page.getByLabel(`${label}, new row ${n}`, { exact: true });
  await field("Size").selectOption(v.size ?? "none");
  if (v.colour !== undefined) await field("Colour").fill(v.colour);
  await field("Price in taka").fill(v.price);
  await field("Starting stock").fill(v.stock ?? "0");
  await page.getByRole("button", { name: `Change the SKU, new row ${n}` }).click();
  await field("SKU").fill(v.sku);
  return page.locator(`[data-new-row="${n}"]`);
}

/** Adds one size with no starting stock to a draft and waits for it to be saved. */
export async function addSize(page: Page, v: { sku: string; size?: string; colour?: string; price: string }): Promise<void> {
  await newSizeRow(page, v);
  await headerSave(page).click();
  await expect(page.getByRole("status")).toHaveText("1 size saved");
  await expect(page.locator(`[data-variant="${v.sku.toUpperCase()}"]`)).toBeVisible();
}

/** Opens a section of the product workspace from its section rail (Overview, Name and description, Photos, Sizes and stock, ...). */
export async function openSection(page: Page, name: string): Promise<void> {
  await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();
}
