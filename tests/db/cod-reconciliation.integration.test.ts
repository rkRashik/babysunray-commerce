import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/database";
import type { Principal } from "../../src/modules/auth/principal";
import { receiveStock } from "../../src/modules/inventory/service";
import { refundAdvanceOnce, reverseAdvanceOnce, verifyAdvanceOnce } from "../../src/modules/orders/advance";
import {
  cancelOrderOnce,
  confirmOrderOnce,
  createReturnOnce,
  deliverOrderOnce,
  dispatchOrderOnce,
  inspectQuarantineOnce,
  markRtoOnce,
  packOrderOnce,
  receiveRtoOnce,
  recordPaymentOnce,
  returnStepOnce,
  setDeliveryZoneOnce,
  submitOrderOnce,
} from "../../src/modules/orders/operations";
import { getOrderDetail, listOrders, orderQueueCounts } from "../../src/modules/orders/queries";
import { amountDue, dhakaToday, refundableAdvance } from "../../src/modules/orders/rules";
import { readDashboard } from "../../src/modules/reports/dashboard";
import { getCodReconciliation, getOutstanding, type Outstanding } from "../../src/modules/reports/summary";
import { clearAuthState, createTestAuth, createVerifiedOwner } from "../support/auth";
import { createTestVariant, errorCodeOf, TEST_ACTOR } from "../support/fixtures";
import { createTestDb } from "../support/test-database";

// COD reconciliation against PostgreSQL: what is still to be collected on an order is its total less the COD collected and
// less the verified advance money, the same in the list filter, every row, the totals, the order queues and the dashboard.
// Reading never writes a payment entry or an order. Exact paisa; fictional data only.

let db: Db;
let pool: Pool;
let owner: Principal;
const key = () => randomUUID();
const today = dhakaToday();
const TOTAL = 85_000 + 6_000;

beforeAll(async () => {
  ({ db, pool } = await createTestDb(6));
  const auth = createTestAuth(db);
  await clearAuthState(pool);
  ({ principal: owner } = await createVerifiedOwner(auth, db, pool, "cod-owner@example.test"));
  await pool.query("delete from auth_rate_limits");
  const { rows } = await pool.query<{ version: number }>("select version from delivery_zones where code = 'dhaka_city'");
  await setDeliveryZoneOnce(db, owner, key(), { code: "dhaka_city", chargePaisa: 6_000, active: true, expectedVersion: rows[0]?.version ?? null });
});
afterAll(async () => {
  await pool?.end();
});

const v = async (id: string) => (await getOrderDetail(db, id)).version;
const step = async (op: typeof confirmOrderOnce, id: string) => op(db, owner, key(), { orderId: id, expectedVersion: await v(id) });
const pay = async (id: string, kind: "collected" | "settled" | "deducted", amountPaisa: number) => recordPaymentOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id), kind, amountPaisa, occurredOn: today });
const advance = async (id: string, amountPaisa: number) =>
  verifyAdvanceOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id), advancePaymentId: null, method: "bkash", reference: `FIC${randomUUID().slice(0, 8)}`, amountPaisa, receivedOn: today });
/** Undoes the verification that recorded exactly this amount. */
const reverse = async (id: string, amountPaisa: number) => {
  const order = await getOrderDetail(db, id);
  const verified = order.advancePayments.find((a) => a.status === "verified" && a.amountPaisa === amountPaisa)!;
  return reverseAdvanceOnce(db, owner, key(), { orderId: id, expectedVersion: order.version, advancePaymentId: verified.id, note: "Fictional mistake" });
};
async function order(method: "cod" | "bkash", to: "confirmed" | "dispatched" | "delivered", paid: number[] = []) {
  const { variant } = await createTestVariant(db, `cod${randomUUID().slice(0, 6)}`);
  await receiveStock(db, { sku: variant.sku, quantity: 1, actor: TEST_ACTOR });
  const { id } = (
    await submitOrderOnce(db, owner, key(), { source: "whatsapp", customerName: "Cod Tester", customerPhone: "01711000077", deliveryAddress: "House 3, Fictional Road", deliveryZone: "dhaka_city", items: [{ sku: variant.sku, quantity: 1 }] })
  ).value;
  // An order that chose a manual payment method (the assisted form takes cash on delivery only).
  if (method !== "cod") await pool.query("update orders set payment_method = $2 where id = $1", [id, method]);
  for (const amount of paid) await advance(id, amount);
  const steps = { confirmed: [confirmOrderOnce], dispatched: [confirmOrderOnce, packOrderOnce, dispatchOrderOnce], delivered: [confirmOrderOnce, packOrderOnce, dispatchOrderOnce, deliverOrderOnce] }[to];
  for (const op of steps) await step(op, id);
  return id;
}
const rowOf = async (id: string) => (await getCodReconciliation(db)).rows.find((r) => r.id === id);
const queued = async (id: string, queue: "awaiting_collection" | "unsettled" | "refund_due") => (await listOrders(db, { limit: 100, queue })).items.some((o) => o.id === id);

/** Filter, rows, totals, order queues and dashboard describe the same money, and reading them records nothing. */
async function consistent(): Promise<Outstanding> {
  const records = async () => (await pool.query("select (select json_agg(e order by e.id)::text from payment_entries e) as entries, (select json_agg(o order by o.id)::text from orders o) as orders")).rows[0];
  const before = await records();
  const { rows, truncated, outstanding: o } = await getCodReconciliation(db);
  const counts = (await orderQueueCounts(db)).queues;
  const dashboard = await readDashboard(db, owner, { days: 7, low: 3 });
  expect(await getOutstanding(db)).toEqual(o);
  expect(dashboard.money!.outstanding).toEqual(o);
  expect(await records()).toEqual(before);
  expect(truncated).toBe(false);
  for (const r of rows) {
    const full = await getOrderDetail(db, r.id);
    const collectible = full.orderStatus === "confirmed" && ["dispatched", "delivered"].includes(full.fulfilmentStatus);
    expect(r, r.id).toMatchObject({
      totalPaisa: full.totalPaisa,
      advancePaisa: full.advanceReceivedPaisa,
      collectedPaisa: full.codCollectedPaisa,
      awaitingCollectionPaisa: collectible ? amountDue(full) : 0,
      heldByCourierPaisa: full.codCollectedPaisa - full.codSettledPaisa - full.codDeductedPaisa,
    });
    expect(r.awaitingCollectionPaisa > 0 || r.heldByCourierPaisa > 0, "a listed order has something open").toBe(true);
    // Each row adds up on its own: no amount hidden, none cut off at zero.
    if (collectible) expect(r.totalPaisa - r.advancePaisa - r.collectedPaisa).toBe(r.awaitingCollectionPaisa);
  }
  const listed = async (queue: "awaiting_collection" | "unsettled") => (await listOrders(db, { limit: 100, queue })).items.map((i) => i.id).sort();
  const rowIds = (pick: (r: (typeof rows)[number]) => number) => rows.filter((r) => pick(r) > 0).map((r) => r.id).sort();
  expect(rowIds((r) => r.awaitingCollectionPaisa)).toEqual(await listed("awaiting_collection"));
  expect(rowIds((r) => r.heldByCourierPaisa)).toEqual(await listed("unsettled"));
  const sum = (pick: (r: (typeof rows)[number]) => number) => ({ count: rows.filter((r) => pick(r) > 0).length, amountPaisa: rows.reduce((n, r) => n + pick(r), 0) });
  expect(o.awaitingCollection).toEqual(sum((r) => r.awaitingCollectionPaisa));
  expect(o.heldByCourier).toEqual(sum((r) => r.heldByCourierPaisa));
  expect(o.inTransit).toEqual(sum((r) => (r.fulfilmentStatus === "dispatched" ? r.awaitingCollectionPaisa : 0)));
  expect(o.deliveredToCollect).toEqual(sum((r) => (r.fulfilmentStatus === "delivered" ? r.awaitingCollectionPaisa : 0)));
  expect(counts.awaiting_collection).toBe(o.awaitingCollection.count);
  expect(counts.unsettled).toBe(o.heldByCourier.count);
  expect(counts.refund_due).toBe(o.advanceRefundDue.count);
  expect(o.reconciled).toBe(true);
  return o;
}
type Figure = { amountPaisa: number; count: number };
const change = (a: Figure, b: Figure) => [b.count - a.count, b.amountPaisa - a.amountPaisa];

let start: Outstanding;
beforeEach(async () => {
  start = await consistent();
});

describe("what is still to be collected", () => {
  it("cash on delivery only: expected until dispatch, in transit until delivered, then exactly what was not collected", async () => {
    const id = await order("cod", "confirmed");
    let now = await consistent();
    expect(change(start.codBeforeDispatch, now.codBeforeDispatch)).toEqual([1, TOTAL]);
    expect(await rowOf(id)).toBeUndefined();
    for (const op of [packOrderOnce, dispatchOrderOnce]) await step(op, id);
    now = await consistent();
    expect(change(start.codBeforeDispatch, now.codBeforeDispatch)).toEqual([0, 0]);
    expect(change(start.inTransit, now.inTransit)).toEqual([1, TOTAL]);
    await step(deliverOrderOnce, id);
    now = await consistent();
    expect(change(start.inTransit, now.inTransit)).toEqual([0, 0]);
    expect(change(start.deliveredToCollect, now.deliveredToCollect)).toEqual([1, TOTAL]);
    expect(await rowOf(id)).toMatchObject({ advancePaisa: 0, collectedPaisa: 0, awaitingCollectionPaisa: TOTAL, heldByCourierPaisa: 0 });
  });

  it("fully prepaid: nothing to collect in transit or delivered, so it is in no row and no total", async () => {
    const id = await order("bkash", "dispatched", [TOTAL]);
    expect(change(start.awaitingCollection, (await consistent()).awaitingCollection)).toEqual([0, 0]);
    expect(await rowOf(id)).toBeUndefined();
    await step(deliverOrderOnce, id);
    expect(change(start.awaitingCollection, (await consistent()).awaitingCollection)).toEqual([0, 0]);
    expect(await rowOf(id)).toBeUndefined();
    expect(await errorCodeOf(pay(id, "collected", 1))).toBe("INVALID_TRANSITION");
  });

  it("partly prepaid before dispatch: the rest is an advance still to be paid, not COD, and the order cannot leave", async () => {
    const id = await order("bkash", "confirmed", [40_001]);
    const now = await consistent();
    expect(change(start.advanceBeforeDispatch, now.advanceBeforeDispatch)).toEqual([1, TOTAL - 40_001]);
    expect(change(start.codBeforeDispatch, now.codBeforeDispatch)).toEqual([0, 0]);
    expect(await rowOf(id)).toBeUndefined();
    await step(packOrderOnce, id);
    expect(await errorCodeOf(step(dispatchOrderOnce, id))).toBe("INVALID_TRANSITION");
    await advance(id, TOTAL - 40_001);
    expect(change(start.advanceBeforeDispatch, (await consistent()).advanceBeforeDispatch)).toEqual([0, 0]);
  });

  it("a verification undone after dispatch puts exactly that amount back to collect, and paying it takes it off again", async () => {
    const id = await order("bkash", "delivered", [40_001, TOTAL - 40_001]);
    expect(await rowOf(id)).toBeUndefined();
    await reverse(id, 40_001);
    let now = await consistent();
    expect(await rowOf(id)).toMatchObject({ totalPaisa: TOTAL, advancePaisa: TOTAL - 40_001, collectedPaisa: 0, awaitingCollectionPaisa: 40_001, heldByCourierPaisa: 0 });
    expect(change(start.deliveredToCollect, now.deliveredToCollect)).toEqual([1, 40_001]);
    // Part by the courier, the rest by a verified transfer: each leaves exactly its own amount.
    await pay(id, "collected", 10_000);
    expect(await rowOf(id)).toMatchObject({ advancePaisa: TOTAL - 40_001, collectedPaisa: 10_000, awaitingCollectionPaisa: 30_001, heldByCourierPaisa: 10_000 });
    expect(await errorCodeOf(pay(id, "collected", 30_002))).toBe("PAYMENT_LIMIT_EXCEEDED");
    await advance(id, 30_001);
    now = await consistent();
    expect(change(start.deliveredToCollect, now.deliveredToCollect)).toEqual([0, 0]);
    expect(await rowOf(id)).toMatchObject({ advancePaisa: TOTAL - 10_000, awaitingCollectionPaisa: 0, heldByCourierPaisa: 10_000 });
    await pay(id, "settled", 10_000);
    expect(await rowOf(id)).toBeUndefined();
    await consistent();
  });
});

describe("collections, settlement and deductions", () => {
  it("are exact to the paisa, and the order leaves the list only when nothing is open", async () => {
    const id = await order("cod", "delivered");
    await pay(id, "collected", 33_333);
    expect(await rowOf(id)).toMatchObject({ collectedPaisa: 33_333, awaitingCollectionPaisa: TOTAL - 33_333, heldByCourierPaisa: 33_333 });
    await consistent();
    await pay(id, "settled", 30_000);
    await pay(id, "deducted", 3_332);
    let now = await consistent();
    expect(await rowOf(id)).toMatchObject({ settledPaisa: 30_000, deductedPaisa: 3_332, awaitingCollectionPaisa: TOTAL - 33_333, heldByCourierPaisa: 1 });
    expect(change(start.heldByCourier, now.heldByCourier)).toEqual([1, 1]);
    await pay(id, "collected", TOTAL - 33_333);
    expect(await rowOf(id)).toMatchObject({ awaitingCollectionPaisa: 0, heldByCourierPaisa: TOTAL - 33_332 });
    await pay(id, "settled", TOTAL - 33_332);
    now = await consistent();
    expect(await rowOf(id)).toBeUndefined();
    expect(change(start.heldByCourier, now.heldByCourier)).toEqual([0, 0]);
    expect(change(start.awaitingCollection, now.awaitingCollection)).toEqual([0, 0]);
  });
});

describe("cancellations, returns and refunds", () => {
  it("a cancelled prepaid order is never to collect; its refund is owed until it is paid back", async () => {
    const id = await order("bkash", "confirmed", [40_001]);
    await step(cancelOrderOnce, id);
    let now = await consistent();
    expect(change(start.advanceBeforeDispatch, now.advanceBeforeDispatch)).toEqual([0, 0]);
    expect(change(start.advanceRefundDue, now.advanceRefundDue)).toEqual([1, 40_001]);
    expect(await rowOf(id)).toBeUndefined();
    const refund = async (amountPaisa: number) => refundAdvanceOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id), amountPaisa, method: "bkash", occurredOn: today, reference: null });
    await refund(40_000);
    now = await consistent();
    expect(change(start.advanceRefundDue, now.advanceRefundDue)).toEqual([1, 1]);
    expect(refundableAdvance(await getOrderDetail(db, id))).toBe(1);
    await refund(1);
    now = await consistent();
    expect(change(start.advanceRefundDue, now.advanceRefundDue)).toEqual([0, 0]);
    // Paying back does not turn the order into something to collect.
    expect(change(start.awaitingCollection, now.awaitingCollection)).toEqual([0, 0]);
  });

  it("an order coming back has nothing to collect any more; what the courier already took stays held", async () => {
    const id = await order("cod", "dispatched");
    await pay(id, "collected", 5_000);
    await step(markRtoOnce, id);
    const now = await consistent();
    expect(await rowOf(id)).toMatchObject({ fulfilmentStatus: "rto", awaitingCollectionPaisa: 0, heldByCourierPaisa: 5_000 });
    expect(change(start.inTransit, now.inTransit)).toEqual([0, 0]);
    await step(receiveRtoOnce, id);
    await pay(id, "settled", 5_000);
    expect(await rowOf(id)).toBeUndefined();
    // A prepaid one owes its refund instead.
    const prepaid = await order("bkash", "dispatched", [TOTAL]);
    await step(markRtoOnce, prepaid);
    await step(receiveRtoOnce, prepaid);
    expect(change(start.advanceRefundDue, (await consistent()).advanceRefundDue)).toEqual([1, TOTAL]);
    expect(await queued(prepaid, "refund_due")).toBe(true);
    expect(await rowOf(prepaid)).toBeUndefined();
  });

  it("a return refund changes neither what was collected nor what is still to collect", async () => {
    for (const method of ["cod", "bkash"] as const) {
      const id = await order(method, "delivered", method === "bkash" ? [TOTAL] : []);
      if (method === "cod") await pay(id, "collected", TOTAL);
      const before = await consistent();
      const full = await getOrderDetail(db, id);
      const created = await createReturnOnce(db, owner, key(), { orderId: id, expectedVersion: full.version, kind: "return", reason: "wrong_or_defective", items: [{ orderItemId: full.items[0].id, quantity: 1 }] });
      const returnId = created.value.returns[0].id;
      const received = await returnStepOnce(db, owner, key(), { orderId: id, returnId, expectedVersion: await v(id), step: "receive" });
      await inspectQuarantineOnce(db, owner, key(), { orderId: id, quarantineItemId: received.value.quarantine[0].id, expectedVersion: await v(id), outcome: "restock" });
      await returnStepOnce(db, owner, key(), { orderId: id, returnId, expectedVersion: await v(id), step: "approve" });
      await returnStepOnce(db, owner, key(), { orderId: id, returnId, expectedVersion: await v(id), step: "refund", amountPaisa: 85_000, method: "bkash", occurredOn: today });
      const now = await consistent();
      expect(now.awaitingCollection).toEqual(before.awaitingCollection);
      expect(now.heldByCourier).toEqual(before.heldByCourier);
      expect(now.ledger.refundedPaisa - before.ledger.refundedPaisa).toBe(85_000);
      expect((await rowOf(id))?.awaitingCollectionPaisa ?? 0).toBe(0);
    }
  });
});
