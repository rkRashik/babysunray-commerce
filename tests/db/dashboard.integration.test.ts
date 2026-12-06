import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/database";
import { getPrincipal, type Principal } from "../../src/modules/auth/principal";
import { draftsInProgress, readinessFlags, requiredItems } from "../../src/modules/catalogue/preparation";
import { READINESS_ITEMS } from "../../src/modules/catalogue/readiness";
import { deactivateVariant, createVariant } from "../../src/modules/catalogue/service";
import { adjustStock, receiveStock } from "../../src/modules/inventory/service";
import { refundAdvanceOnce, reverseAdvanceOnce, verifyAdvanceOnce } from "../../src/modules/orders/advance";
import { cancelOrderOnce, confirmOrderOnce, dispatchOrderOnce, packOrderOnce, recordPaymentOnce, setDeliveryZoneOnce, submitOrderOnce } from "../../src/modules/orders/operations";
import { getOrderDetail, listOrders, ORDER_QUEUES, type OrderQueue } from "../../src/modules/orders/queries";
import { dhakaToday } from "../../src/modules/orders/rules";
import { readDashboard, recentMovements, visibleQueues } from "../../src/modules/reports/dashboard";
import { clearAuthState, count, createTestAuth, createTestUser, createVerifiedOwner, headersWith, signIn } from "../support/auth";
import { createTestVariant, TEST_ACTOR } from "../support/fixtures";
import { createTestDb } from "../support/test-database";

// The dashboard's data against PostgreSQL: what each role is given (and what is never read for it), every money figure by the
// existing accounting rules, Dhaka day boundaries, one snapshot, and the three stock states. Fictional data only.

const ROLES = ["owner", "manager", "orders", "catalogue", "inventory"] as const;
const PASSWORD = "fictional dashboard long password";
let db: Db;
let pool: Pool;
let owner: Principal;
const who = {} as Record<(typeof ROLES)[number], Principal>;
const key = () => randomUUID();
const today = dhakaToday();
const CUSTOMER = { customerName: "Dashboard Tester", customerPhone: "01711000088", deliveryAddress: "House 2, Fictional Road", deliveryZone: "dhaka_city" as const };

beforeAll(async () => {
  ({ db, pool } = await createTestDb(8));
  const auth = createTestAuth(db);
  await clearAuthState(pool);
  ({ principal: owner } = await createVerifiedOwner(auth, db, pool, "dashboard-owner@example.test"));
  who.owner = owner;
  for (const role of ROLES.slice(1)) {
    await pool.query("delete from auth_rate_limits");
    const email = `dashboard-${role}-${randomUUID().slice(0, 8)}@example.test`;
    await createTestUser(pool, { email, password: PASSWORD, role });
    who[role] = (await getPrincipal(auth, db, headersWith((await signIn(auth, email, PASSWORD)).cookie)))!;
  }
  for (const code of ["dhaka_city", "outside_dhaka"] as const) {
    const { rows } = await pool.query<{ version: number }>("select version from delivery_zones where code = $1", [code]);
    await setDeliveryZoneOnce(db, owner, key(), { code, chargePaisa: 6_000, active: true, expectedVersion: rows[0]?.version ?? null });
  }
});
afterAll(async () => {
  await pool?.end();
});
beforeEach(async () => {
  await pool.query("delete from auth_rate_limits");
});

const read = (principal: Principal, days = 7, options: { low?: number; today?: string } = {}) => readDashboard(db, principal, { days, low: options.low ?? 3, today: options.today });
async function sku(stock: number) {
  const { variant } = await createTestVariant(db, `dash${randomUUID().slice(0, 6)}`);
  if (stock > 0) await receiveStock(db, { sku: variant.sku, quantity: stock, actor: TEST_ACTOR });
  return variant;
}
const submit = async (s: string, method: "cod" | "bkash" = "cod") => {
  const order = (await submitOrderOnce(db, owner, key(), { source: "whatsapp", ...CUSTOMER, items: [{ sku: s, quantity: 1 }] })).value;
  // An order that chose a manual payment method (the assisted form takes cash on delivery only).
  if (method !== "cod") await pool.query("update orders set payment_method = $2 where id = $1", [order.id, method]);
  return order;
};
const v = async (id: string) => (await getOrderDetail(db, id)).version;
const step = async (op: typeof confirmOrderOnce, id: string) => op(db, owner, key(), { orderId: id, expectedVersion: await v(id) });
const pay = async (id: string, kind: "collected" | "settled" | "deducted", amountPaisa: number, occurredOn = today) => recordPaymentOnce(db, owner, key(), { orderId: id, expectedVersion: await v(id), kind, amountPaisa, occurredOn });
const TOTAL = 85_000 + 6_000;

describe("what each role is given", () => {
  it("the Owner and the Store Manager get work, money and stock; the rest only their own part, and nothing else is read for them", async () => {
    const s = await sku(2);
    await submit(s.sku);
    const parts = await Promise.all(ROLES.map(async (role) => [role, await read(who[role])] as const));
    expect(Object.fromEntries(parts.map(([role, d]) => [role, [d.work !== null, d.activity !== null, d.money !== null, d.stock !== null]]))).toEqual({
      owner: [true, true, true, true],
      manager: [true, true, false, true],
      orders: [true, false, false, true],
      catalogue: [false, false, false, true],
      inventory: [false, false, false, true],
    });
    // Not read, not only hidden: no money, order or customer word anywhere in what a role without them receives.
    for (const role of ["catalogue", "inventory"] as const) {
      const text = JSON.stringify(parts.find(([r]) => r === role)![1]);
      for (const word of ["Paisa", "orderStatus", "paymentMethod", "settled"]) expect(text, `${role}: ${word}`).not.toContain(word);
      // An order number (ORD-000042), not any SKU that happens to contain those letters (a fixture's APIORD-ROMPER-2).
      expect(text, `${role}: order number`).not.toMatch(/ORD-\d{6}/);
    }
    const ordersText = JSON.stringify(parts.find(([r]) => r === "orders")![1]);
    // As a field, whatever its ending; an order's own payment status ("settled") is order work, not a money figure.
    const managerText = JSON.stringify(parts.find(([r]) => r === "manager")![1]);
    for (const text of [ordersText, managerText])
      for (const word of ["outstanding", "settled", "advance", "collected", "received", "refunds", "paymentStatus"]) expect(text, word).not.toMatch(new RegExp(`"[a-zA-Z]*${word}[a-zA-Z]*":`, "i"));
    for (const q of ["unsettled", "refund_due", "closed_unpaid", "payment_to_verify"]) expect(managerText, q).not.toContain(q);
    for (const [role, d] of parts) for (const private_ of [CUSTOMER.customerName, CUSTOMER.customerPhone, CUSTOMER.deliveryAddress]) expect(JSON.stringify(d), role).not.toContain(private_);
  });

  it("a part its page does not show is not read either, and leaving it out never adds one", async () => {
    expect((await readDashboard(db, who.orders, { days: 7, low: 3, parts: { stock: false } })).stock).toBeNull();
    const asked = await readDashboard(db, who.catalogue, { days: 7, low: 3, parts: { stock: true } });
    expect([asked.work, asked.activity, asked.money, asked.stock !== null]).toEqual([null, null, null, true]);
  });

  it("money queues and return decisions are for those who may handle them", () => {
    const money: OrderQueue[] = ["payment_to_verify", "refund_due", "awaiting_collection", "unsettled", "closed_unpaid"];
    const seen = (role: (typeof ROLES)[number]) => money.filter((q) => visibleQueues(who[role]).includes(q));
    expect(seen("owner")).toEqual(money);
    expect(seen("manager")).toEqual(["awaiting_collection"]);
    expect(seen("orders")).toEqual([]);
    expect(visibleQueues(who.orders)).toContain("cancellation_requests");
    expect(visibleQueues(who.catalogue)).toEqual([]);
    expect(visibleQueues(who.inventory)).toEqual([]);
  });

  it("returns reach whoever may act on them", async () => {
    const keys = async (role: (typeof ROLES)[number]) => Object.keys((await read(who[role])).work?.returns ?? {}).sort();
    expect(await keys("owner")).toEqual(["toComplete", "toDecide", "toInspect", "toReceive", "toRefund"]);
    expect(await keys("manager")).toEqual(["toComplete", "toInspect", "toReceive"]);
    expect(await keys("orders")).toEqual(["toComplete", "toReceive"]);
  });

  it("refuses a principal that no session verified", async () => {
    for (const role of ROLES) await expect(read({ userId: randomUUID(), role } as Principal), role).rejects.toThrow();
    await expect(recentMovements(db, who.inventory)).resolves.toBeInstanceOf(Array);
    await expect(draftsInProgress(db, who.inventory, requiredItems(null))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(draftsInProgress(db, who.orders, requiredItems(null))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("work queues", () => {
  it("count and list exactly what the order list does", async () => {
    const s = await sku(1);
    const order = await submit(s.sku);
    await step(confirmOrderOnce, order.id);
    const { work } = await read(owner);
    for (const q of Object.keys(ORDER_QUEUES) as OrderQueue[]) {
      const listed = await listOrders(db, { limit: 100, queue: q });
      const queue = work!.queues[q]!;
      if (!listed.hasMore) expect(queue.count, q).toBe(listed.items.length);
      expect(queue.oldest.length, q).toBe(Math.min(5, queue.count));
      const times = queue.oldest.map((o) => o.createdAt.getTime());
      expect(times, q).toEqual([...times].sort((a, b) => a - b));
    }
    expect(work!.queues.to_pack!.count).toBe(await count(pool, "select count(*) from orders where order_status = 'confirmed' and fulfilment_status = 'unfulfilled'"));
    expect(work!.latest.map((o) => o.id)).toEqual((await listOrders(db, { limit: 7 })).items.map((o) => o.id));
    expect(work!.unconfiguredZones).toEqual([]);
  });
});

describe("money", () => {
  it("COD collected by a courier is not received; settled is; a deduction is neither, and what is left is held", async () => {
    const first = await read(owner);
    const before = first.money!;
    const order = await submit((await sku(1)).sku);
    for (const op of [confirmOrderOnce, packOrderOnce]) await step(op, order.id);
    const packed = (await read(owner)).money!;
    expect(packed.outstanding.codBeforeDispatch.amountPaisa - before.outstanding.codBeforeDispatch.amountPaisa).toBe(TOTAL);
    expect(packed.period.receivedPaisa).toBe(before.period.receivedPaisa);
    await step(dispatchOrderOnce, order.id);
    const gone = (await read(owner)).money!;
    expect(gone.outstanding.codBeforeDispatch.amountPaisa).toBe(before.outstanding.codBeforeDispatch.amountPaisa);
    expect(gone.outstanding.inTransit.amountPaisa - before.outstanding.inTransit.amountPaisa).toBe(TOTAL);
    expect(gone.outstanding.awaitingCollection.amountPaisa - before.outstanding.awaitingCollection.amountPaisa).toBe(TOTAL);
    await pay(order.id, "collected", TOTAL);
    const collected = (await read(owner)).money!;
    expect(collected.period.receivedPaisa).toBe(before.period.receivedPaisa);
    expect(collected.period.collected.amountPaisa - before.period.collected.amountPaisa).toBe(TOTAL);
    expect(collected.outstanding.heldByCourier.amountPaisa - before.outstanding.heldByCourier.amountPaisa).toBe(TOTAL);
    expect(collected.outstanding.awaitingCollection.amountPaisa).toBe(before.outstanding.awaitingCollection.amountPaisa);
    await pay(order.id, "settled", TOTAL - 5_001);
    await pay(order.id, "deducted", 5_000);
    const settled = (await read(owner)).money!;
    expect(settled.period.receivedPaisa - before.period.receivedPaisa).toBe(TOTAL - 5_001);
    expect(settled.period.settled.amountPaisa - before.period.settled.amountPaisa).toBe(TOTAL - 5_001);
    expect(settled.outstanding.heldByCourier.amountPaisa - before.outstanding.heldByCourier.amountPaisa).toBe(1);
    expect(settled.outstanding.reconciled).toBe(true);
    const { activity } = await read(owner);
    expect(activity!.period.orders.count - first.activity!.period.orders.count).toBe(1);
    expect(activity!.period.orders.amountPaisa - first.activity!.period.orders.amountPaisa).toBe(TOTAL);
  });

  it("an advance counts once verified, stops counting when the verification is undone, and shows on its day as both", async () => {
    const before = (await read(owner)).money!;
    const order = await submit((await sku(1)).sku, "bkash");
    await verifyAdvanceOnce(db, owner, key(), { orderId: order.id, expectedVersion: await v(order.id), advancePaymentId: null, method: "bkash", reference: `FIC${randomUUID().slice(0, 8)}`, amountPaisa: 40_000, receivedOn: today });
    const verified = (await read(owner)).money!;
    expect(verified.period.receivedPaisa - before.period.receivedPaisa).toBe(40_000);
    expect(verified.period.advanceReceived.amountPaisa - before.period.advanceReceived.amountPaisa).toBe(40_000);
    expect(verified.period.settled.amountPaisa).toBe(before.period.settled.amountPaisa);
    await step(confirmOrderOnce, order.id);
    const confirmed = (await read(owner)).money!;
    // What is expected is what is still to be paid, not the order's total.
    expect(confirmed.outstanding.advanceBeforeDispatch.amountPaisa - before.outstanding.advanceBeforeDispatch.amountPaisa).toBe(TOTAL - 40_000);
    expect(confirmed.outstanding.codBeforeDispatch.amountPaisa).toBe(before.outstanding.codBeforeDispatch.amountPaisa);
    const advance = (await getOrderDetail(db, order.id)).advancePayments[0];
    await reverseAdvanceOnce(db, owner, key(), { orderId: order.id, expectedVersion: await v(order.id), advancePaymentId: advance.id, note: "Fictional mistake" });
    const undone = (await read(owner)).money!;
    expect(undone.period.receivedPaisa).toBe(before.period.receivedPaisa);
    expect(undone.period.advanceReversed.amountPaisa - before.period.advanceReversed.amountPaisa).toBe(40_000);
    const day = (m: typeof undone) => m.daily.find((d) => d.date === today)!;
    expect(day(undone).advancePaisa).toBe(day(before).advancePaisa);
    expect(undone.outstanding.reconciled).toBe(true);
  });

  it("refunds stand on their own: owed until paid, then paid, and never taken off what was received", async () => {
    const before = (await read(owner)).money!;
    const order = await submit((await sku(1)).sku, "bkash");
    await verifyAdvanceOnce(db, owner, key(), { orderId: order.id, expectedVersion: await v(order.id), advancePaymentId: null, method: "bkash", reference: `FIC${randomUUID().slice(0, 8)}`, amountPaisa: TOTAL, receivedOn: today });
    await cancelOrderOnce(db, owner, key(), { orderId: order.id, expectedVersion: await v(order.id) });
    const owed = await read(owner);
    expect(owed.money!.outstanding.advanceRefundDue.amountPaisa - before.outstanding.advanceRefundDue.amountPaisa).toBe(TOTAL);
    expect(owed.work!.queues.refund_due!.oldest.find((o) => o.id === order.id)?.refundDuePaisa ?? TOTAL).toBe(TOTAL);
    await refundAdvanceOnce(db, owner, key(), { orderId: order.id, expectedVersion: await v(order.id), amountPaisa: TOTAL - 1_000, occurredOn: today, method: "bkash", reference: null });
    const part = (await read(owner)).money!;
    expect(part.outstanding.advanceRefundDue.amountPaisa - before.outstanding.advanceRefundDue.amountPaisa).toBe(1_000);
    expect(part.period.refundsPaisa - before.period.refundsPaisa).toBe(TOTAL - 1_000);
    expect(part.period.receivedPaisa - before.period.receivedPaisa).toBe(TOTAL);
    expect(part.daily.find((d) => d.date === today)!.refundsPaisa - before.daily.find((d) => d.date === today)!.refundsPaisa).toBe(TOTAL - 1_000);
  });

  it("counts by Dhaka days: the last instant of a day is in it, the next is not, and the period before ends where this one starts", async () => {
    const last = await submit((await sku(1)).sku);
    const first = await submit((await sku(1)).sku);
    // 9 July 2032 23:59:59.999 and 10 July 2032 00:00 in Dhaka (test database only).
    await pool.query("update orders set created_at = '2032-07-09T17:59:59.999Z' where id = $1", [last.id]);
    await pool.query("update orders set created_at = '2032-07-09T18:00:00.000Z' where id = $1", [first.id]);
    const ninth = (await read(owner, 1, { today: "2032-07-09" })).activity!;
    const tenth = (await read(owner, 1, { today: "2032-07-10" })).activity!;
    expect([ninth.period.orders.count, tenth.period.orders.count]).toEqual([1, 1]);
    expect(tenth.previous.orders.count).toBe(1);
    const week = (await read(owner, 7, { today: "2032-07-10" })).activity!;
    expect(week.period.range).toEqual({ from: "2032-07-04", to: "2032-07-10" });
    expect(week.previous.range).toEqual({ from: "2032-06-27", to: "2032-07-03" });
    expect(week.daily.map((d) => d.ordersPlaced)).toEqual([0, 0, 0, 0, 0, 1, 1]);
    const month = (await read(owner, 30, { today: "2032-08-08" })).activity!;
    expect([month.period.range.from, month.period.orders.count, month.daily.length]).toEqual(["2032-07-10", 1, 30]);
    // One day: figures for the day, a week of days to draw.
    expect(tenth.daily).toHaveLength(7);
  });

  it("a period with nothing is zeros, every day present", async () => {
    const { money, activity } = await read(owner, 7, { today: "2019-03-07" });
    expect(activity!.period).toMatchObject({ orders: { count: 0, amountPaisa: 0 }, awaitingVerification: 0, cancelled: 0 });
    expect(money!.period).toMatchObject({ receivedPaisa: 0, refundsPaisa: 0 });
    expect(money!.previous.receivedPaisa).toBe(0);
    expect(money!.daily).toHaveLength(7);
    expect(money!.daily.every((d) => d.receivedPaisa === 0 && d.refundsPaisa === 0)).toBe(true);
    expect(activity!.daily.map((d) => d.date)).toEqual(money!.daily.map((d) => d.date));
    expect(activity!.daily.every((d) => d.ordersPlaced === 0)).toBe(true);
  });

  it("is one snapshot: totals, days, queues and outstanding agree while orders keep arriving", async () => {
    const s = await sku(60);
    let stop = false;
    const writer = (async () => {
      while (!stop) await submit(s.sku);
    })();
    try {
      for (let i = 0; i < 8; i += 1) {
        const d = await read(owner, 1);
        const placed = d.activity!.daily.find((x) => x.date === today)!;
        const money = d.money!.daily.find((x) => x.date === today)!;
        expect([placed.ordersPlaced, placed.orderValuePaisa, money.receivedPaisa]).toEqual([d.activity!.period.orders.count, d.activity!.period.orders.amountPaisa, d.money!.period.receivedPaisa]);
        expect(d.work!.queues.pending!.count + d.work!.queues.overdue!.count).toBeGreaterThanOrEqual(d.activity!.period.awaitingVerification);
      }
    } finally {
      stop = true;
      await writer;
    }
  });
});

describe("stock", () => {
  it("never stocked, none available, low and reserved are told apart, and no size is in two lists", async () => {
    const never = await sku(0);
    const out = await sku(2);
    await adjustStock(db, { sku: out.sku, quantityDelta: -2, reason: "Fictional damage", actor: TEST_ACTOR });
    const held = await sku(1);
    await submit(held.sku);
    const low = await sku(3);
    const plenty = await sku(40);
    const gone = await sku(0);
    await deactivateVariant(db, gone.id);
    const { stock } = await read(who.inventory, 7, { low: 3 });
    const { rows } = await pool.query<{ sku: string; state: string }>(
      `select v.sku, case when not exists (select 1 from stock_movements m where m.variant_id = v.id) then 'never' when b.on_hand - b.reserved <= 0 then 'none' when b.on_hand - b.reserved <= 3 then 'low' else 'ok' end as state
         from variants v join products p on p.id = v.product_id join inventory_balances b on b.variant_id = v.id where v.status = 'active' and p.status <> 'archived'`,
    );
    const state = Object.fromEntries(rows.map((r) => [r.sku, r.state]));
    expect([never, out, held, low, plenty].map((x) => state[x.sku])).toEqual(["never", "none", "none", "low", "ok"]);
    expect(state[gone.sku]).toBeUndefined();
    for (const name of ["never", "none", "low"] as const) expect(stock!.states[name].count, name).toBe(rows.filter((r) => r.state === name).length);
    const listed = (["never", "none", "low"] as const).flatMap((name) => stock!.states[name].items.map((i) => [i.sku, name]));
    expect(new Set(listed.map(([s]) => s)).size).toBe(listed.length);
    for (const [s, name] of listed) expect(state[s], s).toBe(name);
    // A size whose pieces are all held for orders has them on hand.
    const heldRow = stock!.states.none.items.find((i) => i.sku === held.sku);
    if (heldRow) expect(heldRow).toMatchObject({ onHand: 1, reserved: 1, available: 0 });
    for (const i of stock!.states.never.items) expect([i.onHand, i.reserved, i.available]).toEqual([0, 0, 0]);
    expect(stock!.totals).toEqual({
      activeSizes: rows.length,
      availableSizes: rows.filter((r) => r.state === "low" || r.state === "ok").length,
      onHand: await count(pool, "select coalesce(sum(b.on_hand), 0) from variants v join products p on p.id = v.product_id join inventory_balances b on b.variant_id = v.id where v.status = 'active' and p.status <> 'archived'"),
      reserved: await count(pool, "select coalesce(sum(b.reserved), 0) from variants v join products p on p.id = v.product_id join inventory_balances b on b.variant_id = v.id where v.status = 'active' and p.status <> 'archived'"),
      available: stock!.totals.onHand - stock!.totals.reserved,
    });
    expect(stock!.bySize.reduce((n, r) => n + r.onHand, 0)).toBe(stock!.totals.onHand);
    // The number is the viewer's: a wider view holds at least as much, and changes nothing else.
    const wider = (await read(who.inventory, 7, { low: 40 })).stock!;
    expect(wider.states.low.count).toBeGreaterThan(stock!.states.low.count);
    expect(wider.states.never.count).toBe(stock!.states.never.count);
  });

  it("reading changes nothing, and the latest movements are the ledger's", async () => {
    const snapshot = () => pool.query("select (select count(*) from stock_movements) m, (select sum(on_hand) from inventory_balances) o, (select sum(reserved) from inventory_balances) r").then((x) => x.rows[0]);
    const before = await snapshot();
    const moves = await recentMovements(db, who.inventory, 5);
    await read(who.inventory);
    expect(await snapshot()).toEqual(before);
    expect(moves).toHaveLength(5);
    expect(moves.map((m) => m.id)).toEqual([...moves.map((m) => m.id)].sort((a, b) => b - a));
  });
});

describe("drafts", () => {
  it("say what they still need by the same checks as the checklist", async () => {
    const { product } = await createTestVariant(db, `dashd${randomUUID().slice(0, 6)}`);
    await createVariant(db, { productId: product.id, sku: `DASHD-${randomUUID().slice(0, 8).toUpperCase()}`, size: "3-6M", pricePaisa: 100 });
    const required = requiredItems(null);
    const { drafts, complete } = await draftsInProgress(db, who.catalogue, required, 6);
    const mine = drafts.find((d) => d.id === product.id)!;
    const flags = (await readinessFlags(db, drafts.map((d) => d.id)));
    for (const d of drafts) expect(d.missing).toEqual(READINESS_ITEMS.map((i) => i.id).filter((id) => required.has(id) && !flags.get(d.id)![id]));
    expect(mine.missing).toContain("description");
    expect(mine.missing).not.toContain("variant");
    const all = (await pool.query<{ id: string }>("select id from products where status = 'draft'")).rows.map((r) => r.id);
    const every = await readinessFlags(db, all);
    expect(complete).toBe([...every.values()].filter((f) => [...required].every((id) => f[id])).length);
  });
});
