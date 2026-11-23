import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { ensureZones, signIn, testDatabase } from "./support";
import { seedCatalogue, seedOrders, shoot } from "./rebuild-seed";

// Review screenshots of the rebuilt Admin (shell, dashboard, product workspace) at 1440, 1280, 768 and 390 px wide, with
// interactive states. Opt-in: does nothing unless REBUILD_SHOTS_DIR names a folder OUTSIDE the project. Fictional data in
// babysunray_test only (reset by the e2e set-up). Run:
//   REBUILD_SHOTS_DIR=<folder> npm run test:e2e -- tests/e2e/rebuild-shots.spec.ts

const OUT = process.env.REBUILD_SHOTS_DIR;
const outside = (dir: string) => !path.resolve(dir).toLowerCase().startsWith(path.resolve(process.cwd()).toLowerCase());
const WIDTHS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "1280", width: 1280, height: 800 },
  { name: "768", width: 768, height: 1024 },
  { name: "390", width: 390, height: 844 },
] as const;

test("Admin rebuild review screenshots (opt-in: REBUILD_SHOTS_DIR)", async ({ browser }) => {
  test.skip(!OUT, "Set REBUILD_SHOTS_DIR to a folder outside the project to write the screenshots.");
  test.setTimeout(1_200_000);
  expect(outside(OUT!)).toBe(true);
  mkdirSync(OUT!, { recursive: true });
  const file = (name: string) => path.join(OUT!, name);
  await ensureZones();
  const skus = await seedCatalogue();

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-GB", timezoneId: "Asia/Dhaka" });
  context.setDefaultTimeout(30_000);
  const page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  await signIn(page);
  await seedOrders(page, skus);

  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w.width, height: w.height });
    await page.goto("/admin/dashboard");
    await shoot(page, file(`dashboard-${w.name}.png`));
  }

  // Shell states at desktop width: the command palette, the account menu, the collapsed sidebar.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/dashboard");
  await page.getByRole("button", { name: /Search or go to/ }).click();
  await page.getByRole("combobox", { name: "Search or go to" }).fill("pro");
  await shoot(page, file("shell-command-1440.png"), false);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Account menu/ }).click();
  await shoot(page, file("shell-account-1440.png"), false);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Collapse the menu" }).click();
  await shoot(page, file("shell-collapsed-1440.png"), false);
  await page.getByRole("button", { name: "Expand the menu" }).click();

  // The phone's Menu sheet.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/dashboard");
  await page.getByRole("navigation", { name: "Quick links" }).getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("dialog", { name: "All pages" })).toBeVisible();
  await shoot(page, file("shell-menu-390.png"), false);

  // The product workspace, every section, at every width: a complete product (photos, sizes, size chart) and an incomplete one.
  const db = await testDatabase();
  const ids: Record<string, string> = {};
  try {
    for (const name of ["Grey Button Romper", "Heart Crochet Cap"])
      ids[name] = (await db.query<{ id: string }>("select id from products where name_en = $1 order by created_at desc limit 1", [name])).rows[0].id;
  } finally {
    await db.end();
  }
  const romper = `/admin/products/${ids["Grey Button Romper"]}`;
  const cap = `/admin/products/${ids["Heart Crochet Cap"]}`;
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w.width, height: w.height });
    await page.goto("/admin/products/new");
    await shoot(page, file(`product-new-${w.name}.png`));
    for (const [section, suffix] of [["overview", ""], ["details", "/edit"], ["photos", "/photos"], ["variants", "/variants"], ["sizechart", "/measurements"], ["publish", "/publish"]] as const) {
      await page.goto(`${romper}${suffix}`);
      await shoot(page, file(`product-${section}-${w.name}.png`));
    }
    await page.goto(cap);
    await shoot(page, file(`product-incomplete-overview-${w.name}.png`));
  }

  // The workflow at desktop width, then on a phone.
  for (const w of [WIDTHS[0], WIDTHS[3]]) {
    await page.setViewportSize({ width: w.width, height: w.height });
    // 1. Start a product; a missing name is refused and said so.
    await page.goto("/admin/products/new");
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await shoot(page, file(`flow-01-create-error-${w.name}.png`), false);
    await page.getByLabel("Name (English)").fill(`Linen Play Set ${w.name}`);
    await page.getByLabel("Name (Bangla)").fill("লিনেন খেলার সেট");
    await page.getByRole("button", { name: "Create draft" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Draft product created." })).toBeVisible();
    await shoot(page, file(`flow-02-created-${w.name}.png`), false);
    // 2. Details: English and Bangla side by side; the save bar shows unsaved changes.
    await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Details/ }).click();
    await page.getByLabel("Description (English)").fill("A soft fictional linen top and shorts for warm days.");
    await page.getByLabel("Description (Bangla)").fill("গরমের দিনের জন্য নরম কাল্পনিক লিনেন টপ ও শর্টস।");
    await shoot(page, file(`flow-03-details-unsaved-${w.name}.png`), false);
    // 3. Leaving with unsaved changes asks first; "Keep editing" stays.
    await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Photos/ }).click();
    await expect(page.getByRole("alertdialog", { name: "Leave without saving?" })).toBeVisible();
    await shoot(page, file(`flow-04-leave-dialog-${w.name}.png`), false);
    await page.getByRole("button", { name: "Keep editing" }).click();
    // 4. Save, back on the overview with the next step.
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Product details saved." })).toBeVisible();
    await shoot(page, file(`flow-05-saved-${w.name}.png`));
    // 5. Sizes and prices: the first variant inline; a missing price is refused; the next in a side panel.
    await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Sizes and prices/ }).click();
    const first = page.getByRole("region", { name: "Add a variant" });
    await first.getByLabel("Size").fill("6-12M");
    await first.getByLabel("Colour").fill("Oat");
    await first.getByLabel("Price (BDT)").fill("twelve");
    await first.getByRole("button", { name: "Add variant" }).click();
    await expect(first.getByRole("alert")).toBeVisible();
    await shoot(page, file(`flow-06-variant-error-${w.name}.png`), false);
    await first.getByLabel("Price (BDT)").fill("1250");
    await first.getByRole("button", { name: "Add variant" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Variant added." })).toBeVisible();
    await page.getByRole("button", { name: "Add a variant" }).click();
    await expect(page.getByRole("dialog", { name: "Add a variant" })).toBeVisible();
    await page.getByRole("dialog", { name: "Add a variant" }).getByLabel("Size").fill("12-18M");
    await shoot(page, file(`flow-07-variant-sheet-${w.name}.png`), false);
    await page.keyboard.press("Escape");
    // 6. The archive confirmation behind "More".
    await page.getByRole("button", { name: "More actions for this product" }).click();
    await page.getByRole("menuitem", { name: /Archive product/ }).click();
    await expect(page.getByRole("alertdialog", { name: "Archive this product?" })).toBeVisible();
    await shoot(page, file(`flow-08-archive-dialog-${w.name}.png`), false);
    await page.getByRole("button", { name: "Keep it" }).click();
  }
  // Review and publish: the publish confirmation (the romper is complete; review it first).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${romper}/publish`);
  await page.getByRole("button", { name: "Mark the current content as reviewed" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Review recorded" })).toBeVisible();
  await shoot(page, file("flow-09-reviewed-1440.png"), false);
  await page.getByRole("button", { name: "Publish to the shop" }).click();
  await expect(page.getByRole("alertdialog", { name: /Publish this product/ })).toBeVisible();
  await shoot(page, file("flow-09-publish-dialog-1440.png"), false);
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  // Keyboard: the focus ring on the cocoa sidebar and on the section rail (Tab from the page, so :focus-visible applies).
  await page.goto(romper);
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Orders" }).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await shoot(page, file("keyboard-focus-sidebar-1440.png"), false);
  await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Overview/ }).focus();
  await page.keyboard.press("Tab");
  await shoot(page, file("keyboard-focus-1440.png"), false);

  await context.close();
});
