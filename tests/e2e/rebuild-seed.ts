import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { E2E_OWNER, testDatabase, uniqueName } from "./support";

// Fictional data for the Admin rebuild's review screenshots (rebuild-shots.spec.ts, rebuild-before.spec.ts), written only
// into babysunray_test. No licensed product photos are available, so each product gets a drawn garment stand-in: a flat
// shape on a tinted ground, clearly an illustration, never a photo of a real product.

type Kind = "bodysuit" | "set" | "cap" | "blanket" | "romper" | "sleepsuit";
type Seed = { en: string; bn: string | null; price: number; kind: Kind | null; stock: number[]; complete: boolean; status?: "archived"; ground: string; fabric: string; photos?: number };

export const SEEDS: Seed[] = [
  { en: "Cloud Bodysuit", bn: "ক্লাউড বডিস্যুট", price: 65_000, kind: "bodysuit", stock: [8, 6, 5], complete: true, ground: "#e9e2d6", fabric: "#f7f3ec" },
  { en: "Fox Knit Set", bn: "ফক্স নিট সেট", price: 185_000, kind: "set", stock: [3, 2, 4], complete: true, ground: "#dfe6dc", fabric: "#c98a52" },
  { en: "Rose Print Set", bn: "রোজ প্রিন্ট সেট", price: 145_000, kind: "set", stock: [5, 0, 3], complete: true, ground: "#f1e1df", fabric: "#d9a3a0" },
  { en: "Heart Crochet Cap", bn: "হার্ট ক্রোশে ক্যাপ", price: 39_000, kind: "cap", stock: [6], complete: false, ground: "#f3e6cf", fabric: "#e3b9b4" },
  { en: "Bear-ear Knit Cap", bn: null, price: 45_000, kind: "cap", stock: [9], complete: false, ground: "#e4e9ee", fabric: "#a88a6d" },
  { en: "Soft Sleepsuit", bn: "সফট স্লিপস্যুট", price: 98_000, kind: "sleepsuit", stock: [0, 0, 0], complete: true, ground: "#dde7ee", fabric: "#9fb8cc" },
  { en: "Muslin Wrap Blanket", bn: "মসলিন র‍্যাপ কম্বল", price: 54_000, kind: null, stock: [0], complete: false, ground: "#eee", fabric: "#fff" },
  { en: "Grey Button Romper", bn: "গ্রে বাটন রম্পার", price: 115_000, kind: "romper", stock: [6, 4, 3], complete: true, ground: "#e7e4df", fabric: "#9a9792", photos: 3 },
  { en: "Striped Summer Set", bn: "স্ট্রাইপ সামার সেট", price: 120_000, kind: null, stock: [2, 2, 0], complete: false, status: "archived", ground: "#eee", fabric: "#fff" },
];

const SHAPES: Record<Kind, string> = {
  bodysuit: "M300 220 Q400 260 500 220 L640 300 L600 400 L540 370 L540 700 Q470 780 430 800 L370 800 Q330 780 260 700 L260 370 L200 400 L160 300 Z",
  romper: "M300 210 Q400 255 500 210 L640 290 L605 390 L545 362 L548 640 L560 820 L440 830 L410 700 L390 700 L360 830 L240 820 L252 640 L255 362 L195 390 L160 290 Z",
  sleepsuit: "M300 200 Q400 245 500 200 L660 300 L700 520 L620 530 L560 360 L560 620 L575 860 L450 870 L410 680 L390 680 L350 870 L225 860 L240 620 L240 360 L180 530 L100 520 L140 300 Z",
  set: "M290 170 Q400 205 510 170 L640 240 L605 330 L545 305 L545 500 L255 500 L255 305 L195 330 L160 240 Z M270 540 L530 540 L560 860 L440 860 L400 640 L360 860 L240 860 Z",
  cap: "M220 600 Q220 300 400 290 Q580 300 580 600 Z M190 600 L610 600 Q620 660 600 690 L200 690 Q180 660 190 600 Z M250 330 Q230 250 300 260 Q330 300 310 330 Z M550 330 Q570 250 500 260 Q470 300 490 330 Z",
  blanket: "M180 260 L620 260 L620 760 L180 760 Z",
};

/** A drawn garment on a tinted ground (800 × 1000 JPEG), with a soft shadow and a few stitch lines; `variant` shifts the tone. */
async function standIn(kind: Kind, ground: string, fabric: string, variant: number): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <defs><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#3a2a20" flood-opacity="0.18"/></filter>
  <pattern id="p" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="6" cy="6" r="2.2" fill="#000" fill-opacity="0.06"/></pattern></defs>
  <rect width="800" height="1000" fill="${ground}"/>
  <rect width="800" height="1000" fill="#fff" fill-opacity="${0.05 * variant}"/>
  <g filter="url(#s)" transform="${variant === 1 ? "rotate(-4 400 520)" : variant === 2 ? "translate(0 20) scale(0.94) translate(25 0)" : ""}">
    <path d="${SHAPES[kind]}" fill="${fabric}" stroke="#000" stroke-opacity="0.08" stroke-width="3"/>
    <path d="${SHAPES[kind]}" fill="url(#p)"/>
  </g>
  ${kind === "romper" || kind === "bodysuit" ? '<g fill="#fff" stroke="#000" stroke-opacity="0.15" stroke-width="2"><circle cx="400" cy="320" r="9"/><circle cx="400" cy="380" r="9"/><circle cx="400" cy="440" r="9"/></g>' : ""}
</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toBuffer();
}

/** The catalogue: one category, nine fictional products in every preparation state, SKUs with stock and photo stand-ins. */
export async function seedCatalogue(): Promise<string[]> {
  const db = await testDatabase();
  const skus: string[] = [];
  try {
    const owner = (await db.query<{ id: string }>("select id from auth_users where email = $1", [E2E_OWNER.email])).rows[0].id;
    const category = (await db.query<{ id: string }>("insert into product_categories (slug, name_en, name_bn) values ($1, 'Rompers and sets', 'রম্পার ও সেট') returning id", [uniqueName("shots-cat").slug])).rows[0].id;
    for (const [i, seed] of SEEDS.entries()) {
      const { slug, sku } = uniqueName(`shots-${i}`);
      const product = await db.query<{ id: string }>(
        `insert into products (slug, name_en, name_bn, description_en, description_bn, category_id, fabric_en, fabric_bn, fabric_confirmed_at, fabric_confirmed_by_user_id, care_en, care_bn)
         values ($1, $2, $3, 'Soft fictional cotton with a relaxed fit, made for the Admin review.', ${seed.complete ? "'অ্যাডমিন রিভিউয়ের জন্য কাল্পনিক নরম সুতির পোশাক।'" : "null"}, $4,
                 'Fictional cotton blend.', 'কাল্পনিক সুতির মিশ্রণ।', ${seed.complete ? "now()" : "null"}, ${seed.complete ? "$5" : "null"}, 'Fictional care text: wash cold, dry flat.', 'কাল্পনিক যত্নের লেখা।') returning id`,
        seed.complete ? [slug, seed.en, seed.bn, category, owner] : [slug, seed.en, seed.bn, i % 2 ? null : category],
      );
      const productId = product.rows[0].id;
      const sizes = seed.stock.length === 1 ? ["One size"] : ["0-3M", "3-6M", "6-12M"];
      for (const [k, size] of sizes.entries()) {
        const v = await db.query<{ id: string }>("insert into variants (product_id, sku, size, colour, price_paisa) values ($1, $2, $3, 'Natural', $4) returning id", [productId, `${sku}-${k}`, size, seed.price + k * 5_000]);
        await db.query("insert into inventory_balances (variant_id, on_hand) values ($1, $2)", [v.rows[0].id, seed.stock[k]]);
        if (seed.stock[k] > 0) await db.query("insert into stock_movements (variant_id, movement_type, quantity_delta, actor_type, actor_ref) values ($1, 'receipt', $2, 'system', 'shots-seed')", [v.rows[0].id, seed.stock[k]]);
        if (seed.complete) {
          for (const [point, mm] of [["chest", 260 + k * 20], ["length", 380 + k * 30]] as const)
            await db.query("insert into product_measurements (product_id, size, point, value_mm) values ($1, $2, $3, $4)", [productId, size, point, mm]);
        }
        skus.push(`${sku}-${k}`);
      }
      for (let n = 0; n < (seed.kind ? (seed.photos ?? 1) : 0); n += 1) {
        const image = await standIn(seed.kind!, seed.ground, seed.fabric, n);
        const { width, height } = await sharp(image).metadata();
        const key = `${randomBytes(16).toString("hex")}.jpg`;
        writeFileSync(path.join(process.env.E2E_MEDIA_DIR!, key), image);
        await db.query(
          "insert into product_media (product_id, storage_key, content_type, byte_size, width, height, sha256, alt_en, alt_bn, position, created_by_user_id) values ($1, $2, 'image/jpeg', $3, $4, $5, $6, $7, $8, $10, $9)",
          [productId, key, image.length, width, height, createHash("sha256").update(image).digest("hex"), `${seed.en}, drawn stand-in ${n + 1}`, seed.complete ? "আঁকা ছবি" : null, owner, n],
        );
      }
      if (seed.status) await db.query("update products set status = $2 where id = $1", [productId, seed.status]);
    }
    await db.query(
      "insert into store_settings (id, store_name, contact_email) values (1, 'BabySunray', 'team.fictionalshop@example.com') on conflict (id) do update set store_name = excluded.store_name, contact_email = excluded.contact_email",
    );
  } finally {
    await db.end();
  }
  return skus;
}

// Fictional customers; the phone numbers are in the test pattern 01711 0000xx.
const CUSTOMERS = ["Farhana Demo", "Tanvir Demo", "Sadia Demo", "Rafiq Demo", "Mitu Demo", "Nayeem Demo", "Lamia Demo", "Imran Demo"];

async function createOrder(page: Page, n: number, lines: [string, number][]): Promise<string> {
  await page.goto("/admin/orders/new");
  await page.getByLabel(n % 3 === 0 ? "Messenger" : "WhatsApp").check();
  await page.getByLabel("Customer name").fill(CUSTOMERS[n]);
  await page.getByLabel("Phone").fill(`017110000${String(10 + n)}`);
  await page.getByLabel("Delivery address").fill(`House ${n + 3}, Fictional Road, Dhaka`);
  await page.getByLabel(n % 2 ? /^Outside Dhaka/ : /^Dhaka City/).check();
  for (const [i, [sku, quantity]] of lines.entries()) {
    await page.getByLabel(`SKU, line ${i + 1}`).fill(sku);
    await page.getByLabel(`Quantity, line ${i + 1}`).fill(String(quantity));
  }
  await page.getByRole("button", { name: "Create order" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Order created" })).toBeVisible();
  return page.url().split("?")[0];
}

async function step(page: Page, url: string, button: string) {
  await page.goto(url);
  const before = await page.getByTestId("order-version").textContent();
  await page.getByRole("region", { name: "Next step" }).getByRole("button", { name: button }).click();
  // The new Admin asks in its own dialog before an irreversible step; the old one used the browser's (accepted by the caller).
  const confirm = page.getByTestId("confirm-accept");
  await confirm
    .waitFor({ state: "visible", timeout: 2_000 })
    .then(() => confirm.click())
    .catch(() => undefined);
  await expect(page.getByTestId("order-version")).not.toHaveText(before ?? "");
}

/** Eight orders in every state the dashboard shows: to verify (one overdue), confirmed, packed, dispatched, delivered, cancelled. */
export async function seedOrders(page: Page, skus: string[]): Promise<void> {
  const orders: string[] = [];
  const plan: [string, number][][] = [[[skus[0], 1]], [[skus[3], 2]], [[skus[9], 1], [skus[1], 1]], [[skus[4], 1]], [[skus[15], 1]], [[skus[10], 1]], [[skus[16], 2]], [[skus[2], 1]]];
  for (const [n, lines] of plan.entries()) orders.push(await createOrder(page, n, lines));
  for (const n of [2, 3, 4, 5, 6]) await step(page, orders[n], "Confirm order (verified with the customer)");
  for (const n of [3, 4, 5]) await step(page, orders[n], "Mark packed");
  for (const n of [4, 5]) await step(page, orders[n], "Dispatch");
  await step(page, orders[5], "Record delivery");
  await step(page, orders[7], "Cancel order");
  const db = await testDatabase();
  try {
    await db.query("update orders set verification_expires_at = now() - interval '2 hours' where id = $1", [orders[1].split("/").at(-1)]);
  } finally {
    await db.end();
  }
}

/** Waits for images and fonts, then writes a screenshot. `fullPage` false for anything fixed (a sheet, a dialog). */
export async function shoot(page: Page, file: string, fullPage = true): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await Promise.race([Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = () => r(null); })))), new Promise((r) => setTimeout(r, 4000))]);
    await document.fonts.ready;
  });
  // In a stitched full-page picture a fixed bar would float mid-page: draw the phone's bottom bar where the page ends.
  const pin = fullPage ? await page.addStyleTag({ content: 'nav[aria-label="Quick links"]{position:static!important}' }) : null;
  await page.waitForTimeout(350);
  await page.screenshot({ path: file, fullPage, animations: "disabled" });
  await pin?.evaluate((el) => (el as Element).remove());
}
