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

  await context.close();
});
