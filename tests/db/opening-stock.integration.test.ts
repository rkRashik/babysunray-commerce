import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../../src/db/database";
import type { SizeRow } from "../../src/app/admin/products/size-actions";
import { count, createTestAuth, createTestUser, signIn } from "../support/auth";
import { TEST_ACTOR, withFailingInserts } from "../support/fixtures";
import { createTestDb } from "../support/test-database";

// A product's new sizes with their opening stock, through the Server Actions the Admin editor calls (sign-in from next/headers),
// against PostgreSQL: separate SKU and receipt records in one commit, safe retries after a lost answer, and every role.

const state = vi.hoisted(() => ({ db: undefined as unknown, auth: undefined as unknown, headers: new Headers() }));
vi.mock("@/db/client", () => ({ getDb: () => state.db }));
vi.mock("@/modules/auth/server", () => ({ getAuth: () => state.auth }));
vi.mock("next/headers", () => ({ headers: async () => state.headers }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
  forbidden: () => {
    throw Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK;403"), { status: 403 });
  },
  unstable_rethrow: (error: { url?: string }) => {
    if (error.url) throw error;
  },
}));

const { saveSizesAction, receiveSizeAction, recordedKeysAction } = await import("../../src/app/admin/products/size-actions");
const { createProductAction } = await import("../../src/app/admin/actions");
const { createProduct, createVariant, deactivateVariant, getProductWithVariants } = await import("../../src/modules/catalogue/service");
const { neverStocked } = await import("../../src/modules/inventory/opening-stock");
const { adjustStock, getStockLevel, listStockMovements } = await import("../../src/modules/inventory/service");

const PASSWORD = "opening stock long password";
const ROLES = ["owner", "manager", "catalogue", "inventory", "orders"] as const;
type RoleName = (typeof ROLES)[number];

let db: Db;
let pool: Pool;
const cookies = {} as Record<RoleName, string>;
const ids = {} as Record<RoleName, string>;

beforeAll(async () => {
  ({ db, pool } = await createTestDb(6));
  const auth = createTestAuth(db);
  Object.assign(state, { db, auth });
  for (const role of ROLES) {
    await pool.query("delete from auth_rate_limits");
    const email = `opening-${role}-${randomUUID().slice(0, 8)}@example.test`;
    ids[role] = await createTestUser(pool, { email, password: PASSWORD, role });
    cookies[role] = (await signIn(auth, email, PASSWORD)).cookie;
  }
});
afterAll(async () => {
  await pool?.end();
});
beforeEach(async () => {
  await pool.query("delete from auth_rate_limits");
  as("owner");
});

// A Server Action's request, as the browser sends it: the session cookie and the Next-Action header.
const as = (role: RoleName) => void (state.headers = new Headers({ cookie: cookies[role], "next-action": "test-action" }));
let n = 0;
async function draft() {
  n += 1;
  return createProduct(db, { slug: `opening-${randomUUID().slice(0, 8)}-${n}`, nameEn: "Little Cloud Romper", nameBn: "লিটল ক্লাউড রম্পার" });
}
const row = (over: Partial<SizeRow> = {}): SizeRow => ({ variantKey: randomUUID(), receiptKey: randomUUID(), sku: `OPN-${randomUUID().slice(0, 12).toUpperCase()}`, size: "3-6M", colour: "Beige", price: "790", quantity: "0", ...over });
const three = () => [row({ size: "3-6M", quantity: "5" }), row({ size: "6-9M", quantity: "1" }), row({ size: "9-12M", quantity: "0" })];
const variantsOf = (productId: string) => count(pool, "select count(*) from variants where product_id = $1", [productId]);
const movementsOf = (productId: string) => count(pool, "select count(*) from stock_movements m join variants v on v.id = m.variant_id where v.product_id = $1", [productId]);

describe("sizes with opening stock", () => {
  it("5, 1 and 0: three SKUs, six units through two ledger receipts, the zero-stock size kept", async () => {
    const product = await draft();
    const rows = three();
    const answer = await saveSizesAction({ productId: product.id, rows });
    expect(answer).toMatchObject({ status: "saved", saved: [{ received: 5, replayed: false }, { received: 1 }, { received: 0 }] });

    const saved = await getProductWithVariants(db, product.id);
    expect(saved.variants.map((v) => [v.sku, v.size, v.colour, v.pricePaisa]).sort()).toEqual(rows.map((r) => [r.sku, r.size, "Beige", 79_000]).sort());
    const levels = await Promise.all(rows.map((r) => getStockLevel(db, r.sku)));
    expect(levels.map((l) => [l.onHand, l.reserved, l.available])).toEqual([[5, 0, 5], [1, 0, 1], [0, 0, 0]]);

    const ledger = await Promise.all(rows.map((r) => listStockMovements(db, r.sku)));
    expect(ledger.map((m) => m.map((x) => [x.movementType, x.quantityDelta, x.reason, x.actorUserId]))).toEqual([
      [["receipt", 5, "Opening stock", ids.owner]],
      [["receipt", 1, "Opening stock", ids.owner]],
      [],
    ]);
    // Separate records for the SKU and for the receipt; a size without stock has no receipt record.
    const { recorded } = await recordedKeysAction(rows.flatMap((r) => [r.variantKey, r.receiptKey]));
    expect(recorded.sort()).toEqual([...rows.map((r) => r.variantKey), rows[0].receiptKey, rows[1].receiptKey].sort());
  });

  it("the same request sent again after a lost answer changes nothing and answers with what was saved", async () => {
    const product = await draft();
    const rows = three();
    await saveSizesAction({ productId: product.id, rows });
    const again = await saveSizesAction({ productId: product.id, rows });
    expect(again).toMatchObject({ status: "saved", saved: [{ received: 5, replayed: true }, { replayed: true }, { replayed: true }] });
    expect(await variantsOf(product.id)).toBe(3);
    expect(await movementsOf(product.id)).toBe(2);
    expect((await getStockLevel(db, rows[0].sku)).onHand).toBe(5);
  });

  it("the same request pressed five times at once is saved once", async () => {
    const product = await draft();
    const rows = three();
    const answers = await Promise.all(Array.from({ length: 5 }, () => saveSizesAction({ productId: product.id, rows })));
    expect(answers.every((a) => a.status === "saved")).toBe(true);
    expect(answers.filter((a) => a.status === "saved" && !a.saved[0].replayed)).toHaveLength(1);
    expect(await variantsOf(product.id)).toBe(3);
    expect(await movementsOf(product.id)).toBe(2);
  });

  it("a failure while recording a receipt is reported as unknown, keeps nothing, and the same keys then finish the save", async () => {
    const product = await draft();
    const rows = three();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const answer = await withFailingInserts(pool, "stock_movements", () => saveSizesAction({ productId: product.id, rows }));
      expect(answer).toEqual({ status: "unknown" });
      // The log names the failure, never what was typed.
      expect(JSON.stringify(spy.mock.calls)).not.toContain(rows[0].sku);
    } finally {
      spy.mockRestore();
    }
    expect(await variantsOf(product.id)).toBe(0);
    expect((await recordedKeysAction(rows.flatMap((r) => [r.variantKey, r.receiptKey]))).recorded).toEqual([]);

    expect(await saveSizesAction({ productId: product.id, rows })).toMatchObject({ status: "saved", saved: [{ replayed: false }, {}, {}] });
    expect(await movementsOf(product.id)).toBe(2);
  });

  it("one refused row refuses them all, names the row and field, and leaves the keys free for the corrected request", async () => {
    const product = await draft();
    const taken = row();
    await saveSizesAction({ productId: product.id, rows: [{ ...taken, size: "0-3M" }] });
    const rows = [row({ size: "3-6M", quantity: "5" }), row({ size: "6-9M", sku: taken.sku.toLowerCase(), quantity: "2" })];
    expect(await saveSizesAction({ productId: product.id, rows })).toMatchObject({ status: "refused", row: 1, field: "sku" });
    expect(await variantsOf(product.id)).toBe(1);
    expect(await movementsOf(product.id)).toBe(0);

    const corrected = [rows[0], { ...rows[1], sku: `${rows[1].sku}-B`.toUpperCase() }];
    expect(await saveSizesAction({ productId: product.id, rows: corrected })).toMatchObject({ status: "saved" });
    expect(await movementsOf(product.id)).toBe(2);
  });

  it("rows changed after a first attempt that was saved late: refused as an earlier save, never as nothing saved, and nothing is added", async () => {
    const product = await draft();
    const rows = three();
    await saveSizesAction({ productId: product.id, rows });
    const changed = [{ ...rows[0], quantity: "9" }, ...rows.slice(1)];
    expect(await saveSizesAction({ productId: product.id, rows: changed })).toMatchObject({ status: "refused", earlier: true });
    expect(await saveSizesAction({ productId: product.id, rows: [{ ...rows[0], price: "800" }] })).toMatchObject({ status: "refused", earlier: true });
    expect((await getStockLevel(db, rows[0].sku)).onHand).toBe(5);
    expect(await movementsOf(product.id)).toBe(2);
  });

  it("refuses a size and colour twice (also in another case, also against a saved one), and a SKU twice in one request", async () => {
    const product = await draft();
    expect(await saveSizesAction({ productId: product.id, rows: [row(), row({ size: "3-6m", colour: "BEIGE" })] })).toMatchObject({ status: "refused", row: 1, message: expect.stringMatching(/already exists/) });
    const first = row();
    expect(await saveSizesAction({ productId: product.id, rows: [first] })).toMatchObject({ status: "saved" });
    expect(await saveSizesAction({ productId: product.id, rows: [row()] })).toMatchObject({ status: "refused", row: 0 });
    const twin = row({ size: "9-12M" });
    expect(await saveSizesAction({ productId: product.id, rows: [twin, row({ size: "12-18M", sku: twin.sku })] })).toMatchObject({ status: "refused", row: 1, field: "sku" });
    // No size and no colour is one combination too.
    expect(await saveSizesAction({ productId: product.id, rows: [row({ size: "", colour: "" }), row({ size: "", colour: "" })] })).toMatchObject({ status: "refused", row: 1 });
    expect(await variantsOf(product.id)).toBe(1);
  });

  it("two saves of the same size at the same moment: one is refused", async () => {
    const product = await draft();
    const answers = await Promise.all([saveSizesAction({ productId: product.id, rows: [row()] }), saveSizesAction({ productId: product.id, rows: [row()] })]);
    expect(answers.map((a) => a.status).sort()).toEqual(["refused", "saved"]);
    expect(await variantsOf(product.id)).toBe(1);
  });

  it("a deactivated size can be sold again under a new SKU", async () => {
    const product = await draft();
    const old = await createVariant(db, { productId: product.id, sku: row().sku, size: "3-6M", colour: "Beige", pricePaisa: 79_000 });
    await deactivateVariant(db, old.id);
    expect(await saveSizesAction({ productId: product.id, rows: [row({ quantity: "2" })] })).toMatchObject({ status: "saved" });
  });

  it("refuses bad quantities, prices and colours with the row and field, and saves nothing", async () => {
    const product = await draft();
    const cases: [Partial<SizeRow>, string | null][] = [
      [{ quantity: "-1" }, "quantity"],
      [{ quantity: "1.5" }, "quantity"],
      [{ quantity: "abc" }, "quantity"],
      [{ quantity: "99999999999" }, "quantity"],
      [{ quantity: "4000000000" }, null],
      [{ price: "" }, "price"],
      [{ price: "0" }, "price"],
      [{ price: "-1" }, "price"],
      [{ price: "abc" }, "price"],
      [{ price: "10.999" }, "price"],
      [{ colour: "790" }, "colour"],
      [{ sku: "bad sku!" }, "sku"],
      [{ size: "x".repeat(65) }, "size"],
    ];
    for (const [over, field] of cases) {
      const answer = await saveSizesAction({ productId: product.id, rows: [row(), row({ size: "6-9M", ...over })] });
      expect(answer, JSON.stringify(over)).toMatchObject({ status: "refused", row: 1 });
      if (field && answer.status === "refused") expect(answer.field, JSON.stringify(over)).toBe(field);
    }
    expect(await variantsOf(product.id)).toBe(0);
    expect(await saveSizesAction({ productId: product.id, rows: [] })).toMatchObject({ status: "refused", row: null });
    expect(await saveSizesAction(null)).toMatchObject({ status: "refused" });
    expect(await saveSizesAction({ productId: product.id, rows: Array.from({ length: 61 }, (_, i) => row({ size: `S${i}` })) })).toMatchObject({ status: "refused", row: null });
  });

  it("stores the SKU in its canonical form, an empty colour as none, and the price exactly in paisa", async () => {
    const product = await draft();
    const r = row({ sku: `admin-rmp-${randomUUID().slice(0, 8)}`, colour: "", price: "450.50" });
    expect(await saveSizesAction({ productId: product.id, rows: [r] })).toMatchObject({ status: "saved" });
    expect((await pool.query("select sku, price_paisa, colour from variants where product_id = $1", [product.id])).rows).toEqual([{ sku: r.sku.toUpperCase(), price_paisa: "45050", colour: null }]);
  });

  it("only a draft gets new sizes", async () => {
    const product = await draft();
    await pool.query("update products set status = 'archived' where id = $1", [product.id]);
    expect(await saveSizesAction({ productId: product.id, rows: [row({ quantity: "1" })] })).toMatchObject({ status: "refused", row: 0 });
    expect(await variantsOf(product.id)).toBe(0);
  });
});

describe("roles", () => {
  it("Owner and Store Manager record sizes and stock", async () => {
    for (const role of ["owner", "manager"] as const) {
      as(role);
      const product = await draft();
      expect(await saveSizesAction({ productId: product.id, rows: [row({ quantity: "2" })] }), role).toMatchObject({ status: "saved" });
    }
  });

  it("Catalogue Staff add sizes but cannot receive: a quantity is refused on the server and nothing is saved", async () => {
    as("catalogue");
    const product = await draft();
    const r = row({ quantity: "3" });
    expect(await saveSizesAction({ productId: product.id, rows: [r] })).toMatchObject({ status: "refused" });
    expect(await variantsOf(product.id)).toBe(0);
    expect(await saveSizesAction({ productId: product.id, rows: [{ ...r, quantity: "" }] })).toMatchObject({ status: "saved", saved: [{ received: 0 }] });
    expect(await receiveSizeAction({ key: randomUUID(), sku: r.sku, quantity: "3" })).toMatchObject({ status: "refused" });
    expect(await movementsOf(product.id)).toBe(0);
  });

  it("the handoff: a size without stock is listed until Inventory Staff receive it; they cannot add sizes", async () => {
    as("catalogue");
    const product = await draft();
    const rows = [row({ quantity: "" }), row({ size: "6-9M", quantity: "" })];
    await saveSizesAction({ productId: product.id, rows });
    expect((await neverStocked(db, product.id)).map((a) => a.sku).sort()).toEqual(rows.map((r) => r.sku).sort());

    as("inventory");
    expect(await saveSizesAction({ productId: product.id, rows: [row({ size: "9-12M" })] })).toMatchObject({ status: "refused" });
    expect(await receiveSizeAction({ key: randomUUID(), sku: rows[0].sku, quantity: "5", note: "Opening stock" })).toMatchObject({ status: "recorded", onHand: 5, replayed: false });
    expect((await neverStocked(db, product.id)).map((a) => a.sku)).toEqual([rows[1].sku]);
    expect((await listStockMovements(db, rows[0].sku)).map((m) => [m.quantityDelta, m.actorUserId])).toEqual([[5, ids.inventory]]);

    await pool.query("update products set status = 'archived' where id = $1", [product.id]);
    expect(await neverStocked(db, product.id)).toEqual([]);
  });

  it("never stocked means no ledger movement at all: a size later sold out or adjusted to 0 is not, a deactivated one is not listed", async () => {
    const product = await draft();
    const rows = three();
    await saveSizesAction({ productId: product.id, rows });
    const listed = async () => (await neverStocked(db, product.id)).map((s) => s.sku);
    expect(await listed()).toEqual([rows[2].sku]);
    // Down to 0 by an adjustment: zero available, but stocked before.
    await adjustStock(db, { sku: rows[1].sku, quantityDelta: -1, reason: "Counted out", actor: TEST_ACTOR });
    expect((await getStockLevel(db, rows[1].sku)).available).toBe(0);
    expect(await listed()).toEqual([rows[2].sku]);
    const zero = (await getProductWithVariants(db, product.id)).variants.find((v) => v.sku === rows[2].sku)!;
    expect(zero.status).toBe("active");
    await deactivateVariant(db, zero.id);
    expect(await listed()).toEqual([]);
  });

  it("Orders Staff can do neither", async () => {
    const product = await draft();
    const r = row();
    await saveSizesAction({ productId: product.id, rows: [r] });
    as("orders");
    expect(await saveSizesAction({ productId: product.id, rows: [row({ size: "6-9M" })] })).toMatchObject({ status: "refused" });
    expect(await receiveSizeAction({ key: randomUUID(), sku: r.sku, quantity: "1" })).toMatchObject({ status: "refused" });
    expect(await movementsOf(product.id)).toBe(0);
    expect(await variantsOf(product.id)).toBe(1);
  });

  it("without a session nothing runs and the sign-in page is shown", async () => {
    const product = await draft();
    state.headers = new Headers();
    await expect(saveSizesAction({ productId: product.id, rows: [row()] })).rejects.toMatchObject({ url: "/admin/login" });
    await expect(receiveSizeAction({ key: randomUUID(), sku: "X", quantity: "1" })).rejects.toMatchObject({ url: "/admin/login" });
    await expect(recordedKeysAction([randomUUID()])).rejects.toMatchObject({ url: "/admin/login" });
  });

  it("one person's keys say nothing to another", async () => {
    const product = await draft();
    const r = row({ quantity: "1" });
    await saveSizesAction({ productId: product.id, rows: [r] });
    as("manager");
    expect((await recordedKeysAction([r.variantKey, r.receiptKey])).recorded).toEqual([]);
  });
});

describe("one receipt", () => {
  it("is recorded once for its key, refuses less than 1, and an unconfirmed one is unknown until the same key is sent again", async () => {
    const product = await draft();
    const r = row();
    await saveSizesAction({ productId: product.id, rows: [r] });
    for (const quantity of ["0", "-1", "1.5", ""]) expect(await receiveSizeAction({ key: randomUUID(), sku: r.sku, quantity })).toMatchObject({ status: "refused" });
    const key = randomUUID();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(await withFailingInserts(pool, "stock_movements", () => receiveSizeAction({ key, sku: r.sku, quantity: "4" }))).toEqual({ status: "unknown" });
    } finally {
      spy.mockRestore();
    }
    expect((await getStockLevel(db, r.sku)).onHand).toBe(0);
    expect(await receiveSizeAction({ key, sku: r.sku, quantity: "4" })).toMatchObject({ status: "recorded", onHand: 4, replayed: false });
    expect(await receiveSizeAction({ key, sku: r.sku, quantity: "4" })).toMatchObject({ status: "recorded", onHand: 4, replayed: true });
    expect((await recordedKeysAction([key])).recorded).toEqual([key]);
    expect((await getStockLevel(db, r.sku)).onHand).toBe(4);
  });
});

describe("starting a draft with its category", () => {
  const create = async (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    try {
      return { state: await createProductAction({}, form) };
    } catch (error) {
      return { redirect: (error as { url: string }).url };
    }
  };

  it("is one draft in its category, also when sent twice, and a category that does not exist creates nothing", async () => {
    const { rows } = await pool.query<{ id: string }>("insert into product_categories (slug, name_en) values ($1, 'Rompers') returning id", [`opn-${randomUUID().slice(0, 8)}`]);
    const fields = { idempotencyKey: randomUUID(), slug: `draft-${randomUUID().slice(0, 8)}`, nameEn: "Romper", nameBn: "রম্পার", descriptionEn: "", descriptionBn: "", categoryId: rows[0].id };
    const first = await create(fields);
    expect(first.redirect).toMatch(/^\/admin\/products\/.+\?done=created$/);
    expect(await create(fields)).toEqual(first);
    expect((await pool.query("select category_id from products where slug = $1", [fields.slug])).rows).toEqual([{ category_id: rows[0].id }]);

    const missing = { ...fields, idempotencyKey: randomUUID(), slug: `${fields.slug}-x`, categoryId: randomUUID() };
    expect((await create(missing)).state?.error).toBeTruthy();
    expect(await count(pool, "select count(*) from products where slug = $1", [missing.slug])).toBe(0);
  });
});
