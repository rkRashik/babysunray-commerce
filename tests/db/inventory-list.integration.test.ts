import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/database";
import type { Principal } from "../../src/modules/auth/principal";
import { getPrincipal } from "../../src/modules/auth/principal";
import { archiveProduct, createVariant, deactivateVariant } from "../../src/modules/catalogue/service";
import { adjustStock, receiveStock } from "../../src/modules/inventory/service";
import { readInventory } from "../../src/modules/inventory/stock-list";
import { confirmOrderOnce, dispatchOrderOnce, markRtoOnce, packOrderOnce, receiveRtoOnce, setDeliveryZoneOnce, submitOrderOnce } from "../../src/modules/orders/operations";
import { getOrderDetail } from "../../src/modules/orders/queries";
import { clearAuthState, createTestAuth, createTestUser, createVerifiedOwner, headersWith, signIn } from "../support/auth";
import { createTestVariant, errorCodeOf, TEST_ACTOR } from "../support/fixtures";
import { createTestDb } from "../support/test-database";

// The inventory list against PostgreSQL: one state per size, from the ledger and the balance, never guessed; returned pieces
// awaiting inspection apart from on hand; the counts of each filter and the totals agree with the rows. Fictional data only.

let db: Db;
let pool: Pool;
let owner: Principal;
let catalogue: Principal;
const PREFIX = `invl${randomUUID().slice(0, 6)}`;
const key = () => randomUUID();
const sku: Record<string, string> = {};

const read = (filter: Parameters<typeof readInventory>[2]["filter"] = "all", who = owner, low = 3) => readInventory(db, who, { q: PREFIX, filter, low });
const row = async (name: string) => (await read()).rows.find((r) => r.sku === sku[name])!;
const v = async (id: string) => (await getOrderDetail(db, id)).version;

beforeAll(async () => {
  ({ db, pool } = await createTestDb());
  const auth = createTestAuth(db);
  await clearAuthState(pool);
  ({ principal: owner } = await createVerifiedOwner(auth, db, pool, "inventory-list-owner@example.test"));
  const email = `inventory-list-catalogue-${randomUUID().slice(0, 8)}@example.test`;
  await createTestUser(pool, { email, password: "fictional inventory long password", role: "catalogue" });
  catalogue = (await getPrincipal(auth, db, headersWith((await signIn(auth, email, "fictional inventory long password")).cookie)))!;
  const { rows } = await pool.query<{ version: number }>("select version from delivery_zones where code = 'dhaka_city'");
  await setDeliveryZoneOnce(db, owner, key(), { code: "dhaka_city", chargePaisa: 6_000, active: true, expectedVersion: rows[0]?.version ?? null });

  const make = async (name: string) => {
    const { variant, product } = await createTestVariant(db, PREFIX);
    sku[name] = variant.sku;
    return { variant, product };
  };
  await make("never");
  sku.plenty = (await make("plenty")).variant.sku;
  await receiveStock(db, { sku: sku.plenty, quantity: 10, actor: TEST_ACTOR });
  await make("low");
  await receiveStock(db, { sku: sku.low, quantity: 2, actor: TEST_ACTOR });
  await make("soldout");
  await receiveStock(db, { sku: sku.soldout, quantity: 1, actor: TEST_ACTOR });
  await adjustStock(db, { sku: sku.soldout, quantityDelta: -1, reason: "Fictional damage", actor: TEST_ACTOR });
  // On hand, all of it held for an order: none available, though pieces are in the room.
  await make("held");
  await receiveStock(db, { sku: sku.held, quantity: 2, actor: TEST_ACTOR });
  await submitOrderOnce(db, owner, key(), { source: "whatsapp", customerName: "Inventory Tester", customerPhone: "01711000071", deliveryAddress: "House 7, Fictional Road", deliveryZone: "dhaka_city", items: [{ sku: sku.held, quantity: 2 }] });
  // Stock that cannot be sold: a deactivated size with pieces left, and a size of an archived product.
  const off = await make("deactivated");
  await receiveStock(db, { sku: sku.deactivated, quantity: 4, actor: TEST_ACTOR });
  await deactivateVariant(db, off.variant.id);
  const gone = await make("archived");
  await receiveStock(db, { sku: sku.archived, quantity: 1, actor: TEST_ACTOR });
  await archiveProduct(db, gone.product.id);
  // A parcel came back: its piece waits for inspection and is not on hand.
  const { product } = await make("returned");
  await receiveStock(db, { sku: sku.returned, quantity: 1, actor: TEST_ACTOR });
  const { id } = (await submitOrderOnce(db, owner, key(), { source: "whatsapp", customerName: "Inventory Tester", customerPhone: "01711000072", deliveryAddress: "House 8, Fictional Road", deliveryZone: "dhaka_city", items: [{ sku: sku.returned, quantity: 1 }] })).value;
  for (const op of [confirmOrderOnce, packOrderOnce, dispatchOrderOnce, markRtoOnce, receiveRtoOnce]) await op(db, owner, key(), { orderId: id, expectedVersion: await v(id) });
  // A Bangla-named second size of the same product, never stocked, to search by name.
  sku.bangla = (await createVariant(db, { productId: product.id, sku: `${PREFIX}-BN-1`, size: "3-6M", colour: null, pricePaisa: 85_000 })).sku;
});

afterAll(async () => {
  await pool?.end();
});

describe("the inventory list", () => {
  it("gives each size one state from its ledger and balance: never stocked is not the same as none available", async () => {
    expect(await row("never")).toMatchObject({ onHand: 0, reserved: 0, available: 0, state: "never" });
    expect(await row("plenty")).toMatchObject({ onHand: 10, reserved: 0, available: 10, state: "in_stock" });
    expect(await row("low")).toMatchObject({ onHand: 2, available: 2, state: "low" });
    expect(await row("soldout")).toMatchObject({ onHand: 0, available: 0, state: "none" });
    expect(await row("held")).toMatchObject({ onHand: 2, reserved: 2, available: 0, state: "none" });
    expect(await row("deactivated")).toMatchObject({ onHand: 4, state: "inactive" });
    expect(await row("archived")).toMatchObject({ onHand: 1, state: "inactive" });
  });

  it("keeps returned pieces awaiting inspection apart from on hand and available", async () => {
    expect(await row("returned")).toMatchObject({ onHand: 0, available: 0, awaitingInspection: 1, state: "none" });
    expect((await read("inspection")).rows.map((r) => r.sku)).toEqual([sku.returned]);
  });

  it("filters by state, and each filter's count is the rows it shows", async () => {
    const all = await read();
    for (const filter of ["all", "low", "none", "never", "inspection", "inactive"] as const) expect((await read(filter)).rows.length, filter).toBe(all.counts[filter]);
    expect(new Set((await read("none")).rows.map((r) => r.sku))).toEqual(new Set([sku.soldout, sku.held, sku.returned]));
    expect(new Set((await read("never")).rows.map((r) => r.sku))).toEqual(new Set([sku.never, sku.bangla]));
    expect(new Set((await read("inactive")).rows.map((r) => r.sku))).toEqual(new Set([sku.deactivated, sku.archived]));
    // On hand counts every piece in the room; available only what live, active sizes can sell.
    expect(all.totals).toEqual({ onHand: 10 + 2 + 2 + 4 + 1, reserved: 2, available: 10 + 2, awaitingInspection: 1 });
  });

  it("when the list is cut short, says so, and the counts, the totals and every filter still cover every matching size", async () => {
    const all = await read();
    const cut = await readInventory(db, owner, { q: PREFIX, filter: "all", low: 3, limit: 2 });
    expect(cut.rows.map((r) => r.sku)).toEqual(all.rows.slice(0, 2).map((r) => r.sku));
    expect(cut.truncated).toBe(true);
    expect(all.truncated).toBe(false);
    expect(cut.counts).toEqual(all.counts);
    expect(cut.totals).toEqual(all.totals);
    // A filter is applied before the cut: the inactive sizes are found even when the first rows listed are others.
    const inactive = await readInventory(db, owner, { q: PREFIX, filter: "inactive", low: 3, limit: 2 });
    expect(new Set(inactive.rows.map((r) => r.sku))).toEqual(new Set([sku.deactivated, sku.archived]));
    expect(inactive.truncated).toBe(false);
    // No match: no rows, zero counts and totals (never a missing figure).
    const none = await readInventory(db, owner, { q: `${PREFIX}-nothing`, filter: "all", low: 3 });
    expect(none).toEqual({ rows: [], counts: { all: 0, low: 0, none: 0, never: 0, inspection: 0, inactive: 0 }, totals: { onHand: 0, reserved: 0, available: 0, awaitingInspection: 0 }, truncated: false });
    expect(await errorCodeOf(readInventory(db, owner, { filter: "all", low: 3, limit: 0 }))).toBe("INVALID_INPUT");
    expect(await errorCodeOf(readInventory(db, owner, { filter: "all", low: 3, limit: 2_001 }))).toBe("INVALID_INPUT");
  });

  it("moves a size between low and in stock with the view's line, never changing the data", async () => {
    expect((await read("low", owner, 1)).rows).toEqual([]);
    expect((await read("low", owner, 10)).rows.map((r) => r.sku).sort()).toEqual([sku.low, sku.plenty].sort());
  });

  it("finds sizes by SKU or by product name in either language, with search wildcards taken literally", async () => {
    expect((await readInventory(db, owner, { q: sku.low, filter: "all", low: 3 })).rows.map((r) => r.sku)).toEqual([sku.low]);
    const bangla = await readInventory(db, owner, { q: "পরীক্ষামূলক", filter: "all", low: 3 });
    expect(bangla.rows.some((r) => r.sku === sku.bangla)).toBe(true);
    expect((await readInventory(db, owner, { q: `${PREFIX}%`, filter: "all", low: 3 })).rows).toEqual([]);
  });

  it("is read by any role with stock:read and refuses a forged principal and bad input", async () => {
    expect((await read("all", catalogue)).rows.length).toBe((await read()).rows.length);
    expect(await errorCodeOf(readInventory(db, { userId: owner.userId, role: "owner" } as Principal, { filter: "all", low: 3 }))).toBe("UNAUTHENTICATED");
    expect(await errorCodeOf(readInventory(db, owner, { filter: "all", low: 0 }))).toBe("INVALID_INPUT");
    expect(await errorCodeOf(readInventory(db, owner, { q: "a\u0000b", filter: "all", low: 3 }))).toBe("INVALID_INPUT");
  });
});
