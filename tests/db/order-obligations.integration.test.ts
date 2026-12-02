import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/database";
import type { Principal } from "../../src/modules/auth/principal";
import { receiveStock } from "../../src/modules/inventory/service";
import { readOrder, readOrders } from "../../src/modules/orders/access";
import { refundAdvanceOnce, verifyAdvanceOnce } from "../../src/modules/orders/advance";
import {
  cancelOrderOnce,
  closeOrderOnce,
  confirmOrderOnce,
  createReturnOnce,
  deliverOrderOnce,
  dispatchOrderOnce,
  inspectQuarantineOnce,
  markRtoOnce,
  packOrderOnce,
  receiveRtoOnce,
  returnStepOnce,
  setDeliveryZoneOnce,
  submitOrderOnce,
} from "../../src/modules/orders/operations";
import { getOrderDetail, type OrderQueue } from "../../src/modules/orders/queries";
import { dhakaToday } from "../../src/modules/orders/rules";
import { clearAuthState, createTestAuth, createVerifiedOwner } from "../support/auth";
import { createTestVariant, errorCodeOf, TEST_ACTOR } from "../support/fixtures";
import { createTestDb } from "../support/test-database";

// What an order still owes depends on how it ended (Gate 3): a cancelled order and a parcel that came back undelivered owe
// nothing and close on their own rules; a delivered order owes its amount due, and stays open and listed until it is recorded,
// even when every item came back, because no write-off rule exists. Nothing here writes money off or records it by itself.
// Also: the order list's Dhaka date range. Fictional data only.

let db: Db;
let pool: Pool;
let owner: Principal;
const key = () => randomUUID();
const today = dhakaToday();
const v = async (id: string) => (await getOrderDetail(db, id)).version;
const step = (op: typeof confirmOrderOnce, id: string) => v(id).then((expectedVersion) => op(db, owner, key(), { orderId: id, expectedVersion }));
const inQueue = async (queue: OrderQueue, id: string) => (await readOrders(db, owner, { limit: 100, queue })).items.some((i) => i.order.id === id);
const MONEY_QUEUES: OrderQueue[] = ["awaiting_collection", "unsettled", "closed_unpaid", "refund_due"];

async function order(method: "cod" | "bkash" = "cod", quantity = 1) {
  const { variant } = await createTestVariant(db, `obl${randomUUID().slice(0, 6)}`);
  await receiveStock(db, { sku: variant.sku, quantity: 3, actor: TEST_ACTOR });
  const { id } = (
    await submitOrderOnce(db, owner, key(), { source: "whatsapp", customerName: "Obligation Tester", customerPhone: "01711000081", deliveryAddress: "House 9, Fictional Road", deliveryZone: "dhaka_city", items: [{ sku: variant.sku, quantity }] })
  ).value;
  if (method !== "cod") await pool.query("update orders set payment_method = $2 where id = $1", [id, method]);
  return id;
}
const verifyAll = async (id: string) => {
  const o = await getOrderDetail(db, id);
  await verifyAdvanceOnce(db, owner, key(), { orderId: id, expectedVersion: o.version, advancePaymentId: null, method: "bkash", reference: `OBL${randomUUID().slice(0, 8)}`, amountPaisa: o.totalPaisa, receivedOn: today });
};

beforeAll(async () => {
  ({ db, pool } = await createTestDb(4));
  const auth = createTestAuth(db);
  await clearAuthState(pool);
  ({ principal: owner } = await createVerifiedOwner(auth, db, pool, "obligations-owner@example.test"));
  const { rows } = await pool.query<{ version: number }>("select version from delivery_zones where code = 'dhaka_city'");
  await setDeliveryZoneOnce(db, owner, key(), { code: "dhaka_city", chargePaisa: 6_000, active: true, expectedVersion: rows[0]?.version ?? null });
});
afterAll(async () => {
  await pool?.end();
});

describe("what an order owes, by how it ended", () => {
  it("a cancelled order owes nothing to collect and sits in no money queue", async () => {
    const id = await order();
    await cancelOrderOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id) });
    const view = await readOrder(db, owner, id);
    expect(view).toMatchObject({ orderStatus: "cancelled", toCollectPaisa: 0 });
    for (const action of ["record_collection", "record_settlement", "close"] as const) expect(view.allowed.has(action), action).toBe(false);
    for (const queue of MONEY_QUEUES) expect(await inQueue(queue, id), queue).toBe(false);
  });

  it("a COD parcel that came back closes after inspection with nothing paid, and is never listed as money to collect", async () => {
    const id = await order();
    for (const op of [confirmOrderOnce, packOrderOnce, dispatchOrderOnce]) await step(op, id);
    expect(await inQueue("awaiting_collection", id)).toBe(true);
    await step(markRtoOnce, id);
    expect((await readOrder(db, owner, id)).toCollectPaisa).toBe(0);
    expect(await inQueue("awaiting_collection", id)).toBe(false);
    await step(receiveRtoOnce, id);
    // Waiting for inspection: not closable yet, whatever the money.
    expect(await errorCodeOf(step(closeOrderOnce, id))).toBe("INVALID_TRANSITION");
    const piece = (await getOrderDetail(db, id)).quarantine[0];
    await inspectQuarantineOnce(db, owner, key(), { orderId: id, quarantineItemId: piece.id, expectedVersion: await v(id), outcome: "restock" });
    const { value } = await step(closeOrderOnce, id);
    expect(value).toMatchObject({ orderStatus: "closed", fulfilmentStatus: "rto_received", paymentStatus: "unpaid", codCollectedPaisa: 0 });
    for (const queue of MONEY_QUEUES) expect(await inQueue(queue, id), queue).toBe(false);
  });

  it("a prepaid parcel that came back closes only once its advance is paid back, never by itself", async () => {
    const id = await order("bkash");
    await verifyAll(id);
    for (const op of [confirmOrderOnce, packOrderOnce, dispatchOrderOnce, markRtoOnce, receiveRtoOnce]) await step(op, id);
    const piece = (await getOrderDetail(db, id)).quarantine[0];
    await inspectQuarantineOnce(db, owner, key(), { orderId: id, quarantineItemId: piece.id, expectedVersion: await v(id), outcome: "restock" });
    expect(await inQueue("refund_due", id)).toBe(true);
    expect(await errorCodeOf(step(closeOrderOnce, id))).toBe("INVALID_TRANSITION");
    const total = (await getOrderDetail(db, id)).totalPaisa;
    await refundAdvanceOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id), amountPaisa: total, method: "bkash", occurredOn: today, reference: "OBL-REFUND" });
    expect(await inQueue("refund_due", id)).toBe(false);
    expect((await step(closeOrderOnce, id)).value).toMatchObject({ orderStatus: "closed", advanceReceivedPaisa: total, advanceRefundedPaisa: total });
  });

  it("a delivered order with nothing received stays open and listed even when every item came back: no write-off exists", async () => {
    const id = await order("cod", 1);
    for (const op of [confirmOrderOnce, packOrderOnce, dispatchOrderOnce, deliverOrderOnce]) await step(op, id);
    const detail = await getOrderDetail(db, id);
    const { value } = await createReturnOnce(db, owner, key(), { orderId: id, expectedVersion: detail.version, kind: "return", reason: "wrong_or_defective", items: [{ orderItemId: detail.items[0].id, quantity: 1 }] });
    const ret = value.returns[0];
    const received = await returnStepOnce(db, owner, key(), { orderId: id, returnId: ret.id, expectedVersion: await v(id), step: "receive" });
    await inspectQuarantineOnce(db, owner, key(), { orderId: id, quarantineItemId: received.value.quarantine[0].id, expectedVersion: await v(id), outcome: "restock" });
    await returnStepOnce(db, owner, key(), { orderId: id, returnId: ret.id, expectedVersion: await v(id), step: "approve" });
    await returnStepOnce(db, owner, key(), { orderId: id, returnId: ret.id, expectedVersion: await v(id), step: "complete" });
    await pool.query("update orders set delivered_at = now() - interval '8 days' where id = $1", [id]);
    const view = await readOrder(db, owner, id);
    expect(view.returns[0].status).toBe("completed");
    expect(view.amountDuePaisa).toBe(detail.totalPaisa);
    expect(view.allowed.has("close")).toBe(false);
    expect(view.allowed.has("record_collection")).toBe(true);
    expect(await errorCodeOf(step(closeOrderOnce, id))).toBe("INVALID_TRANSITION");
    expect(await inQueue("awaiting_collection", id)).toBe(true);
    // Nothing was recorded on its own.
    expect((await getOrderDetail(db, id)).payments).toEqual([]);
  });
});

describe("the order list by the day it was placed", () => {
  it("keeps Dhaka calendar days inclusive and refuses a wrong range", async () => {
    const id = await order();
    const found = async (placedFrom?: string, placedTo?: string) => (await readOrders(db, owner, { limit: 100, placedFrom, placedTo })).items.some((i) => i.order.id === id);
    const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
    expect(await found(today, today)).toBe(true);
    expect(await found(today)).toBe(true);
    expect(await found(undefined, today)).toBe(true);
    expect(await found(day(1))).toBe(false);
    expect(await found(undefined, day(-1))).toBe(false);
    expect(await errorCodeOf(readOrders(db, owner, { limit: 10, placedFrom: day(1), placedTo: today }))).toBe("INVALID_INPUT");
    expect(await errorCodeOf(readOrders(db, owner, { limit: 10, placedFrom: "2026-02-30" }))).toBe("INVALID_INPUT");
  });
});
