import { readdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { clearSignInLimits, headerSave, openPanel, openSection, productOf, seedSku, signIn, submitAndWait, testDatabase, uniqueName, acceptConfirmations } from "./support";

// Product content and photos in a real browser against the real server: bilingual content with the fabric
// confirmation, the size chart in centimetres, the advisory readiness checklist, categories, and fictional
// photos uploaded, described, reordered, replaced and removed. Photos go to the run's throwaway media folder.

test.beforeEach(async ({ page }) => {
  await clearSignInLimits();
  await acceptConfirmations(page);
  await signIn(page);
});

const photo = async (colour: number, format: "png" | "jpeg" = "png") =>
  sharp({ create: { width: 480, height: 360, channels: 3, background: { r: colour, g: 120, b: 90 } } })[format]().toBuffer();
const met = (page: import("@playwright/test").Page, id: string) => page.getByTestId(`readiness-${id}`);

test("bilingual content, a confirmed fabric statement, a category and a size chart, with the readiness checklist", async ({ page }) => {
  const sku = await seedSku(2);
  const product = await productOf(sku);
  await page.goto(`/admin/products/${product.id}/publish`);
  await expect(page.getByTestId("readiness")).toContainText("Still needed");
  await expect(met(page, "name")).toHaveAttribute("data-met", "false");
  await expect(met(page, "name")).toContainText("Missing: Bangla.");
  await expect(met(page, "policies")).toHaveAttribute("data-met", "false");
  await expect(page.getByRole("button", { name: /publish/i })).toHaveCount(0);

  const { slug } = uniqueName("e2e-cat");
  await page.goto("/admin/categories");
  await openPanel(page, "Add a category");
  await page.getByLabel("Web address (slug)").fill(slug);
  await page.getByLabel("Name (English)", { exact: true }).fill("Fictional sets");
  await page.getByLabel("Name (Bangla)", { exact: true }).fill("কাল্পনিক সেট");
  await submitAndWait(page, page.getByRole("button", { name: "Create category" }));
  await expect(page.getByRole("status")).toHaveText("Category created.");

  await page.goto(`/admin/products/${product.id}/edit`);
  await page.getByLabel("Description (English)").fill("A fictional romper for the browser test.");
  await page.getByLabel("Name (Bangla)").fill("কাল্পনিক রম্পার");
  await page.getByLabel("Description (Bangla)").fill("ব্রাউজার পরীক্ষার জন্য একটি কাল্পনিক রম্পার।");
  await page.getByLabel("Category").selectOption({ label: "Fictional sets" });
  await page.getByLabel(/^Featured/).check();
  await submitAndWait(page, headerSave(page));
  await expect(page.getByRole("status")).toHaveText("Name and description saved.");
  await openSection(page, "Fabric and care");
  await page.getByLabel("Fabric (English)").fill("Fictional fabric statement for testing");
  await page.getByLabel("Care instructions (English)").fill("Fictional care text");
  await page.getByLabel("Fabric (Bangla)").fill("পরীক্ষার জন্য কাল্পনিক কাপড়ের বিবরণ");
  await page.getByLabel("Care instructions (Bangla)").fill("কাল্পনিক যত্নের নির্দেশনা");
  await page.getByLabel(/I confirm the fabric statement/).check();
  await submitAndWait(page, headerSave(page));
  await expect(page.getByTestId("fabric-confirmation")).toContainText("Fabric confirmed");
  await openSection(page, "Review and publish");
  for (const id of ["name", "description", "fabric", "care", "category"]) await expect(met(page, id), id).toHaveAttribute("data-met", "true");
  await expect(met(page, "measurements")).toHaveAttribute("data-met", "false");
  await expect(page.locator("main")).toContainText("কাল্পনিক রম্পার");

  // Changing the fabric text without confirming again withdraws the confirmation.
  await page.goto(`/admin/products/${product.id}/fabric`);
  await page.getByLabel("Fabric (English)").fill("Changed fictional fabric statement");
  await page.getByLabel(/I confirm the fabric statement/).uncheck();
  await submitAndWait(page, headerSave(page));
  await expect(page.getByTestId("fabric-confirmation")).toContainText("Fabric not confirmed");
  await openSection(page, "Review and publish");
  await expect(met(page, "fabric")).toHaveAttribute("data-met", "false");

  await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Size chart/ }).click();
  await page.getByRole("button", { name: "Add Chest" }).click();
  await page.getByRole("button", { name: "Add Length" }).click();
  await page.getByLabel("Chest (cm), size 0-3M", { exact: true }).fill("24.55");
  await page.getByLabel("Length (cm), size 0-3M", { exact: true }).fill("38");
  await submitAndWait(page, headerSave(page));
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Chest for size 0-3M must be centimetres with at most one decimal");
  await expect(page.getByLabel("Length (cm), size 0-3M", { exact: true })).toHaveValue("38");
  await page.getByLabel("Chest (cm), size 0-3M", { exact: true }).fill("24.5");
  await submitAndWait(page, headerSave(page));
  await expect(page.getByRole("status")).toHaveText("Size chart saved.");
  await openSection(page, "Review and publish");
  await expect(met(page, "measurements")).toHaveAttribute("data-met", "true");
  await page.getByRole("navigation", { name: "Product sections" }).getByRole("link", { name: /^Size chart/ }).click();
  await expect(page.getByLabel("Chest (cm), size 0-3M", { exact: true })).toHaveValue("24.5");
  await expect(page.getByLabel("Length (cm), size 0-3M", { exact: true })).toHaveValue("38");

  const db = await testDatabase();
  try {
    const { rows } = await db.query("select point, value_mm from product_measurements where product_id = $1 order by point", [product.id]);
    expect(rows).toEqual([{ point: "chest", value_mm: 245 }, { point: "length", value_mm: 380 }]);
  } finally {
    await db.end();
  }
});

test("a missing category is created from the edit page without losing typed changes; categories edit only after Edit", async ({ page }) => {
  const sku = await seedSku(1);
  const product = await productOf(sku);
  const { slug } = uniqueName("e2e-inline");
  await page.goto(`/admin/products/${product.id}/edit`);
  await page.getByLabel("Description (English)").fill("Typed before the new category.");
  await page.getByRole("button", { name: "New category" }).click();
  const dialog = page.getByRole("dialog", { name: "New category" });
  await dialog.getByLabel("Name (English)").fill("Fictional Inline Sets");
  // The web address follows the English name until it is typed; a taken or invalid one is refused in the dialog.
  await expect(dialog.getByLabel(/^Web address/)).toHaveValue("fictional-inline-sets");
  await dialog.getByLabel(/^Web address/).fill("Not Valid!");
  await dialog.getByRole("button", { name: "Create category" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByLabel(/^Web address/).fill(slug);
  await dialog.getByRole("button", { name: "Create category" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel("Category", { exact: true })).toHaveValue(/[0-9a-f-]{36}/);
  await expect(page.getByLabel("Description (English)")).toHaveValue("Typed before the new category.");
  await submitAndWait(page, headerSave(page));
  await expect(page.getByRole("status")).toHaveText("Name and description saved.");
  await openSection(page, "Overview");
  await expect(page.getByTestId("product-glance")).toContainText("Fictional Inline Sets");

  await page.goto("/admin/categories");
  const row = page.getByTestId(`category-${slug}`);
  await expect(row.getByTestId("category-count")).toHaveText("0 published · 1 draft");
  // A category is a row of facts; only Edit opens its names, in a dialog that asks before dropping a typed change.
  await expect(row.getByRole("textbox")).toHaveCount(0);
  await row.getByText("Fictional Inline Sets").first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await row.getByRole("button", { name: /^Edit/ }).click();
  const edit = page.getByRole("dialog", { name: /^Edit Fictional Inline Sets/ });
  await edit.getByLabel(/^Name \(English\)/).fill("Fictional Inline Sets 2");
  await edit.getByRole("button", { name: "Cancel" }).click();
  await expect(edit.getByText("Close without saving what you typed?")).toBeVisible();
  await edit.getByRole("button", { name: "Discard changes" }).click();
  await expect(edit).toBeHidden();
  await expect(row).toContainText("Fictional Inline Sets");
  await expect(row).not.toContainText("Fictional Inline Sets 2");
  await expect(row.getByRole("button", { name: /^Edit/ })).toBeFocused();
});

test("fictional photos: upload, refuse a fake image, describe, reorder, replace and remove, files kept in step", async ({ page, browser, baseURL }) => {
  const sku = await seedSku(1);
  const product = await productOf(sku);
  await page.goto(`/admin/products/${product.id}/photos`);
  const add = page.getByRole("dialog", { name: /^Add (a|the main) photo/ });
  // An upload is a full page load: a press before its script has taken over does nothing.
  const opened = (button: string | RegExp) =>
    expect(async () => {
      if (!(await page.getByRole("dialog").isVisible())) await page.getByRole("button", { name: button }).click();
      await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 });
    }).toPass();
  const openAdd = () => opened(/^Add (the main )?photo$/);
  await openAdd();
  await add.getByLabel(/^Photo/).setInputFiles({ name: "front.png", mimeType: "image/png", buffer: await photo(200) });
  await add.getByLabel("What the photo shows (English)").fill("Fictional romper, front");
  await add.getByRole("button", { name: "Upload photo" }).click();
  await expect(page.getByRole("status")).toHaveText("Photo uploaded.");
  const first = page.getByTestId("photo-0").getByRole("img");
  await expect(first).toHaveAttribute("alt", "Fictional romper, front");
  // The image really loaded through the Owner-only route.
  await expect.poll(() => first.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);

  // A text file pretending to be a PNG is refused, and nothing is stored.
  await openAdd();
  await add.getByLabel(/^Photo/).setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>") });
  await add.getByRole("button", { name: "Upload photo" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("must be a JPEG, PNG or WebP photo");

  await openAdd();
  await add.getByLabel(/^Photo/).setInputFiles({ name: "back.jpg", mimeType: "image/jpeg", buffer: await photo(60, "jpeg") });
  await add.getByRole("button", { name: "Upload photo" }).click();
  await expect(page.getByRole("status")).toHaveText("Photo uploaded.");
  // Describing, replacing and removing happen in the photo's panel.
  await opened("Edit photo 2");
  const second = page.getByRole("dialog");
  await second.getByLabel("What the photo shows (English)").fill("Fictional romper, back");
  await second.getByLabel("What the photo shows (Bangla)").fill("কাল্পনিক রম্পার, পেছন");
  await submitAndWait(page, second.getByRole("button", { name: "Save descriptions" }));
  await expect(page.getByRole("status")).toHaveText("Photo descriptions saved.");
  await opened("Edit photo 2");
  await submitAndWait(page, page.getByRole("button", { name: "Make this the main photo" }));
  await expect(page.getByTestId("photo-0").getByRole("img")).toHaveAttribute("alt", "Fictional romper, back");

  // Replace the second photo (now the front one): same place, same description, new file.
  const files = () => readdirSync(process.env.E2E_MEDIA_DIR!).filter((f) => f.endsWith(".png") || f.endsWith(".jpg") || f.endsWith(".webp"));
  const before = files().length;
  await opened("Edit photo 2");
  await page.getByRole("dialog").getByLabel(/^New photo/).setInputFiles({ name: "front-2.png", mimeType: "image/png", buffer: await photo(10) });
  await page.getByRole("dialog").getByRole("button", { name: "Replace photo" }).click();
  await expect(page.getByRole("status")).toContainText("Photo replaced");
  await expect(page.getByTestId("photo-1").getByRole("img")).toHaveAttribute("alt", "Fictional romper, front");
  expect(files().length).toBe(before);

  // Removing needs the tick as well as the dialog; the stored file goes with the record.
  await opened("Edit photo 2");
  const remove = page.getByRole("dialog");
  await submitAndWait(page, remove.getByRole("button", { name: "Remove photo 2" }));
  await expect(remove.getByRole("alert")).toContainText("Tick the box");
  await remove.getByLabel("Yes, remove photo 2 and delete its stored file").check();
  await submitAndWait(page, remove.getByRole("button", { name: "Remove photo 2" }));
  await expect(page.getByRole("status")).toHaveText("Photo removed and its stored file deleted.");
  await expect(page.getByTestId("photo-1")).toHaveCount(0);
  expect(files().length).toBe(before - 1);

  // Signed out, a photo is not served.
  const src = await page.getByTestId("photo-0").getByRole("img").getAttribute("src");
  const anonymous = await browser.newContext({ ignoreHTTPSErrors: true });
  const response = await anonymous.request.get(`${baseURL}${src}`);
  expect(response.status()).toBe(401);
  await anonymous.close();

  // The photo storage check agrees: every record has its file.
  await page.goto("/admin/media-health");
  await expect(page.getByTestId("media-summary")).toContainText("No record is missing its file.");
});
