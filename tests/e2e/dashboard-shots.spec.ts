import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { seedCommerce, staffPage } from "./dashboard-seed";
import { seedCatalogue } from "./rebuild-seed";
import { signIn } from "./support";

// Review screenshots of the dashboard for every role, empty and with thirty days of fictional history. Opt-in: does nothing
// unless DASHBOARD_SHOTS_DIR names a folder outside the project. Run:
//   DASHBOARD_SHOTS_DIR=<folder> npm run test:e2e -- tests/e2e/dashboard-shots.spec.ts

const OUT = process.env.DASHBOARD_SHOTS_DIR;
const WIDTHS = [
  [1440, 900],
  [1280, 800],
  [768, 1024],
  [390, 844],
] as const;

async function shoot(page: Page, name: string, full = true): Promise<void> {
  const size = page.viewportSize()!;
  await page.waitForLoadState("networkidle");
  // A tall window instead of a stitched page, so fixed bars stay where they belong.
  if (full) await page.setViewportSize({ width: size.width, height: Math.max(size.height, await page.evaluate(() => document.documentElement.scrollHeight)) });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT!, `${name}-${size.width}.png`), animations: "disabled" });
  if (full) await page.setViewportSize(size);
}

test("dashboard review screenshots (opt-in: DASHBOARD_SHOTS_DIR)", async ({ browser, page }) => {
  test.skip(!OUT, "Set DASHBOARD_SHOTS_DIR to a folder outside the project.");
  test.setTimeout(900_000);
  expect(path.resolve(OUT!).toLowerCase().startsWith(process.cwd().toLowerCase())).toBe(false);
  mkdirSync(OUT!, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  for (const [width, height] of [WIDTHS[0], WIDTHS[3]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/admin/dashboard");
    await shoot(page, "owner-empty");
  }
  await seedCommerce(await seedCatalogue());
  for (const [width, height] of WIDTHS) {
    await page.setViewportSize({ width, height });
    for (const range of ["today", "7d", "30d"]) {
      await page.goto(`/admin/dashboard?range=${range}`);
      await shoot(page, `owner-${range}`);
    }
    if (width === 1440) await shoot(page, "owner-first-screen", false);
  }
  for (const role of ["manager", "orders", "catalogue", "inventory"] as const) {
    const staff = await staffPage(browser, role);
    for (const [width, height] of WIDTHS) {
      await staff.setViewportSize({ width, height });
      await staff.goto("/admin/dashboard");
      await shoot(staff, role);
    }
    await staff.context().close();
  }
});
