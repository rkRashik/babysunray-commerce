import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { seedCommerce, staffPage } from "./dashboard-seed";
import { seedCatalogue, shoot } from "./rebuild-seed";
import { signIn } from "./support";

// Review screenshots of the remaining Admin workspaces (Gate 4: reports, exports, staff, settings, preview, photo storage,
// launch) with fictional data, for the founder's review. Opt-in: does nothing unless WORKSPACE_SHOTS_DIR names a folder
// outside the project; WORKSPACE_SHOTS_ONLY (a regular expression) limits it to some names. The same run works before and
// after, so the two sets compare one to one. Run:
//   WORKSPACE_SHOTS_DIR=<folder> npm run test:e2e -- tests/e2e/workspaces-shots.spec.ts

const OUT = process.env.WORKSPACE_SHOTS_DIR;
const ONLY = process.env.WORKSPACE_SHOTS_ONLY ? new RegExp(process.env.WORKSPACE_SHOTS_ONLY) : null;
const WIDTHS = { desktop: [1440, 900], laptop: [1280, 800], tablet: [768, 1024], phone: [390, 844] } as const;
type Width = keyof typeof WIDTHS;
const ALL: Width[] = ["desktop", "laptop", "tablet", "phone"];
const TWO: Width[] = ["desktop", "phone"];

async function at(page: Page, width: Width, url: string, name: string, full = true): Promise<void> {
  if (ONLY && !ONLY.test(name)) return;
  const [w, h] = WIDTHS[width];
  await page.setViewportSize({ width: w, height: h });
  await page.goto(url);
  await shoot(page, path.join(OUT!, `${name}-${w}.png`), full);
}

const PAGES: [string, string, Width[]][] = [
  ["/admin/reports", "reports-orders", ALL],
  ["/admin/reports?tab=cod", "reports-money", ALL],
  ["/admin/reports?tab=inventory", "reports-stock", TWO],
  ["/admin/exports", "exports", ALL],
  ["/admin/staff", "staff", ALL],
  ["/admin/settings/store", "settings-store", TWO],
  ["/admin/settings/delivery", "settings-delivery", TWO],
  ["/admin/settings/payments", "settings-payments", TWO],
  ["/admin/settings/publication", "settings-publication", TWO],
  ["/admin/settings/security", "settings-security", TWO],
  ["/admin/storefront-preview", "storefront-preview", TWO],
  ["/admin/media-health", "photo-storage", TWO],
  ["/admin/launch-readiness", "launch-readiness", TWO],
  ["/admin/policies", "policies", TWO],
  ["/admin/acceptance", "acceptance", TWO],
  ["/admin/onboarding", "store-setup", TWO],
  ["/admin/orders/new", "new-order", TWO],
  ["/admin", "products", ALL],
];

test("remaining workspaces review screenshots (opt-in: WORKSPACE_SHOTS_DIR)", async ({ browser, page }) => {
  test.skip(!OUT, "Set WORKSPACE_SHOTS_DIR to a folder outside the project.");
  test.setTimeout(1_500_000);
  expect(path.resolve(OUT!).toLowerCase().startsWith(process.cwd().toLowerCase())).toBe(false);
  mkdirSync(OUT!, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  // Empty states first, before any fictional history exists.
  for (const [url, name] of [
    ["/admin/reports", "empty-reports"],
    ["/admin/exports", "empty-exports"],
    ["/admin/staff", "empty-staff"],
  ] as const)
    await at(page, "desktop", url, name);
  await seedCommerce(await seedCatalogue());
  for (const [url, name, widths] of PAGES) for (const width of widths) await at(page, width, url, name);

  // What each staff role meets: allowed pages in their own form, refused ones refused by the server.
  for (const role of ["manager", "orders", "catalogue", "inventory"] as const) {
    if (ONLY && !ONLY.test(`role-${role}`)) continue;
    const staff = await staffPage(browser, role);
    for (const [url, name] of [
      ["/admin/reports", "reports"],
      ["/admin/reports?tab=cod", "reports-money"],
      ["/admin/exports", "exports"],
      ["/admin/staff", "staff"],
      ["/admin/settings/store", "settings"],
      ["/admin/storefront-preview", "preview"],
    ] as const) {
      await staff.setViewportSize({ width: 1440, height: 900 });
      await staff.goto(url);
      await shoot(staff, path.join(OUT!, `role-${role}-${name}-1440.png`), false);
    }
    await staff.context().close();
  }

  // Populated and working states: staff with members, a dialog, a setting being edited, an export chosen, an error.
  for (const width of TWO) await at(page, width, "/admin/staff", "staff-populated");
  const state = async (name: string, url: string, act: () => Promise<void>, full = false) => {
    if (ONLY && !ONLY.test(name)) return;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(url);
    await act();
    await shoot(page, path.join(OUT!, `${name}-1440.png`), full);
    await page.keyboard.press("Escape");
  };
  await state("staff-manage-dialog", "/admin/staff", async () => {
    await page.getByRole("button", { name: /^Manage access/ }).first().click();
    await page.getByRole("dialog").waitFor();
  });
  await state("settings-store-editing", "/admin/settings/store", () => page.getByRole("button", { name: "Edit details" }).click(), true);
  await state("exports-chosen", "/admin/exports", () => page.getByRole("combobox", { name: /^Dataset/ }).selectOption("stock").then(() => undefined), true);
  await state("exports-error", "/admin/exports?error=too_large", async () => undefined, true);
  await state("launch-filtered", "/admin/launch-readiness?show=founder_approval", async () => undefined, true);
});
